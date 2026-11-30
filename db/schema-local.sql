-- =====================================================================================
-- db/schema-local.sql  -  MeowLog database for LOCAL development (XAMPP / MariaDB)
-- -------------------------------------------------------------------------------------
-- Sets the whole development database up from scratch:
--     C:\xampp\mysql\bin\mysql.exe -u root < db/schema-local.sql
--     C:\xampp\mysql\bin\mysql.exe -u root meowlog < db/seed-demo.sql
--
-- On the nuwebspace host the control panel creates the schema for us, so the import
-- done through phpMyAdmin uses db/schema-nuwebspace.sql instead, which is identical
-- apart from the CREATE DATABASE / USE lines.
--
-- utf8mb4 everywhere: emoji are stored as ordinary text inside post content.
-- =====================================================================================

CREATE DATABASE IF NOT EXISTS meowlog
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE meowlog;

-- Local development stays repeatable: the tables are re-created on every import.
-- posts comes first because its foreign key points at users.
DROP TABLE IF EXISTS posts;
DROP TABLE IF EXISTS users;

-- One row per account. password_hash holds bcrypt output - never a plain password.
-- role decides what the account may do: 'user' is everybody who registers,
-- 'admin' is created through SQL only (see db/seed-demo.sql) and unlocks /admin.
CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(30) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  -- 0 until the visitor redeems the 6-digit code e-mailed at signup (migrate-v6);
  -- the demo seed sets 1 so the sample accounts can be explored straight away.
  email_verified TINYINT(1) NOT NULL DEFAULT 0,
  -- two-factor sign-in (migrate-v10): DEFAULT 1 so every freshly registered account
  -- needs a password AND an e-mailed 6-digit code. Accounts that existed before the
  -- migration are explicitly set to 0 (migrate-v10) and can opt in on /settings;
  -- the demo seed sets 0 so the sample accounts stay one-step.
  two_factor TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per post. created_at never changes, so the timeline order
-- (created_at DESC, id DESC) is not disturbed when a post is edited;
-- only updated_at moves.
-- status is the moderation flag: 'visible' is public, 'hidden' is kept but not
-- shown on timelines or profiles - an admin can hide or restore it. Neither the
-- author nor the admin can change content through this column; content only ever
-- changes through the author's own PUT.
CREATE TABLE posts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  content VARCHAR(280) NOT NULL,
  status ENUM('visible', 'hidden') NOT NULL DEFAULT 'visible',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_posts_user (user_id),
  KEY idx_posts_timeline (created_at, id),
  CONSTRAINT fk_posts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- v3: failed sign-ins, so the API can throttle grinding attempts (see migrate-v3.sql).
CREATE TABLE IF NOT EXISTS login_attempts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL,
  attempted_at INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_login_attempts (email, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- v4: likes + comments (see migrate-v4.sql)
-- db/migrate-v4.sql  -  likes and comments
-- -------------------------------------------------------------------------------------
-- Run on an EXISTING database (safe to run twice: IF NOT EXISTS). No CREATE DATABASE /
-- USE, so the nuwebspace panel schema is used as it stands.
--
--   post_likes    - one row per (post, user): the UNIQUE key is the anti-spam rule,
--                   a second like from the same account is simply impossible.
--   post_comments - short replies, VARCHAR(280) on purpose: the same code-point rule
--                   and validator as a post. No edit/delete of text by anybody but the
--                   author; hiding the parent post silences the whole thread (404).
--
-- ON DELETE CASCADE keeps both tables clean when a post or an account is removed.
-- =====================================================================================

CREATE TABLE IF NOT EXISTS post_likes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_like_post_user (post_id, user_id),
  KEY idx_likes_post (post_id),
  CONSTRAINT fk_like_post FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE,
  CONSTRAINT fk_like_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS post_comments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  content VARCHAR(280) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_comments_post (post_id, created_at, id),
  CONSTRAINT fk_comment_post FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE,
  CONSTRAINT fk_comment_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS post_tags (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  post_id INT UNSIGNED NOT NULL,
  tag VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tag_post (tag, post_id),
  KEY idx_tag (tag),
  CONSTRAINT fk_tags_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- MeowAssist rate-limit counter (migrate-v8): epoch-seconds like login_attempts,
-- rows age out on their own; nothing else ever reads this table.
CREATE TABLE IF NOT EXISTS assist_attempts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  attempted_at INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_assist_attempts (user_id, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
