<?php
/**
 * api/src/http.php - the small amount of "framework" the API needs: one exception
 * type plus JSON in/out helpers.
 */

declare(strict_types=1);

/**
 * A problem that is expected and safe to explain to the client. The status code
 * decides the HTTP answer: 400 validation, 401 auth, 403 ownership, 404 missing.
 */
class ApiException extends RuntimeException
{
    private int $statusCode;

    public function __construct(string $message, int $statusCode)
    {
        parent::__construct($message);
        $this->statusCode = $statusCode;
    }

    public function getStatusCode(): int
    {
        return $this->statusCode;
    }
}

/** Sends a JSON payload and stops the request. */
function json_response(array $payload, int $status = 200): void
{
    http_response_code($status);
    // UNESCAPED_UNICODE keeps emoji readable instead of turning them into \uXXXX runs.
    // INVALID_UTF8_SUBSTITUTE is the belt-and-braces: if anything upstream ever
    // hands over malformed UTF-8, the JSON still goes out (with replacement
    // characters) instead of json_encode silently returning false and the
    // response being an empty body.
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

/**
 * Sends the one and only error shape the API uses: {"error": "..."}.
 * The message is always written for a human; internals never travel in it.
 */
function json_error(string $message, int $status): void
{
    json_response(['error' => $message], $status);
}

/**
 * Decodes the request body. An empty body gives an empty array so that the
 * validators can report "field missing"; anything that is not a JSON object is a 400.
 */
function read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    if (strlen($raw) > 20000) {
        throw new ApiException('Request body is too large.', 400);
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        throw new ApiException('The request body must be a JSON object.', 400);
    }

    return $decoded;
}
