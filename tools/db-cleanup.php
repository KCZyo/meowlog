<?php
/**
 * tools/db-cleanup.php - look inside the database, and tidy the leftovers that running
 * the API smoke test can leave behind.
 *
 *   php tools/db-cleanup.php            shows what is in the database
 *   php tools/db-cleanup.php --clean    also deletes the smoke-test accounts and posts
 *
 * It reads its settings through api/src/db.php, so it always talks to exactly the same
 * database the API itself uses (defaults, then api/config.php, then api/config.local.php).
 *
 * What counts as a leftover: an account created by tools/smoke-api.php. Those usernames
 * are built from the word "smoke" (smoke123456, rsmoke123456, unique_smoke123456), plus
 * the "tester" and "rival" names used by earlier versions of the test. The three seeded
 * demo accounts (alex, mia, sam) and their eight posts are never matched.
 */

declare(strict_types=1);

require __DIR__ . '/../api/src/db.php';

$pdo = db();
$clean = in_array('--clean', $argv, true);
$config = app_config();

echo "database: {$config['db_name']} on {$config['db_host']}:{$config['db_port']} (user {$config['db_user']})\n";

echo "\ntables:\n";
foreach ($pdo->query('SHOW TABLES') as $table) {
    // SHOW TABLES names its column after the table, so take the first value whatever
    // it is called (the connection fetches associative arrays).
    echo '  ' . reset($table) . "\n";
}

echo "\nusers:\n";
foreach ($pdo->query('SELECT id, username, created_at FROM users ORDER BY id') as $user) {
    echo sprintf("  #%-4s %-22s %s\n", $user['id'], $user['username'], $user['created_at']);
}

echo "\nposts per account:\n";
foreach ($pdo->query('SELECT user_id, COUNT(1) AS total FROM posts GROUP BY user_id ORDER BY user_id') as $row) {
    echo sprintf("  user %-4s %s %s\n", $row['user_id'], $row['total'], $row['total'] === '1' ? 'post' : 'posts');
}

echo "\nnewest posts:\n";
$newest = $pdo->query('SELECT id, user_id, created_at, LEFT(content, 45) AS snippet FROM posts ORDER BY created_at DESC, id DESC LIMIT 6');
foreach ($newest as $post) {
    echo sprintf("  #%-4s user %-4s %s | %s\n", $post['id'], $post['user_id'], $post['created_at'], $post['snippet']);
}

echo "\ntotals: " . $pdo->query('SELECT COUNT(1) FROM users')->fetchColumn() . " accounts, "
    . $pdo->query('SELECT COUNT(1) FROM posts')->fetchColumn() . " posts\n";

/**
 * The accounts the smoke test creates. Matched by username only, so a real account can
 * never be deleted by accident.
 */
const LEFTOVER_MATCH = "username LIKE 'smoke%' OR username LIKE 'rsmoke%' OR username LIKE 'unique_smoke%'
                        OR username LIKE 'tester%' OR username LIKE 'rival%'";

$leftovers = $pdo->query('SELECT id, username FROM users WHERE ' . LEFTOVER_MATCH . ' ORDER BY id')->fetchAll();

if ($leftovers === []) {
    echo "\nno smoke-test leftovers - the database holds only real accounts.\n";
    exit(0);
}

echo "\nsmoke-test leftovers found:\n";
foreach ($leftovers as $leftover) {
    echo sprintf("  #%-4s %s\n", $leftover['id'], $leftover['username']);
}

if (!$clean) {
    echo "\nSay --clean to remove them: php tools/db-cleanup.php --clean\n";
    exit(0);
}

$ids = array_map('intval', array_column($leftovers, 'id'));
$placeholders = implode(',', array_fill(0, count($ids), '?'));

$posts = $pdo->prepare('DELETE FROM posts WHERE user_id IN (' . $placeholders . ')');
$posts->execute($ids);
$users = $pdo->prepare('DELETE FROM users WHERE id IN (' . $placeholders . ')');
$users->execute($ids);

echo "\nremoved " . count($ids) . ' accounts and ' . $posts->rowCount() . " of their posts.\n";
echo 'now: ' . $pdo->query('SELECT COUNT(1) FROM users')->fetchColumn() . ' accounts, '
    . $pdo->query('SELECT COUNT(1) FROM posts')->fetchColumn() . " posts.\n";

$seeded = (int) $pdo->query("SELECT COUNT(1) FROM users WHERE username IN ('alex', 'mia', 'sam')")->fetchColumn();
if ($seeded < 3) {
    echo "\nThe demo accounts are incomplete. Re-import them with:\n";
    echo "  C:\\xampp\\mysql\\bin\\mysql.exe -u root meowlog < db/seed-demo.sql\n";
}
