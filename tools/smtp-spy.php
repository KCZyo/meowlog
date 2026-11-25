<?php
/**
 * tools/smtp-spy.php - a throwaway SMTP server used by tools/smoke-api.php.
 *
 * Listens on 127.0.0.1:2525 (plain, no TLS), accepts AUTH LOGIN with any credentials,
 * speaks just enough of the protocol to accept one message, prints the message to
 * stdout and exits. The smoke suite starts it with proc_open, runs the password-reset
 * flow against it, and reads the reset link out of the captured output. Test fixture
 * only - it is never reachable from outside this machine.
 *
 * Usage: php tools/smtp-spy.php [port]
 */

declare(strict_types=1);

$port = (int) ($argv[1] ?? 2525);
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

fwrite($client, "220 spy MeowLog test spy\r\n");
$state = null;
$data = [];
while (!feof($client)) {
    $line = fgets($client, 1024);
    if ($line === false) {
        break;
    }
    $upper = strtoupper(trim($line));
    if ($state === 'user') { $state = 'pass'; fwrite($client, "334 UGFzc3dvcmQ6\r\n"); continue; }
    if ($state === 'pass') { $state = null;  fwrite($client, "235 OK\r\n");          continue; }
    if ($upper === 'DATA') { fwrite($client, "354 go\r\n");
        while (($d = fgets($client, 2048)) !== false) {
            if (rtrim($d, "\r\n") === '.') break;
            $data[] = rtrim($d, "\r\n");
        }
        fwrite($client, "250 queued\r\n");
        continue;
    }
    if (str_starts_with($upper, 'EHLO') || str_starts_with($upper, 'HELO')) { fwrite($client, "250-spy hi\r\n250 AUTH LOGIN\r\n"); continue; }
    if ($upper === 'AUTH LOGIN') { $state = 'user'; fwrite($client, "334 VXNlcm5hbWU6\r\n"); continue; }
    if (str_starts_with($upper, 'MAIL FROM') || str_starts_with($upper, 'RCPT TO')) { fwrite($client, "250 OK\r\n"); continue; }
    if ($upper === 'QUIT') { fwrite($client, "221 bye\r\n"); break; }
    fwrite($client, "250 OK\r\n");
}
fclose($client);

fwrite(STDOUT, "spy:message-begin\n" . implode("\n", $data) . "\nspy:message-end\n");
flush();
}
fclose($server);
