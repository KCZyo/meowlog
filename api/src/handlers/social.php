<?php
/**
 * api/src/handlers/social.php - trending tags, @mentions, notifications, follows.
 *
 * One file for the "social layer" added after the first review, because the four
 * features share the same discipline and the same helper (notify()):
 *  - every read is authorised in SQL, never in the React interface: a notification
 *    row belongs to its RECIPIENT, so GET notifications can only ever answer with
 *    rows where user_id = the signed-in id;
 *  - every edge (follow, mention, like) is duplicate-proof at the database level
 *    via a UNIQUE key + the PDO 23000 path, same trick as likes;
 *  - mention/like/comment/follow notifications never fire at yourself, and a
 *    second like or a re-mention of the same person on the same post does not
 *    stack a second row in their inbox (INSERT ... WHERE NOT EXISTS).
 *
 * Trending counts only visible posts from the last TRENDING_DAYS days: a tag that
 * was popular last year must not sit on the sidebar forever, and hidden posts must
 * not keep advertising a moderated tag.
 */

declare(strict_types=1);

/** Window the trending sidebar counts inside. */
const TRENDING_DAYS = 7;

/** How many trending tags the sidebar can show. */
const TRENDING_LIMIT = 5;

/** Hard cap on @mentions honoured in one post - the same spam stance as hashtags (10). */
const MAX_MENTIONS_PER_POST = 10;

/** Rows the notifications page loads per visit. */
const NOTIFICATIONS_PAGE = 30;

/* ------------------------------------------------------------------ mentions */

/**
 * Finds @usernames in post text.
 *
 * Same shape as extract_hashtags: an @ mention must start after whitespace,
 * punctuation or the very start of the post (so an e-mail address inside a post
 * never counts as a mention), then 3-30 letters/digits/underscore - exactly the
 * username rule. Usernames are matched case-insensitively but stored lower-cased
 * only after they resolve to a real account, so @nobody costs nothing.
 */
function extract_mention_tokens(string $content): array
{
    // Review 2026-12-01 follow-up: the token also needs an end boundary -
    // without it a 31+ character token silently truncated to 30 and could
    // notify the owner of the 30-character prefix instead of nobody.
    if (preg_match_all('/(?<![\\p{L}\\p{N}])@([A-Za-z0-9_]{3,30})(?![A-Za-z0-9_])/u', $content, $found) === false) {
        return [];
    }
    $tokens = [];
    foreach (array_unique(array_map('mb_strtolower', $found[1], array_fill(0, count($found[1]), 'UTF-8'))) as $token) {
        $tokens[] = $token;
        if (count($tokens) === MAX_MENTIONS_PER_POST) {
            break;
        }
    }
    return $tokens;
}

/**
 * Resolves the tokens against the users table and returns the (post, user) pairs
 * that count as mentions - never the author themself (pinging yourself is noise).
 */
function resolve_mentions(string $content, int $authorId): array
{
    $tokens = extract_mention_tokens($content);
    if ($tokens === []) {
        return [];
    }
    $placeholders = implode(',', array_fill(0, count($tokens), '?'));
    $statement = db()->prepare('SELECT id, username FROM users WHERE username IN (' . $placeholders . ')');
    $statement->execute($tokens);
    $pairs = [];
    foreach ($statement->fetchAll() as $row) {
        if ((int) $row['id'] !== $authorId) {
            $pairs[] = ['user_id' => (int) $row['id'], 'actor_id' => $authorId];
        }
    }
    return $pairs;
}

/**
 * Registers @mentions for one post, then notifies only the FRESH pairs.
 *
 * NOT delete-then-reinsert (the tags pattern): a post edited twice would then
 * look like every mention was new and ping the same person again. Instead the
 * rows are diffed - ignore-insert adds newcomers (rowCount() === 1 marks the
 * one real insert, race-proof) and a separate statement drops mentions the
 * edit removed. A notification goes out exactly once per (poster, mentioned,
 * post) no matter how many times the text is tweaked.
 *
 * (Comment mentions do NOT land in this table - they are one-shot bell rows;
 * post_mentions only ever mirrors the post body itself.)
 */
function sync_post_mentions(int $postId, string $content, int $authorId): void
{
    $pairs = resolve_mentions($content, $authorId);

    $insert = db()->prepare('INSERT IGNORE INTO post_mentions (post_id, user_id) VALUES (:post_id, :user_id)');
    foreach ($pairs as $mention) {
        $insert->execute([':post_id' => $postId, ':user_id' => $mention['user_id']]);
        if ($insert->rowCount() === 1) {
            notify($mention['user_id'], $authorId, 'mention', $postId);
        }
    }

    // Drop mentions the new text no longer contains (derived-data hygiene, same
    // reasoning as tags: the content is the truth).
    if ($pairs === []) {
        db()->prepare('DELETE FROM post_mentions WHERE post_id = :post_id')->execute([':post_id' => $postId]);
    } else {
        $ids = array_map(static fn (array $m): int => $m['user_id'], $pairs);
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        db()->prepare('DELETE FROM post_mentions WHERE post_id = ? AND user_id NOT IN (' . $placeholders . ')')
            ->execute(array_merge([$postId], $ids));
    }
}

/* ----------------------------------------------------------- notifications */

/**
 * Queues one bell row. Returns silently for the pointless cases (no recipient,
 * or the actor is the recipient). The NOT EXISTS guard lives in the statement,
 * so the duplicate rule cannot be bypassed by a caller who forgets to check.
 */
function notify(int $recipientId, ?int $actorId, string $kind, ?int $postId = null): void
{
    if ($recipientId <= 0 || $actorId === $recipientId) {
        return;
    }
    $statement = db()->prepare(
        'INSERT INTO notifications (user_id, actor_id, kind, post_id)
         SELECT :user_id, :actor_id, :kind, :post_id
         WHERE NOT EXISTS (
             SELECT 1 FROM notifications
             WHERE user_id = :n_user_id AND actor_id = :n_actor_id
               AND kind = :n_kind AND post_id <=> :n_post_id
         )'
    );
    $statement->execute([
        ':user_id' => $recipientId,
        ':actor_id' => $actorId,
        ':kind' => $kind,
        ':post_id' => $postId,
        ':n_user_id' => $recipientId,
        ':n_actor_id' => $actorId,
        ':n_kind' => $kind,
        ':n_post_id' => $postId,
    ]);
}

/**
 * GET notifications: the signed-in user's inbox, newest first. Delivery marks the
 * rows read (open once = quiet bell) - deliberately simple: no per-row "mark as
 * read" button to invent, and the count in the nav is honest because it counts
 * the same unread flag.
 *
 * The ownership rule is the whole handler: the SELECT carries user_id = session.
 * A stranger cannot even see that a row exists.
 */
function handle_notifications_list(): array
{
    $userId = require_login();

    $statement = db()->prepare(
        'SELECT n.id, n.actor_id, n.kind, n.post_id, n.created_at, u.username AS actor
         FROM notifications n
         LEFT JOIN users u ON u.id = n.actor_id
         WHERE n.user_id = :user_id AND n.is_read = 0
         ORDER BY n.id DESC
         LIMIT :limit'
    );
    $statement->bindValue(':user_id', $userId, PDO::PARAM_INT);
    $statement->bindValue(':limit', NOTIFICATIONS_PAGE, PDO::PARAM_INT);
    $statement->execute();
    $rows = $statement->fetchAll();

    if ($rows !== []) {
        $ids = array_map(static fn (array $row): int => (int) $row['id'], $rows);
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        db()->prepare('UPDATE notifications SET is_read = 1 WHERE id IN (' . $placeholders . ')')
            ->execute($ids);
    }

    return ['notifications' => array_map(
        static fn (array $row): array => [
            'id' => (int) $row['id'],
            'kind' => $row['kind'],
            'actor' => $row['actor'],
            'postId' => $row['post_id'] === null ? null : (int) $row['post_id'],
            'createdAt' => $row['created_at'],
        ],
        $rows
    )];
}

/** Unread count for the nav bell, piggy-backed on GET session (cheap: one indexed count). */
function unread_notification_count(int $userId): int
{
    $statement = db()->prepare('SELECT COUNT(1) AS n FROM notifications WHERE user_id = :user_id AND is_read = 0');
    $statement->execute([':user_id' => $userId]);
    return (int) ($statement->fetch()['n'] ?? 0);
}

/* ---------------------------------------------------------------- follows */

/** Resolves a username to its id, or 404 - shared by the follow/unfollow routes. */
function find_user_id_by_name(string $username): int
{
    if (validate_username($username) !== null) {
        throw new ApiException('Usernames are 3-30 characters: letters, numbers or underscore.', 400);
    }
    $statement = db()->prepare('SELECT id FROM users WHERE username = :username LIMIT 1');
    $statement->execute([':username' => $username]);
    $row = $statement->fetch();
    if ($row === false) {
        throw new ApiException('No account with that username.', 404);
    }
    return (int) $row['id'];
}

/** POST users/{username}/follow - the UNIQUE key makes a second follow harmless. */
function handle_follow_add(string $username): array
{
    $userId = require_login();
    $targetId = find_user_id_by_name($username);

    if ($targetId === $userId) {
        throw new ApiException('You cannot follow yourself.', 400);
    }

    try {
        db()->prepare('INSERT INTO follows (follower_id, followee_id) VALUES (:follower_id, :followee_id)')
            ->execute([':follower_id' => $userId, ':followee_id' => $targetId]);
    } catch (PDOException $race) {
        if ($race->getCode() !== '23000') {
            throw $race; // a genuine error must not be swallowed
        }
    }
    notify($targetId, $userId, 'follow', null);

    return ['ok' => true, 'following' => true];
}

/** DELETE users/{username}/follow - idempotent like unlike: ok:true either way. */
function handle_follow_remove(string $username): array
{
    $userId = require_login();
    $targetId = find_user_id_by_name($username);

    db()->prepare('DELETE FROM follows WHERE follower_id = :follower_id AND followee_id = :followee_id')
        ->execute([':follower_id' => $userId, ':followee_id' => $targetId]);

    return ['ok' => true, 'following' => false];
}

/**
 * GET users/{username}/followers and .../following: the public graph lists.
 * Public by design - a microblog's follower list is not a secret; only the
 * NOTIFICATIONS inbox is private. Returns usernames (+ counts) so the profile
 * can link each row.
 */
function handle_follow_graph(string $username, string $direction): array
{
    $profileId = find_user_id_by_name($username);

    // followers = who follows this account; following = who this account follows.
    $column = $direction === 'followers' ? 'follower_id' : 'followee_id';
    $statement = db()->prepare(
        'SELECT u.username FROM follows f
         INNER JOIN users u ON u.id = f.' . $column . '
         WHERE f.' . ($direction === 'followers' ? 'followee_id' : 'follower_id') . ' = :profile_id
         ORDER BY u.username
         LIMIT 200'
    );
    $statement->bindValue(':profile_id', $profileId, PDO::PARAM_INT);
    $statement->execute();
    $names = array_column($statement->fetchAll(), 'username');

    return ['username' => $username, $direction => $names];
}

/* --------------------------------------------------------------- trending */

/**
 * GET trending: the TRENDING_LIMIT most-used tags on visible posts from the last
 * TRENDING_DAYS days. One GROUP BY over the existing post_tags table - no new
 * machinery. Counted by DISTINCT post (a post edited twice still tags once;
 * ON DELETE CASCADE already removed rows for deleted posts).
 */
function handle_trending(): array
{
    $statement = db()->prepare(
        "SELECT pt.tag, COUNT(DISTINCT pt.post_id) AS uses
         FROM post_tags pt
         INNER JOIN posts p ON p.id = pt.post_id
         WHERE p.status = 'visible'
           AND p.created_at >= DATE_SUB(NOW(), INTERVAL " . TRENDING_DAYS . " DAY)
         GROUP BY pt.tag
         ORDER BY uses DESC, pt.tag ASC
         LIMIT " . TRENDING_LIMIT
    );
    $statement->execute();

    return ['tags' => array_map(
        static fn (array $row): array => ['tag' => $row['tag'], 'uses' => (int) $row['uses']],
        $statement->fetchAll()
    )];
}
