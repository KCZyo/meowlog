<?php
/**
 * api/src/handlers/admin.php - the moderator's panel data.
 *
 * Every handler here starts with require_admin(), which re-reads the role from the
 * database on each request. The deliberately narrow powers, mirroring the design
 * document:
 *   - see every post, including hidden ones (with their status);
 *   - hide or restore a post (a status change only - the content column is never
 *     touched here, so even the admin cannot rewrite what somebody wrote);
 *   - delete any post outright.
 *
 * What an admin may NOT do: change post content, sign in as somebody else, change
 * passwords, or promote anybody. There is no endpoint for it, so it cannot happen.
 */

declare(strict_types=1);

/** Hard cap on the moderation list - the demo set is small, but stay bounded. */
const ADMIN_POSTS_LIMIT = 200;

/** GET admin/posts: everything, newest first, hidden included, plus the counts. */
function handle_admin_posts(): array
{
    require_admin();

    $statement = db()->prepare(
        'SELECT ' . POST_FIELDS . '
         FROM posts p
         INNER JOIN users u ON u.id = p.user_id
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT :limit'
    );
    $statement->bindValue(':limit', ADMIN_POSTS_LIMIT, PDO::PARAM_INT);
    $statement->execute();

    $counts = db()->query(
        "SELECT COUNT(1) AS total,
                COALESCE(SUM(status = 'hidden'), 0) AS hidden
         FROM posts"
    )->fetch();

    return [
        'posts' => post_rows($statement->fetchAll()),
        'counts' => ['total' => (int) $counts['total'], 'hidden' => (int) $counts['hidden']],
    ];
}

/**
 * PUT admin/posts/{id}/status: hide ('hidden') or restore ('visible') a post.
 * The WHERE clause touches the status column only - content is untouchable.
 */
function handle_admin_post_status(int $postId, array $body): array
{
    require_admin();

    $status = body_string($body, 'status');
    if (!in_array($status, ['visible', 'hidden'], true)) {
        throw new ApiException("The status is either 'visible' or 'hidden'.", 400);
    }

    $exists = db()->prepare('SELECT id FROM posts WHERE id = :id LIMIT 1');
    $exists->execute([':id' => $postId]);
    if ($exists->fetch() === false) {
        throw new ApiException('Post not found.', 404);
    }

    // updated_at = updated_at keeps the column exactly where it is: MySQL's
    // ON UPDATE CURRENT_TIMESTAMP would otherwise move it, and the timeline would
    // falsely show "edited" on a post the author never touched. Moderation changes
    // the status, not the writing.
    $statement = db()->prepare('UPDATE posts SET status = :status, updated_at = updated_at WHERE id = :id');
    $statement->execute([':status' => $status, ':id' => $postId]);

    return ['ok' => true, 'id' => $postId, 'status' => $status];
}

/** DELETE admin/posts/{id}: the moderator may remove any post. */
function handle_admin_post_delete(int $postId): array
{
    require_admin();

    $statement = db()->prepare('DELETE FROM posts WHERE id = :id');
    $statement->execute([':id' => $postId]);

    if ($statement->rowCount() === 0) {
        throw new ApiException('Post not found.', 404);
    }

    return ['ok' => true, 'id' => $postId];
}
