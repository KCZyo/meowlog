<?php
/**
 * api/src/validation.php - the server-side rules. They mirror what the React forms
 * check, so the message a user sees is the same whichever side caught the problem.
 * The server-side check is the one that counts: the client can always be bypassed.
 */

declare(strict_types=1);

/** Maximum length of a post, counted in Unicode code points. */
const MAX_POST_LENGTH = 280;

/** bcrypt reads the first 72 bytes only - longer input is rejected, not silently cut. */
const MAX_PASSWORD_LENGTH = 72;

/** First complaint about a username, or null when it is acceptable. */
function validate_username(string $username): ?string
{
    if (!preg_match('/^[a-zA-Z0-9_]{3,30}$/', $username)) {
        return 'Username must be 3-30 characters using letters, numbers or underscore only.';
    }
    return null;
}

/** First complaint about an email address, or null when it is acceptable. */
function validate_email(string $email): ?string
{
    if (strlen($email) > 255) {
        return 'Email address is too long.';
    }
    if (filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        return 'Please enter a valid email address.';
    }
    return null;
}

/**
 * First complaint about a password, or null when it is acceptable.
 * Byte length is the right measure here because bcrypt works on bytes.
 */
function validate_password(string $password): ?string
{
    $length = strlen($password);
    if ($length < 8) {
        return 'Password must be at least 8 characters.';
    }
    if ($length > MAX_PASSWORD_LENGTH) {
        return 'Password must be 72 characters or fewer.';
    }
    return null;
}

/**
 * First complaint about post content, or null when it is acceptable.
 * mb_strlen with 'UTF-8' counts code points, which is exactly what the character
 * counter in the browser counts with [...text].length.
 */
function validate_post_content(string $content): ?string
{
    if (trim($content) === '') {
        return 'A post needs some text - spaces alone are not enough.';
    }
    if (mb_strlen(trim($content), 'UTF-8') > MAX_POST_LENGTH) {
        return sprintf('A post can be at most %d characters, counting each emoji as one.', MAX_POST_LENGTH);
    }
    return null;
}

/** Reads one field of the decoded JSON body as a string ('' when absent). */
function body_string(array $body, string $key): string
{
    return isset($body[$key]) && is_string($body[$key]) ? $body[$key] : '';
}
