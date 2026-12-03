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

/**
 * POST register: creates the account as PENDING and e-mails a 6-digit code. The
 * newcomer is deliberately not signed in - an address that nobody proved they own
 * must not be able to post before the mailbox check (handle_email_verify flips
 * email_verified to 1; login refuses everything else).
 */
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
    //
    // Review 2026-12-03, task 3: fail closed BEFORE creating anything, exactly like
    // email/resend, the two-factor login step and password/forgot already do.
    // Registration always ends with the newcomer redeeming the e-mailed signup code,
    // so a server without SMTP must say so up front: the old code created the
    // account, sent no code, still promised one, and left the newcomer locked out
    // of /verify-email (503) and out of sign-in (403) with no way back in.
    if (!mail_configured()) {
        throw new ApiException('Registration needs verification e-mail, which is not switched on on this server.', 503);
    }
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

    // Registration always creates an ordinary user: the admin role can only ever
    // come from the schema default plus a deliberate SQL insert (see db/seed-demo.sql).
    // email_verified stays 0 (the column default) until the code is redeemed.
    $newId = (int) db()->lastInsertId();

    // mail_configured() is guaranteed true here (the 503 above runs first), so the
    // send is unconditional; only its success still needs checking.
    $sent = create_and_send_verify_code($newId, $email, 'signup');
    if (!$sent) {
        // Be honest, and leave nothing behind: no account without the mail that
        // can activate it.
        db()->prepare('DELETE FROM users WHERE id = :id')->execute([':id' => $newId]);
        throw new ApiException('The confirmation e-mail could not be sent right now. Please try again later.', 502);
    }

    return [
        'pending' => true,
        'email' => $email,
        'message' => 'Almost done: a 6-digit confirmation code is on its way to ' . $email . '. Enter it to open the account.',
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

    $statement = db()->prepare('SELECT id, username, password_hash, role, email_verified, two_factor FROM users WHERE email = :email LIMIT 1');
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

    // (The SELECT above also reads email_verified - see the query change.)
    if ((int) ($user['email_verified'] ?? 1) !== 1) {
        // Right password, unproven mailbox: not signed in, but told what to do next.
        throw new ApiException('Confirm your email address first: enter the 6-digit code that was e-mailed to you.', 403);
    }

    clear_login_failures($email);

    // Two-factor accounts (migrate-v10): the password is only the first door. A fresh
    // 6-digit code goes to the account's own mailbox - same hashed-code machinery as
    // signup/change codes, stored with purpose 'login' - and the session opens only
    // after handle_two_factor_verify redeems it. A stolen password therefore buys an
    // attacker nothing they can use without also reading the mailbox.
    if ((int) ($user['two_factor'] ?? 0) === 1) {
        if (!mail_configured()) {
            // Fail closed and honestly: without e-mail the second factor cannot be
            // delivered, so a two-factor account must not silently fall back to
            // password-only.
            throw new ApiException('Two-factor sign-in needs the verification e-mail, which is not switched on on this server. Please ask a moderator.', 503);
        }
        if (recent_verify_sends((int) $user['id'], 'login') >= VERIFY_MAX_SENDS) {
            throw new ApiException('Too many sign-in codes requested for this account. Please wait about 15 minutes.', 429);
        }
        if (!create_and_send_verify_code((int) $user['id'], $email, 'login')) {
            throw new ApiException('The sign-in code e-mail could not be sent right now. Please try again later.', 502);
        }
        // Bind the code to THIS browser: the password check just passed here, so
        // mark this very session as waiting for the second factor of this user.
        // two-factor/verify only redeems a code for a session carrying the mark,
        // which stops someone who can read the mailbox but never passed the
        // password step (a forwarded e-mail, a code glimpsed on a screen) from
        // racing the real user and signing in with it themselves.
        $_SESSION['pending_2fa'] = ['user_id' => (int) $user['id'], 'expires' => time() + VERIFY_CODE_LIFETIME];
        return [
            'twoFactorRequired' => true,
            'email' => $email,
            'message' => 'This account uses two-factor sign-in: a 6-digit code is on its way to ' . $email . '. Enter it below to finish signing in (it stays valid for 15 minutes).',
        ];
    }

    start_user_session((int) $user['id']);

    return [
        'user' => [
            'id' => (int) $user['id'],
            'username' => $user['username'],
            'role' => (string) $user['role'],
            'twoFactor' => (int) ($user['two_factor'] ?? 0) === 1,
        ],
        'csrfToken' => csrf_token(),
    ];
}

// --- e-mail confirmation codes (signup + password change) -----------------------------
// An account is not usable until the visitor proves they read the mailbox: register
// sends a 6-digit code, and a password change on /settings needs one too. Design
// decisions, in the same spirit as the reset flow:
//  - the database stores ONLY sha256(code) - the code itself exists just inside
//    the e-mail, exactly like a reset token;
//  - one active code per (user, purpose): a resend replaces the older code;
//  - wrong guesses are counted per user per window (6 digits = 10^6 = one
//    million combinations, nothing without a throttle), then 429;
//  - codes expire after 15 minutes; a used code row is deleted immediately.

const VERIFY_CODE_LIFETIME = 900;   // fifteen minutes
const VERIFY_MAX_WRONG = 5;         // wrong codes per user per window
const VERIFY_MAX_SENDS = 3;         // e-mails per user per window (first send + two resends)

/**
 * Codes this account has been SENT inside the window (older rows pruned).
 * Counts verify_sends, not email_verifications: that table keeps ONE live row
 * per (user_id, purpose) by design, so it can never show more than one send.
 * Every entry point that mails a code (signup, resend, sign-in second factor,
 * password change) funnels through create_and_send_verify_code, which writes
 * the row here - so the limit closes all of them at once. Each purpose has its
 * own budget (VERIFY_MAX_SENDS per kind of code inside the window), which is
 * what the limits are for: stop one kind of code being spammed at one mailbox,
 * without letting unrelated codes starve a legitimate user.
 */
function recent_verify_sends(int $userId, string $purpose): int
{
    db()->prepare('DELETE FROM verify_sends WHERE sent_at < :cutoff')
        ->execute([':cutoff' => time() - VERIFY_CODE_LIFETIME]);

    $statement = db()->prepare(
        'SELECT COUNT(1) AS n FROM verify_sends
         WHERE user_id = :id AND purpose = :purpose AND sent_at >= :since'
    );
    $statement->execute([':id' => $userId, ':purpose' => $purpose, ':since' => time() - VERIFY_CODE_LIFETIME]);
    return (int) ($statement->fetch()['n'] ?? 0);
}

/** Wrong-code guesses this user has tried inside the window (older rows pruned). */
function recent_verify_failures(int $userId): int
{
    db()->prepare('DELETE FROM verify_attempts WHERE attempted_at < :cutoff')
        ->execute([':cutoff' => time() - VERIFY_CODE_LIFETIME]);

    $statement = db()->prepare(
        'SELECT COUNT(1) AS n FROM verify_attempts WHERE user_id = :id AND attempted_at >= :since'
    );
    $statement->execute([':id' => $userId, ':since' => time() - VERIFY_CODE_LIFETIME]);
    return (int) ($statement->fetch()['n'] ?? 0);
}

function record_verify_failure(int $userId): void
{
    db()->prepare('INSERT INTO verify_attempts (user_id, attempted_at) VALUES (:id, :when)')
        ->execute([':id' => $userId, ':when' => time()]);
}

function clear_verify_failures(int $userId): void
{
    db()->prepare('DELETE FROM verify_attempts WHERE user_id = :id')->execute([':id' => $userId]);
}

/**
 * Creates (replacing any older code for the same purpose) and e-mails a fresh
 * 6-digit code. Returns false when the mail could not be sent - the handler then
 * fails honestly instead of leaving the user waiting for a code that never came.
 */
function create_and_send_verify_code(int $userId, string $email, string $purpose): bool
{
    $code = sprintf('%06d', random_int(0, 999999));
    db()->prepare(
        'INSERT INTO email_verifications (user_id, email, purpose, code_hash, expires_at, created_at)
         VALUES (:user_id, :email, :purpose, :code_hash, :expires_at, :created_at)
         ON DUPLICATE KEY UPDATE email = VALUES(email), code_hash = VALUES(code_hash),
                                 expires_at = VALUES(expires_at), created_at = VALUES(created_at)'
    )->execute([
        ':user_id' => $userId,
        ':email' => $email,
        ':purpose' => $purpose,
        ':code_hash' => hash('sha256', $code),
        ':expires_at' => time() + VERIFY_CODE_LIFETIME,
        ':created_at' => time(),
    ]);

    $what = $purpose === 'signup'
        ? "Welcome to MeowLog! Finish opening your account by entering this\nverification code in the app - it stays valid for 15 minutes:\n\n"
          . "    " . $code . "\n\n"
          . "If you did not sign up for MeowLog, nothing needs doing - the code simply\nexpires and the account never becomes usable."
        : ($purpose === 'login'
            ? "You signed in to MeowLog with your password. This account uses\ntwo-factor sign-in, so enter this code to finish - it stays valid for 15 minutes:\n\n"
              . "    " . $code . "\n\n"
              . "If you did not try to sign in, someone knows your password: change it\nstraight away - this code signs nobody in on its own."
            : "You asked to change your MeowLog password. To confirm it is really you,\nenter this code on the settings page - it stays valid for 15 minutes:\n\n"
              . "    " . $code . "\n\n"
              . "If you did not ask to change your password, change it anyway and check\nnothing looks odd: the code itself does nothing on its own.");

    // Count what actually leaves: one row per mailed code. email_verifications
    // keeps a single live row per (user_id, purpose), so counting THAT table
    // could never reach VERIFY_MAX_SENDS - this table can. The budget is counted
    // per purpose: signup mail never eats the two-factor sign-in budget.
    db()->prepare('INSERT INTO verify_sends (user_id, purpose, sent_at) VALUES (:user_id, :purpose, :sent_at)')
        ->execute([':user_id' => $userId, ':purpose' => $purpose, ':sent_at' => time()]);

    return send_mail($email, 'MeowLog verification code: ' . $code, "Hi,\n\n" . $what . "\n\n-- the MeowLog cats \xF0\x9F\x90\x88");
}

/** Compares the typed code against the stored hash and consumes the row on success. */
function redeem_verify_code(int $userId, string $purpose, string $code): bool
{
    $statement = db()->prepare(
        'SELECT id FROM email_verifications
         WHERE user_id = :id AND purpose = :purpose AND code_hash = :code_hash AND expires_at >= :now
         LIMIT 1'
    );
    $statement->execute([':id' => $userId, ':purpose' => $purpose, ':code_hash' => hash('sha256', $code), ':now' => time()]);
    $row = $statement->fetch();
    if ($row === false) {
        return false;
    }
    db()->prepare('DELETE FROM email_verifications WHERE id = :id')->execute([':id' => (int) $row['id']]);
    return true;
}

/** POST email/verify {email, code}: the signup code that switches the account on. */
function handle_email_verify(array $body): array
{
    $email = strtolower(trim(body_string($body, 'email')));
    $code = trim(body_string($body, 'code'));

    if ($email === '' || !preg_match('/^\d{6}$/', $code)) {
        throw new ApiException('Enter the 6-digit code from the e-mail.', 400);
    }

    $statement = db()->prepare('SELECT id, username, email_verified FROM users WHERE email = :email LIMIT 1');
    $statement->execute([':email' => $email]);
    $user = $statement->fetch();
    if ($user === false) {
        // Same answer as a wrong code: the endpoint never confirms which addresses exist.
        throw new ApiException('That code is not valid. It may have been mistyped, used already or expired - use "send another code".', 403);
    }
    $userId = (int) $user['id'];

    if (recent_verify_failures($userId) >= VERIFY_MAX_WRONG) {
        throw new ApiException('Too many wrong codes for this account. Wait about 15 minutes, or use "send another code".', 429);
    }

    // Redeem first, then look at the flag: a spent code for an already-confirmed
    // account answers the friendly sentence, but NEVER opens a session by itself -
    // only a freshly redeemed code proves mailbox AND password in one flow.
    if (!redeem_verify_code($userId, 'signup', $code)) {
        if ((int) $user['email_verified'] === 1) {
            return ['ok' => true, 'message' => 'That address is already confirmed - you can sign in.'];
        }
        record_verify_failure($userId);
        throw new ApiException('That code is not valid. It may have been mistyped, used already or expired - use "send another code".', 403);
    }

    db()->prepare('UPDATE users SET email_verified = 1 WHERE id = :id')->execute([':id' => $userId]);
    clear_verify_failures($userId);

    // The visitor has just chosen the password (the register form, same flow) and now
    // proved the mailbox: sign them in straight away so verifying lands them on the
    // timeline instead of back at the sign-in door.
    start_user_session($userId);

    return [
        'ok' => true,
        'user' => ['id' => $userId, 'username' => (string) $user['username'], 'role' => 'user'],
        'csrfToken' => csrf_token(),
        'message' => 'Address confirmed - welcome to MeowLog!',
    ];
}

/** POST email/resend {email}: a fresh signup code for an unconfirmed account. */
function handle_email_resend(array $body): array
{
    $email = strtolower(trim(body_string($body, 'email')));
    if ($email === '') {
        throw new ApiException('Please fill in your email address.', 400);
    }
    if (!mail_configured()) {
        throw new ApiException('Verification e-mail is not switched on on this server.', 503);
    }

    $statement = db()->prepare('SELECT id, email_verified FROM users WHERE email = :email LIMIT 1');
    $statement->execute([':email' => $email]);
    $user = $statement->fetch();
    $sentence = 'If that address still needs confirming, a fresh 6-digit code is on its way.';
    if ($user === false || (int) $user['email_verified'] === 1) {
        return ['ok' => true, 'message' => $sentence]; // same answer either way
    }
    $userId = (int) $user['id'];

    if (recent_verify_sends($userId, 'signup') >= VERIFY_MAX_SENDS) {
        throw new ApiException('Too many codes requested for this account. Please wait about 15 minutes.', 429);
    }
    if (!create_and_send_verify_code($userId, $email, 'signup')) {
        throw new ApiException('The verification e-mail could not be sent right now. Please try again later.', 502);
    }
    return ['ok' => true, 'message' => $sentence];
}

// --- two-factor sign-in (migrate-v10) --------------------------------------------------
// New accounts sign in with password AND a 6-digit code e-mailed to the account's own
// address. Everything code-shaped in this project follows the same rules and 2FA is no
// exception: only sha256(code) is stored (purpose 'login' in email_verifications, so
// the one-active-code-per-user rule and the resend-replaces-old logic come for free),
// codes expire with VERIFY_CODE_LIFETIME, wrong guesses are counted per user per window
// (verify_attempts) and a redeemed row is deleted immediately. The login answer that
// starts the flow never opens a session: handle_two_factor_verify is the door.
// A fresh signup's auto-login (handle_email_verify) deliberately skips this step: the
// visitor has just typed the password AND redeemed the mailbox code minutes earlier,
// which is already both factors inside one flow.

/**
 * POST two-factor/verify {email, code}: redeems the sign-in code and only then opens
 * the session. Answers exactly like a wrong signup code on every failure path, so the
 * endpoint never confirms which addresses exist or which codes were close.
 */
function handle_two_factor_verify(array $body): array
{
    $email = strtolower(trim(body_string($body, 'email')));
    $code = trim(body_string($body, 'code'));

    if ($email === '' || !preg_match('/^\d{6}$/', $code)) {
        throw new ApiException('Enter the 6-digit sign-in code from the e-mail.', 400);
    }

    $statement = db()->prepare('SELECT id, username, role, two_factor FROM users WHERE email = :email LIMIT 1');
    $statement->execute([':email' => $email]);
    $user = $statement->fetch();
    if ($user === false || (int) $user['two_factor'] !== 1) {
        // Same answer as a wrong code (and an account that switched 2FA off mid-flow
        // simply re-signs in with its password instead).
        throw new ApiException('That sign-in code is not valid. It may have been mistyped, used already or expired - sign in again to get a new one.', 403);
    }
    $userId = (int) $user['id'];

    // The code counts only for the browser that just completed the password
    // step: login stamps this session with pending_2fa, and a request from any
    // other session - or one whose stamp went stale - gets the exact same
    // sentence as a wrong code, so nothing is revealed about which check fired.
    $pending = $_SESSION['pending_2fa'] ?? null;
    if (!is_array($pending) || (int) ($pending['user_id'] ?? 0) !== $userId || (int) ($pending['expires'] ?? 0) < time()) {
        throw new ApiException('That sign-in code is not valid. It may have been mistyped, used already or expired - sign in again to get a new one.', 403);
    }

    if (recent_verify_failures($userId) >= VERIFY_MAX_WRONG) {
        throw new ApiException('Too many wrong codes for this account. Sign in again after about 15 minutes to get a fresh code.', 429);
    }

    if (!redeem_verify_code($userId, 'login', $code)) {
        record_verify_failure($userId);
        throw new ApiException('That sign-in code is not valid. It may have been mistyped, used already or expired - sign in again to get a new one.', 403);
    }
    clear_verify_failures($userId);
    unset($_SESSION['pending_2fa']);

    start_user_session($userId);

    return [
        'user' => [
            'id' => $userId,
            'username' => (string) $user['username'],
            'role' => (string) $user['role'],
            'twoFactor' => true,
        ],
        'csrfToken' => csrf_token(),
        'message' => 'Second factor accepted - welcome back!',
    ];
}

/**
 * POST two-factor {enabled, currentPassword?}: the /settings switch. Signed in.
 * Turning the factor ON takes effect at the next sign-in and needs nothing else -
 * enabling is strictly safer. Turning it OFF is a downgrade, so it re-authenticates
 * like a password change does: the body must carry currentPassword and it must
 * match. A live session on an unattended laptop is no longer enough to quietly
 * remove the second factor.
 */
function handle_two_factor_settings(array $body): array
{
    $userId = require_login();
    // The front-end sends a JSON boolean; body_string would read it as '' and answer
    // 400, so accept the real boolean first and only then try string spellings.
    $raw = $body['enabled'] ?? null;
    $enabled = is_bool($raw) ? $raw : filter_var(body_string($body, 'enabled'), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    if ($enabled === null) {
        throw new ApiException('Tell us clearly whether two-factor sign-in should be on or off.', 400);
    }
    if ($enabled && !mail_configured()) {
        throw new ApiException('Two-factor sign-in needs the verification e-mail, which is not switched on on this server.', 503);
    }
    if (!$enabled) {
        // Review 2026-12-01, task 6: switching OFF demands the current password,
        // the same proof the change-password form asks for. A missing password is
        // answered with the exact same sentence as a wrong one so the API never
        // hints whether the client simply forgot the field.
        $current = body_string($body, 'currentPassword');
        $statement = db()->prepare('SELECT password_hash FROM users WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $userId]);
        $user = $statement->fetch();
        if ($user === false) {
            throw new ApiException('Your session has expired. Please sign in again.', 401);
        }
        if ($current === '' || !password_verify($current, (string) $user['password_hash'])) {
            throw new ApiException('That is not your current password.', 403);
        }
    }

    db()->prepare('UPDATE users SET two_factor = :flag WHERE id = :id')
        ->execute([':flag' => $enabled ? 1 : 0, ':id' => $userId]);

    return ['ok' => true, 'twoFactor' => $enabled];
}

/** POST password/send-code: the code that unlocks a change on /settings. Signed in. */
function handle_password_send_code(array $body): array
{
    $userId = require_login();
    if (!mail_configured()) {
        throw new ApiException('Verification e-mail is not switched on on this server, so passwords cannot be changed here. A moderator can reset one for you.', 503);
    }

    $statement = db()->prepare('SELECT email FROM users WHERE id = :id LIMIT 1');
    $statement->execute([':id' => $userId]);
    $user = $statement->fetch();
    if ($user === false) {
        throw new ApiException('Your session has expired. Please sign in again.', 401);
    }

    if (recent_verify_sends($userId, 'change') >= VERIFY_MAX_SENDS) {
        throw new ApiException('Too many codes requested. Please wait about 15 minutes.', 429);
    }
    if (!create_and_send_verify_code($userId, (string) $user['email'], 'change')) {
        throw new ApiException('The verification e-mail could not be sent right now. Please try again later.', 502);
    }
    return ['ok' => true, 'message' => 'A 6-digit code is on its way to your address. It stays valid for 15 minutes.'];
}

// --- password reset by e-mail ---------------------------------------------------------
// A forgotten password is the one authentication path where the account itself cannot
// prove anything, so proof moves to something only the account owner should hold: the
// mailbox. The flow is the standard one-time token: request -> e-mailed link holding a
// random token -> redeem with a new password. Design decisions written into the code:
//  - the database stores ONLY sha256(token); the raw token exists just inside the link;
//  - the response to a request is identical whether or not the address is registered
//    (the same enumeration rule as login), so requests themselves are rate-limited;
//  - a row is deleted the moment it redeems (single use) and older rows for the same
//    address when a newer request replaces them (the newest link is the live one).

const RESET_WINDOW_SECONDS = 900;  // same window as the login throttle
const RESET_MAX_REQUESTS = 3;      // reset e-mails per address per window
const RESET_TOKEN_LIFETIME = 3600; // one hour

/** 429 while this address is asking for reset links too often. */
function forgot_attempt_guard(string $email): void
{
    if ($email === '') {
        return;
    }
    db()->prepare('DELETE FROM forgot_attempts WHERE attempted_at < :cutoff')
        ->execute([':cutoff' => time() - RESET_WINDOW_SECONDS]);

    $statement = db()->prepare(
        'SELECT COUNT(1) AS n FROM forgot_attempts WHERE email = :email AND attempted_at >= :since'
    );
    $statement->execute([':email' => $email, ':since' => time() - RESET_WINDOW_SECONDS]);
    if ((int) ($statement->fetch()['n'] ?? 0) >= RESET_MAX_REQUESTS) {
        throw new ApiException('Too many reset requests for this address. Please wait about 15 minutes.', 429);
    }
}

/** POST password/forgot: e-mail a one-time link. Always answers the same way. */
function handle_password_forgot(array $body): array
{
    if (!mail_configured()) {
        // Deliberate rather than silently pretending: the About page explains that a
        // moderator resets passwords while e-mail is not switched on.
        throw new ApiException('Password reset by e-mail is not switched on yet. Please ask a moderator to reset it for you.', 503);
    }

    $email = strtolower(trim(body_string($body, 'email')));
    if ($email === '') {
        throw new ApiException('Please fill in your email address.', 400);
    }
    forgot_attempt_guard($email);
    db()->prepare('INSERT INTO forgot_attempts (email, attempted_at) VALUES (:email, :when)')
        ->execute([':email' => $email, ':when' => time()]);

    // Sweep anything expired, then look up the account.
    db()->prepare('DELETE FROM password_resets WHERE expires_at < :now')
        ->execute([':now' => time()]);

    $statement = db()->prepare('SELECT id FROM users WHERE email = :email LIMIT 1');
    $statement->execute([':email' => $email]);
    if ($statement->fetch() !== false) {
        $token = bin2hex(random_bytes(32));

        // The newest link replaces older ones for the same address.
        db()->prepare('DELETE FROM password_resets WHERE email = :email')
            ->execute([':email' => $email]);
        db()->prepare('INSERT INTO password_resets (email, token_hash, expires_at, created_at) VALUES (:email, :token_hash, :expires_at, :created_at)')
            ->execute([
                ':email' => $email,
                ':token_hash' => hash('sha256', $token),
                ':expires_at' => time() + RESET_TOKEN_LIFETIME,
                ':created_at' => time(),
            ]);

        $config = app_config();
        $link = rtrim((string) ($config['app_url'] ?? ''), '/') . '/reset-password?token=' . $token;
        $sent = send_mail(
            $email,
            'MeowLog password reset',
            "Hi,\n\n"
            . "Someone asked to reset the password for the MeowLog account " . $email . ".\n"
            . "Open this link within one hour to choose a new password:\n\n"
            . $link . "\n\n"
            . "If you did not ask for this, nothing needs doing - the link simply expires\n"
            . "and your current password stays as it is.\n\n"
            . "-- the MeowLog cats \xF0\x9F\x90\x88"
        );
        if (!$sent) {
            // The row exists but no mail left the server: fail honestly, otherwise the
            // user waits forever for an e-mail that will never arrive.
            db()->prepare('DELETE FROM password_resets WHERE email = :email')->execute([':email' => $email]);
            throw new ApiException('The reset e-mail could not be sent right now. Please try again, or ask a moderator.', 502);
        }
    }

    // Same sentence on every path: registered or not, sent or swallowed.
    return ['ok' => true, 'message' => 'If that address has a MeowLog account, a reset link is on its way. Check your inbox (and the junk folder).'];
}

/** POST password/reset: redeem the token from the link, set the new password. */
function handle_password_reset(array $body): array
{
    $token = trim(body_string($body, 'token'));
    $replacement = body_string($body, 'newPassword');

    $problem = validate_password($replacement);
    if ($problem !== null) {
        throw new ApiException($problem, 400);
    }
    if (!ctype_xdigit($token) || strlen($token) !== 64) {
        // Shape check before the database: keeps junk off the table lookup. The
        // message deliberately does not distinguish "wrong" from "expired".
        throw new ApiException('That reset link is not valid. It may have been used already, expired, or been mistyped - please request a new one.', 400);
    }

    $statement = db()->prepare(
        'SELECT id, email FROM password_resets WHERE token_hash = :token_hash AND expires_at >= :now LIMIT 1'
    );
    $statement->execute([':token_hash' => hash('sha256', $token), ':now' => time()]);
    $row = $statement->fetch();
    if ($row === false) {
        throw new ApiException('That reset link is not valid. It may have been used already, expired, or been mistyped - please request a new one.', 400);
    }

    $statement = db()->prepare('SELECT id FROM users WHERE email = :email LIMIT 1');
    $statement->execute([':email' => $row['email']]);
    $user = $statement->fetch();
    if ($user === false) {
        throw new ApiException('That reset link is not valid. It may have been used already, expired, or been mistyped - please request a new one.', 400);
    }

    db()->prepare('UPDATE users SET password_hash = :password_hash WHERE id = :id')
        ->execute([':password_hash' => password_hash($replacement, PASSWORD_BCRYPT), ':id' => (int) $user['id']]);

    // Single use: whatever happened to the password, the link is spent now.
    db()->prepare('DELETE FROM password_resets WHERE id = :id')->execute([':id' => (int) $row['id']]);

    // Any stale failed-login cooldown for the address is cleared with the new password.
    clear_login_failures((string) $row['email']);

    return ['ok' => true, 'message' => 'New password saved. You can sign in with it now.'];
}

/**
 * POST password: used by the /settings page. Two proofs now unlock the new hash:
 * the current password AND the 6-digit code that POST password/send-code e-mailed
 * to the account's own address - so a stolen laptop with a live session still
 * cannot take the account over silently. The code row is consumed the moment it
 * redeems; the session id is replaced again afterwards.
 */
function handle_password_change(array $body): array
{
    $userId = require_login();
    $current = body_string($body, 'currentPassword');
    $replacement = body_string($body, 'newPassword');
    $code = trim(body_string($body, 'code'));

    $problem = validate_password($replacement);
    if ($problem !== null) {
        throw new ApiException($problem, 400);
    }
    if (!preg_match('/^\d{6}$/', $code)) {
        throw new ApiException('Ask for a verification code and enter the 6 digits it e-mailed you.', 400);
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
    if (recent_verify_failures($userId) >= VERIFY_MAX_WRONG) {
        throw new ApiException('Too many wrong codes. Wait about 15 minutes, or ask for a fresh code.', 429);
    }
    if (!redeem_verify_code($userId, 'change', $code)) {
        record_verify_failure($userId);
        throw new ApiException('That code is not valid. It may have been mistyped, used already or expired - ask for a fresh code.', 403);
    }
    clear_verify_failures($userId);

    $statement = db()->prepare('UPDATE users SET password_hash = :password_hash WHERE id = :id');
    $statement->execute([
        ':password_hash' => password_hash($replacement, PASSWORD_BCRYPT),
        ':id' => $userId,
    ]);

    session_regenerate_id(true);

    return ['ok' => true];
}
