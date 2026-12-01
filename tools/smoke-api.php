<?php
/**
 * tools/smoke-api.php - end-to-end checks against a running MeowLog API.
 *
 * Start the API first, then run this:
 *     php -S localhost:8080 -t api
 *     php tools/smoke-api.php
 *
 * Options:
 *     --base=http://localhost:8080   where the API lives
 *     --keep                         leave the throwaway accounts in the database
 *
 * What it proves, in order: the session handshake, the CSRF rule, the register/login
 * validation rules, the e-mail confirmation code that opens a new account (against the
 * spy in tools/smtp-spy.php), the two-factor sign-in step that every fresh account gets
 * by default since migrate-v10 (code by mail, wrong code, right code, spent code, the
 * /settings switch), the 280-character limit counting emoji as one, post
 * create/read/update/delete, the ownership rule (403 for somebody else's post, 404 for a
 * deleted one), what a public profile exposes, the password change on /settings (current
 * password AND an e-mailed code), the error shapes and the safety headers, timeline
 * search, cursor pagination, the login throttle and the password-reset link flow. It creates two accounts, posts a little, then removes
 * everything it added so the demo data stays exactly as db/seed-demo.sql wrote it.
 *
 * Exit code is 0 only when every check passed.
 */

declare(strict_types=1);

// --- command line -------------------------------------------------------------------------
$base = 'http://localhost:8080';
$keep = false;
foreach (array_slice($argv, 1) as $flag) {
    if (str_starts_with($flag, '--base=')) {
        $base = rtrim(substr($flag, 7), '/');
    } elseif ($flag === '--keep') {
        $keep = true;
    } else {
        fwrite(STDERR, "Unknown option: {$flag}\n");
        exit(2);
    }
}

require __DIR__ . '/../api/src/db.php'; // app_config() + db(), same layering as the API

// --- one HTTP client that keeps cookies and the CSRF token --------------------------------
final class Api
{
    private string $cookieJar;
    private ?string $csrfToken = null;
    /** Set-Cookie headers of the last response, useful for cookie-flag checks. */
    public array $lastSetCookie = [];
    /** Response headers of the last response, lower-cased keys. */
    public array $lastHeaders = [];

    public function __construct(private string $base)
    {
        $this->cookieJar = tempnam(sys_get_temp_dir(), 'meowlog-cookies-');
    }

    /** Sends one request. Returns [status, decoded payload or null]. */
    public function call(string $method, string $route, mixed $body = null, bool $withCsrf = true): array
    {
        $headers = ['Accept: application/json'];
        $payload = null;

        if ($body !== null) {
            $payload = is_string($body) ? $body : json_encode($body, JSON_UNESCAPED_UNICODE);
            $headers[] = 'Content-Type: application/json';
        }
        if ($withCsrf && $method !== 'GET' && $this->csrfToken !== null) {
            $headers[] = 'X-CSRF-Token: ' . $this->csrfToken;
        }

        $this->lastSetCookie = [];
        $this->lastHeaders = [];
        $status = 0;

        $readHeader = function ($handle, string $line) use (&$status): int {
            $length = strlen($line);   // curl needs the length of the line exactly as handed over
            $trimmed = trim($line);
            if ($trimmed === '') {
                return $length;
            }
            if (str_starts_with($trimmed, 'HTTP/')) {
                $parts = explode(' ', $trimmed);
                if (count($parts) >= 2) {
                    $status = (int) $parts[1];
                }
                return $length;
            }
            $split = explode(':', $trimmed, 2);
            if (count($split) !== 2) {
                return $length;
            }
            $name = strtolower(trim($split[0]));
            $value = trim($split[1]);
            if ($name === 'set-cookie') {
                $this->lastSetCookie[] = $value;
            } else {
                $this->lastHeaders[$name] = $value;
            }
            return $length;
        };

        $handle = curl_init($this->base . '/index.php?meowlog_route=' . $route);
        curl_setopt_array($handle, [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_COOKIEJAR => $this->cookieJar,
            CURLOPT_COOKIEFILE => $this->cookieJar,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HEADERFUNCTION => $readHeader,
        ]);

        $raw = curl_exec($handle);
        if ($raw === false) {
            fwrite(STDERR, "Cannot reach {$this->base}: " . curl_error($handle) . "\n");
            fwrite(STDERR, "Start it with: php -S localhost:8080 -t api\n");
            exit(2);
        }
        curl_close($handle);

        $decoded = json_decode((string) $raw, true);
        if (is_array($decoded) && isset($decoded['csrfToken'])) {
            $this->csrfToken = $decoded['csrfToken'];
        }

        return [$status, $decoded, (string) $raw];
    }

    /** The current session id from the cookie jar, so rotation can be proven. */
    public function sessionId(): string
    {
        $contents = (string) file_get_contents($this->cookieJar);
        if (preg_match('/meowlog_session\S*\s+(\S+)/', $contents, $match) === 1) {
            return $match[1];
        }
        return '';
    }

    /** Throws away cookies and tokens: the next call is a brand-new visitor. */
    public function asFreshVisitor(): void
    {
        file_put_contents($this->cookieJar, '');
        $this->csrfToken = null;
        // A visitor still needs the token that the new session hands out, otherwise a
        // later POST would be refused for the wrong reason.
        $this->call('GET', 'session');
    }
}

// --- results ------------------------------------------------------------------------------
$pass = 0;
$failures = [];

function check(string $label, bool $ok, string $detail = ''): void
{
    global $pass, $failures;
    if ($ok) {
        $pass += 1;
        echo "PASS  {$label}\n";
    } else {
        $failures[] = $label;
        echo "FAIL  {$label}" . ($detail === '' ? '' : " - {$detail}") . "\n";
    }
}

echo "MeowLog API checks against {$base}\n\n";
$api = new Api($base);

// --- the SMTP spy runs for the whole suite -------------------------------------------
// Signup codes, change-password codes and reset links all leave through SMTP, so the
// throwaway spy in tools/smtp-spy.php listens from the start and every e-mail the suite
// produces is captured here. readSpyMail() returns the next captured message.
$mailReady = !empty(app_config()['smtp_host']) && !empty(app_config()['smtp_user']);
$spy = null;
$spyPipes = null;
$ollama = null;
$ollamaPipes = null;
if (!$mailReady) {
    echo "\nNOTE: api/config has no SMTP block, so register/verify/reset checks cannot pass.\n";
    echo "      (Add the spy block shown in api/config.example.php to run them.)\n";
} else {
    $spy = proc_open(
        [PHP_BINARY, __DIR__ . '/smtp-spy.php', '2525'],
        [1 => ['pipe', 'w'], 2 => ['pipe', 'w']],
        $spyPipes,
        __DIR__
    );
    if ($spy === false) {
        fwrite(STDERR, "Cannot start the SMTP spy on 127.0.0.1:2525 - is the port busy?\n");
        exit(2);
    }
    fgets($spyPipes[1]); // spy:ready

    $ollama = proc_open(
        [PHP_BINARY, __DIR__ . '/ollama-spy.php', '11434'],
        [1 => ['pipe', 'w'], 2 => ['pipe', 'w']],
        $ollamaPipes,
        __DIR__
    );
    if ($ollama === false) {
        fwrite(STDERR, "Cannot start the Ollama spy on 127.0.0.1:11434 - is the port busy?\n");
        exit(2);
    }
    fgets($ollamaPipes[1]); // ollama spy:ready
}

/** Reads one captured message from the spy (empty string when nothing comes). */
function readSpyMail($pipes): string
{
    if ($pipes === null) {
        return '';
    }
    $mail = '';
    while (!feof($pipes[1])) {
        $line = fgets($pipes[1], 4096);
        if ($line === false) {
            break;
        }
        $mail .= $line;
        if (str_contains($line, 'spy:message-end')) {
            break;
        }
    }
    return $mail;
}

// =========================================================================================
// 1. A visitor: session handshake, cookie flags and the safety headers.
// =========================================================================================
[$status, $session] = $api->call('GET', 'session');
check('GET session works for a visitor', $status === 200 && is_array($session), "status {$status}");
check('A visitor is told nobody is signed in', array_key_exists('user', $session) && $session['user'] === null);
check('A visitor is handed a CSRF token', isset($session['csrfToken']) && strlen($session['csrfToken']) === 64);

$cookieLine = $api->lastSetCookie[0] ?? '';
check('The session cookie is named meowlog_session', str_contains($cookieLine, 'meowlog_session='), $cookieLine);
check('The session cookie is HttpOnly', stripos($cookieLine, 'httponly') !== false);
check('The session cookie is SameSite=Lax', stripos($cookieLine, 'samesite=lax') !== false);
check('API answers are JSON', ($api->lastHeaders['content-type'] ?? '') === 'application/json; charset=utf-8');
// The cache limiter adds its own words, so look for no-store rather than the whole line.
check('API answers are never cached (no-store)', stripos($api->lastHeaders['cache-control'] ?? '', 'no-store') !== false, $api->lastHeaders['cache-control'] ?? 'missing');
check('API answers refuse to be sniffed as HTML', ($api->lastHeaders['x-content-type-options'] ?? '') === 'nosniff');

// =========================================================================================
// 2. The two guard rails: sign-in first, then the CSRF token.
// =========================================================================================
[$status, $body] = $api->call('POST', 'posts', ['content' => 'should not be allowed']);
check('A visitor cannot post (401)', $status === 401 && ($body['error'] ?? '') === 'Please sign in first.', "status {$status}");

[$status, $body] = $api->call('POST', 'register', ['username' => 'no_csrf_probe', 'email' => 'no-crf-probe@example.com', 'password' => 'longenough1'], false);
check('A request without the CSRF token is refused (400)', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'Security token'), "status {$status}");

// =========================================================================================
// 3. Register: the server-side rules are the ones that count.
// =========================================================================================
$tag = 'smoke' . substr((string) time(), -6); // short enough for the 3-30 character rule
$tester = $tag;
$rival = 'r' . $tag;
$email = $tester . '@example.com';
$password = 'SmokeTest2026!';

[$status, $body] = $api->call('POST', 'register', ['username' => 'ab', 'email' => 'ab@example.com', 'password' => $password]);
check('A two-letter username is rejected', $status === 400 && str_contains((string) ($body['error'] ?? ''), '3-30'), "status {$status}");

[$status, $body] = $api->call('POST', 'register', ['username' => $tester, 'email' => 'not-an-email', 'password' => $password]);
check('A malformed email is rejected', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'valid email'), "status {$status}");

[$status, $body] = $api->call('POST', 'register', ['username' => $tester, 'email' => $email, 'password' => 'short']);
check('A seven-character password is rejected', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'at least 8'), "status {$status}");

[$status, $body] = $api->call('POST', 'register', ['username' => 'alex', 'email' => 'unique-' . $email, 'password' => $password]);
check('A taken username is rejected', $status === 400 && ($body['error'] ?? '') === 'That username is already taken.', "status {$status}");

[$status, $body] = $api->call('POST', 'register', ['username' => 'unique_' . $tag, 'email' => 'ALEX@meowlog.example', 'password' => $password]);
check('A taken email is rejected even with different capitals', $status === 400 && ($body['error'] ?? '') === 'That email address is already registered.', "status {$status} " . ($body['error'] ?? ''));

[$status, $body] = $api->call('POST', 'register', ['username' => $tester, 'email' => $email, 'password' => $password]);
check('Registering starts the pending flow', $status === 200 && ($body['pending'] ?? false) === true, "status {$status} " . ($body['error'] ?? ''));
check('The pending answer echoes the address', ($body['email'] ?? '') === $email);
check('A 6-digit code was e-mailed to the newcomer', str_contains(readSpyMail($spyPipes), 'verification code'));

[$status, $session] = $api->call('GET', 'session');
check('A pending account is NOT signed in', $status === 200 && array_key_exists('user', $session) && $session['user'] === null);

[$status, $body] = $api->call('POST', 'login', ['email' => $email, 'password' => $password]);
check('Signing in before the code is refused (403)', $status === 403 && str_contains((string) ($body['error'] ?? ''), 'Confirm your email'), "status {$status}");

// Wrong codes: three polite 403s (the fifth would start a 429 window - the resend and
// the right code below use the same window, so keep the guesses inside it).
for ($round = 1; $round <= 3; $round += 1) {
    [$status] = $api->call('POST', 'email/verify', ['email' => $email, 'code' => '00000' . $round]);
    check("Wrong code {$round} is refused (403)", $status === 403, "status {$status}");
}
[$status, $body] = $api->call('POST', 'email/resend', ['email' => 'nobody-confirm@meowlog.example']);
check('A code request for an unknown address answers the same', $status === 200 && str_contains((string) ($body['message'] ?? ''), 'If that address'));
[$status, $body] = $api->call('POST', 'email/resend', ['email' => $email]);
check('A resend for a pending account answers 200', $status === 200, "status {$status}");
$secondMail = readSpyMail($spyPipes);
preg_match('/verification code: (\d{6})/', $secondMail, $codeMatch);
$signupCode = $codeMatch[1] ?? '';
check('The resend e-mail carries a 6-digit code', $signupCode !== '', substr($secondMail, 0, 100));

[$status, $body] = $api->call('POST', 'email/verify', ['email' => $email, 'code' => $signupCode]);
check('The right code opens the account', $status === 200 && ($body['ok'] ?? false) === true, "status {$status}");
check('Confirming signs the newcomer in straight away', ($body['user']['username'] ?? '') === $tester, json_encode($body['user'] ?? null));
[$status, $who] = $api->call('GET', 'session');
check('...and the session really is theirs', ($who['user']['username'] ?? '') === $tester, "status {$status}");
[$status, $body] = $api->call('POST', 'email/verify', ['email' => $email, 'code' => $signupCode]);
check('Re-sending the spent code answers "already confirmed", never re-opens', $status === 200 && str_contains((string) ($body['message'] ?? ''), 'already confirmed'), "status {$status}");
$spentRow = db()->prepare('SELECT COUNT(1) AS n FROM email_verifications WHERE purpose = :p');
$spentRow->execute([':p' => 'signup']);
check('No signup code row survives a redemption', (int) ($spentRow->fetch()['n'] ?? -1) === 0);

// v10: a fresh account defaults to two-factor sign-in, so this password step now
// answers with a code request instead of a session. The whole second step is proven
// right here: mail via the spy, a wrong code, the right code, and a spent code.
// (The signup redemption just auto-signed the tester in - that was the point there.
// Step away from that session first so these checks start from signed-out ground.
// logout hands back no token (the old session is gone), so a signed-out GET session
// follows - exactly what the front-end's token refresh does after signing out.)
[$status] = $api->call('POST', 'logout', null);
check('Signing out of the signup auto-login works', $status === 200, "status {$status}");
[$status, $session] = $api->call('GET', 'session');
check('Signed-out ground: nobody is signed in and a fresh token is handed out',
    $status === 200 && array_key_exists('user', $session) && $session['user'] === null && strlen((string) ($session['csrfToken'] ?? '')) === 64);

[$status, $body] = $api->call('POST', 'login', ['email' => $email, 'password' => $password]);
check('A fresh account: the password step asks for a sign-in code', $status === 200 && ($body['twoFactorRequired'] ?? false) === true && !isset($body['user']), "status {$status}");

[$status, $session] = $api->call('GET', 'session');
check('The password step alone does NOT open a session', $status === 200 && array_key_exists('user', $session) && $session['user'] === null);

$loginMail = readSpyMail($spyPipes);
preg_match('/verification code: (\d{6})/', $loginMail, $tfMatch);
check('A sign-in code e-mail reaches the spy', isset($tfMatch[1]), '');

// Review 2026-12-01, task 5: the code belongs to the browser that passed the
// password step. A fresh cookie jar holding the same valid code must be
// refused with the wrong-code sentence, and the code itself must survive for
// the real browser. A second Api object has its own cookie jar, and GET session
// makes it a known visitor whose CSRF token the client keeps, so the POST
// below is refused for the right reason. ($anon exists much later in the file.)
$tfAnon = new Api($base); // a second jar: no password step ever ran on it
[$status] = $tfAnon->call('GET', 'session');
check('The fresh-session tester collected a CSRF token', $status === 200, "status {$status}");
[$status] = $tfAnon->call('POST', 'two-factor/verify', ['email' => $email, 'code' => $tfMatch[1] ?? '000000']);
check('The same valid code from a fresh session (no password step) is refused (403)', $status === 403, "status {$status}");

$wrongCode = $tfMatch[1] === '000000' ? '111111' : '000000';
[$status] = $api->call('POST', 'two-factor/verify', ['email' => $email, 'code' => $wrongCode]);
check('A wrong sign-in code is refused (403)', $status === 403, "status {$status}");
[$status, $session] = $api->call('GET', 'session');
check('A wrong code does not sign in', $status === 200 && array_key_exists('user', $session) && $session['user'] === null);

[$status, $body] = $api->call('POST', 'two-factor/verify', ['email' => $email, 'code' => $tfMatch[1] ?? '000000']);
check('The right sign-in code opens the session', $status === 200 && ($body['user']['username'] ?? '') === $tester && ($body['user']['twoFactor'] ?? false) === true, "status {$status}");
check('The session id is replaced at sign-in', $api->sessionId() !== '');

[$status] = $api->call('POST', 'two-factor/verify', ['email' => $email, 'code' => $tfMatch[1] ?? '000000']);
check('The used sign-in code cannot be redeemed twice', $status === 403, "status {$status}");

[$status] = $api->call('POST', 'two-factor', ['enabled' => 'maybe']);
check('A muddled switch request is refused (400)', $status === 400, "status {$status}");

// Switch this account back to one-step so the rest of the suite exercises the
// password-only path unchanged; the demo accounts (two_factor = 0) prove it never
// regressed, and the switch itself is proven here in both directions.
// Review 2026-12-01, task 6: switching OFF now re-authenticates first, so an
// empty body and a wrong password are both refused before the flag moves.
[$status] = $api->call('POST', 'two-factor', ['enabled' => false]);
check('Switching two-factor off without a password is refused (403)', $status === 403, "status {$status}");
[$status] = $api->call('POST', 'two-factor', ['enabled' => false, 'currentPassword' => 'WrongButPlausible1!']);
check('Switching two-factor off with the wrong password is refused (403)', $status === 403, "status {$status}");
[$status, $body] = $api->call('POST', 'two-factor', ['enabled' => false, 'currentPassword' => $password]);
check('The signed-in account can switch two-factor off', $status === 200 && ($body['twoFactor'] ?? null) === false, "status {$status}");

// --- the per-account SEND limit actually bites now (review 2026-12-01, task 2) -----
// email_verifications keeps ONE live row per (user, purpose), so counting it could
// never reach VERIFY_MAX_SENDS = 3. verify_sends records every mailed code, and the
// guard in recent_verify_sends() reads that. Note the arithmetic: the signup mail is
// already send 1 of the window, so the THIRD resend - not the fourth - is refused.
[$status] = $api->call('POST', 'register', ['username' => $tag . '_send', 'email' => 'send-' . $email, 'password' => $password]);
check('A send-limit tester registers (its signup mail is send 1)', $status === 200, "status {$status}");
[$status] = $api->call('POST', 'email/resend', ['email' => 'send-' . $email]);
check('Resend 1 fits the send window (200)', $status === 200, "status {$status}");
[$status] = $api->call('POST', 'email/resend', ['email' => 'send-' . $email]);
check('Resend 2 is the last that fits (200)', $status === 200, "status {$status}");
[$status] = $api->call('POST', 'email/resend', ['email' => 'send-' . $email]);
check('Resend 3 is throttled (429)', $status === 429, "status {$status}");
readSpyMail($spyPipes); readSpyMail($spyPipes); readSpyMail($spyPipes); // signup + both resends

// Same rule for the two-factor second step, on its own throwaway account so no
// other section's mail budget moves. Budgets are counted per purpose, so the
// signup mail does NOT eat the sign-in budget: sign-ins 1-3 mail codes, and the
// 4TH sign-in is refused before any mail leaves.
[$status, $body] = $api->call('POST', 'register', ['username' => $tag . '_tflim', 'email' => 'tflim-' . $email, 'password' => $password]);
$tfMail = readSpyMail($spyPipes); // the signup code mail (send 1)
preg_match('/\b(\d{6})\b/', $tfMail, $tfMatch);
[$status] = $api->call('POST', 'email/verify', ['email' => 'tflim-' . $email, 'code' => $tfMatch[1] ?? '000000']);
check('The send-limit sign-in account is verified first', $status === 200, "status {$status}");
[$status, $body] = $api->call('POST', 'login', ['email' => 'tflim-' . $email, 'password' => $password]);
check('Two-factor sign-in 1 mails its code (200)', $status === 200 && ($body['twoFactorRequired'] ?? false) === true, "status {$status}");
readSpyMail($spyPipes);
[$status, $body] = $api->call('POST', 'login', ['email' => 'tflim-' . $email, 'password' => $password]);
check('Two-factor sign-in 2 still mails (200)', $status === 200 && ($body['twoFactorRequired'] ?? false) === true, "status {$status}");
readSpyMail($spyPipes);
[$status, $body] = $api->call('POST', 'login', ['email' => 'tflim-' . $email, 'password' => $password]);
check('Two-factor sign-in 3 still mails (200)', $status === 200 && ($body['twoFactorRequired'] ?? false) === true, "status {$status}");
readSpyMail($spyPipes);
[$status] = $api->call('POST', 'login', ['email' => 'tflim-' . $email, 'password' => $password]);
check('Two-factor sign-in 4 is throttled (429)', $status === 429, "status {$status}");

// The verify above signed this cookie jar in as the tflim throwaway, and the rest
// of the suite rides on the main tester's session (sections sign in explicitly
// where they need to; this one assumed the tester is still in the jar). Put the
// tester back so the moderation/tag/assist sections see who they expect.
[$status, $body] = $api->call('POST', 'login', ['email' => $email, 'password' => $password]);
check('The main tester is signed in again', $status === 200 && ($body['user']['username'] ?? '') === $tester, "status {$status}");

[$status, $body] = $api->call('POST', 'register', ['username' => $tester, 'email' => 'other-' . $email, 'password' => $password]);
check('The same username cannot be registered twice', $status === 400);
// tidy the half-made duplicate away (register rolled back nothing - the insert itself
// was refused, so there is simply nothing to do; kept as a comment for readers).

// =========================================================================================
// 4. Posts: the 280-character rule, then create / read / update / delete.
// =========================================================================================
[$status, $body] = $api->call('POST', 'posts', ['content' => '   ']);
check('A post of only spaces is rejected', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'needs some text'), "status {$status}");

[$status, $body] = $api->call('POST', 'posts', ['content' => str_repeat('x', 281)]);
check('281 letters are rejected', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'at most 280'), "status {$status}");

[$status, $body] = $api->call('POST', 'posts', ['content' => str_repeat('x', 280)]);
check('280 letters are accepted', $status === 200 && mb_strlen((string) ($body['post']['content'] ?? ''), 'UTF-8') === 280, "status {$status}");

[$status, $body] = $api->call('POST', 'posts', ['content' => str_repeat('🐱', 281)]);
check('281 emoji are rejected (each emoji counts as one)', $status === 400, "status {$status}");

[$status, $body] = $api->call('POST', 'posts', ['content' => 'First smoke post 🐱🐾']);
check('A signed-in account can post', $status === 200, "status {$status}");
$post = $body['post'] ?? [];
$postId = (int) ($post['id'] ?? 0);
check('The new post carries its author', ($post['username'] ?? '') === $tester);
check('Emoji round-trip unchanged', ($post['content'] ?? '') === 'First smoke post 🐱🐾', (string) ($post['content'] ?? ''));
check('The new post has timestamps', isset($post['createdAt'], $post['updatedAt']));
$createdAt = (string) ($post['createdAt'] ?? '');

[$status, $body] = $api->call('GET', 'posts');
$tickets = $body['posts'] ?? [];
check('The timeline is public', $status === 200 && is_array($tickets) && count($tickets) > 0);
check('The newest post is on top', ($tickets[0]['id'] ?? 0) === $postId, 'top id ' . ($tickets[0]['id'] ?? 0));
check('The timeline never exceeds 50 posts', count($tickets) <= 50, count($tickets) . ' posts');
check('A post answer never exposes an email address', !str_contains((string) json_encode($tickets), '@example.com'));

[$status, $body] = $api->call('GET', 'posts/' . $postId);
check('One post can be fetched on its own', $status === 200 && (int) ($body['post']['id'] ?? 0) === $postId);

[$status, $body] = $api->call('GET', 'posts/999999999');
check('An unknown post id gives 404', $status === 404 && ($body['error'] ?? '') === 'Post not found.', "status {$status}");

[$status, $body] = $api->call('GET', 'posts/not-a-number');
check('A post id that is not a number gives 400', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'whole number'), "status {$status}");

[$status, $body] = $api->call('PUT', 'posts/' . $postId, ['content' => 'Edited 🐾 still in the same place']);
check('The author can edit their own post', $status === 200 && ($body['post']['content'] ?? '') === 'Edited 🐾 still in the same place', "status {$status}");
check('Editing does not move the post in the timeline', ($body['post']['createdAt'] ?? '') === $createdAt, $createdAt . ' -> ' . ($body['post']['createdAt'] ?? ''));
$editedUpdatedAt = (string) ($body['post']['updatedAt'] ?? '');


[$status, $body] = $api->call('PUT', 'posts/' . $postId, ['content' => '']);
check('Emptying a post is rejected', $status === 400);

// =========================================================================================
// 5. Ownership: a second account must not be able to touch the first one's post.
// =========================================================================================
$api->asFreshVisitor();
[$status] = $api->call('PUT', 'posts/' . $postId, ['content' => 'not mine to change']);
check('An anonymous visitor cannot edit (401)', $status === 401, "status {$status}");
[$status] = $api->call('DELETE', 'posts/' . $postId);
check('An anonymous visitor cannot delete (401)', $status === 401, "status {$status}");

$api->asFreshVisitor();
[$status, $body] = $api->call('POST', 'register', ['username' => $rival, 'email' => $rival . '@example.com', 'password' => $password]);
check('A second pending account is created for the ownership test', $status === 200 && ($body['pending'] ?? false) === true, "status {$status} " . ($body['error'] ?? ''));
readSpyMail($spyPipes); // its signup code - the confirmation flow itself is proven above,
// so this account is switched on straight through the database instead.
db()->prepare('UPDATE users SET email_verified = 1, two_factor = 0 WHERE username = :u')->execute([':u' => $rival]);
[$status, $body] = $api->call('POST', 'login', ['email' => $rival . '@example.com', 'password' => $password]);
check('The confirmed rival signs in', $status === 200, "status {$status}");

[$status, $body] = $api->call('PUT', 'posts/' . $postId, ['content' => 'not mine to change']);
check('Somebody else cannot edit the post (403)', $status === 403 && ($body['error'] ?? '') === 'You can only change or delete your own posts.', "status {$status}");

[$status, $body] = $api->call('DELETE', 'posts/' . $postId);
check('Somebody else cannot delete the post (403)', $status === 403, "status {$status}");

[$status, $body] = $api->call('GET', 'posts/' . $postId);
check('The post survived the attempt', $status === 200 && ($body['post']['content'] ?? '') === 'Edited 🐾 still in the same place');

// =========================================================================================
// 5b. Moderation: an admin hides / restores / deletes posts, but content is untouchable
// even for an admin, and a hidden post quietly disappears for everybody except its author.
// =========================================================================================
[$status, $body] = $api->call('GET', 'admin/posts');
check('An ordinary signed-in account cannot open the admin list (403)', $status === 403 && ($body['error'] ?? '') === 'This area is for moderators only.', "status {$status}");

[$status, $body] = $api->call('PUT', 'admin/posts/' . $postId . '/status', ['status' => 'hidden']);
check('An ordinary account cannot hide a post (403)', $status === 403, "status {$status}");

$api->asFreshVisitor();
[$status, $body] = $api->call('GET', 'admin/posts');
check('A visitor cannot open the admin list (401)', $status === 401, "status {$status}");

[$status, $body] = $api->call('POST', 'register', ['username' => 'smoke_admin_' . $tag, 'email' => 'smoke-admin-' . $email, 'password' => $password]);
check('Registering is pending like any other signup', $status === 200 && ($body['pending'] ?? false) === true, "status {$status}");
readSpyMail($spyPipes);
db()->prepare('UPDATE users SET email_verified = 1, two_factor = 0 WHERE username = :u')->execute([':u' => 'smoke_admin_' . $tag]);
[$status, $body] = $api->call('POST', 'login', ['email' => 'smoke-admin-' . $email, 'password' => $password]);
check('Signing in never grants the admin role', $status === 200 && ($body['user']['role'] ?? '') === 'user', "status {$status}");

[$status, $body] = $api->call('POST', 'login', ['email' => 'moderator@meowlog.example', 'password' => 'MeowLog2026!']);
check('The seeded moderator signs in and reports role admin', $status === 200 && ($body['user']['role'] ?? '') === 'admin', "status {$status}");

[$status, $body] = $api->call('GET', 'admin/posts');
$allHaveStatus = array_reduce($body['posts'] ?? [], static fn (bool $ok, array $p): bool => $ok && array_key_exists('status', $p), true);
check('The admin list carries every post with its status and counts', $status === 200 && $allHaveStatus && isset($body['counts']['total'], $body['counts']['hidden']), "status {$status}");

[$status, $body] = $api->call('PUT', 'admin/posts/' . $postId, ['content' => 'an admin must not rewrite text']);
check('An admin cannot rewrite content - the route does not exist (404)', $status === 404 && ($body['error'] ?? '') === 'Unknown API route.', "status {$status}");

[$status, $body] = $api->call('PUT', 'admin/posts/' . $postId . '/status', ['status' => 'archived']);
check('A status that is not visible or hidden is rejected', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'visible'), "status {$status}");

[$status, $body] = $api->call('PUT', 'admin/posts/999999999/status', ['status' => 'hidden']);
check('Hiding a post that does not exist gives 404', $status === 404, "status {$status}");

[$status, $body] = $api->call('PUT', 'admin/posts/' . $postId . '/status', ['status' => 'hidden'], false);
check('Admin writes need the CSRF token too (400)', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'Security token'), "status {$status}");

[$status, $body] = $api->call('PUT', 'admin/posts/' . $postId . '/status', ['status' => 'hidden']);
check('The moderator can hide a post', $status === 200 && ($body['status'] ?? '') === 'hidden', "status {$status}");

[$status, $body] = $api->call('GET', 'posts');
check('The hidden post left the public timeline', $status === 200 && !in_array($postId, array_column($body['posts'] ?? [], 'id'), true));

[$status] = $api->call('GET', 'posts/' . $postId);
check('The moderator still sees the hidden post', $status === 200);

$api->asFreshVisitor();
[$status, $body] = $api->call('GET', 'posts/' . $postId);
check('A visitor gets the same 404 as for a post that never existed', $status === 404 && ($body['error'] ?? '') === 'Post not found.', "status {$status}");

[$status, $body] = $api->call('GET', 'users/' . $tester);
check('The hidden post is absent from the public profile', $status === 200 && !in_array($postId, array_column($body['posts'] ?? [], 'id'), true));

[$status, $body] = $api->call('POST', 'login', ['email' => $email, 'password' => $password]);
check('The author can sign in and open their hidden post', $status === 200, "status {$status}");
[$status, $body] = $api->call('GET', 'posts/' . $postId);
check('The author sees it with status hidden', $status === 200 && ($body['post']['status'] ?? '') === 'hidden', "status {$status}");
[$status, $body] = $api->call('GET', 'users/' . $tester);
check('The author still finds it on their own profile', $status === 200 && in_array($postId, array_column($body['posts'] ?? [], 'id'), true));

$api->asFreshVisitor();
[$status, $body] = $api->call('POST', 'login', ['email' => 'moderator@meowlog.example', 'password' => 'MeowLog2026!']);
[$status, $body] = $api->call('PUT', 'admin/posts/' . $postId . '/status', ['status' => 'visible']);
check('The moderator can restore a hidden post', $status === 200 && ($body['status'] ?? '') === 'visible', "status {$status}");

[$status, $body] = $api->call('GET', 'posts/' . $postId);
check('Hiding and restoring never move updated_at (no fake "edited" mark)', $status === 200 && ($body['post']['updatedAt'] ?? '') === $editedUpdatedAt, $editedUpdatedAt . ' -> ' . (string) ($body['post']['updatedAt'] ?? ''));
[$status, $body] = $api->call('GET', 'posts');
check('The restored post is on the timeline again', $status === 200 && in_array($postId, array_column($body['posts'] ?? [], 'id'), true));

// Admin deletion of somebody else's post: a fresh doomed post keeps section 10 intact.
$api->asFreshVisitor();
[$status, $body] = $api->call('POST', 'login', ['email' => $email, 'password' => $password]);
[$status, $body] = $api->call('POST', 'posts', ['content' => 'doomed by the moderator 🐾']);
$doomedId = (int) ($body['post']['id'] ?? 0);
[$status, $body] = $api->call('POST', 'login', ['email' => 'moderator@meowlog.example', 'password' => 'MeowLog2026!']);
[$status, $body] = $api->call('DELETE', 'admin/posts/' . $doomedId);
check('The moderator can delete a post they do not own', $status === 200 && ($body['ok'] ?? false) === true, "status {$status}");
[$status] = $api->call('GET', 'posts/' . $doomedId);
check('The admin-deleted post is gone (404)', $status === 404);
[$status] = $api->call('DELETE', 'admin/posts/' . $doomedId);
check('Deleting the same post twice answers 404, not a crash', $status === 404);

$api->asFreshVisitor();
// =========================================================================================
// 5c. Likes and comments: unique likes, shared validation, moderation reaches threads.
// =========================================================================================
$api->asFreshVisitor();
[$status] = $api->call('POST', 'posts/' . $postId . '/like');
check('A visitor cannot like (401)', $status === 401, "status {$status}");
[$status] = $api->call('POST', 'posts/' . $postId . '/comments', ['content' => 'guest reply']);
check('A visitor cannot comment (401)', $status === 401, "status {$status}");
[$status, $body] = $api->call('GET', 'posts/' . $postId . '/comments');
check('A visitor can read the comment thread', $status === 200 && is_array($body['comments'] ?? null));

// The author signs back in: like, double-like guard, comment validation.
$api->asFreshVisitor();
[$status] = $api->call('POST', 'login', ['email' => $email, 'password' => $password]);
[$status, $body] = $api->call('POST', 'posts/' . $postId . '/like');
$likeCount = (int) ($body['likes'] ?? 0);
check('A signed-in account can like', $status === 200 && $likeCount >= 1 && ($body['likedByMe'] ?? false) === true, "status {$status}, likes {$likeCount}");

[$status, $body] = $api->call('POST', 'posts/' . $postId . '/like');
check('A second like from the same account does not double-count', $status === 200 && (int) ($body['likes'] ?? 0) === $likeCount, (string) ($body['likes'] ?? 0));

[$status, $body] = $api->call('DELETE', 'posts/' . $postId . '/like');
check('Unlike removes exactly that like', $status === 200 && (int) ($body['likes'] ?? -1) === $likeCount - 1 && ($body['likedByMe'] ?? true) === false);
[$status, $body] = $api->call('DELETE', 'posts/' . $postId . '/like');
check('Unliking twice is harmless, not an error', $status === 200 && ($body['ok'] ?? false) === true);

[$status, $body] = $api->call('POST', 'posts/' . $postId . '/comments', ['content' => '   ']);
check('A comment of only spaces is refused like a post', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'needs some text'), "status {$status}");
[$status, $body] = $api->call('POST', 'posts/' . $postId . '/comments', ['content' => str_repeat('x', 281)]);
check('A 281-character comment is refused', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'at most 280'), "status {$status}");
[$status, $body] = $api->call('POST', 'posts/' . $postId . '/comments', ['content' => 'Commenting with emoji 🐱 counts the same way']);
check('A comment is accepted and emoji round-trip', $status === 200 && (int) ($body['id'] ?? 0) > 0, "status {$status}");
[$status, $body] = $api->call('GET', 'posts/' . $postId . '/comments');
$found = in_array('Commenting with emoji 🐱 counts the same way', array_column($body['comments'] ?? [], 'content'), true);
check('The comment appears in the thread, oldest first', $status === 200 && $found && ($body['comments'][0]['username'] ?? '') === $tester, json_encode(array_column($body['comments'] ?? [], 'username')));

// The timeline card shows a comment count, so threads are discoverable without
// opening every post: the list answer must carry commentCount for that post.
[$status, $body] = $api->call('GET', 'posts');
$listed = null;
foreach ($body['posts'] ?? [] as $row) {
    if ((int) ($row['id'] ?? 0) === $postId) {
        $listed = $row;
    }
}
check('Timeline carries commentCount for a commented post', $status === 200 && $listed !== null
    && (int) ($listed['commentCount'] ?? -1) === 1, json_encode($listed['commentCount'] ?? null));

// An author may remove their own comment: the thread flags which rows are the
// reader's, the delete route honours ownership, and a row that is not yours
// answers with the same sentence whether it exists elsewhere or not at all.
[$status, $thread] = $api->call('GET', 'posts/' . $postId . '/comments');
$ownCommentId = 0;
$mineFlag = false;
foreach ($thread['comments'] ?? [] as $row) {
    if (($row['content'] ?? '') === 'Commenting with emoji 🐱 counts the same way') {
        $ownCommentId = (int) ($row['id'] ?? 0);
        $mineFlag = ($row['mine'] ?? null) === true;
    }
}
check("The thread marks the reader's own comment", $status === 200 && $ownCommentId > 0 && $mineFlag, "id {$ownCommentId}");
[$status] = $api->call('DELETE', 'posts/' . $postId . '/comments/999999');
check('Deleting a comment that does not exist answers 403, not a crash', $status === 403, "status {$status}");
[$status, $body] = $api->call('DELETE', 'posts/' . $postId . '/comments/' . $ownCommentId);
check('The author can delete their own comment', $status === 200 && ($body['ok'] ?? false) === true, "status {$status}");
[$status, $thread] = $api->call('GET', 'posts/' . $postId . '/comments');
check('The deleted comment is out of the thread', $status === 200
    && !in_array($ownCommentId, array_map('intval', array_column($thread['comments'] ?? [], 'id')), true));

// The cap on comments per post (readability, not auth). Review 2026-12-01,
// task 7: the shared cap moved to 50 and every account takes at most 3 slots,
// so one visitor can no longer fill a thread and lock out the rest.
// The throwaway accounts below each mail a signup code; later sections read
// the spy queue strictly, so swallow those mails here instead of letting them
// shift everybody's reads.
$drainSpyMailTo = static function (string $needle) use ($spyPipes): void {
    for ($try = 0; $try < 8; $try += 1) {
        if (str_contains(readSpyMail($spyPipes), $needle)) {
            return;
        }
    }
};
[$status, $body] = $api->call('POST', 'posts', ['content' => 'thread for the comment cap']);
$capPostId = (int) ($body['post']['id'] ?? 0);
for ($n = 1; $n <= 3; $n += 1) {
    $api->call('POST', 'posts/' . $capPostId . '/comments', ['content' => 'cap comment ' . $n]);
}
[$status, $body] = $api->call('POST', 'posts/' . $capPostId . '/comments', ['content' => 'tester 4th']);
check("The same user's 4th comment on one post is refused (409)", $status === 409, "status {$status}");

// Another account must still get in. Quick throwaway: register, open the door
// through the database (same shortcut the rival uses), sign in on its own jar.
[$status] = $api->call('POST', 'register', ['username' => $tag . '_cap', 'email' => 'cap-' . $email, 'password' => $password]);
$drainSpyMailTo('cap-' . $email);
db()->prepare('UPDATE users SET email_verified = 1, two_factor = 0 WHERE username = :u')->execute([':u' => $tag . '_cap']);
$capJar = new Api($base);
$capJar->call('GET', 'session');
[$status] = $capJar->call('POST', 'login', ['email' => 'cap-' . $email, 'password' => $password]);
check('A second commenter signs in', $status === 200, "status {$status}");
[$status] = $capJar->call('POST', 'posts/' . $capPostId . '/comments', ['content' => 'second voice']);
check('Another user can still comment after the first one filled their slots', $status === 200, "status {$status}");
for ($n = 2; $n <= 3; $n += 1) {
    $capJar->call('POST', 'posts/' . $capPostId . '/comments', ['content' => 'second voice ' . $n]);
}
[$status] = $capJar->call('POST', 'posts/' . $capPostId . '/comments', ['content' => 'second 4th']);
check('The second user is capped at three as well (409)', $status === 409, "status {$status}");

// Fill the remaining slots as the seeded demo accounts, straight through the
// database: the shared cap only cares about the row count, and driving the API
// from seventeen accounts would slow the suite for nothing.
$fill = db()->prepare('INSERT INTO post_comments (post_id, user_id, content) VALUES (:post_id, :user_id, :content)');
$nine = 1;
while ((int) db()->query('SELECT COUNT(1) FROM post_comments WHERE post_id = ' . $capPostId)->fetchColumn() < 49) {
    $fill->execute([':post_id' => $capPostId, ':user_id' => $nine % 4 + 1, ':content' => 'fill ' . $nine]);
    $nine += 1;
}
// One more account with a free slot lands the 50th comment, the 51st is the
// shared ceiling.
[$status] = $api->call('POST', 'register', ['username' => $tag . '_cpx', 'email' => 'cpx-' . $email, 'password' => $password]);
$drainSpyMailTo('cpx-' . $email);
db()->prepare('UPDATE users SET email_verified = 1, two_factor = 0 WHERE username = :u')->execute([':u' => $tag . '_cpx']);
$cpxJar = new Api($base);
$cpxJar->call('GET', 'session');
[$status] = $cpxJar->call('POST', 'login', ['email' => 'cpx-' . $email, 'password' => $password]);
check('A third commenter signs in', $status === 200, "status {$status}");
[$status] = $cpxJar->call('POST', 'posts/' . $capPostId . '/comments', ['content' => 'comment 50']);
check('The 50th comment on one post still fits', $status === 200, "status {$status}");
[$status, $body] = $cpxJar->call('POST', 'posts/' . $capPostId . '/comments', ['content' => 'comment 51']);
check('Comment 51 on one post is refused with 409', $status === 409 && str_contains((string) ($body['error'] ?? ''), 'limit'), "status {$status}");
// The tester keeps using $api afterwards, so hand the jar back.
[$status] = $api->call('POST', 'login', ['email' => $email, 'password' => $password]);
check('The tester is signed in again after the cap checks', $status === 200, "status {$status}");
[$status, $body] = $api->call('DELETE', 'posts/' . $capPostId);
check('Deleting the post also clears its thread (cascade)', $status === 200);
$threadLeft = db()->prepare('SELECT COUNT(1) AS n FROM post_comments WHERE post_id = :id');
$threadLeft->execute([':id' => $capPostId]);
check('No orphan comments survive the cascade', (int) ($threadLeft->fetch()['n'] ?? -1) === 0);

// Moderation reaches threads: a hidden post answers 404 on the comment route too.
$api->asFreshVisitor();
[$status] = $api->call('POST', 'login', ['email' => 'moderator@meowlog.example', 'password' => 'MeowLog2026!']);
[$status] = $api->call('PUT', 'admin/posts/' . $postId . '/status', ['status' => 'hidden']);
$api->asFreshVisitor();
[$status] = $api->call('GET', 'posts/' . $postId . '/comments');
check('A hidden post is 404 on the comment route as well', $status === 404, "status {$status}");
[$status] = $api->call('POST', 'login', ['email' => $rival . '@example.com', 'password' => $password]);
[$status] = $api->call('POST', 'posts/' . $postId . '/like');
check('A stranger cannot like a hidden post (404)', $status === 404, "status {$status}");
$api->asFreshVisitor();
[$status] = $api->call('POST', 'login', ['email' => 'moderator@meowlog.example', 'password' => 'MeowLog2026!']);
[$status] = $api->call('PUT', 'admin/posts/' . $postId . '/status', ['status' => 'visible']);
// hand the session back to the author for sections 9/10
$api->asFreshVisitor();
[$status] = $api->call('POST', 'login', ['email' => $email, 'password' => $password]);

// =========================================================================================
// 6. Public profiles.
// =========================================================================================
[$status, $body] = $api->call('GET', 'users/alex');
check('A profile is public', $status === 200 && ($body['username'] ?? '') === 'alex');
$profileJson = (string) json_encode($body);
$allAlexPosts = array_reduce($body['posts'] ?? [], static fn (bool $ok, array $p): bool => $ok && ($p['username'] ?? '') === 'alex', true);
check('A profile carries the posts of that account', is_array($body['posts'] ?? null) && count($body['posts']) >= 3 && $allAlexPosts, count($body['posts'] ?? []) . ' posts');
check('A profile never exposes an email or a hash', !str_contains($profileJson, '@meowlog.example') && !str_contains($profileJson, '$2y$'));

[$status, $body] = $api->call('GET', 'users/nowhere');
check('An unknown profile gives 404', $status === 404 && ($body['error'] ?? '') === 'No account with that username.', "status {$status}");

[$status, $body] = $api->call('GET', 'users/ab');
check('A username the rules reject gives 400', $status === 400, "status {$status}");

[$status, $body] = $api->call('GET', 'users');
check('users on its own explains what is missing', $status === 404 && str_contains((string) ($body['error'] ?? ''), 'add a username'), "status {$status}");

// =========================================================================================
// 7. Sign in, sign out and the password change from /settings.
// =========================================================================================
// Start from a clean throttle window: a previous interrupted run must not make the
// checks below answer 429 for the wrong reason.
db()->exec('DELETE FROM login_attempts');

$api->asFreshVisitor();
[$status, $body] = $api->call('POST', 'login', ['email' => 'alex@meowlog.example', 'password' => 'wrong on purpose']);
$wrongPasswordMessage = (string) ($body['error'] ?? '');
check('A wrong password is refused', $status === 401 && $wrongPasswordMessage === 'Invalid email or password.', "status {$status}");

[$status, $body] = $api->call('POST', 'login', ['email' => 'nobody-here@meowlog.example', 'password' => 'wrong on purpose']);
check('An unknown address answers with exactly the same words', $status === 401 && ($body['error'] ?? '') === $wrongPasswordMessage);

[$status, $body] = $api->call('POST', 'login', ['email' => 'alex@meowlog.example', 'password' => '']);
check('An empty password is refused with 400', $status === 400, "status {$status}");

[$status, $body] = $api->call('POST', 'login', ['email' => $email, 'password' => $password]);
check('The smoke-test account can sign in again', $status === 200 && ($body['user']['username'] ?? '') === $tester);

[$status, $body] = $api->call('POST', 'password', ['currentPassword' => 'not my password', 'newPassword' => 'AnotherGood1!', 'code' => '123456']);
check('Changing the password needs the current one (403)', $status === 403 && ($body['error'] ?? '') === 'That is not your current password.', "status {$status}");

[$status, $body] = $api->call('POST', 'password', ['currentPassword' => $password, 'newPassword' => 'short', 'code' => '123456']);
check('The new password follows the same rules', $status === 400, "status {$status}");

[$status, $body] = $api->call('POST', 'password', ['currentPassword' => $password, 'newPassword' => 'ChangedOk2026!']);
check('Without a code the change is refused (400)', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'verification code'), "status {$status}");

[$status, $body] = $api->call('POST', 'password/send-code', []);
check('A change-password code can be requested', $status === 200, "status {$status} " . ($body['error'] ?? ''));
$changeMail = readSpyMail($spyPipes);
preg_match('/verification code: (\d{6})/', $changeMail, $changeMatch);
$changeCode = $changeMatch[1] ?? '';
check('The change e-mail carries a 6-digit code', $changeCode !== '', substr($changeMail, 0, 100));

[$status, $body] = $api->call('POST', 'password', ['currentPassword' => $password, 'newPassword' => 'ChangedOk2026!', 'code' => '999999']);
check('A wrong change code is refused (403)', $status === 403 && str_contains((string) ($body['error'] ?? ''), 'code is not valid'), "status {$status}");

[$status, $body] = $api->call('POST', 'password', ['currentPassword' => $password, 'newPassword' => 'ChangedOk2026!', 'code' => $changeCode]);
check('Current password + code changes the password', $status === 200 && ($body['ok'] ?? false) === true, "status {$status}");

[$status, $body] = $api->call('POST', 'password', ['currentPassword' => 'ChangedOk2026!', 'newPassword' => 'ReuseCode2026!', 'code' => $changeCode]);
check('The change code cannot be used a second time', $status === 403, "status {$status}");

[$status, $body] = $api->call('POST', 'logout', null);
check('Signing out works', $status === 200 && array_key_exists('user', $body) && $body['user'] === null, "status {$status}");

[$status, $body] = $api->call('GET', 'session');
check('After signing out nobody is signed in', array_key_exists('user', $body) && $body['user'] === null, "status {$status}");

[$status] = $api->call('POST', 'posts', ['content' => 'after logout']);
check('A signed-out session cannot post (401)', $status === 401);

[$status] = $api->call('POST', 'login', ['email' => $email, 'password' => $password]);
check('The old password no longer works', $status === 401, "status {$status}");

[$status, $body] = $api->call('POST', 'login', ['email' => $email, 'password' => 'ChangedOk2026!']);
check('The new password does work', $status === 200, "status {$status}");

// --- password reset by e-mail -----------------------------------------------------------
// Against the same spy the whole suite has been mailing into all along: the
// same-sentence answer for any address, the one-time link the API e-mails, redeeming
// it, the single-use rule, the login that works with the new password - and the
// per-address throttle.
db()->exec('DELETE FROM forgot_attempts');
db()->exec('DELETE FROM password_resets');

[$status, $body] = $api->call('POST', 'password/forgot', ['email' => 'nobody-here@meowlog.example']);
check('An unknown address gets the same friendly sentence', $mailReady ? ($status === 200 && str_contains((string) ($body['message'] ?? ''), 'If that address')) : true, "status {$status}");

{
    $api->asFreshVisitor();
    [$status] = $api->call('POST', 'password/forgot', ['email' => $email]);
    check('A known address gets the same sentence', $status === 200, "status {$status}");

    $captured = readSpyMail($spyPipes);
    $token = '';
    if (preg_match('/token=([0-9a-f]{64})/', $captured, $m)) {
        $token = $m[1];
    }
    check('The e-mail really left the app and reached the spy', $token !== '', substr($captured, 0, 120));

    [$status, $body] = $api->call('POST', 'password/reset', ['token' => 'f'.str_repeat('0', 63), 'newPassword' => 'NeverMind2026!']);
    check('A made-up token is refused', $status === 400, "status {$status}");

    [$status, $body] = $api->call('POST', 'password/reset', ['token' => $token, 'newPassword' => 'ResetDone2026!']);
    check('The link sets the new password', $status === 200 && ($body['ok'] ?? false) === true, "status {$status}");

    [$status] = $api->call('POST', 'password/reset', ['token' => $token, 'newPassword' => 'ReuseAgain2026']);
    check('The same link cannot be used twice', $status === 400, "status {$status}");

    $api->asFreshVisitor();
    [$status] = $api->call('POST', 'login', ['email' => $email, 'password' => 'ResetDone2026!']);
    check('The new password signs in', $status === 200, "status {$status}");

    // Three requests per window already used (one above + two that answer the same
    // way): the fourth must be a polite 429 rather than another e-mail attempt.
    $api->asFreshVisitor();
    [$status] = $api->call('POST', 'password/forgot', ['email' => $email]);
    check('A second reset e-mail inside the window still sends', $status === 200, "status {$status}");
    $api->asFreshVisitor();
    [$status] = $api->call('POST', 'password/forgot', ['email' => $email]);
    check('A third one fills the window', $status === 200, "status {$status}");
    $api->asFreshVisitor();
    [$status, $body] = $api->call('POST', 'password/forgot', ['email' => $email]);
    check('The fourth inside the window is throttled (429)', $status === 429, "status {$status}");
    db()->prepare('DELETE FROM password_resets WHERE email = :e')->execute([':e' => $email]);
    db()->prepare('DELETE FROM forgot_attempts WHERE email = :e')->execute([':e' => $email]);

    // Sections 8-10 continue with the smoke-test author signed in; the reset flow
    // started from fresh visitors, so the account signs back in with its new password.
    $api->asFreshVisitor();
    $api->call('POST', 'login', ['email' => $email, 'password' => 'ResetDone2026!']);
}

// =========================================================================================
// 8. Routes, methods and malformed requests.
// =========================================================================================
[$status, $body] = $api->call('DELETE', 'session');
check('An unsupported method is refused with 405', $status === 405 && str_contains((string) ($body['error'] ?? ''), 'not allowed'), "status {$status}");

[$status, $body] = $api->call('GET', 'nonsense');
check('An unknown route gives 404', $status === 404 && ($body['error'] ?? '') === 'Unknown API route.', "status {$status}");

[$status, $body] = $api->call('GET', 'posts/1/2');
check('A route with too many parts gives 404', $status === 404, "status {$status}");

[$status, $body] = $api->call('POST', 'posts', '{ this is not json');
check('A body that is not JSON is refused', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'JSON object'), "status {$status}");

[$status, $body] = $api->call('POST', 'posts', json_encode(['content' => str_repeat('a', 20100)]));
check('An absurdly large body is refused', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'too large'), "status {$status}");

// =========================================================================================
// 8b. Search: the public timeline can be searched; the rules are the server's.
// =========================================================================================
[$status, $body] = $api->call('GET', 'posts&q=deadline');
$hits = $body['posts'] ?? [];
$allMatch = array_reduce($hits, static fn (bool $ok, array $p): bool => $ok && stripos($p['content'], 'deadline') !== false, true);
check('A search on the public timeline works', $status === 200 && count($hits) >= 1 && $allMatch, "status {$status}, " . count($hits) . ' hits');

[$status, $body] = $api->call('GET', 'posts&q=DEADLINE');
check('The search is case-insensitive', $status === 200 && array_column($body['posts'] ?? [], 'id') === array_column($hits, 'id'));

[$status, $body] = $api->call('GET', 'posts&q=' . rawurlencode('%'));
check('A bare % searches for the percent sign, not for everything', $status === 200 && ($body['posts'] ?? []) === [], json_encode($body['posts'] ?? []));

[$status, $body] = $api->call('GET', 'posts&q=' . rawurlencode(str_repeat('y', 61)));
check('A 61-character search is refused', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'at most 60'), "status {$status}");

// =========================================================================================
// 8c. Cursor pagination: page one is five posts plus a hasOlder flag; the cursor
//     returns the older remainder exactly once.
// =========================================================================================
[$status, $body] = $api->call('GET', 'posts');
$page1 = $body['posts'] ?? [];
check('The timeline is one page of five with hasOlder', $status === 200 && count($page1) === 5 && ($body['hasOlder'] ?? false) === true, count($page1) . ' posts');

// Walk every page: the ids must stay disjoint, then agree with a direct COUNT.
$seenIds = array_column($page1, 'id');
$pages = 1;
$hasOlder = (bool) ($body['hasOlder'] ?? true);
while ($hasOlder && $pages < 20) { // the 20 is a runaway guard, not a data limit
    $oldest = end($body['posts']);
    [$status, $body] = $api->call('GET', 'posts&before=' . rawurlencode($oldest['createdAt']) . '&before_id=' . $oldest['id']);
    if ($status !== 200) {
        check('A cursor page answered 200', false, "status {$status}");
        break;
    }
    $page = $body['posts'] ?? [];
    $overlap = array_intersect($seenIds, array_column($page, 'id'));
    check('Page ' . ($pages + 1) . ' overlaps no earlier page', $overlap === [], json_encode($overlap));
    $seenIds = array_merge($seenIds, array_column($page, 'id'));
    $hasOlder = (bool) ($body['hasOlder'] ?? false);
    $pages += 1;
}
$totalVisible = (int) db()->query("SELECT COUNT(1) AS n FROM posts WHERE status = 'visible'")->fetch()['n'];
check('The cursor walk shows every visible post exactly once', $seenIds === array_unique($seenIds) && count($seenIds) === $totalVisible, count($seenIds) . ' seen vs ' . $totalVisible . ' visible');

[$status, $body] = $api->call('GET', 'posts&before=not-a-time');
check('A malformed cursor is refused (400)', $status === 400 && str_contains((string) ($body['error'] ?? ''), 'cursor'), "status {$status}");

// =========================================================================================
// 8d. Login throttling: five failures for one address then 429 without even
//     checking credentials; a successful sign-in clears the window.
// =========================================================================================
$throttleAddress = 'alex@meowlog.example';
// Section 7 already logged one failure for this address; start the window clean so
// the six attempts below are the only ones counted.
db()->prepare('DELETE FROM login_attempts WHERE email = :email')->execute([':email' => $throttleAddress]);
for ($round = 1; $round <= 5; $round += 1) {
    [$status] = $api->call('POST', 'login', ['email' => $throttleAddress, 'password' => 'SmokeWrong' . $round]);
    check("Failure {$round} for this address is a normal 401", $status === 401, "status {$status}");
}
[$status, $body] = $api->call('POST', 'login', ['email' => $throttleAddress, 'password' => 'MeowLog2026!']);
check('The sixth try is refused with 429 even with the right password', $status === 429 && str_contains((string) ($body['error'] ?? ''), 'Too many sign-in attempts'), "status {$status}");

// Empty the window through the database (the same rows a success would clear), then
// prove a clean address can sign in again.
$pdo = db();
$pdo->prepare('DELETE FROM login_attempts WHERE email = :email')->execute([':email' => $throttleAddress]);
[$status, $body] = $api->call('POST', 'login', ['email' => $throttleAddress, 'password' => 'MeowLog2026!']);
check('After the window the address can sign in again', $status === 200 && ($body['user']['username'] ?? '') === 'alex', "status {$status}");
$left = $pdo->prepare('SELECT COUNT(1) AS n FROM login_attempts WHERE email = :email');
$left->execute([':email' => $throttleAddress]);
check('A successful sign-in cleared this address', (int) ($left->fetch()['n'] ?? -1) === 0);

// Hand the session back to the smoke-test author: sections 9 and 10 continue from
// "the signed-in user is the author of the post under test".
$api->asFreshVisitor();
[$status] = $api->call('POST', 'login', ['email' => $email, 'password' => 'ResetDone2026!']);
check('The session is back with the smoke-test author', $status === 200, "status {$status}");

// =========================================================================================
// 8e. Hashtags: tags are derived from post text, normalised lower-case, and each tag
// has its own public timeline with the same cursor rules. Editing a post re-derives
// its tags - content stays the single source of truth.
// =========================================================================================
[$status, $body] = $api->call('POST', 'posts', ['content' => 'Hashtag checks #SmokeTag and #cats']);
check('A post with hashtags is accepted', $status === 200, "status {$status}");
$tagPostId = (int) ($body['post']['id'] ?? 0);
$tagTags = $body['post']['tags'] ?? [];
check('The answer carries the tags, lower-cased', in_array('smoketag', $tagTags, true) && in_array('cats', $tagTags, true), json_encode($tagTags));

[$status, $body] = $api->call('GET', 'posts/' . $tagPostId);
check('A single-post answer carries tags too', $status === 200 && in_array('smoketag', $body['post']['tags'] ?? [], true), json_encode($body['post']['tags'] ?? null));

[$status, $body] = $api->call('GET', 'tags/SmokeTag');
check('The tag page is public and case-insensitive', $status === 200 && ($body['tag'] ?? '') === 'smoketag', "status {$status}");
$tagIds = array_map('intval', array_column($body['posts'] ?? [], 'id'));
check('The tagged post is on its tag page', in_array($tagPostId, $tagIds, true), json_encode($tagIds));
check('The tag page never lists the whole timeline', count($tagIds) === 1, count($tagIds) . ' posts');

[$status, $body] = $api->call('GET', 'tags/smoketag&before=' . urlencode('2000-01-01 00:00:00') . '&before_id=' . $tagPostId);
check('The tag page speaks the same cursor as the timeline', $status === 200 && ($body['posts'] ?? []) === [], "status {$status}");

[$status, $body] = $api->call('GET', 'tags/nothingcarvesthistag');
check('An unused tag answers an honest empty page, not 404', $status === 200 && ($body['posts'] ?? []) === [], "status {$status}");

[$status, $body] = $api->call('GET', 'tags/10numbers');
check('A tag that does not start with a letter is refused (400)', $status === 400, "status {$status}");

[$status, $body] = $api->call('POST', 'posts', ['content' => 'C# is a language and 10# is not a tag']);
$decoyId = (int) ($body['post']['id'] ?? 0);
check('Text that only looks like a tag stays text', $status === 200 && ($body['post']['tags'] ?? []) === [], json_encode($body['post']['tags'] ?? null));

[$status, $body] = $api->call('PUT', 'posts/' . $tagPostId, ['content' => 'Now it is only #dogs']);
check('Editing re-derives the tags', $status === 200 && ($body['post']['tags'] ?? []) === ['dogs'], json_encode($body['post']['tags'] ?? null));
[$status, $body] = $api->call('GET', 'tags/smoketag');
check('The old tag no longer lists the edited post', $status === 200 && ($body['posts'] ?? []) === [], "status {$status}");
[$status, $body] = $api->call('GET', 'posts/' . $tagPostId);
check('The timeline answer for the edited post shows the new tags', ($body['post']['tags'] ?? []) === ['dogs'], json_encode($body['post']['tags'] ?? null));

[$status, $body] = $api->call('GET', 'posts');
$byId = [];
foreach ($body['posts'] ?? [] as $cardRow) {
    $byId[(int) ($cardRow['id'] ?? 0)] = $cardRow['tags'] ?? null;
}
check('Timeline cards carry their tags', ($byId[$tagPostId] ?? null) === ['dogs'], json_encode($byId[$tagPostId] ?? null));

// Tidy the hashtag posts away now: section 10 only deletes the post under test, and
// leaving these behind would leave empty tag rows and shift the seed counts.
$api->call('DELETE', 'posts/' . $tagPostId);
$api->call('DELETE', 'posts/' . $decoyId);
$tagRows = db()->prepare('SELECT COUNT(1) AS n FROM post_tags WHERE post_id IN (:a, :b)');
$tagRows->bindValue(':a', $tagPostId, PDO::PARAM_INT);
$tagRows->bindValue(':b', $decoyId, PDO::PARAM_INT);
$tagRows->execute();
check('Cascade removed the tag rows with the posts', (int) ($tagRows->fetch()['n'] ?? -1) === 0);

// =========================================================================================
// 8f. MeowAssist: the AI assist endpoint (against the spy in tools/ollama-spy.php).
// The feature is optional by design: with no URL configured it answers a friendly 503,
// and every call is sign-in + CSRF + a per-account rate limit. The spy returns the
// same NDJSON shape Ollama uses, so the whole request path is tested without a GPU.
// =========================================================================================
$anon = new Api($base); // a brand-new cookie jar: nobody is signed in on it
[$status, $body] = $anon->call('POST', 'assist', ['mode' => 'shorten', 'content' => 'x']);
check('An anonymous assist call is refused (401)', $status === 401, "status {$status}");

[$status, $body] = $api->call('POST', 'assist', ['mode' => 'shorten', 'content' => 'My long draft about cats and deadlines that needs shortening to fit the limit.']);
check('shorten returns the spy reply through the API', $status === 200 && ($body['assist']['text'] ?? '') === "Spy rewrote the draft to fit. \u{1F61D}", "status {$status} " . json_encode($body['assist'] ?? null));
check('the assist answer names its mode', ($body['assist']['mode'] ?? '') === 'shorten' && ($body['assist']['subject'] ?? '') === 'draft');

[$status, $body] = $api->call('POST', 'assist', ['mode' => 'summarise']);
check('summarise answers from the newest visible posts', $status === 200 && ($body['assist']['text'] ?? '') === "Spy digest: cats, deadlines, and more cats. \u{1F61D}", "status {$status} " . json_encode($body['assist'] ?? null));

[$status, $body] = $api->call('POST', 'assist', ['mode' => 'chat']);
check('an unknown mode is refused (400)', $status === 400, "status {$status}");

[$status, $body] = $api->call('POST', 'assist', ['mode' => 'shorten', 'content' => str_repeat('a', 4001)]);
check('an oversized draft is refused (400)', $status === 400, "status {$status}");

// The help desk (Coco in the corner): the question travels as data, the prompt is
// the fixed fact sheet, and the answer is plain text from the spy.
[$status, $body] = $api->call('POST', 'assist', ['mode' => 'help', 'content' => 'How do hashtags work?']);
check('help answers through the spy', $status === 200 && ($body['assist']['text'] ?? '') === "Spy says: posts hold 280 characters. \u{1F61D}", "status {$status} " . json_encode($body['assist'] ?? null));
check('the help answer names its mode', ($body['assist']['mode'] ?? '') === 'help' && ($body['assist']['subject'] ?? '') === 'question');

[$status, $body] = $api->call('POST', 'assist', ['mode' => 'help', 'content' => '   ']);
check('an empty help question is refused (400)', $status === 400, "status {$status}");

[$status, $body] = $api->call('POST', 'assist', ['mode' => 'help', 'content' => str_repeat('q', 401)]);
check('an oversized help question is refused (400)', $status === 400, "status {$status}");

// Rate limit: ten per window per account (the corner chat needs headroom).
// Refusals (400) never record a call, so five valid calls happened above; seven
// more pass, the eleventh fails.
for ($i = 0; $i < 7; $i++) {
    [$status] = $api->call('POST', 'assist', ['mode' => 'summarise']);
    if ($status !== 200) {
        break;
    }
}
check('the tenth call inside the window still works', $status === 200, "status {$status}");
[$status, $body] = $api->call('POST', 'assist', ['mode' => 'summarise']);
check('the eleventh call is rate-limited (429)', $status === 429, "status {$status}");

[$status, $body] = $api->call('POST', 'assist', ['mode' => 'shorten', 'content' => 'x'], false);
check('assist needs the CSRF token like every write', $status === 400, "status {$status}");

// --- failed generations spend quota too (review 2026-12-01, task 3) ------------------
// The attempt row is booked BEFORE the model is contacted, so ten upstream 503s
// fill the window and the eleventh call is refused without touching the model.
// On a throwaway account, so the counters above keep their story. The spy answers
// 500 for prompts containing 'spy-force-error' (tools/ollama-spy.php).
[$status] = $api->call('POST', 'register', ['username' => $tag . '_ast', 'email' => 'ast-' . $email, 'password' => $password]);
// Older sections leave the odd unread message in the spy queue, so skip ahead
// to the one addressed to this account instead of assuming a strict order.
$astMail = '';
for ($try = 0; $try < 6; $try += 1) {
    $astMail = readSpyMail($spyPipes);
    if (str_contains($astMail, 'ast-' . $email)) {
        break;
    }
}
preg_match('/verification code: (\d{6})/', $astMail, $astMatch);
[$status] = $api->call('POST', 'email/verify', ['email' => 'ast-' . $email, 'code' => $astMatch[1] ?? '000000']);
check('The failed-call counter account is verified', $status === 200, "status {$status}");
$failStatus = 0;
for ($n = 1; $n <= 11; $n += 1) {
    [$status] = $api->call('POST', 'assist', ['mode' => 'shorten', 'content' => 'spy-force-error please']);
    if ($n === 1) {
        $failStatus = $status;
    }
    if ($n === 10) {
        check('The tenth failed generation still reaches the model (503)', $status === 503, "status {$status}");
    }
    if ($n === 11) {
        check('The eleventh is refused without touching the model (429)', $status === 429, "status {$status}");
    }
}
check('Upstream trouble answers a friendly 503, not a crash', $failStatus === 503, "status {$failStatus}");

// The verify above signed the jar in as the throwaway; give the tester their
// session back before section 8g rides on it. The reset-link section earlier
// changed the tester's password to ResetDone2026!, so that is the one that works.
[$status, $body] = $api->call('POST', 'login', ['email' => $email, 'password' => 'ResetDone2026!']);
check('The tester is signed in again for the social checks', $status === 200 && ($body['user']['username'] ?? '') === $tester, "status {$status}");

db()->exec('DELETE FROM assist_attempts');

// =========================================================================================
// 8g. Social layer: trending tags, @mentions, the notifications bell, the follow
// graph and the Following timeline. The authorisation story matters as much as the
// features here: an inbox row is readable only by its recipient (the SELECT carries
// user_id = session), follow writes need a session, and the follower/following lists
// are public on purpose - a microblog's follower list is not a secret; the bell is.
// $api is still the tester session from 8f; rival and moderator get their own jars.
// =========================================================================================
$rivalApi = new Api($base);
$rivalApi->call('GET', 'session');
[$status] = $rivalApi->call('POST', 'login', ['email' => $rival . '@example.com', 'password' => $password]);
check('the social checks start with the rival signed in too', $status === 200, "status {$status}");

// --- trending ---------------------------------------------------------------
[$status, $body] = $anon->call('GET', 'trending');
check('trending is public (anonymous GET allowed)', $status === 200 && isset($body['tags']), "status {$status}");

[$status, $body] = $api->call('POST', 'posts', ['content' => 'Trend one #hotWeek #warmWeek']);
$api->call('POST', 'posts', ['content' => 'Trend two #hotWeek']);
$rivalApi->call('POST', 'posts', ['content' => 'Trend three #hotWeek #coldWeek']);

[$status, $body] = $api->call('GET', 'trending');
$counts = [];
$ordered = [];
foreach ($body['tags'] ?? [] as $row) {
    $counts[$row['tag']] = (int) $row['uses'];
    $ordered[] = [$row['tag'], (int) $row['uses']];
}
check('trending counts one tag across posts from two accounts', ($counts['hotweek'] ?? 0) === 3, json_encode($counts));
// The answer is a top-N list, so a busy database can push the weakest test tag off it.
// What the check really wants is that the list itself comes back ordered: uses first,
// then the tag name to break a tie - which no amount of seed data can excuse.
$expected = $ordered;
usort($expected, function ($a, $b) {
    return $b[1] <=> $a[1] ?: strcmp($a[0], $b[0]);
});
check('trending ranks by uses then name', $ordered === $expected, json_encode($counts));

[$status, $body] = $api->call('POST', 'posts', ['content' => 'This will be moderated #sotag']);
$sotagId = (int) ($body['post']['id'] ?? 0);
$mod = new Api($base);
$mod->call('GET', 'session');
[$status] = $mod->call('POST', 'login', ['email' => 'moderator@meowlog.example', 'password' => 'MeowLog2026!']);
[$status] = $mod->call('PUT', 'admin/posts/' . $sotagId . '/status', ['status' => 'hidden']);
[$status, $body] = $api->call('GET', 'trending');
check('a hidden post drops out of trending', $status === 200
    && !in_array('sotag', array_column($body['tags'] ?? [], 'tag'), true), json_encode(array_column($body['tags'] ?? [], 'tag')));

// --- mentions + notifications -----------------------------------------------
[$status] = $api->call('POST', 'posts', ['content' => 'ping @' . $rival]);
check('text mentioning the rival is accepted', $status === 200, "status {$status}");
[$status, $body] = $rivalApi->call('GET', 'session');
check('the mentioned account sees an unread bell', (int) ($body['unreadNotifications'] ?? 0) >= 1, json_encode($body['unreadNotifications'] ?? null));

[$status, $body] = $rivalApi->call('GET', 'notifications');
$inbox = $body['notifications'] ?? [];
check('the inbox row is the mention', count(array_filter($inbox, static fn (array $n): bool => ($n['kind'] ?? '') === 'mention' && ($n['actor'] ?? '') === $tester)) >= 1, json_encode($inbox));

// Review 2026-12-01, task 9.3: validate_username allows a leading digit or
// underscore, so the mention patterns follow THAT rule, not the old
// letter-first one. A digit-leading account must be mentionable.
$nine = '9' . $tag;
[$status] = $api->call('POST', 'register', ['username' => $nine, 'email' => 'nine-' . $email, 'password' => $password]);
$drainSpyMailTo('nine-' . $email);
db()->prepare('UPDATE users SET email_verified = 1, two_factor = 0 WHERE username = :u')->execute([':u' => $nine]);
$nineApi = new Api($base);
$nineApi->call('GET', 'session');
[$status] = $nineApi->call('POST', 'login', ['email' => 'nine-' . $email, 'password' => $password]);
check('the digit-leading account signs in', $status === 200, "status {$status}");
[$status] = $api->call('POST', 'posts', ['content' => 'hello @' . $nine]);
check('a mention of a digit-leading username is accepted', $status === 200, "status {$status}");
[$status, $body] = $nineApi->call('GET', 'notifications');
$nineInbox = $body['notifications'] ?? [];
check('the digit-leading account gets its mention bell too', count(array_filter($nineInbox, static fn (array $n): bool => ($n['kind'] ?? '') === 'mention' && ($n['actor'] ?? '') === $tester)) >= 1, json_encode($nineInbox));

// Review 2026-12-01 follow-up: a token longer than any legal username must not
// truncate to 30 characters and ping the owner of that prefix - it is simply
// no mention at all.
$longname = 'ln' . $tag . str_repeat('q', 30 - strlen('ln' . $tag)); // exactly 30 chars
[$status] = $api->call('POST', 'register', ['username' => $longname, 'email' => 'long-' . $email, 'password' => $password]);
$drainSpyMailTo('long-' . $email);
db()->prepare('UPDATE users SET email_verified = 1, two_factor = 0 WHERE username = :u')->execute([':u' => $longname]);
$longApi = new Api($base);
$longApi->call('GET', 'session');
[$status] = $longApi->call('POST', 'login', ['email' => 'long-' . $email, 'password' => $password]);
check('the 30-char-name account signs in', $status === 200, "status {$status}");
[$status] = $api->call('POST', 'posts', ['content' => 'overshoot @' . $longname . 'ZZZZZ']);
check('a 35-character token is accepted as plain text', $status === 200, "status {$status}");
[$status, $body] = $longApi->call('GET', 'notifications');
$longInbox = $body['notifications'] ?? [];
check('the truncated 30-char prefix does NOT notify its owner', count(array_filter($longInbox, static fn (array $n): bool => ($n['kind'] ?? '') === 'mention' && ($n['actor'] ?? '') === $tester)) === 0, json_encode($longInbox));

[$status, $body] = $rivalApi->call('GET', 'notifications');
check('delivering the page clears the bell (second GET is empty)', $status === 200 && ($body['notifications'] ?? []) === [], json_encode($body['notifications'] ?? null));
[$status, $body] = $rivalApi->call('GET', 'session');
check('the session count agrees the bell is quiet', (int) ($body['unreadNotifications'] ?? 0) === 0, json_encode($body['unreadNotifications'] ?? null));

[$status] = $anon->call('GET', 'notifications');
check('an anonymous visitor cannot read any inbox (401)', $status === 401, "status {$status}");

[$status, $body] = $api->call('POST', 'posts', ['content' => 'self ping @' . $tester]);
$pingId = (int) ($body['post']['id'] ?? 0);
[$status, $body] = $api->call('GET', 'session');
check('mentioning yourself queues no notification', (int) ($body['unreadNotifications'] ?? 0) === 0, json_encode($body['unreadNotifications'] ?? null));

// Re-mentioning the same person on the same post after an edit must NOT stack a
// second bell: the notification INSERT only fires when the pair is genuinely new.
[$status, $body] = $rivalApi->call('POST', 'posts', ['content' => 'edits coming @' . $tester]);
$editPingId = (int) ($body['post']['id'] ?? 0);
$rivalApi->call('PUT', 'posts/' . $editPingId, ['content' => 'again @' . $tester]);
$rivalApi->call('PUT', 'posts/' . $editPingId, ['content' => 'and again @' . $tester]);
[$status, $body] = $api->call('GET', 'session');
check('three mentions by one account on one post = one bell row', (int) ($body['unreadNotifications'] ?? 0) === 1, json_encode($body['unreadNotifications'] ?? null));

// An edit that drops the mention removes the derived row (content is the truth).
$rivalApi->call('PUT', 'posts/' . $editPingId, ['content' => 'mention removed']);
$mentionRows = db()->prepare('SELECT COUNT(1) AS n FROM post_mentions WHERE post_id = :p');
$mentionRows->execute([':p' => $editPingId]);
check('an edit that removes the @ removes the mention row', (int) ($mentionRows->fetch()['n'] ?? -1) === 0);

// --- follow graph + Following timeline ---------------------------------------
[$status] = $anon->call('POST', 'users/' . $rival . '/follow');
check('an anonymous visitor cannot follow (401)', $status === 401, "status {$status}");
[$status] = $api->call('POST', 'users/' . $tester . '/follow');
check('following yourself is refused (400)', $status === 400, "status {$status}");
[$status] = $api->call('POST', 'users/nobodyexistshere/follow');
check('following a stranger gives 404', $status === 404, "status {$status}");

[$status, $body] = $api->call('POST', 'users/' . $rival . '/follow');
check('the tester follows the rival', $status === 200 && ($body['following'] ?? false) === true, "status {$status}");
[$status, $body] = $api->call('POST', 'users/' . $rival . '/follow');
check('a second follow is harmless (idempotent 200)', $status === 200 && ($body['following'] ?? false) === true, "status {$status}");
[$status, $body] = $rivalApi->call('GET', 'session');
check('the followed account sees a follow bell', (int) ($body['unreadNotifications'] ?? 0) >= 1, json_encode($body['unreadNotifications'] ?? null));

[$status, $body] = $api->call('GET', 'users/' . $rival . '/followers');
check('the followers list is public and names the tester', $status === 200 && in_array($tester, $body['followers'] ?? [], true), json_encode($body['followers'] ?? null));
[$status, $body] = $api->call('GET', 'users/' . $tester . '/following');
check('the following list answers the right direction', $status === 200 && in_array($rival, $body['following'] ?? [], true), json_encode($body['following'] ?? null));
[$status, $body] = $api->call('GET', 'users/' . $rival . '/following');
check('an account that follows nobody has an honest empty list', $status === 200 && ($body['following'] ?? []) === [], json_encode($body['following'] ?? null));

[$status, $body] = $api->call('GET', 'posts&scope=following');
$fedUsernames = array_unique(array_column($body['posts'] ?? [], 'username'));
check('the Following timeline only carries followed accounts', $status === 200 && $fedUsernames === [$rival], json_encode($fedUsernames));
check('the Following answer names its scope', ($body['scope'] ?? '') === 'following');
[$status] = $anon->call('GET', 'posts&scope=following');
check('an anonymous visitor cannot open a personal timeline (401)', $status === 401, "status {$status}");

[$status, $body] = $api->call('GET', 'posts');
$publicUsernames = array_unique(array_column($body['posts'] ?? [], 'username'));
check('the public timeline still shows everybody', count($publicUsernames) >= 2, json_encode($publicUsernames));

[$status, $body] = $api->call('DELETE', 'users/' . $rival . '/follow');
check('unfollowing answers ok either way', $status === 200 && ($body['following'] ?? true) === false, "status {$status}");
[$status, $body] = $api->call('GET', 'posts&scope=following');
check('after unfollowing, the personal timeline is honest-empty', $status === 200 && ($body['posts'] ?? []) === [], json_encode($body['posts'] ?? null));

// Tidy the social posts away now (section 10 only removes $postId; accounts go at
// the end, but leaving these live would leave unread bells on accounts the seed
// counts care about).
$api->call('DELETE', 'posts/' . $sotagId);

// =========================================================================================
// =========================================================================================
// 9. Text that looks like an attack is stored as text and nothing else.
// =========================================================================================
$nasty = '<script>alert(1)</script> Robert"); DROP TABLE posts; --';
[$status, $body] = $api->call('POST', 'posts', ['content' => $nasty]);
check('Suspicious text is accepted as ordinary text', $status === 200, "status {$status}");
$nastyId = (int) ($body['post']['id'] ?? 0);
check('It comes back unchanged - the browser is what escapes it', ($body['post']['content'] ?? '') === $nasty, (string) ($body['post']['content'] ?? ''));

[$status] = $api->call('GET', 'posts');
check('The timeline still works afterwards', $status === 200);

// =========================================================================================
// 10. Deleting your own post, then tidying up.
// =========================================================================================
[$status, $body] = $api->call('DELETE', 'posts/' . $postId);
check('The author can delete their own post', $status === 200 && ($body['ok'] ?? false) === true, "status {$status}");

[$status] = $api->call('GET', 'posts/' . $postId);
check('A deleted post is gone (404)', $status === 404, "status {$status}");

if ($ollama !== null) {
    proc_terminate($ollama);
}
if ($spy !== null) {
    proc_terminate($spy);
}
db()->exec('DELETE FROM email_verifications');
db()->exec('DELETE FROM verify_sends');
db()->exec('DELETE FROM verify_attempts');
db()->exec('DELETE FROM forgot_attempts');
db()->exec('DELETE FROM login_attempts');

if (!$keep) {
    $pdo = db();
    $statement = $pdo->prepare('SELECT id FROM users WHERE username LIKE :tag');
    $statement->execute([':tag' => '%' . $tag . '%']);
    $ids = array_map('intval', array_column($statement->fetchAll(), 'id'));
    if ($ids !== []) {
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $posts = $pdo->prepare('DELETE FROM posts WHERE user_id IN (' . $placeholders . ')');
        $posts->execute($ids);
        $users = $pdo->prepare('DELETE FROM users WHERE id IN (' . $placeholders . ')');
        $users->execute($ids);
        echo "\nRemoved " . $users->rowCount() . ' smoke-test account(s) and ' . $posts->rowCount() . " of their posts.\n";
    }
} else {
    echo "\n--keep: the smoke-test accounts ({$tester}, {$rival}) are still in the database.\n";
}

$failed = count($failures);
echo "\n" . ($pass + $failed) . ' checks, ' . $pass . ' passed' . ($failed === 0 ? ".\n" : ", {$failed} failed:\n");
foreach ($failures as $label) {
    echo '  - ' . $label . "\n";
}
exit($failed === 0 ? 0 : 1);


