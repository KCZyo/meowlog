-- db/migrate-v7.sql - hashtags (issue #13).
--
-- Tags are derived data: the post content is the single source of truth, and
-- this table is rebuilt by the server every time a post is created or updated.
-- The tag string is stored lower-cased and without the '#', so #Cats, #CATS and
-- #cats all meet in one row. A UNIQUE (tag, post_id) keeps re-syncing cheap
-- (DELETE then INSERT). ON DELETE CASCADE follows the moderation/deletion
-- pattern used by every other post child table.

CREATE TABLE IF NOT EXISTS post_tags (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  post_id INT UNSIGNED NOT NULL,
  tag VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_tag_post (tag, post_id),
  KEY idx_tag (tag),
  CONSTRAINT fk_tags_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
