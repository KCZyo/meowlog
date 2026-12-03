<?php
/**
 * api/src/security.php - session bootstrapping, "who is signed in" and CSRF tokens.
 *
 * The session cookie is HttpOnly (JavaScript cannot read it), SameSite=Lax (it is not
 * sent along with cross-site form posts) and Secure on the https host. The CSRF token
 * lives in the session, is handed to the frontend by GET session and has to come back
 * in the X-CSRF-Token header of every POST/PUT/DELETE.
 */

declare(strict_types=1);

/** Starts the session with all hardening flags applied. */
function session_start_secure(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    // Only accept session ids PHP generated itself: an id invented by an attacker
    // (or an id destroyed by a logout) is simply replaced by a fresh one.
    ini_set('session.use_strict_mode', '1');

    $config = app_config();
    session_name('meowlog_session');
    session_set_cookie_params([
        'lifetime' => 0,                              // browser-session cookie
        'path' => '/',
        'domain' => '',
        'secure' => (bool) $config['session_secure_cookies'],
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

/** The signed-in user's id, or null for a visitor. */
function current_user_id(): ?int
{
    return isset($_SESSION['user_id']) ? (int) $_SESSION['user_id'] : null;
}

/** Throws a 401 unless somebody is signed in, otherwise returns their id. */
function require_login(): int
{
    $userId = current_user_id();
    if ($userId === null) {
        throw new ApiException('Please sign in first.', 401);
    }
    return $userId;
}

/**
 * The signed-in user's role, read from the database every time (never from the
 * session): if an account stops being an admin, a session that is still open
 * loses the powers on the very next request.
 */
function current_user_role(): ?string
{
    $userId = current_user_id();
    if ($userId === null) {
        return null;
    }

    $statement = db()->prepare('SELECT role FROM users WHERE id = :id LIMIT 1');
    $statement->execute([':id' => $userId]);
    $user = $statement->fetch();
    return $user === false ? null : (string) $user['role'];
}

/**
 * The guard in front of every admin endpoint. A visitor gets the familiar 401,
 * a signed-in ordinary user gets 403 - with the same sentence either way, so
 * the API never hints at which admin routes exist.
 */
function require_admin(): int
{
    $userId = require_login();
    if (current_user_role() !== 'admin') {
        throw new ApiException('This area is for moderators only.', 403);
    }
    return $userId;
}

/** The CSRF token of this session, created on first use. */
function csrf_token(): string
{
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

/**
 * Rejects a mutating request whose CSRF token is missing or different.
 * hash_equals compares without leaking where the first difference is.
 */
function require_csrf_token(): void
{
    $sent = (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    $known = (string) ($_SESSION['csrf_token'] ?? '');

    if ($known === '' || $sent === '' || !hash_equals($known, $sent)) {
        throw new ApiException('Security token missing or invalid. Please reload the page.', 400);
    }
}

/**
 * Called after a successful register/login: a brand new session id (fixation defence)
 * and a fresh CSRF token for the frontend to use.
 */
function start_user_session(int $userId): void
{
    session_regenerate_id(true);
    // Review 2026-12-03, task 3: a full sign-in also wipes any leftover
    // "waiting for the second factor" mark from an abandoned two-factor attempt
    // in this same browser. The mark carries its own user id so it could never
    // be redeemed for the wrong account, but a fresh session should carry none.
    unset($_SESSION['pending_2fa']);
    $_SESSION['user_id'] = $userId;
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

/** Server-side logout: the session data is destroyed, not just forgotten locally. */
function end_user_session(): void
{
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(
            session_name(),
            '',
            time() - 42000,
            $params['path'],
            $params['domain'],
            $params['secure'],
            $params['httponly']
        );
    }
    session_destroy();
}
