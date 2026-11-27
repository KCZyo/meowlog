<?php
/**
 * api/src/handlers/users.php - the public profile page data.
 *
 * A profile only ever exposes the username and that user's posts: no email address,
 * no password hash, no created_at of the account.
 * (post_rows() comes from handlers/posts.php, which the router loads first.)
 */

declare(strict_types=1);

/** GET users/{username}: the profile header plus that user's newest posts. */
function handle_user_get(string $username): array
{
    if (validate_username($username) !== null) {
        throw new ApiException('Usernames are 3-30 characters: letters, numbers or underscore.', 400);
    }

    $userId = current_user_id();
    $statement = db()->prepare('SELECT id, username FROM users WHERE username = :username LIMIT 1');
    $statement->execute([':username' => $username]);
    $user = $statement->fetch();

    if ($user === false) {
        throw new ApiException('No account with that username.', 404);
    }

    // A profile shows hidden posts only to their own author and to the moderator;
    // for everyone else the moderation is invisible rather than advertised.
    $viewerSeesHidden = $userId !== null && ((int) $user['id'] === $userId || current_user_role() === 'admin');
    $statement = db()->prepare(
        'SELECT ' . POST_FIELDS . '
         FROM posts p
         INNER JOIN users u ON u.id = p.user_id
         WHERE p.user_id = :user_id'
        . ($viewerSeesHidden ? '' : ' AND p.status = \'visible\'') . '
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT :limit'
    );
    $statement->bindValue(':user_id', (int) $user['id'], PDO::PARAM_INT);
    $statement->bindValue(':limit', USER_POST_LIMIT, PDO::PARAM_INT);
    $statement->execute();

    // Follow facts ride along with the profile answer (one request per profile
    // visit): the counts are public, and "following" only ever describes the
    // signed-in viewer's own edge - an anonymous profile simply says false.
    $targetId = (int) $user['id'];
    $followers = db()->prepare('SELECT COUNT(1) AS n FROM follows WHERE followee_id = :id');
    $followers->execute([':id' => $targetId]);
    $following = db()->prepare('SELECT COUNT(1) AS n FROM follows WHERE follower_id = :id');
    $following->execute([':id' => $targetId]);

    $viewerFollows = false;
    if ($userId !== null && $userId !== $targetId) {
        $edge = db()->prepare('SELECT 1 FROM follows WHERE follower_id = :viewer AND followee_id = :target LIMIT 1');
        $edge->execute([':viewer' => $userId, ':target' => $targetId]);
        $viewerFollows = $edge->fetch() !== false;
    }

    return [
        'username' => $user['username'],
        'followers' => (int) ($followers->fetch()['n'] ?? 0),
        'following' => (int) ($following->fetch()['n'] ?? 0),
        'followedByViewer' => $viewerFollows,
        'posts' => attach_comment_counts(attach_like_counts(post_rows($statement->fetchAll()))),
    ];
}
