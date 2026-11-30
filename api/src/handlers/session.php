<?php
/**
 * api/src/handlers/session.php - "who am I?" and sign-out.
 *
 * GET  session  -> {user: {id, username, role} | null, csrfToken}
 * POST logout   -> destroys the session on the server
 */

declare(strict_types=1);

/**
 * Tells the frontend whether a visitor is signed in and hands over the CSRF token.
 * The user record is re-read from the database: if the account was removed, the stale
 * session quietly turns into "not signed in" instead of an error.
 */
function handle_session(): array
{
    // The assist flag lets the UI hide the MeowAssist controls entirely on a
    // deployment with no model configured, instead of offering a button that fails.
    $assistAvailable = (app_config()['assist_url'] ?? '') !== '';

    $userId = current_user_id();
    if ($userId === null) {
        return ['user' => null, 'csrfToken' => csrf_token(), 'assistAvailable' => $assistAvailable];
    }

    $statement = db()->prepare('SELECT id, username, role, two_factor FROM users WHERE id = :id LIMIT 1');
    $statement->execute([':id' => $userId]);
    $user = $statement->fetch();

    if ($user === false) {
        return ['user' => null, 'csrfToken' => csrf_token(), 'assistAvailable' => $assistAvailable];
    }

    return [
        'user' => [
            'id' => (int) $user['id'],
            'username' => $user['username'],
            'role' => (string) $user['role'],
            'twoFactor' => (int) ($user['two_factor'] ?? 0) === 1,
        ],
        'csrfToken' => csrf_token(),
        'assistAvailable' => $assistAvailable,
        // One indexed COUNT behind the login check: the nav bell never has to
        // poll a second endpoint just to know whether to light up.
        'unreadNotifications' => unread_notification_count($userId),
    ];
}

/**
 * Signs the visitor out. The response is intentionally short: the next request starts
 * a new session and GET session will hand out a new CSRF token.
 */
function handle_logout(): array
{
    require_login();
    end_user_session();
    return ['user' => null];
}
