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
