-- =====================================================================================
-- db/seed-demo.sql  -  demo accounts and posts for the marking video
-- -------------------------------------------------------------------------------------
-- Import after the schema:
--     C:\xampp\mysql\bin\mysql.exe -u root meowlog < db/seed-demo.sql
--     C:\xampp\mysql\bin\mysql.exe -u root meowlog < db/seed-social-demo.sql   (social demo rows:
--     follows / tags / mentions / notifications - idempotent, safe to re-run)
--
-- Demo sign-in details (identical password for the four accounts):
--     alex@ / mia@ / sam@ / moderator@ meowlog.example  +  MeowLog2026!
--
-- The password_hash column only ever holds bcrypt output produced with PHP's
-- password_hash('MeowLog2026!', PASSWORD_BCRYPT); the plaintext appears in this comment
-- so the demo can be recorded, and is nowhere in the database.
--
-- Two posts deliberately share a created_at value to show the timeline tie-break:
-- the row with the larger id is displayed first (ORDER BY created_at DESC, id DESC).
-- =====================================================================================

-- The moderator is the one admin account in the demo set. It exists so the marking
-- video can show the admin panel; nobody can register into that role through the API.
-- email_verified = 1: demo accounts exist so the app can be explored; on a fresh
-- schema the column defaults to 0 (a signup must confirm by e-mail first).
-- two_factor = 0: the sample accounts keep the one-step sign-in (their mailboxes are
-- fake); newly registered accounts get two_factor = 1 from the column default (v10).
INSERT INTO users (id, username, email, password_hash, role, email_verified, two_factor, created_at) VALUES
  (1, 'alex',      'alex@meowlog.example',      '$2y$10$RYGh9.LtEYhrMRINEqhjY.em1/.tktF9URBNAdUUlefN7hYnSR70.', 'user', 1, 0, '2026-11-16 08:05:00'),
  (2, 'mia',       'mia@meowlog.example',       '$2y$10$R7ED/LpnVL2B1Y8H0yKVNuSykfgSw6C/Vq1vy6/b29lQT7nU20Cwi', 'user', 1, 0, '2026-11-17 19:40:00'),
  (3, 'sam',       'sam@meowlog.example',       '$2y$10$6fjozF4dhDUqJaE3bDwAJO53N3bqnguVR/FeKKkdCShqJxFACpsXu', 'user', 1, 0, '2026-11-18 07:15:00'),
  (4, 'moderator', 'moderator@meowlog.example', '$2y$10$843OL0.WUgRZMq3yWG7HeeOvJ2gv4.OxlUR7KkCJYL69yfLjlhTzi', 'admin', 1, 0, '2026-11-16 08:00:00');

INSERT INTO posts (id, user_id, content, created_at, updated_at) VALUES
  (1, 1, 'First! MeowLog is finally up and running 🐱🐾', '2026-11-18 09:12:00', '2026-11-18 09:12:00'),
  (2, 2, 'Same minute as alex, so the id decides who is on top 🐾', '2026-11-18 09:12:00', '2026-11-18 09:12:00'),
  (3, 3, '☕ before the coursework deadline, then 🐱 on the keyboard', '2026-11-19 07:30:00', '2026-11-19 07:30:00'),
  (4, 1, 'Rule of the house: 280 characters, and emoji count as one each. 😴🐾☕🐱 all fit, essays do not.', '2026-11-19 20:05:00', '2026-11-19 20:05:00'),
  (5, 2, 'Cat logic: the box is more interesting than the toy inside it 📦🐱', '2026-11-20 12:45:00', '2026-11-20 12:45:00'),
  (6, 3, 'Editing this post later will not move it down the timeline - only updated_at moves.', '2026-11-20 18:20:00', '2026-11-20 18:20:00'),
  (7, 1, 'Window seat, 3pm, sunbeam detected 🐱😴', '2026-11-21 15:10:00', '2026-11-21 15:10:00'),
  (8, 2, 'Nine lives, one deadline. Priorities sorted ☕🐾', '2026-11-21 21:55:00', '2026-11-21 21:55:00');

-- Demo comments, matching the threads visible on the deployed site. Comment ids are
-- left to auto-increment; created_at sits just after each parent post.
INSERT INTO post_comments (post_id, user_id, content, created_at) VALUES
  (5, 1, 'The box is load-bearing. Never question cat structural engineering 📦', '2026-11-20 13:15:00'),
  (6, 2, 'Meta! Even the demo post has a changelog 😂', '2026-11-20 19:02:00'),
  (6, 1, 'Prove it. Edit something and watch the timestamp behave 🕵️', '2026-11-20 19:30:00'),
  (7, 2, 'The sunbeam has a better calendar than I do 😹', '2026-11-21 15:40:00'),
  (7, 3, 'Peak productivity achieved: horizontal and glowing 🐱', '2026-11-21 16:05:00'),
  (8, 1, 'Coffee first, coursework later - correct order of operations 🐾', '2026-11-21 22:12:00');
