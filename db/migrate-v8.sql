-- migrate-v8.sql - one-off: MeowAssist (issue #20).
-- A per-account rate-limit counter for the AI assist endpoint, shaped exactly like
-- login_attempts: epoch-seconds column, rows age out on their own, nothing else
-- ever reads this table. Safe to run twice (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS assist_attempts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  attempted_at INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_assist_attempts (user_id, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
