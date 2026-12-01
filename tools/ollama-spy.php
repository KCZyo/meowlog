<?php
/**
 * tools/ollama-spy.php - a throwaway stand-in for Ollama used by tools/smoke-api.php.
 *
 * Listens on 127.0.0.1:11434, speaks just enough HTTP to answer POST /api/generate
 * with the same NDJSON chunk shape Ollama uses ({"response":"..."} per line), so the
 * assist handler is tested end to end without a GPU. The reply text is canned so the
 * suite can assert it exactly. Test fixture only - never reachable from outside.
 *
 * Usage: php tools/ollama-spy.php [port]
 */

declare(strict_types=1);

$port = (int) ($argv[1] ?? 11434);
$server = stream_socket_server('tcp://127.0.0.1:' . $port, $errno, $errstr);
if ($server === false) {
    fwrite(STDERR, "spy: cannot listen: {$errstr}\n");
    exit(1);
}
fwrite(STDOUT, "spy:ready\n");
flush();

for ($round = 0; $round < 30; $round += 1) {
    $client = @stream_socket_accept($server, 120);
    if ($client === false) {
        break;
    }
    stream_set_timeout($client, 10);

    // Read headers until the blank line, then exactly Content-Length bytes of body.
    $headers = '';
    while (!feof($client)) {
        $line = fgets($client, 4096);
        if ($line === false || $line === "\r\n" || $line === "\n") {
            break;
        }
        $headers .= $line;
    }
    $length = 0;
    foreach (explode("\n", $headers) as $h) {
        if (stripos($h, 'content-length:') === 0) {
            $length = (int) trim(substr($h, 15));
        }
    }
    $body = '';
    while (strlen($body) < $length && !feof($client)) {
        $chunk = fread($client, min(8192, $length - strlen($body)));
        if ($chunk === false) {
            break;
        }
        $body .= $chunk;
    }

    $request = json_decode($body, true);
    $prompt = is_array($request) && isset($request['prompt']) ? (string) $request['prompt'] : '';

    if (str_contains($prompt, 'spy-force-error')) {
        // Fixture for review task 3 (2026-12-01): an upstream that always fails,
        // used to prove a failed generation still spends its quota slot.
        $fail = json_encode(['error' => 'the spy model is napping']);
        fwrite($client, "HTTP/1.1 500 Internal Server Error\r\nContent-Type: application/json\r\nContent-Length: " . strlen($fail) . "\r\nConnection: close\r\n\r\n" . $fail);
        fclose($client);
        continue;
    }

    if (str_contains($prompt, 'summarise a cat-social feed')) {
        $reply = "Spy digest: cats, deadlines, and more cats. \u{1F61D}";
    } elseif (str_contains($prompt, 'help-desk cat of MeowLog')) {
        $reply = "Spy says: posts hold 280 characters. \u{1F61D}";
    } else {
        // The trailing emoji U+1F61D is deliberate: its last byte used to be
        // eaten by a byte-level trim, and the suite pins that regression.
        $reply = "Spy rewrote the draft to fit. \u{1F61D}";
    }

    $ndjson = '';
    foreach (mb_str_split($reply, 12, 'UTF-8') as $piece) {
        $ndjson .= json_encode(['response' => $piece]) . "\n";
    }
    $ndjson .= json_encode(['done' => true]) . "\n";

    fwrite($client, "HTTP/1.1 200 OK\r\nContent-Type: application/x-ndjson\r\nContent-Length: " . strlen($ndjson) . "\r\nConnection: close\r\n\r\n" . $ndjson);
    fclose($client);
}
fclose($server);
