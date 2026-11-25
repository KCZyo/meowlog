<?php
/**
 * api/config.example.php - the configuration TEMPLATE. This file is committed and
 * contains no real secrets, only the shape the production configuration has.
 *
 * How configuration is put together (see src/db.php):
 *   1. safe defaults inside src/db.php
 *   2. api/config.php      - copied from this file on the server, real password filled in
 *   3. api/config.local.php- developer machine overrides (localhost XAMPP settings)
 * Both config.php and config.local.php are listed in .gitignore, so real credentials
 * never reach the repository.
 */

return [
    // nuwebspace shared hosting: the panel names the database and the user after
    // the account id, and the database server is reached through this host name.
    'db_host' => 'nuwebspace_db',
    'db_port' => '3306',
    'db_name' => 'w26047798',
    'db_user' => 'w26047798',
    'db_password' => 'REPLACE_WITH_HOSTING_DB_PASSWORD',

    // The hosting site is served over https, so the session cookie may be marked Secure.
    'session_secure_cookies' => true,
];
