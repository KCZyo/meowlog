-- =====================================================================================
-- db/migrate-v2-admin.sql  -  brings an EXISTING MeowLog database up to the admin version
-- -------------------------------------------------------------------------------------
-- The live nuwebspace database (and any local database you do not want to rebuild)
-- already has the v1 tables. Run this once in phpMyAdmin (SQL tab) instead of
-- re-importing the schema, so no data is lost:
--     ALTER the two tables, then add the one admin account.
--
-- Safe to run twice? No - MySQL errors if a column already exists. That is fine for
-- a one-off coursework migration; schema-local.sql already contains the final shape
-- for a fresh install.
-- =====================================================================================

ALTER TABLE users
  ADD COLUMN role ENUM('user', 'admin') NOT NULL DEFAULT 'user' AFTER password_hash;

ALTER TABLE posts
  ADD COLUMN status ENUM('visible', 'hidden') NOT NULL DEFAULT 'visible' AFTER content;

-- The moderator account. Same demo password as the other seeded accounts
-- (MeowLog2026! - bcrypt hash below, plaintext appears only in this comment).
-- It is inserted here rather than through /register: the API has no way to
-- create an admin, which is exactly the point.
INSERT INTO users (id, username, email, password_hash, role, created_at) VALUES
  (4, 'moderator', 'moderator@meowlog.example', '$2y$10$843OL0.WUgRZMq3yWG7HeeOvJ2gv4.OxlUR7KkCJYL69yfLjlhTzi', 'admin', '2026-11-16 08:00:00');
