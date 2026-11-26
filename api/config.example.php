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

    // E-mail the app sends: password-reset links, signup confirmation codes and
    // change-password codes. nuwebspace has no working mail() (no local mail daemon),
    // but outbound SMTPS is open, so the app authenticates to a real provider itself.
    // An app password (NOT the account password) lives here; this file is gitignored.
    'smtp_host' => 'smtp.gmail.com',
    'smtp_port' => 465,
    'smtp_user' => 'REPLACE_WITH_GMAIL_ADDRESS',
    'smtp_password' => 'REPLACE_WITH_GMAIL_APP_PASSWORD',
    'mail_from' => 'REPLACE_WITH_GMAIL_ADDRESS',

    // Where the frontend lives, so reset links point at the right place.
    'app_url' => 'https://w26047798.nuwebspace.co.uk',

    // MeowAssist: point at the Cloudflare quick tunnel that fronts Ollama on the
    // home Mac mini, e.g. https://random-words.trycloudflare.com. The same secret
    // string must be passed to cloudflared (--basic-auth user:SECRET) so only this
    // server may call it. Empty assist_url keeps the feature switched off.
    'assist_url' => '',
    'assist_model' => 'gemma3n:e4b',
    'assist_key' => 'meowlog:REPLACE_WITH_TUNNEL_SECRET',
];
