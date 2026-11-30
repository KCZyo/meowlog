-- =====================================================================================
-- db/seed-social-demo.sql  -  demo data for the social layer (v9 tables)
-- -------------------------------------------------------------------------------------
-- Run AFTER db/schema-local.sql + db/seed-demo.sql on a fresh database, or on an
-- EXISTING one (every statement is idempotent: INSERT IGNORE on the tables with a
-- UNIQUE key, WHERE NOT EXISTS on the ones without).
--
--     C:\xampp\mysql\bin\mysql.exe -u root meowlog < db/seed-social-demo.sql
--
-- It fills the tables that seed-demo.sql leaves empty so every social feature is
-- visible while browsing:
--   follows          -> follower/following counts, /follow-lists, the Following feed
--   post_tags        -> hashtag chips on cards, /tag/<name>, the Trending sidebar
--   post_mentions    -> highlighted @name in a post, the bell row it queues
--   notifications    -> the nav bell badge and /notifications inbox
--   post_likes / post_comments extra rows -> richer threads to show with them
--
-- The four demo posts (9-12) are stamped with DATE_SUB(NOW(), INTERVAL n DAY) on
-- purpose: handle_trending() only counts visible posts from the last TRENDING_DAYS
-- (7) days, and the original seed posts age out of that window. Relative stamps keep
-- Trending alive whenever the demo database is imported.
-- =====================================================================================

-- ---- four extra demo posts carrying hashtags + @mentions (source of truth for the
-- ---- derived tables post_tags / post_mentions; rows below mirror exactly what
-- ---- sync_post_tags() and sync_post_mentions() would write for this text).
INSERT IGNORE INTO posts (id, user_id, content, created_at, updated_at) VALUES
  (9,  2, 'Demo drop: everything on this timeline is a real MySQL row. Tap a hashtag: #cats #deadline #demo - and pinging @alex lights up his bell.', DATE_SUB(NOW(), INTERVAL 4 DAY), DATE_SUB(NOW(), INTERVAL 4 DAY)),
  (10, 1, 'Sunbeam season is officially open. #cats #sunbeam',                     DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 3 DAY)),
  (11, 3, 'Deadline week fuel: coffee, keyboard, cat supervision. @mia your turn to supervise.', DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY)),
  (12, 1, 'Edit this post and watch the timeline order stay put. #demo #timeline', DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_SUB(NOW(), INTERVAL 1 DAY));

-- ---- post_tags: identical to what sync_post_tags() would derive (lower-cased,
-- ---- no '#', UNIQUE (tag, post_id)).
INSERT IGNORE INTO post_tags (post_id, tag) VALUES
  (9, 'cats'), (9, 'deadline'), (9, 'demo'),
  (10, 'cats'), (10, 'sunbeam'),
  (11, 'deadline'), (11, 'cats'),
  (12, 'demo'), (12, 'timeline');

-- ---- post_mentions: identical to what sync_post_mentions() would resolve.
INSERT IGNORE INTO post_mentions (post_id, user_id) VALUES
  (9, 1),   -- @alex in mia's post 9
  (11, 2);  -- @mia in sam's post 11

-- ---- follows: one edge per pair; the demo shows a small connected graph
-- ---- (alex and mia mutual, sam follows both, mia follows sam too).
INSERT IGNORE INTO follows (follower_id, followee_id) VALUES
  (1, 2), (2, 1), (3, 1), (3, 2), (2, 3);

-- ---- extra likes so like-counts and bell rows look lived-in.
INSERT IGNORE INTO post_likes (post_id, user_id) VALUES
  (9, 1), (9, 3), (10, 2), (10, 3), (11, 2), (12, 2), (3, 1);

-- ---- extra comments on the new threads (no UNIQUE key -> WHERE NOT EXISTS guard).
INSERT INTO post_comments (post_id, user_id, content, created_at)
SELECT * FROM (
  SELECT 9  AS post_id, 1 AS user_id, 'Ding - got your mention in my bell right away.' AS content, DATE_SUB(NOW(), INTERVAL 3 DAY) AS created_at UNION ALL
  SELECT 10, 3, 'Sunbeam physics: unavoidable.', DATE_SUB(NOW(), INTERVAL 2 DAY) UNION ALL
  SELECT 11, 2, 'Supervision mode: lying on the keyboard.', DATE_SUB(NOW(), INTERVAL 1 DAY)
) AS new_c
WHERE NOT EXISTS (
  SELECT 1 FROM post_comments pc
  WHERE pc.post_id = new_c.post_id AND pc.user_id = new_c.user_id AND pc.content = new_c.content
);

-- ---- notifications: mirror what notify() would have queued for every event above
-- ---- (never self-notify; same NOT EXISTS duplicate rule as the API itself).
INSERT INTO notifications (user_id, actor_id, kind, post_id, is_read, created_at)
SELECT * FROM (
  -- mentions
  SELECT 1 AS user_id, 2 AS actor_id, 'mention' AS kind, 9  AS post_id, 0 AS is_read, DATE_SUB(NOW(), INTERVAL 4 DAY) AS created_at UNION ALL
  SELECT 2, 3, 'mention', 11, 0, DATE_SUB(NOW(), INTERVAL 2 DAY) UNION ALL
  -- follows (post_id NULL)
  SELECT 2, 1, 'follow', NULL, 0, DATE_SUB(NOW(), INTERVAL 5 DAY) UNION ALL
  SELECT 1, 2, 'follow', NULL, 0, DATE_SUB(NOW(), INTERVAL 5 DAY) UNION ALL
  SELECT 1, 3, 'follow', NULL, 0, DATE_SUB(NOW(), INTERVAL 5 DAY) UNION ALL
  SELECT 2, 3, 'follow', NULL, 0, DATE_SUB(NOW(), INTERVAL 5 DAY) UNION ALL
  SELECT 3, 2, 'follow', NULL, 0, DATE_SUB(NOW(), INTERVAL 4 DAY) UNION ALL
  -- likes (recipient = post author)
  SELECT 2, 1, 'like', 9,  0, DATE_SUB(NOW(), INTERVAL 3 DAY) UNION ALL
  SELECT 2, 3, 'like', 9,  0, DATE_SUB(NOW(), INTERVAL 3 DAY) UNION ALL
  SELECT 1, 2, 'like', 10, 0, DATE_SUB(NOW(), INTERVAL 2 DAY) UNION ALL
  SELECT 1, 3, 'like', 10, 0, DATE_SUB(NOW(), INTERVAL 2 DAY) UNION ALL
  SELECT 3, 2, 'like', 11, 0, DATE_SUB(NOW(), INTERVAL 1 DAY) UNION ALL
  SELECT 1, 2, 'like', 12, 0, DATE_SUB(NOW(), INTERVAL 1 DAY) UNION ALL
  SELECT 3, 1, 'like', 3,  0, DATE_SUB(NOW(), INTERVAL 3 DAY) UNION ALL
  -- comments (recipient = post author)
  SELECT 2, 1, 'comment', 9,  0, DATE_SUB(NOW(), INTERVAL 3 DAY) UNION ALL
  SELECT 1, 3, 'comment', 10, 0, DATE_SUB(NOW(), INTERVAL 2 DAY) UNION ALL
  SELECT 3, 2, 'comment', 11, 0, DATE_SUB(NOW(), INTERVAL 1 DAY)
) AS new_n
WHERE NOT EXISTS (
  SELECT 1 FROM notifications n
  WHERE n.user_id = new_n.user_id AND n.actor_id = new_n.actor_id
    AND n.kind = new_n.kind AND n.post_id <=> new_n.post_id
);
