<?php
/**
 * api/index.php - the only PHP file the web server is allowed to run (see .htaccess).
 *
 * It is a front controller + router. The route is read from the query parameter
 * meowlog_route because the shared host runs nginx in front of PHP and cannot be
 * relied on to rewrite pretty URLs:
 *
 *   GET    api/index.php?meowlog_route=session      -> handle_session()
 *   POST   api/index.php?meowlog_route=login        -> handle_login($body)
 *   GET    api/index.php?meowlog_route=posts        -> handle_posts_list()
 *   POST   api/index.php?meowlog_route=posts        -> handle_posts_create($body)
 *   GET    api/index.php?meowlog_route=posts/12     -> handle_post_get(12)
 *   PUT    api/index.php?meowlog_route=posts/12     -> handle_post_update(12, $body)
 *   DELETE api/index.php?meowlog_route=posts/12     -> handle_post_delete(12)
 *   GET    api/index.php?meowlog_route=users/alex   -> handle_user_get('alex')
 *   GET    api/index.php?meowlog_route=tags/cats    -> posts tagged #cats
 *
 *   GET    api/index.php?meowlog_route=admin/posts            -> handle_admin_posts()
 *   PUT    api/index.php?meowlog_route=admin/posts/7/status   -> handle_admin_post_status(7, ...)
 *   DELETE api/index.php?meowlog_route=admin/posts/7          -> handle_admin_post_delete(7)
 *
 *   GET    api/index.php?meowlog_route=posts/12/comments  -> the comment thread
 *   POST   api/index.php?meowlog_route=posts/12/comments  -> add a comment
 *   DELETE api/index.php?meowlog_route=posts/12/comments/5 -> author removes reply 5
 *
 *   POST   api/index.php?meowlog_route=password/forgot    -> e-mail a reset link
 *   POST   api/index.php?meowlog_route=password/reset     -> redeem link + new password
 *   POST   api/index.php?meowlog_route=email/verify       -> 6-digit signup code opens the account
 *   POST   api/index.php?meowlog_route=email/resend       -> fresh signup code
 *   POST   api/index.php?meowlog_route=two-factor/verify  -> 6-digit sign-in code opens a 2FA session
 *   POST   api/index.php?meowlog_route=two-factor         -> the /settings two-factor switch (signed in)
 *   POST   api/index.php?meowlog_route=password/send-code -> code that unlocks a password change
 *   POST   api/index.php?meowlog_route=assist             -> MeowAssist: shorten / summarise / help chat
 *   POST   api/index.php?meowlog_route=posts/12/like      -> like
 *   DELETE api/index.php?meowlog_route=posts/12/like      -> unlike
 *
 *   GET    api/index.php?meowlog_route=trending             -> hot tags of the week
 *   GET    api/index.php?meowlog_route=notifications        -> the signed-in bell inbox
 *   POST   api/index.php?meowlog_route=users/alex/follow    -> follow
 *   DELETE api/index.php?meowlog_route=users/alex/follow    -> unfollow
 *   GET    api/index.php?meowlog_route=users/alex/followers -> who follows alex
 *   GET    api/index.php?meowlog_route=users/alex/following -> who alex follows
 *   GET    api/index.php?meowlog_route=posts&scope=following-> the Following timeline
 *
 * Nothing here prints HTML or error details: answers are JSON only.
 */

declare(strict_types=1);

require __DIR__ . '/src/http.php';            // json helpers + ApiException

/* ---------------------------------------------------------------------
 * Security headers on every API answer. nuwebspace fronts Apache with an
 * nginx proxy that does not honour the Header directives in .htaccess
 * (a probe header proved it), so the policy is set for real here. The
 * document itself carries a CSP meta tag instead - a static file cannot
 * run header(). 'unsafe-inline' appears only for styles because Emotion
 * writes <style> tags; scripts stay strictly same-origin, which is the
 * part that actually blocks injection.
 * ------------------------------------------------------------------- */
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()');
if (PHP_SAPI !== 'cli') {
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
}
require __DIR__ . '/src/db.php';              // configuration + PDO connection
require __DIR__ . '/src/security.php';        // session + CSRF helpers
require __DIR__ . '/src/validation.php';      // shared validators
require __DIR__ . '/src/handlers/session.php';
require __DIR__ . '/src/handlers/posts.php';  // also provides POST_FIELDS + post_rows()
require __DIR__ . '/src/handlers/users.php';
require __DIR__ . '/src/handlers/auth.php';
require __DIR__ . '/src/handlers/admin.php';
require __DIR__ . '/src/handlers/engagement.php'; // likes + comments
require __DIR__ . '/src/mailer.php';             // SMTPS client (password reset)
require __DIR__ . '/src/handlers/assist.php';      // MeowAssist (optional AI feature, issue #20)
require __DIR__ . '/src/handlers/social.php';     // trending, mentions, notifications, follows

// JSON everywhere, and nothing about the API may be cached - not by the browser,
// not by a proxy, not by the service worker.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

session_start_secure();

/**
 * Reads the requested route: query-string mode first, PATH_INFO only as a fallback
 * (the fallback makes plain `php -S localhost:8080 -t api` testing easier).
 */
function request_route(): string
{
    $route = $_GET['meowlog_route'] ?? ($_SERVER['PATH_INFO'] ?? '');
    return trim((string) $route, "/ \t");
}

/** Answers 405 unless the request uses one of the listed methods. */
function require_method(string $method, array $allowed): void
{
    if (!in_array($method, $allowed, true)) {
        throw new ApiException('The ' . $method . ' method is not allowed on this route.', 405);
    }
}

/** Reads the second route segment as a post id. */
function require_numeric_id(?string $value): int
{
    if ($value === null || !ctype_digit($value)) {
        throw new ApiException('A post id must be a whole number.', 400);
    }
    return (int) $value;
}

/**
 * True when this method + route combination is only for signed-in visitors
 * (register and login are deliberately not in the list - they are public).
 */
function route_requires_login(string $method, array $segments): bool
{
    $resource = $segments[0] ?? '';
    $argument = $segments[1] ?? null;

    if ($resource === 'logout' && $method === 'POST') {
        return true;
    }
    if ($resource === 'password' && $method === 'POST') {
        // The bare 'password' route (the /settings page) and 'password/send-code'
        // need a session; 'password/forgot' and 'password/reset' are public by
        // definition - a visitor who forgot their password cannot be signed in.
        return in_array($segments[1] ?? null, [null, 'send-code'], true);
    }
    if ($resource === 'email' && $method === 'POST') {
        return false; // verify/resend are public: the account is not signed in yet
    }
    if ($resource === 'two-factor' && $method === 'POST') {
        // two-factor/verify is public (the session does not exist until the code hits);
        // the bare two-factor route is the /settings switch and needs a session.
        return ($segments[1] ?? null) !== 'verify';
    }
    if ($resource === 'admin' && $method !== 'GET') {
        return true;
    }
    if ($resource === 'posts') {
        // Review 2026-12-01, task 9.2: one rule instead of two (the old third
        // segment block below this one was unreachable because this branch
        // always returns). Every write touching posts needs a session -
        // creating (POST posts), editing or deleting (PUT/DELETE posts/{id}),
        // and the engagement writes with a third and fourth segment
        // (posts/{id}/like, posts/{id}/comments, posts/{id}/comments/{cid}).
        // Reading - timeline, single post, comment thread - stays public.
        return $method !== 'GET';
    }
    if ($resource === 'assist' && $method === 'POST') {
        return true; // AI calls are per-account: signed-in only, rate-limited per account
    }
    if ($resource === 'notifications') {
        return true; // the inbox is private to its recipient, even the GET is
    }
    if ($resource === 'users' && count($segments) >= 3 && $segments[2] === 'follow') {
        return true; // follow/unfollow are writes (GET followers/following stay public)
    }
    return false;
}

/**
 * Routes the admin namespace. Every case ends in require_admin() inside the
 * handler, so a non-admin already gets 403 before any table is read.
 */
function dispatch_admin(string $method, array $segments, array $body): array
{
    // segments: admin | posts | {id}? | status?
    if (($segments[1] ?? '') !== 'posts') {
        throw new ApiException('Unknown API route.', 404);
    }

    $id = $segments[2] ?? null;
    $verb = $segments[3] ?? null;

    if ($id === null && $verb === null) {
        require_method($method, ['GET']);
        return handle_admin_posts();
    }

    $postId = require_numeric_id($id);

    if ($verb === 'status' && $method === 'PUT') {
        return handle_admin_post_status($postId, $body);
    }
    if ($verb === null && $method === 'DELETE') {
        return handle_admin_post_delete($postId);
    }

    throw new ApiException('Unknown API route.', 404);
}

/** Sends one request to the handler that answers it and returns the payload. */
function dispatch(string $method, array $segments, array $body): array
{
    $resource = $segments[0];
    $argument = $segments[1] ?? null;

    if ($resource === 'admin') {
        return dispatch_admin($method, $segments, $body);
    }

    switch ($resource) {
        case 'session':
            require_method($method, ['GET']);
            return handle_session();

        case 'register':
            require_method($method, ['POST']);
            return handle_register($body);

        case 'login':
            require_method($method, ['POST']);
            return handle_login($body);

        case 'logout':
            require_method($method, ['POST']);
            return handle_logout();

        case 'password':
            require_method($method, ['POST']);
            // password           -> change (signed in; needs current password + code)
            // password/forgot    -> e-mail a reset link (public, rate-limited)
            // password/reset     -> redeem link + new password (public)
            // password/send-code -> e-mail the change-password code (signed in)
            if ($argument === 'forgot') {
                return handle_password_forgot($body);
            }
            if ($argument === 'reset') {
                return handle_password_reset($body);
            }
            if ($argument === 'send-code') {
                return handle_password_send_code($body);
            }
            if ($argument !== null) {
                throw new ApiException('Unknown API route.', 404);
            }
            return handle_password_change($body);

        case 'email':
            require_method($method, ['POST']);
            // email/verify  -> redeem the 6-digit signup code (opens the account)
            // email/resend  -> a fresh signup code, same rules as register
            if ($argument === 'verify') {
                return handle_email_verify($body);
            }
            if ($argument === 'resend') {
                return handle_email_resend($body);
            }
            throw new ApiException('Unknown API route.', 404);

        case 'two-factor':
            require_method($method, ['POST']);
            // two-factor/verify -> redeem the 6-digit sign-in code (opens the session)
            // two-factor        -> flip the switch for the signed-in account (/settings)
            if ($argument === 'verify') {
                return handle_two_factor_verify($body);
            }
            if ($argument !== null) {
                throw new ApiException('Unknown API route.', 404);
            }
            return handle_two_factor_settings($body);

        case 'posts':
            if ($argument === null) {
                if ($method === 'GET') {
                    return handle_posts_list($_GET);
                }
                if ($method === 'POST') {
                    return handle_posts_create($body);
                }
                require_method($method, ['GET', 'POST']);
            }

            $postId = require_numeric_id($argument);
            if ($method === 'GET') {
                return handle_post_get($postId);
            }
            if ($method === 'PUT') {
                return handle_post_update($postId, $body);
            }
            if ($method === 'DELETE') {
                return handle_post_delete($postId);
            }
            require_method($method, ['GET', 'PUT', 'DELETE']);
            break; // unreachable: require_method always throws

        case 'tags':
            // GET tags/{tag}: posts carrying that hashtag, newest first, same
            // cursor rules as the timeline. Public, like the timeline itself.
            require_method($method, ['GET']);
            if ($argument === null) {
                throw new ApiException('Please add a tag, for example tags/cats.', 404);
            }
            return handle_tag_timeline($argument, $_GET);

        case 'assist':
            require_method($method, ['POST']);
            return handle_assist($body);

        case 'users':
            require_method($method, ['GET']);
            if ($argument === null) {
                throw new ApiException('Please add a username, for example users/alex.', 404);
            }
            return handle_user_get($argument);

        case 'trending':
            // The weekly hot-tags list. Public like the timeline: it only ever
            // counts visible posts. No arguments, no cursor - it is five rows.
            require_method($method, ['GET']);
            return handle_trending();

        case 'notifications':
            // GET only: delivering the page IS marking it read. Deleting rows
            // one by one was considered and cut - the bell already clears
            // itself, and a delete route would need its own tests for no gain.
            require_method($method, ['GET']);
            return handle_notifications_list();

        default:
            throw new ApiException('Unknown API route.', 404);
    }
}

$method = $_SERVER['REQUEST_METHOD'];
$route = request_route();
$segments = $route === '' ? [] : explode('/', $route);

try {
    // Requests that change something are guarded in two steps: a visitor who is not
    // signed in is turned away with 401, and a signed-in request must carry the CSRF
    // token that GET session handed out (400 when it is missing or different).
    if ($method !== 'GET') {
        if (route_requires_login($method, $segments) && current_user_id() === null) {
            throw new ApiException('Please sign in first.', 401);
        }
        require_csrf_token();
    }

    $body = ($method === 'POST' || $method === 'PUT') ? read_json_body() : [];

    // Brute-force guard runs before the handler: while a sign-in is rate-limited not
    // even the credentials are checked, so a grinding script gets 429 for free
    // (see login_attempt_guard in auth.php).
    if (($segments[0] ?? '') === 'login') {
        login_attempt_guard(strtolower(trim(body_string($body, 'email'))));
    }

    if ($segments !== [] && $segments[0] === 'admin') {
        // admin routes carry more than two parts, so they are checked here instead
        // of by the two-segment rule below.
        json_response(dispatch($method, $segments, $body));
        return;
    }

    if ($segments === []) {
        throw new ApiException('Unknown API route.', 404);
    }

    // Engagement routes under posts/: posts/{id}/like, posts/{id}/comments and
    // posts/{id}/comments/{commentId}. This block MUST run before dispatch(): with
    // count($segments) === 4, dispatch would otherwise read posts/12/comments/5 as
    // "post 12, DELETE" and delete the whole post instead of answering 404.
    if (count($segments) >= 3 && $segments[0] === 'posts') {
        $postId = require_numeric_id($segments[1]);
        $sub = $segments[2];
        if ($sub === 'like' && count($segments) === 3) {
            require_method($method, ['POST', 'DELETE']);
            json_response($method === 'POST' ? handle_like_add($postId) : handle_like_remove($postId));
            return;
        }
        if ($sub === 'comments' && count($segments) === 3) {
            require_method($method, ['GET', 'POST']);
            json_response($method === 'GET' ? handle_comments_list($postId) : handle_comment_create($postId, $body));
            return;
        }
        if ($sub === 'comments' && count($segments) === 4) {
            $commentId = require_numeric_id($segments[3]);
            require_method($method, ['DELETE']);
            json_response(handle_comment_delete($postId, $commentId));
            return;
        }
        throw new ApiException('Unknown API route.', 404);
    }

    // User sub-resources: users/{name}/follow (POST/DELETE), users/{name}/followers
    // and .../following (public GET). Same placement rule as the engagement block:
    // they have three segments, dispatch would misread them.
    if (count($segments) === 3 && $segments[0] === 'users') {
        $sub = $segments[2];
        if ($sub === 'follow') {
            require_method($method, ['POST', 'DELETE']);
            json_response($method === 'POST'
                ? handle_follow_add($segments[1])
                : handle_follow_remove($segments[1]));
            return;
        }
        if ($sub === 'followers' || $sub === 'following') {
            require_method($method, ['GET']);
            json_response(handle_follow_graph($segments[1], $sub));
            return;
        }
        throw new ApiException('Unknown API route.', 404);
    }

    if (count($segments) > 2) {
        throw new ApiException('Unknown API route.', 404);
    }

    json_response(dispatch($method, $segments, $body));
} catch (ApiException $problem) {
    // Expected problems that are safe to explain: validation, sign-in, ownership, 404.
    json_error($problem->getMessage(), $problem->getStatusCode());
} catch (Throwable $problem) {
    // Anything unexpected (a database being down, a typo in SQL): the detail goes to the
    // server log only, so no SQL, table names or file paths ever reach the browser.
    error_log('MeowLog API failure [' . $method . ' ' . $route . ']: ' . $problem->getMessage());
    json_error('Something went wrong on our side. Please try again later.', 500);
}
