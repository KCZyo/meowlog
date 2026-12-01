<?php
/**
 * api/src/handlers/engagement.php - likes and comments.
 *
 * Both features keep the same rules as posts:
 *  - every value travels through a bound parameter;
 *  - comments reuse validate_post_content, so the 280-code-point rule is written once;
 *  - the authorship rule is the same "AND user_id = :user_id" in SQL;
 *  - moderation reaches threads through the post: a hidden post is 404 to strangers,
 *    and its comments are simply never served to them.
 *
 * Likes have no content, so the anti-spam rule lives in the schema: the UNIQUE key
 * (post_id, user_id) makes a second like from the same account impossible at the
 * database level. Comments have text, so they get a per-post cap (MAX_COMMENTS_PER_
 * POST) - the login throttle cannot help once an account is signed in, and this keeps
 * a thread readable without inventing a report queue.
 */

declare(strict_types=1);

/** Hard cap on comments under one post, to keep threads readable. */
const MAX_COMMENTS_PER_POST = 50;

/**
 * How many of those slots ONE account may take (review 2026-12-01, task 7).
 * With only the shared cap, the first visitor could fill the whole thread and
 * lock every other user out of that post; a per-account rule leaves the
 * thread open once one person has had their say, without inventing a report
 * queue. handle_comments_list keeps its LIMIT on the shared cap, so the two
 * numbers stay in step by construction.
 */
const MAX_COMMENTS_PER_USER_PER_POST = 3;

/** GET posts/{id}/comments: oldest first, only ever for a viewable post. */
function handle_comments_list(int $postId): array
{
    // Reuse the single-post rule (existence + hidden semantics) before serving.
    $post = find_viewable_post($postId);

    $statement = db()->prepare(
        'SELECT c.id, c.content, c.created_at, c.user_id, u.username
         FROM post_comments c
         INNER JOIN users u ON u.id = c.user_id
         WHERE c.post_id = :post_id
         ORDER BY c.created_at ASC, c.id ASC
         LIMIT :limit'
    );
    $statement->bindValue(':post_id', $postId, PDO::PARAM_INT);
    $statement->bindValue(':limit', MAX_COMMENTS_PER_POST, PDO::PARAM_INT);
    $statement->execute();

    $viewer = current_user_id();
    return ['comments' => array_map(
        static fn (array $row): array => [
            'id' => (int) $row['id'],
            'content' => $row['content'],
            'createdAt' => $row['created_at'],
            'username' => $row['username'],
            // The UI only ever offers Delete on rows the session owns; the server
            // re-checks the same rule, this flag merely hides a doomed button.
            'mine' => $viewer !== null && (int) $row['user_id'] === $viewer,
        ],
        $statement->fetchAll()
    )];
}

/** POST posts/{id}/comments: add one comment to a viewable post. */
function handle_comment_create(int $postId, array $body): array
{
    $userId = require_login();
    $post = find_viewable_post($postId);

    // Replying to a hidden post is only ever sensible for its author; moderators
    // who hid it intentionally should not be adding to it either, but the shared
    // rule (author sees it) is good enough here.
    if ($post['status'] === 'hidden' && (int) $post['user_id'] !== $userId) {
        throw new ApiException('Post not found.', 404);
    }

    $content = trim(body_string($body, 'content'));
    $problem = validate_post_content($content);
    if ($problem !== null) {
        throw new ApiException($problem, 400);
    }

    $mine = db()->prepare('SELECT COUNT(1) AS n FROM post_comments WHERE post_id = :post_id AND user_id = :user_id');
    $mine->execute([':post_id' => $postId, ':user_id' => $userId]);
    if ((int) ($mine->fetch()['n'] ?? 0) >= MAX_COMMENTS_PER_USER_PER_POST) {
        throw new ApiException('You can leave ' . MAX_COMMENTS_PER_USER_PER_POST . ' comments on one post - this thread belongs to everyone.', 409);
    }

    $count = db()->prepare('SELECT COUNT(1) AS n FROM post_comments WHERE post_id = :post_id');
    $count->execute([':post_id' => $postId]);
    if ((int) ($count->fetch()['n'] ?? 0) >= MAX_COMMENTS_PER_POST) {
        throw new ApiException('This post has reached its limit of ' . MAX_COMMENTS_PER_POST . ' comments.', 409);
    }

    $statement = db()->prepare('INSERT INTO post_comments (post_id, user_id, content) VALUES (:post_id, :user_id, :content)');
    $statement->execute([':post_id' => $postId, ':user_id' => $userId, ':content' => $content]);

    // The bell: the post author learns about the reply, and @someone inside a
    // comment pings exactly like a post mention does. notify() ignores the
    // self-notify case, so replying to your own thread stays quiet.
    notify((int) $post['user_id'], $userId, 'comment', $postId);
    foreach (resolve_mentions($content, $userId) as $ping) {
        notify($ping['user_id'], $userId, 'mention', $postId);
    }

    return ['ok' => true, 'id' => (int) db()->lastInsertId()];
}

/**
 * DELETE posts/{id}/comments/{commentId}: the author removes their own reply.
 * Same ownership discipline as posts (the WHERE carries user_id, so the row can
 * only ever belong to the session). Moderators do NOT delete other people's
 * comments: moderation stays post-level on purpose - a hidden post already
 * silences its whole thread, and per-comment moderation would need a report
 * queue this project deliberately does not have.
 */
function handle_comment_delete(int $postId, int $commentId): array
{
    $userId = require_login();
    find_viewable_post($postId);

    $statement = db()->prepare(
        'DELETE FROM post_comments WHERE id = :id AND post_id = :post_id AND user_id = :user_id'
    );
    $statement->execute([':id' => $commentId, ':post_id' => $postId, ':user_id' => $userId]);

    if ($statement->rowCount() === 0) {
        // Either the comment never existed under this post, or it belongs to
        // somebody else. One shared answer avoids confirming which.
        throw new ApiException('That comment is not yours to remove.', 403);
    }

    return ['ok' => true, 'id' => $commentId];
}

/**
 * POST posts/{id}/like / DELETE posts/{id}/like.
 *
 * The UNIQUE key does the duplicate guard; the PDO 23000 path turns the race of two
 * simultaneous likes from the same account into a harmless "already liked".
 * Unlike answers ok:true even when nothing was removed: double-tapping "unlike"
 * must not look like an error.
 */
function handle_like_add(int $postId): array
{
    $userId = require_login();
    $post = find_viewable_post($postId);

    try {
        db()->prepare('INSERT INTO post_likes (post_id, user_id) VALUES (:post_id, :user_id)')
            ->execute([':post_id' => $postId, ':user_id' => $userId]);
        // Only a REAL insert pings the author: an unlike+re-like must not stack a
        // second bell row (notify() also swallows liking your own post).
        notify((int) $post['user_id'], $userId, 'like', $postId);
    } catch (PDOException $race) {
        if ($race->getCode() !== '23000') {
            throw $race;
        }
    }
    return ['ok' => true, 'likes' => count_likes($postId), 'likedByMe' => true];
}

function handle_like_remove(int $postId): array
{
    $userId = require_login();
    find_viewable_post($postId);

    db()->prepare('DELETE FROM post_likes WHERE post_id = :post_id AND user_id = :user_id')
        ->execute([':post_id' => $postId, ':user_id' => $userId]);

    return ['ok' => true, 'likes' => count_likes($postId), 'likedByMe' => false];
}

function count_likes(int $postId): int
{
    $statement = db()->prepare('SELECT COUNT(1) AS n FROM post_likes WHERE post_id = :post_id');
    $statement->execute([':post_id' => $postId]);
    return (int) ($statement->fetch()['n'] ?? 0);
}

/**
 * Shared post lookup for the engagement routes. Applies exactly the hidden-post
 * rule from handle_post_get: strangers get 404, the author and moderators see it.
 */
function find_viewable_post(int $postId): array
{
    $statement = db()->prepare('SELECT id, user_id, status FROM posts WHERE id = :id LIMIT 1');
    $statement->execute([':id' => $postId]);
    $post = $statement->fetch();

    if ($post === false) {
        throw new ApiException('Post not found.', 404);
    }
    if ($post['status'] === 'hidden'
        && current_user_id() !== (int) $post['user_id']
        && current_user_role() !== 'admin') {
        throw new ApiException('Post not found.', 404);
    }

    return $post;
}

/**
 * Attaches likes/likedByMe to a set of post rows in one query, so the timeline
 * does not pay one query per card. Keys rows by id; posts with no likes get 0/false.
 */
function attach_like_counts(array $posts): array
{
    if ($posts === []) {
        return $posts;
    }
    $ids = array_map(static fn (array $p): int => (int) $p['id'], $posts);
    $placeholders = implode(',', array_fill(0, count($ids), '?'));

    $statement = db()->prepare(
        'SELECT post_id, COUNT(1) AS n FROM post_likes WHERE post_id IN (' . $placeholders . ') GROUP BY post_id'
    );
    $statement->execute($ids);
    $counts = array_column($statement->fetchAll(), 'n', 'post_id');

    $mine = [];
    $userId = current_user_id();
    if ($userId !== null) {
        $statement = db()->prepare(
            'SELECT post_id FROM post_likes WHERE user_id = ? AND post_id IN (' . $placeholders . ')'
        );
        $statement->execute(array_merge([$userId], $ids));
        $mine = array_fill_keys(array_map('intval', array_column($statement->fetchAll(), 'post_id')), true);
    }

    foreach ($posts as &$post) {
        $post['likes'] = (int) ($counts[$post['id']] ?? 0);
        $post['likedByMe'] = isset($mine[$post['id']]);
    }
    return $posts;
}

/**
 * Attaches commentCount to a set of post rows in one GROUP BY query - the same
 * batching trick as attach_like_counts, so the timeline never pays one query
 * per card. The card shows the number so the thread on the post page is
 * discoverable instead of hidden behind the timestamp link.
 */
function attach_comment_counts(array $posts): array
{
    if ($posts === []) {
        return $posts;
    }
    $ids = array_map(static fn (array $p): int => (int) $p['id'], $posts);
    $placeholders = implode(',', array_fill(0, count($ids), '?'));

    $statement = db()->prepare(
        'SELECT post_id, COUNT(1) AS n FROM post_comments WHERE post_id IN (' . $placeholders . ') GROUP BY post_id'
    );
    $statement->execute($ids);
    $counts = array_column($statement->fetchAll(), 'n', 'post_id');

    foreach ($posts as &$post) {
        $post['commentCount'] = (int) ($counts[$post['id']] ?? 0);
    }
    return $posts;
}
