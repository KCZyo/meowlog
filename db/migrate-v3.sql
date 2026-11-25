-- =====================================================================================
-- db/migrate-v3.sql  -  login throttling support (search + pagination need no schema change)
-- -------------------------------------------------------------------------------------
-- Run this on an EXISTING MeowLog database (local XAMPP or nuwebspace phpMyAdmin).
-- Safe to run twice: the table uses IF NOT EXISTS. No CREATE DATABASE / USE statement,
-- so the nuwebspace panel schema is used as it stands.
--
--   login_attempts  - one row per failed sign-in, keyed by the lower-cased email.
--                     attempted_at is a unix timestamp (INT) on purpose: no PHP/MySQL
--                     timezone mismatch when the API compares "now - 15 minutes".
--                     Rows are pruned by the login handler itself once they are old.
--
-- Search and cursor pagination read the existing idx_posts_timeline (created_at, id)
-- index. LIKE searches scan the table, which is fine at this scale (stated as a known
-- limit in the README).
-- =====================================================================================

CREATE TABLE IF NOT EXISTS login_attempts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL,
  attempted_at INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_login_attempts (email, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
