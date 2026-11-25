-- =====================================================================================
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
