<?php
/**
 * api/src/db.php - configuration loading and the single shared PDO connection.
 *
 * Configuration is layered so that no machine-specific secret is ever committed:
 *   1. the safe defaults below,
 *   2. api/config.php       (production, copied from config.example.php),
 *   3. api/config.local.php (this developer's XAMPP settings).
 */

declare(strict_types=1);

/**
 * Returns the application configuration array, built once per request.
 * Files that are not present are simply skipped.
 */
function app_config(): array
{
    static $config = null;
    if ($config !== null) {
        return $config;
    }

    $config = [
        'db_host' => 'localhost',
        'db_port' => '3306',
        'db_name' => 'meowlog',
        'db_user' => 'root',
        'db_password' => '',
        // Over http://localhost a Secure cookie would never come back, so the flag is
        // part of the configuration instead of being hard-coded.
        'session_secure_cookies' => true,
    ];

    foreach (['/config.php', '/config.local.php'] as $overlay) {
        $path = __DIR__ . '/../' . $overlay;
        if (is_readable($path)) {
            $config = array_merge($config, require $path);
        }
    }

    return $config;
}

/**
 * The PDO connection, created on first use and reused by every handler in the
 * request. Prepared statements are always used, and the three attributes below are
 * the ones the design document promises: real exceptions, real prepared statements
 * (no emulation) and utf8mb4 so emoji round-trip unchanged.
 */
function db(): PDO
{
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }

    $config = app_config();
    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        $config['db_host'],
        $config['db_port'],
        $config['db_name']
    );

    $pdo = new PDO($dsn, $config['db_user'], $config['db_password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);

    return $pdo;
}
