<?php
/**
 * api/src/handlers/posts.php - the public timeline and the post CRUD.
 *
 * Ownership rule (the important one): every write repeats "AND user_id = :user_id" in
 * the WHERE clause, so the database - not the React interface - decides who may change
 * a row. A post that does not exist gives 404, a post owned by somebody else gives 403.
 *
 * Every value, including LIMIT, travels through a bound parameter.
 */

declare(strict_types=1);

/** Posts per page on the public timeline (page 1, then cursor pages). */
const TIMELINE_PAGE = 5;

/** Hard cap on one search answer, so LIKE results stay bounded. */
const SEARCH_LIMIT = 50;

/** Longest search phrase accepted (code points). */
const MAX_SEARCH_LENGTH = 60;

/** Newest N posts on a profile page. */
const USER_POST_LIMIT = 100;

/**
 * The columns a post answer contains. The author's username is included so the client
 * can link to the profile and recognise its own posts; the email column is never
 * selected, so it cannot leak.
 */
const POST_FIELDS = 'p.id, p.content, p.status, p.created_at, p.updated_at, u.username';

/** Turns database rows into the JSON shape the frontend consumes. */
function post_rows(array $rows): array
{
    return array_map(
        static fn (array $row): array => [
            'id' => (int) $row['id'],
            'content' => $row['content'],
            'createdAt' => $row['created_at'],
            'updatedAt' => $row['updated_at'],
            'username' => $row['username'],
            'status' => $row['status'],
        ],
        $rows
    );
}

/**
 * Extracts hashtags from post text.
 *
 * A tag is '#' followed by at least one letter (Unicode-aware, so #貓咪 counts)
 * and then letters/digits/underscores; it is stored lower-cased without the '#',
 * so #Cats and #CATS are one tag. Length is capped at 64 (the column) and a
 * post can carry at most 10 tags - a wall of hashtags is spam, not topicalising.
 */
function extract_hashtags(string $content): array
{
    // (?<![letter/digit]) keeps C#, F# and 10# out: a tag must start after
    // whitespace, punctuation or the very start of the post.
    if (preg_match_all('/(?<![\\p{L}\\p{N}])#([\\p{L}][\\p{L}\\p{N}_]{0,63})/u', $content, $found) === false) {
        return [];
    }
    $tags = [];
    foreach (array_unique(array_map('mb_strtolower', $found[1], array_fill(0, count($found[1]), 'UTF-8'))) as $tag) {
        $tags[] = $tag;
        if (count($tags) === 10) {
            break;
        }
    }
    return $tags;
}

/**
 * Rebuilds the post_tags rows for one post (derived data: content is the truth).
 * Called inside the same request as every create/update - delete-then-insert is
 * simpler and cheaper than diffing, and tags never outlive their post because of
 * ON DELETE CASCADE.
 */
function sync_post_tags(int $postId, string $content): void
{
    db()->prepare('DELETE FROM post_tags WHERE post_id = :post_id')->execute([':post_id' => $postId]);
    $insert = db()->prepare('INSERT IGNORE INTO post_tags (post_id, tag) VALUES (:post_id, :tag)');
    foreach (extract_hashtags($content) as $tag) {
        $insert->execute([':post_id' => $postId, ':tag' => $tag]);
    }
}

/**
 * Adds a 'tags' array to each post answer by reading the rows back (a post may
 * have been edited since the tags were synced, and the timeline needs one query
 * rather than one per card).
 */
function attach_tags(array $posts): array
{
    if ($posts === []) {
        return $posts;
    }
    $ids = array_column($posts, 'id');
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $statement = db()->prepare(
        "SELECT post_id, tag FROM post_tags WHERE post_id IN ({$placeholders}) ORDER BY tag"
    );
    $statement->execute($ids);
    $byPost = [];
    foreach ($statement->fetchAll() as $row) {
        $byPost[(int) $row['post_id']][] = $row['tag'];
    }
    foreach ($posts as &$post) {
        $post['tags'] = $byPost[$post['id']] ?? [];
    }
    return $posts;
}

/**
 * GET posts: the public timeline, newest first, one page at a time.
 *
 * Pagination uses a cursor (the created_at + id of the oldest post already shown)
 * instead of OFFSET: with a feed that grows at the top, OFFSET pages shift
 * underneath the reader and can show the same post twice. The pair
 * (created_at, id) is exactly what ORDER BY sorts on, so the cursor and the
 * index idx_posts_timeline agree.
 *
 * A q parameter switches to search over the same visible-only rule.
 */
function handle_posts_list(array $query = []): array
{
    $search = trim((string) ($query['q'] ?? ''));
    if ($search !== '') {
        if (mb_strlen($search, 'UTF-8') > MAX_SEARCH_LENGTH) {
            throw new ApiException('A search is at most 60 characters.', 400);
        }
        return search_posts($search);
    }

    [$cursorAt, $cursorId] = read_timeline_cursor($query);

    // scope=following is the personal timeline: the same visible-only rule and the
    // same cursor, narrowed to accounts the reader follows. Signed-in only (the
    // router guard); an author following nobody sees an honest empty page, and an
    // author's own posts appear only if they follow themself - which is impossible,
    // matching how X/Mastodon keep "For you" out of "Following".
    $scope = strtolower(trim((string) ($query['scope'] ?? '')));
    if ($scope === 'following') {
        $viewer = require_login();
        $where = 'WHERE p.status = \'visible\' AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = :viewer AND f.followee_id = p.user_id)';
    } else {
        $where = 'WHERE p.status = \'visible\'';
    }
    if ($cursorAt !== null) {
        // :cursor_at and :cursor_at_same are the same value in two placeholders:
        // with emulated prepares switched off, MariaDB refuses a named parameter
        // that appears twice in one statement.
        $where .= ' AND (p.created_at < :cursor_at OR (p.created_at = :cursor_at_same AND p.id < :cursor_id))';
    }

    // One extra row is fetched only to learn whether an older page exists.
    $statement = db()->prepare(
        'SELECT ' . POST_FIELDS . '
         FROM posts p
         INNER JOIN users u ON u.id = p.user_id
         ' . $where . '
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT :limit'
    );
    if ($cursorAt !== null) {
        $statement->bindValue(':cursor_at', $cursorAt);
        $statement->bindValue(':cursor_at_same', $cursorAt);
        $statement->bindValue(':cursor_id', $cursorId, PDO::PARAM_INT);
    }
    if ($scope === 'following') {
        $statement->bindValue(':viewer', $viewer, PDO::PARAM_INT);
    }
    $statement->bindValue(':limit', TIMELINE_PAGE + 1, PDO::PARAM_INT);
    $statement->execute();

    $rows = $statement->fetchAll();
    $hasOlder = count($rows) > TIMELINE_PAGE;

    $out = [
        'posts' => attach_tags(attach_comment_counts(attach_like_counts(post_rows(array_slice($rows, 0, TIMELINE_PAGE))))),
        'hasOlder' => $hasOlder,
    ];
    if ($scope === 'following') {
        $out['scope'] = 'following';
    }
    return $out;
}

/**
 * GET posts?q=...: case-insensitive LIKE search over visible posts.
 *
 * The LIKE wildcards inside the user's own phrase are escaped, so searching for
 * "100%" really looks for "100%". At this scale a LIKE scan is fine; an index
 * (FULLTEXT) is noted in the README as the upgrade path.
 */
function search_posts(string $search): array
{
    $like = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $search) . '%';

    $statement = db()->prepare(
        'SELECT ' . POST_FIELDS . '
         FROM posts p
         INNER JOIN users u ON u.id = p.user_id
         WHERE p.status = \'visible\' AND p.content LIKE :like
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT :limit'
    );
    $statement->bindValue(':like', $like);
    $statement->bindValue(':limit', SEARCH_LIMIT, PDO::PARAM_INT);
    $statement->execute();

    return [
        'posts' => attach_tags(attach_comment_counts(attach_like_counts(post_rows($statement->fetchAll())))),
        'query' => $search,
    ];
}

/**
 * Reads the page cursor (before = created_at, before_id = id). Both parts or
 * neither - a half cursor is a bug or a probe, never a real request.
 */
function read_timeline_cursor(array $query): array
{
    $before = (string) ($query['before'] ?? '');
    $beforeId = (string) ($query['before_id'] ?? '');

    if ($before === '' && $beforeId === '') {
        return [null, null];
    }
    if (preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $before) !== 1 || !ctype_digit($beforeId)) {
        throw new ApiException('The pagination cursor is not valid.', 400);
    }

    return [$before, (int) $beforeId];
}

/**
 * GET posts/{id}: one post - this is what the /p/:id deep link loads.
 *
 * A hidden post is answerable only to the moderator who hid it or to its own
 * author (so the author is never told the post vanished). Everybody else -
 * signed in or not - gets the same 404 they would get for a post that never
 * existed, so the response cannot be used to probe which posts were moderated.
 */
function handle_post_get(int $postId): array
{
    $statement = db()->prepare(
        'SELECT ' . POST_FIELDS . ', p.user_id
         FROM posts p
         INNER JOIN users u ON u.id = p.user_id
         WHERE p.id = :id'
    );
    $statement->execute([':id' => $postId]);
    $row = $statement->fetch();

    if ($row === false) {
        throw new ApiException('Post not found.', 404);
    }

    $isAuthor = current_user_id() === (int) $row['user_id'];
    if ($row['status'] === 'hidden' && !($isAuthor || current_user_role() === 'admin')) {
        throw new ApiException('Post not found.', 404);
    }

    return ['post' => attach_tags(attach_comment_counts(attach_like_counts(post_rows([$row]))))[0]];
}

/** POST posts: store a new post for the signed-in user and return it. */
function handle_posts_create(array $body): array
{
    $userId = require_login();
    $content = trim(body_string($body, 'content'));

    $problem = validate_post_content($content);
    if ($problem !== null) {
        throw new ApiException($problem, 400);
    }

    $statement = db()->prepare('INSERT INTO posts (user_id, content) VALUES (:user_id, :content)');
    $statement->execute([':user_id' => $userId, ':content' => $content]);
    // Read the new id BEFORE syncing: lastInsertId() follows the most recent
    // INSERT on the connection, and sync_post_tags() inserts tag rows too.
    // Grabbing the id afterwards was a real bug - the tags' auto-increment id
    // was mistaken for the post id, and the answer came back for the wrong post.
    $newPostId = (int) db()->lastInsertId();
    sync_post_tags($newPostId, $content);
    // @mentions are derived from the same text as tags; the sync also queues the
    // bell notifications for freshly resolved pairs (social.php).
    sync_post_mentions($newPostId, $content, $userId);

    // Reading the row back keeps the answer identical to a timeline entry.
    return handle_post_get($newPostId);
}

/** PUT posts/{id}: replace the content of the signed-in user's own post. */
function handle_post_update(int $postId, array $body): array
{
    $userId = require_login();
    $content = trim(body_string($body, 'content'));

    $problem = validate_post_content($content);
    if ($problem !== null) {
        throw new ApiException($problem, 400);
    }

    // Look first, because 404 ("no such post") and 403 ("not yours") must be told apart.
    $ownerId = find_post_owner($postId);

    // created_at is untouched, so the post keeps its place in the timeline.
    $statement = db()->prepare('UPDATE posts SET content = :content WHERE id = :id AND user_id = :user_id');
    $statement->execute([':content' => $content, ':id' => $postId, ':user_id' => $ownerId]);
    sync_post_tags($postId, $content);
    // Idempotent: re-mentioning the same person in an edit does not ping them twice
    // (the ignore-insert in sync_post_mentions only notifies on a real insert).
    sync_post_mentions($postId, $content, $ownerId);

    return handle_post_get($postId);
}

/** DELETE posts/{id}: remove the signed-in user's own post. */
function handle_post_delete(int $postId): array
{
    $userId = require_login();
    $ownerId = find_post_owner($postId);

    $statement = db()->prepare('DELETE FROM posts WHERE id = :id AND user_id = :user_id');
    $statement->execute([':id' => $postId, ':user_id' => $ownerId]);

    return ['ok' => true, 'id' => $postId];
}

/**
 * GET tags/{tag}: the same timeline query, filtered to posts carrying the tag.
 *
 * Only visible posts answer, the keyset cursor is shared with the main timeline,
 * and the tag is matched exactly (already normalised). An unknown tag is not an
 * error - it answers with an empty page, the same shape as an empty timeline, so
 * the frontend shows one honest empty state instead of two similar failures.
 */
function handle_tag_timeline(string $tag, array $query = []): array
{
    $tag = mb_strtolower(trim($tag), 'UTF-8');
    if (preg_match('/^[\p{L}][\p{L}\p{N}_]{0,63}$/u', $tag) !== 1) {
        throw new ApiException('That is not a valid tag.', 400);
    }

    [$cursorAt, $cursorId] = read_timeline_cursor($query);

    $where = "WHERE pt.tag = :tag AND p.status = 'visible'";
    if ($cursorAt !== null) {
        $where .= ' AND (p.created_at < :cursor_at OR (p.created_at = :cursor_at_same AND p.id < :cursor_id))';
    }

    $statement = db()->prepare(
        'SELECT ' . POST_FIELDS . '
         FROM post_tags pt
         INNER JOIN posts p ON p.id = pt.post_id
         INNER JOIN users u ON u.id = p.user_id
         ' . $where . '
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT :limit'
    );
    $statement->bindValue(':tag', $tag);
    if ($cursorAt !== null) {
        $statement->bindValue(':cursor_at', $cursorAt);
        $statement->bindValue(':cursor_at_same', $cursorAt);
        $statement->bindValue(':cursor_id', $cursorId, PDO::PARAM_INT);
    }
    $statement->bindValue(':limit', TIMELINE_PAGE + 1, PDO::PARAM_INT);
    $statement->execute();

    $rows = $statement->fetchAll();
    $hasOlder = count($rows) > TIMELINE_PAGE;

    return [
        'posts' => attach_tags(attach_comment_counts(attach_like_counts(post_rows(array_slice($rows, 0, TIMELINE_PAGE))))),
        'hasOlder' => $hasOlder,
        'tag' => $tag,
    ];
}

/**
 * Checks that a post exists and belongs to the signed-in user.
 * Returns the signed-in id (ready to bind), throws 404 or 403 on the way out.
 */
function find_post_owner(int $postId): int
{
    $userId = require_login();

    $statement = db()->prepare('SELECT user_id FROM posts WHERE id = :id LIMIT 1');
    $statement->execute([':id' => $postId]);
    $post = $statement->fetch();

    if ($post === false) {
        throw new ApiException('Post not found.', 404);
    }
    if ((int) $post['user_id'] !== $userId) {
        throw new ApiException('You can only change or delete your own posts.', 403);
    }

    return $userId;
}
