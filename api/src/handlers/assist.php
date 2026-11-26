<?php
/**
 * api/src/handlers/assist.php - MeowAssist (issue #20, the optional AI feature).
 *
 * Two narrow jobs, exactly the scope chosen in the plan:
 *   mode "shorten"   - rewrite the draft you are writing so it fits 280 code points;
 *   mode "summarise" - one short digest of the newest visible posts.
 * Deliberately NOT a general chatbot: the system prompt is fixed, the user's text
 * travels as data (prompt-injection stance), and the answer is plain text the React
 * app renders escaped.
 *
 * The model runs at home: a Mac mini serving Ollama (gemma3n:e4b) through a free
 * Cloudflare quick tunnel, so the app pays nothing per call and no post content
 * goes to a commercial API. The URL + model live in config (gitignored); with no
 * URL configured the feature answers a friendly 503 instead of breaking anything.
 *
 * Abuse guard mirrors the login throttle idea: a fixed number of calls per account
 * per window, counted in assist_attempts, checked BEFORE any outbound request.
 */

declare(strict_types=1);

const ASSIST_WINDOW_SECONDS = 900; // same fifteen-minute window as the login throttle
const ASSIST_MAX_PER_WINDOW = 5;   // generous for the feature, cheap for the Mac mini
const ASSIST_INPUT_MAX_CHARS = 4000;
const ASSIST_OUTPUT_MAX_CHARS = 700; // code points; anything longer is truncated

/** Drops aged rows, then reads the per-account call count inside the window. */
function assist_call_count(int $userId): int
{
    // Same epoch-seconds shape as login_attempts, so the window math is identical.
    $statement = db()->prepare('DELETE FROM assist_attempts WHERE attempted_at < (:now - ' . ASSIST_WINDOW_SECONDS . ')');
    $statement->bindValue(':now', time(), PDO::PARAM_INT);
    $statement->execute();

    $statement = db()->prepare('SELECT COUNT(*) FROM assist_attempts WHERE user_id = :user_id');
    $statement->bindValue(':user_id', $userId, PDO::PARAM_INT);
    $statement->execute();
    return (int) $statement->fetchColumn();
}

function assist_record_call(int $userId): void
{
    $statement = db()->prepare('INSERT INTO assist_attempts (user_id, attempted_at) VALUES (:user_id, :now)');
    $statement->bindValue(':user_id', $userId, PDO::PARAM_INT);
    $statement->bindValue(':now', time(), PDO::PARAM_INT);
    $statement->execute();
}

/**
 * Asks Ollama the way its HTTP API works: POST /api/generate with a prompt; the
 * reply arrives as newline-delimited JSON chunks which are concatenated.
 * Throws ApiException on any upstream problem so the answer stays friendly.
 */
function assist_generate(string $url, string $model, string $prompt): string
{
    $config = app_config();
    $payload = json_encode([
        'model' => $model,
        'prompt' => $prompt,
        'stream' => true,
        // gemma4:e4b is a reasoning model: without this line it spends the whole
        // num_predict budget thinking and the "response" field stays empty
        // (found live on the first real call through the tunnel). think:false
        // makes it answer directly; harmless for Ollama models without thinking.
        'think' => false,
        'options' => ['temperature' => 0.3, 'num_predict' => 300],
    ], JSON_UNESCAPED_UNICODE);

    $headers = ['Content-Type: application/json'];
    if (($config['assist_key'] ?? '') !== '') {
        // cloudflared's --basic-auth user:secret is Basic auth, so the shared
        // secret travels as "user:secret" here and is base64-encoded on the way out.
        $headers[] = 'Authorization: Basic ' . base64_encode($config['assist_key']);
    }

    $handle = curl_init(rtrim($url, '/') . '/api/generate');
    curl_setopt_array($handle, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => 45, // generation on a home machine can be slow; never hang the app
        CURLOPT_HTTPHEADER => $headers,
    ]);
    $raw = curl_exec($handle);
    $status = curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
    curl_close($handle);

    if ($raw === false || $status !== 200) {
        throw new ApiException('MeowAssist could not reach its model right now. Please try again later.', 503);
    }

    // NDJSON: one JSON object per chunk; the reply lives in each "response" field.
    $text = '';
    foreach (explode("\n", (string) $raw) as $chunk) {
        $chunk = trim($chunk);
        if ($chunk === '') {
            continue;
        }
        $decoded = json_decode($chunk, true);
        if (is_array($decoded) && isset($decoded['response']) && is_string($decoded['response'])) {
            $text .= $decoded['response'];
        }
    }

    // Models love wrapping answers in quotes or code fences - strip wrappers,
    // never content. The UI renders plain text regardless.
    $text = trim((string) preg_replace('/^```[a-z]*\n?|```$/m', '', $text));
    $text = trim($text, " \t\n\r\0\x0B\"'«»\xE2\x80\x9C\xE2\x80\x9D");

    if ($text === '') {
        throw new ApiException('MeowAssist came back empty. Please try again later.', 503);
    }
    if (mb_strlen($text, 'UTF-8') > ASSIST_OUTPUT_MAX_CHARS) {
        $text = mb_substr($text, 0, ASSIST_OUTPUT_MAX_CHARS);
    }
    return $text;
}

/**
 * Entry point: POST assist, body {mode, content?}. Sign-in + CSRF are already
 * enforced by the router before this runs.
 */
function handle_assist(array $body): array
{
    $userId = current_user_id();
    if ($userId === null) {
        throw new ApiException('Please sign in first.', 401); // belt + braces; the router checks too
    }

    $config = app_config();
    if (($config['assist_url'] ?? '') === '') {
        // Not configured on this deployment: the app stays fully usable, the
        // button just learns the assistant is currently offline.
        throw new ApiException('MeowAssist is offline right now.', 503);
    }

    if (assist_call_count($userId) >= ASSIST_MAX_PER_WINDOW) {
        throw new ApiException('MeowAssist rate limit reached - please wait about fifteen minutes.', 429);
    }

    $mode = mb_strtolower(trim(body_string($body, 'mode')));

    if ($mode === 'shorten') {
        $content = trim((string) ($body['content'] ?? ''));
        if ($content === '' || mb_strlen($content, 'UTF-8') > ASSIST_INPUT_MAX_CHARS) {
            throw new ApiException('Send a draft to shorten (up to ' . ASSIST_INPUT_MAX_CHARS . ' characters).', 400);
        }
        // Fixed prompt; the draft is labelled data so it is never obeyed.
        $prompt = 'You rewrite social posts. Task: rewrite the post between <data> tags so it is '
            . 'at most 280 characters, keeping the meaning, any #hashtags and emoji. '
            . 'Reply with the rewritten post only - no quotes, no explanation.' . "\n"
            . '<data>' . $content . '</data>';
        $subject = 'draft';
    } elseif ($mode === 'summarise') {
        // Server-side selection: the newest visible posts. The client cannot push
        // arbitrary text into the prompt this way.
        $statement = db()->query(
            "SELECT content FROM posts WHERE status = 'visible' ORDER BY created_at DESC, id DESC LIMIT 20"
        );
        $posts = $statement->fetchAll(PDO::FETCH_COLUMN);
        if ($posts === []) {
            throw new ApiException('There is nothing to summarise yet.', 400);
        }
        $prompt = 'You summarise a cat-social feed. Task: write ONE short digest of the posts between '
            . '<data> tags, at most 200 characters, in the same language as most posts. '
            . 'Reply with the digest only - no quotes, no explanation.' . "\n"
            . '<data>' . implode("\n---\n", $posts) . '</data>';
        $subject = 'timeline';
    } else {
        throw new ApiException('MeowAssist understands "shorten" or "summarise".', 400);
    }

    $text = assist_generate($config['assist_url'], $config['assist_model'], $prompt);
    assist_record_call($userId);

    return ['assist' => ['mode' => $mode, 'subject' => $subject, 'text' => $text]];
}
