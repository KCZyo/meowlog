-- =====================================================================================
-- db/migrate-v5.sql  -  password reset by e-mail
-- -------------------------------------------------------------------------------------
-- Run on an EXISTING database (safe to run twice: IF NOT EXISTS). No CREATE DATABASE /
-- USE, so the nuwebspace panel schema is used as it stands.
--
--   password_resets  - one row per outstanding reset request. The row stores ONLY the
--                      SHA-256 of the random token (the raw token exists solely inside
--                      the e-mail link and in the browser URL for one page view). The
--                      row is consumed the moment it is used, and anything older than
--                      its expiry is rejected and swept away by the next request.
--   forgot_attempts  - the same rate-limit pattern as login_attempts: per address,
--                      window, capped count. This stops the endpoint being used to
--                      mail-bomb one mailbox or to probe which addresses exist at
--                      volume (the response is identical either way regardless).
--
-- There is deliberately NO foreign key to users: a request is keyed on the e-mail
-- string, and if the account disappears in the meantime, redeeming simply fails the
-- user lookup - the same answer as a wrong token.
-- =====================================================================================

CREATE TABLE IF NOT EXISTS password_resets (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at INT UNSIGNED NOT NULL,
  created_at INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_resets_email (email, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS forgot_attempts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL,
  attempted_at INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_forgot_attempts (email, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
