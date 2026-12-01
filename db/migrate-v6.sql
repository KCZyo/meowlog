-- =====================================================================================
-- db/migrate-v6.sql  -  e-mail confirmation codes (signup + password change)
-- -------------------------------------------------------------------------------------
-- Run on an EXISTING database. The ALTER TABLE fails harmlessly the second time
-- (duplicate column) - the installer helper tolerates that.
--
--   users.email_verified  - 0 until the visitor types the 6-digit code that was
--                           e-mailed to them; an unverified account cannot sign in.
--   email_verifications   - one active code per (user, purpose). Like the reset
--                           tokens it stores ONLY sha256(code); purpose is
--                           'signup' (activate the account) or 'change' (the code
--                           that unlocks a password change). Newest request
--                           replaces the older row for the same pair.
--   verify_attempts       - wrong-code counter per user per window, the same
--                           shape as login_attempts, so a 6-digit code cannot be
--                           brute-forced (6 decimal digits offer only 10^6 =
--                           1,000,000 guesses, nothing without this guard).
-- =====================================================================================

ALTER TABLE users
  ADD COLUMN email_verified TINYINT(1) NOT NULL DEFAULT 0 AFTER role;

CREATE TABLE IF NOT EXISTS email_verifications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  email VARCHAR(255) NOT NULL,
  purpose VARCHAR(10) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  expires_at INT UNSIGNED NOT NULL,
  created_at INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_verify_user_purpose (user_id, purpose),
  KEY idx_verify_email (email, purpose),
  CONSTRAINT fk_verify_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS verify_attempts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  attempted_at INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_verify_attempts (user_id, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- New signups default to 0 (they must confirm by e-mail). Every account that already
-- existed was created before codes arrived: mark those 1 so they keep signing in.
UPDATE users SET email_verified = 1 WHERE email_verified <> 1;
