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
 *
 *   GET    api/index.php?meowlog_route=admin/posts            -> handle_admin_posts()
 *   PUT    api/index.php?meowlog_route=admin/posts/7/status   -> handle_admin_post_status(7, ...)
 *   DELETE api/index.php?meowlog_route=admin/posts/7          -> handle_admin_post_delete(7)
 *
 *   GET    api/index.php?meowlog_route=posts/12/comments  -> the comment thread
 *   POST   api/index.php?meowlog_route=posts/12/comments  -> add a comment
 *   POST   api/index.php?meowlog_route=posts/12/like      -> like
 *   DELETE api/index.php?meowlog_route=posts/12/like      -> unlike
 *
 * Nothing here prints HTML or error details: answers are JSON only.
 */

declare(strict_types=1);

require __DIR__ . '/src/http.php';            // json helpers + ApiException
require __DIR__ . '/src/db.php';              // configuration + PDO connection
require __DIR__ . '/src/security.php';        // session + CSRF helpers
require __DIR__ . '/src/validation.php';      // shared validators
require __DIR__ . '/src/handlers/session.php';
require __DIR__ . '/src/handlers/posts.php';  // also provides POST_FIELDS + post_rows()
require __DIR__ . '/src/handlers/users.php';
require __DIR__ . '/src/handlers/auth.php';
require __DIR__ . '/src/handlers/admin.php';
require __DIR__ . '/src/handlers/engagement.php'; // likes + comments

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

    if (($resource === 'logout' || $resource === 'password') && $method === 'POST') {
        return true;
    }
    if ($resource === 'admin' && $method !== 'GET') {
        return true;
    }
    if ($resource === 'posts') {
        return ($method === 'POST' && $argument === null)
            || ($argument !== null && in_array($method, ['PUT', 'DELETE'], true));
    }
    // Engagement routes have a third segment (posts/12/like, posts/12/comments):
    // writing needs a session; reading the comment thread does not.
    if ($resource === 'posts' && count($segments) === 3 && $method !== 'GET') {
        return true;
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

        // Not in the published route table, but the /settings page promises a password
        // change, so exactly one endpoint exists for it (sign-in is checked inside).
        case 'password':
            require_method($method, ['POST']);
            return handle_password_change($body);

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

        case 'users':
            require_method($method, ['GET']);
            if ($argument === null) {
                throw new ApiException('Please add a username, for example users/alex.', 404);
            }
            return handle_user_get($argument);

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

    // Three-segment engagement routes: posts/{id}/like and posts/{id}/comments.
    if (count($segments) === 3 && $segments[0] === 'posts') {
        $postId = require_numeric_id($segments[1]);
        $sub = $segments[2];
        if ($sub === 'like') {
            require_method($method, ['POST', 'DELETE']);
            json_response($method === 'POST' ? handle_like_add($postId) : handle_like_remove($postId));
            return;
        }
        if ($sub === 'comments') {
            require_method($method, ['GET', 'POST']);
            json_response($method === 'GET' ? handle_comments_list($postId) : handle_comment_create($postId, $body));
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
