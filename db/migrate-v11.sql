-- migrate-v11.sql - one-off: the send-counter table behind the e-mail code limit.
--
-- WHY: recent_verify_sends() used to COUNT rows in email_verifications, but that
-- table keeps exactly ONE live row per (user_id, purpose) via ON DUPLICATE KEY
-- UPDATE - so the count never exceeded 1 and VERIFY_MAX_SENDS could never fire.
-- Anyone could hammer POST email/resend and burn the Gmail quota that every
-- signup / sign-in / password code depends on.
--
-- One row is written per code actually mailed (create_and_send_verify_code),
-- pruned after VERIFY_CODE_LIFETIME, counted to answer 429 past the limit.
-- Counted PER PURPOSE (signup / login / change): one whole budget per kind of
-- code, exactly like the review's acceptance examples - a signup mail must not
-- eat the two-factor sign-in budget of the same account.
--
-- A brand-new database gets this table from schema-local.sql /
-- schema-nuwebspace.sql already; run this file ONLY to upgrade an older one.
-- Re-running it is harmless (CREATE TABLE IF NOT EXISTS, no ALTER/UPDATE).

CREATE TABLE IF NOT EXISTS verify_sends (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  purpose VARCHAR(10) NOT NULL,
  sent_at INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_verify_sends (user_id, purpose, sent_at),
  CONSTRAINT fk_verify_sends_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
