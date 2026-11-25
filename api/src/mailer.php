<?php
/**
 * api/src/mailer.php - the smallest SMTP client this project needs.
 *
 * The shared host proved to have no working mail() (the function exists but there is
 * no local mail daemon, so the call simply fails), yet outbound TCP to a real SMTP
 * provider is open. So the application speaks SMTP directly, over TLS from the very
 * first byte (port 465, the SMTPS standard), authenticates with one account and
 * sends. No framework, no library - just stream_socket_client and the conversation
 * the protocol prescribes: greeting, EHLO, AUTH, MAIL, RCPT, DATA, QUIT.
 *
 * If the mail settings are absent the feature is considered switched OFF and the
 * handler answers 503 with a plain sentence, instead of pretending a mail was sent.
 */

declare(strict_types=1);

/** True when config.php carries a complete set of SMTP credentials. */
function mail_configured(): bool
{
    $config = app_config();
    foreach (['smtp_host', 'smtp_user', 'smtp_password', 'mail_from'] as $key) {
        if (empty($config[$key]) || str_starts_with((string) $config[$key], 'REPLACE_')) {
            return false;
        }
    }
    return true;
}

/**
 * Sends one plain-text message. Returns true on success, false on any failure
 * (the reason goes to the server log, never to the browser).
 */
function send_mail(string $to, string $subject, string $body): bool
{
    $config = app_config();
    $host = (string) $config['smtp_host'];
    $port = (int) ($config['smtp_port'] ?? 465);
    $tls = $port === 465; // 465 = implicit TLS; 587 would need STARTTLS (not needed here)

    $remote = ($tls ? 'tls://' : 'tcp://') . $host . ':' . $port;
    $context = stream_context_create([
        'ssl' => [
            // Production points at a real provider whose certificate chains to a
            // system CA, so verification stays on. A local test spy may opt out
            // with an explicit config flag rather than weakening the code path.
            'verify_peer' => (bool) ($config['smtp_verify_peer'] ?? true),
            'verify_peer_name' => (bool) ($config['smtp_verify_peer'] ?? true),
        ],
    ]);

    $socket = @stream_socket_client($remote, $errno, $errstr, 10, STREAM_CLIENT_CONNECT, $context);
    if ($socket === false) {
        error_log('MeowLog mail: cannot reach ' . $remote . ' - ' . $errstr);
        return false;
    }
    stream_set_timeout($socket, 10);

    $expect = static function ($socket, string $pattern, string $step) use (&$transcript): ?string {
        $line = fgets($socket, 515);
        $transcript[] = $step . ': ' . trim((string) $line);
        if ($line === false || !preg_match($pattern, $line)) {
            error_log('MeowLog mail: unexpected reply at ' . $step . ': ' . trim((string) $line)
                    . ' || transcript: ' . implode(' ; ', $transcript));
            return null;
        }
        return $line;
    };
    $transcript = [];

    $say = static function ($socket, string $command): void {
        fwrite($socket, $command);
    };

    try {
        if ($expect($socket, '/^220/', 'greet') === null) { return false; }

        $hello = php_uname('n');
        $say($socket, "EHLO " . $hello . "\r\n");
        // Read the (possibly multi-line) EHLO answer; AUTH support is not negotiated
        // beyond it, because Gmail/SMTPS always offers AUTH LOGIN once authenticated.
        do {
            $line = fgets($socket, 515);
        } while ($line !== false && strlen($line) > 3 && $line[3] === '-');
        if ($line === false || !str_starts_with($line, '250')) {
            error_log('MeowLog mail: EHLO rejected: ' . trim((string) $line));
            return false;
        }

        $say($socket, "AUTH LOGIN\r\n");
        if ($expect($socket, '/^334/', 'auth') === null) { return false; }
        $say($socket, base64_encode((string) $config['smtp_user']) . "\r\n");
        if ($expect($socket, '/^334/', 'user') === null) { return false; }
        $say($socket, base64_encode((string) $config['smtp_password']) . "\r\n");
        if ($expect($socket, '/^235/', 'pass') === null) { return false; }

        $from = (string) $config['mail_from'];
        $say($socket, "MAIL FROM:<" . $from . ">\r\n");
        if ($expect($socket, '/^250/', 'mailfrom') === null) { return false; }
        $say($socket, "RCPT TO:<" . $to . ">\r\n");
        if ($expect($socket, '/^250/', 'rcpt') === null) { return false; }

        $say($socket, "DATA\r\n");
        if ($expect($socket, '/^354/', 'data') === null) { return false; }

        // A bare line containing only a dot would end DATA early; dot-stuffing
        // every line that starts with '.' is the escape the protocol prescribes.
        $lines = preg_split('/\r?\n/', $body);
        $lines = array_map(static fn (string $l): string => str_starts_with($l, '.') ? '.' . $l : $l, $lines);

        $message = implode('', [
            'From: ' . $from . "\r\n",
            'To: ' . $to . "\r\n",
            'Subject: ' . $subject . "\r\n",
            // Raw UTF-8 in the headers is accepted by every modern provider;
            // base64-encoding header words is the RFC 2047 alternative.
            'Date: ' . gmdate('r') . "\r\n",
            'MIME-Version: 1.0' . "\r\n",
            'Content-Type: text/plain; charset=UTF-8' . "\r\n",
            'Content-Transfer-Encoding: 8bit' . "\r\n",
            "\r\n",
            implode("\r\n", $lines) . "\r\n",
            ".\r\n",
        ]);
        $say($socket, $message);
        if ($expect($socket, '/^250/', 'dataend') === null) { return false; }

        $say($socket, "QUIT\r\n");
        return true;
    } finally {
        fclose($socket);
    }
}
