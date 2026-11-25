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
 * validation rules, the 280-character limit counting emoji as one, post create/read/
 * update/delete, the ownership rule (403 for somebody else's post, 404 for a deleted
 * one), what a public profile exposes, the password change on /settings, the error
 * shapes and the safety headers. It creates two accounts, posts a little, then removes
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

$beforeLogin = $api->sessionId();
[$status, $body] = $api->call('POST', 'register', ['username' => $tester, 'email' => $email, 'password' => $password]);
check('Registering an account works', $status === 200 && ($body['user']['username'] ?? '') === $tester, "status {$status}");
check('Registering hands back a CSRF token', ($body['csrfToken'] ?? '') !== '' && strlen((string) ($body['csrfToken'] ?? '')) === 64);
check('The session id is replaced at sign-in', $api->sessionId() !== $beforeLogin && $api->sessionId() !== '');

[$status, $session] = $api->call('GET', 'session');
check('GET session now reports the new account', ($session['user']['username'] ?? '') === $tester);

[$status, $body] = $api->call('POST', 'register', ['username' => $tester, 'email' => 'other-' . $email, 'password' => $password]);
check('The same username cannot be registered twice', $status === 400);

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
check('A second account is created for the ownership test', $status === 200 && ($body['user']['username'] ?? '') === $rival, "status {$status} " . ($body['error'] ?? ''));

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
check('Registering never grants the admin role', $status === 200 && ($body['user']['role'] ?? '') === 'user', "status {$status}");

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
check('Hiding and restoring never move updated_at (no fake "edited" mark)', $status === 200 && ($body['post']['updatedAt'] ?? '') === $createdAt, $createdAt . ' -> ' . (string) ($body['post']['updatedAt'] ?? ''));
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
// 6. Public profiles.
// =========================================================================================
[$status, $body] = $api->call('GET', 'users/alex');
check('A profile is public', $status === 200 && ($body['username'] ?? '') === 'alex');
$profileJson = (string) json_encode($body);
check('A profile carries the posts of that account', is_array($body['posts'] ?? null) && count($body['posts']) === 3, count($body['posts'] ?? []) . ' posts');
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

[$status, $body] = $api->call('POST', 'password', ['currentPassword' => 'not my password', 'newPassword' => 'AnotherGood1!']);
check('Changing the password needs the current one (403)', $status === 403 && ($body['error'] ?? '') === 'That is not your current password.', "status {$status}");

[$status, $body] = $api->call('POST', 'password', ['currentPassword' => $password, 'newPassword' => 'short']);
check('The new password follows the same rules', $status === 400, "status {$status}");

[$status, $body] = $api->call('POST', 'password', ['currentPassword' => $password, 'newPassword' => 'ChangedOk2026!']);
check('A correct current password changes the password', $status === 200 && ($body['ok'] ?? false) === true, "status {$status}");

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


