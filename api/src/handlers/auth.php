<?php
/**
 * api/src/handlers/auth.php - register, login, password change.
 *
 * Rules that matter here:
 *  - passwords are stored with password_hash() (bcrypt) and compared with
 *    password_verify(); nothing else is ever stored or logged.
 *  - after signing in the session id is replaced (start_user_session).
 *  - a failed login always answers with the same sentence, so the API never tells
 *    the caller whether the email address exists.
 */

declare(strict_types=1);

/**
 * bcrypt hash of a random string that nobody can type as a password. A login attempt
 * for an unknown email address is still run through password_verify against this hash,
 * which keeps both failure paths the same length of work.
 */
const DUMMY_PASSWORD_HASH = '$2y$10$D.viOpXGHqWaSi15U6JI9uc5jiKAQNI6vey2nZV296HfzTlvOpQZC';

// --- login throttling -----------------------------------------------------------------
// A failed sign-in is recorded per e-mail address (lower-cased, the same form the
// login query uses). Within the window an address may fail a few times before the
// endpoint answers 429 without checking anything - slow bcrypt stays affordable and
// a password-grinding script stops working. Successful sign-ins clear the window.
// The attempt rows age out on their own; nothing else ever reads this table.

const LOGIN_WINDOW_SECONDS = 900; // fifteen minutes
const LOGIN_MAX_FAILURES = 5;    // allowed failures per address per window

/** How many failures this address logged inside the window (older rows pruned). */
function recent_login_failures(string $email): int
{
    db()->prepare('DELETE FROM login_attempts WHERE attempted_at < :cutoff')
        ->execute([':cutoff' => time() - LOGIN_WINDOW_SECONDS]);

    $statement = db()->prepare(
        'SELECT COUNT(1) AS failures
         FROM login_attempts
         WHERE email = :email AND attempted_at >= :since'
    );
    $statement->execute([':email' => $email, ':since' => time() - LOGIN_WINDOW_SECONDS]);
    return (int) ($statement->fetch()['failures'] ?? 0);
}

/** Called before the login handler: 429 while the window is full of failures. */
function login_attempt_guard(string $email): void
{
    if ($email === '') {
        return; // nothing to key on; the handler will reject the empty form anyway
    }
    $failures = recent_login_failures($email);
    if ($failures >= LOGIN_MAX_FAILURES) {
        throw new ApiException('Too many sign-in attempts for this address. Please wait about 15 minutes and try again.', 429);
    }
}

function record_login_failure(string $email): void
{
    db()->prepare('INSERT INTO login_attempts (email, attempted_at) VALUES (:email, :when)')
        ->execute([':email' => $email, ':when' => time()]);
}

function clear_login_failures(string $email): void
{
    db()->prepare('DELETE FROM login_attempts WHERE email = :email')
        ->execute([':email' => $email]);
}

/** POST register: creates the account and signs the newcomer in immediately. */
function handle_register(array $body): array
{
    $username = body_string($body, 'username');
    $email = strtolower(trim(body_string($body, 'email')));
    $password = body_string($body, 'password');

    // The ?? chain keeps the first problem found.
    $problem = validate_username($username) ?? validate_email($email) ?? validate_password($password);
    if ($problem !== null) {
        throw new ApiException($problem, 400);
    }

    // The UNIQUE keys are the real guard, but looking first allows a friendly message.
    $statement = db()->prepare('SELECT username, email FROM users WHERE username = :username OR email = :email LIMIT 1');
    $statement->execute([':username' => $username, ':email' => $email]);
    $taken = $statement->fetch();
    if ($taken !== false) {
        throw new ApiException(
            $taken['username'] === $username ? 'That username is already taken.' : 'That email address is already registered.',
            400
        );
    }

    // The SELECT above is only for the friendly message: the UNIQUE keys are the real
    // guard. If two people register the same username at the same moment, the check
    // can pass for both - the INSERT then hits the UNIQUE key, and error 23000 is
    // turned back into the same friendly 400 instead of leaking through as a 500.
    try {
        $statement = db()->prepare('INSERT INTO users (username, email, password_hash) VALUES (:username, :email, :password_hash)');
        $statement->execute([
            ':username' => $username,
            ':email' => $email,
            ':password_hash' => password_hash($password, PASSWORD_BCRYPT),
        ]);
    } catch (PDOException $race) {
        if ($race->getCode() === '23000') {
            throw new ApiException('That username or email address was just taken. Please try another.', 400);
        }
        throw $race; // anything else stays a genuine server error (logged, generic 500)
    }

    $newId = (int) db()->lastInsertId();
    start_user_session($newId);

    // Registration always creates an ordinary user: the admin role can only ever
    // come from the schema default plus a deliberate SQL insert (see db/seed-demo.sql).
    return [
        'user' => ['id' => $newId, 'username' => $username, 'role' => 'user'],
        'csrfToken' => csrf_token(),
    ];
}

/** POST login: checks the credentials and starts a fresh session for that user. */
function handle_login(array $body): array
{
    $email = strtolower(trim(body_string($body, 'email')));
    $password = body_string($body, 'password');

    if ($email === '' || $password === '') {
        throw new ApiException('Please fill in both your email address and your password.', 400);
    }

    $statement = db()->prepare('SELECT id, username, password_hash, role FROM users WHERE email = :email LIMIT 1');
    $statement->execute([':email' => $email]);
    $user = $statement->fetch();

    $hash = $user !== false ? $user['password_hash'] : DUMMY_PASSWORD_HASH;
    if ($user === false || !password_verify($password, $hash)) {
        // Deliberately vague: it must be impossible to tell "no such account" from
        // "wrong password" by reading the response. The failure is recorded so the
        // same address cannot be ground forever (429 above).
        record_login_failure($email);
        throw new ApiException('Invalid email or password.', 401);
    }

    clear_login_failures($email);
    start_user_session((int) $user['id']);

    return [
        'user' => [
            'id' => (int) $user['id'],
            'username' => $user['username'],
            'role' => (string) $user['role'],
        ],
        'csrfToken' => csrf_token(),
    ];
}

/**
 * POST password: used by the /settings page. The current password has to be correct
 * before the new hash is written, then the session id is replaced again.
 */
function handle_password_change(array $body): array
{
    $userId = require_login();
    $current = body_string($body, 'currentPassword');
    $replacement = body_string($body, 'newPassword');

    $problem = validate_password($replacement);
    if ($problem !== null) {
        throw new ApiException($problem, 400);
    }

    $statement = db()->prepare('SELECT password_hash FROM users WHERE id = :id LIMIT 1');
    $statement->execute([':id' => $userId]);
    $user = $statement->fetch();
    if ($user === false) {
        throw new ApiException('Your session has expired. Please sign in again.', 401);
    }
    if (!password_verify($current, $user['password_hash'])) {
        throw new ApiException('That is not your current password.', 403);
    }

    $statement = db()->prepare('UPDATE users SET password_hash = :password_hash WHERE id = :id');
    $statement->execute([
        ':password_hash' => password_hash($replacement, PASSWORD_BCRYPT),
        ':id' => $userId,
    ]);

    session_regenerate_id(true);

    return ['ok' => true];
}
