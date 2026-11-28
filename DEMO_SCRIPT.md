# MeowLog - Demonstration Video Script (~15 minutes)

Spec (issue #21): 0-5 min app demo, mobile-first plus responsive desktop;
5-15 min implementation walkthrough of key code only.

Recording notes
---------------
- Record the live site: https://w26047798.nuwebspace.co.uk
- Mobile demo: resize Chrome to 390x844 (DevTools device toolbar, or just a
  narrow window) BEFORE recording; desktop: maximised window.
- Sign in once as `mia` in a normal tab and keep that tab; sign in as `alex`
  in a second tab so follow/notification effects are visible live.
- Demo accounts (seeded, also listed on the About page): `alex`, `mia`, `sam`
  (ordinary) and `moderator` (admin). Password for all: `MeowLog2026!`
- Have the code open in VS Code in a second window, files pre-tagged in the
  order below, so Alt-Tab between segments stays quick.
- Keep the camera/mic quiet; no facecam needed. Speak slowly; the timings
  already include click pauses.

PART A - App demo, mobile-first (0:00 - 5:00)
============================================

0:00 - 0:30  What MeowLog is (phone width)
  Show the welcome gate at "/" - floating shapes, "Join the timeline" /
  "Sign in". One sentence: "MeowLog is a text microblog: 280-character
  posts, one shared timeline, profiles, follow graph, and an AI helper
  called MeowAssist. It is a PWA deployed on nuwebspace."

0:30 - 1:15  Sign in + timeline (phone width)
  Sign in as `mia`. Land on the timeline. Point at the bottom tab bar
  (Timeline / About / Alerts / My posts) and the top bar (theme toggle,
  bell with unread badge, account). Click the theme toggle - dark mode.
  Say the theme + the shell are cached by the service worker.

1:15 - 2:15  Create, edit, delete a post (the "My posts" flow)
  Open the composer, type a short post with one hashtag and one emoji,
  the counter counts emoji as one character. Post it - it appears at the
  top instantly. Then go to "My posts": the page carries my follower and
  following counts AND the same composer - "this is where I create posts".
  Edit the post (timestamp stays), then mention the delete button exists.

2:15 - 3:00  Engage: like, comment, notifications
  Open a post from `alex` (click the timestamp on the card). Like it,
  add a comment. Switch to the `alex` tab: the bell badge lights up,
  Alerts list shows the like and the reply.

2:35 - 3:40  Follow graph + own public page
  As `alex`: Notifications -> follow `mia`. Back on `mia`'s tab: account
  menu -> "My profile" - "this is my own public page, exactly what
  visitors see". Click the followers number -> followers list; click a
  name in the list -> walk their profile ("you can walk the graph").

3:40 - 4:20  Search, hashtags, trending
  Type in the timeline search row. Click a hashtag chip -> tag page.
  Click a trending tag in the sidebar. Note: search is a row on the
  timeline, tag pages come from chips - that is why neither is a nav tab.

4:20 - 5:00  MeowAssist (AI)
  Click "Summarise the timeline" - the AI summary card appears. Then in
  the composer type something long and use "AI shorten". Mention the
  quota (10 calls / 15 min) shown under the button, and that the AI is a
  llama model served from a private endpoint behind the same PHP API.

PART B - Implementation walkthrough, key code only (5:00 - 15:00)
=================================================================

5:00 - 6:30  Stack + layout (show repo tree once)
  "React SPA (Vite + React Router + Emotion styled-components) served as
  static files; a PHP 8 JSON API on the same host; MySQL; PWA
  service worker." Point at: frontend/src (47 files), api/index.php as
  the router, api/src/handlers (8 handlers), api/src/security.php.
  Mention Vitest: 56 unit tests in 8 files (npm test).

6:30 - 8:00  Auth + session security (api/src/security.php + auth.php)
  Show: session_start_secure (httponly + samesite cookie), bcrypt via
  password_hash, one generic failure message, throttling after five
  failures, CSRF token issued per session and required on every change,
  role checked per admin request. Show 6-digit code flow for e-mail
  verification and password change (mailer.php sends via PHPMailer).

8:00 - 9:30  Posts API (api/src/handlers/posts.php)
  handle_posts_list: cursor pagination (read_timeline_cursor), search,
  scope (All vs Following). extract_hashtags/sync_post_tags - tags are
  parsed server-side into their own table. Owner-only update/delete.
  Show parameterised PDO queries in db.php. XSS point: frontend renders
  post text as text nodes, never innerHTML.

9:30 - 10:45  Social graph + notifications (api/src/handlers/social.php)
  follow/unfollow (no approval flow), getFollowGraph powering the two
  list pages, notifications generated for mentions (extract_mention_
  tokens), likes, comments, follows; unread badge count endpoint.

10:45 - 11:45  Moderator model (api/src/handlers/admin.php + engagement)
  Three powers only: hide, restore, delete - never edit text. find_
  viewable_post is the single gate: hidden posts 404 for everyone except
  author + moderator. Demo /admin quickly if time allows.

11:45 - 13:00  AI layer (api/src/handlers/assist.php)
  Quota ledger (assist_call_count / assist_record_call: 10 calls / 15
  min per account), prompt building, llama model through an OpenAI-style
  endpoint; assist_url lives in config.php which is NOT in the
  submission zip - the app degrades gracefully (AI UI hidden) when the
  config is absent. Frontend AssistDock + summarise strip.

13:00 - 14:15  Frontend state + PWA (frontend/src/App.jsx, api.js, sw.js)
  App.jsx: session state at the top, routes, "Waking the cats..." while
  session loads. api.js: one fetch wrapper, CSRF attached, every call
  returns typed errors that the pages turn into visible messages.
  sw.js: app shell precached (offline shell), API never cached - pages
  explain the connection need instead of stale data; version bump
  (meowlog-v31) invalidates old caches.

14:15 - 15:00  Testing + deploy + wrap
  Show one Vitest file running green (npm test). Deploy: build ->
  dist + api rsynced to nuwebspace; .htaccess rewrites /api/* to
  api/index.php; DB on nuwebspace_db. Close: "Thank you."

Checklist before recording
--------------------------
[ ] Live site loads from a fresh profile (hard refresh, SW v31)
[ ] Both tabs signed in (mia + alex), moderator tab optional
[ ] Phone-width window ready (390x844)
[ ] VS Code second window with files pinned: security.php, posts.php,
    social.php, admin.php, assist.php, App.jsx, api.js, sw.js
[ ] One throwaway post created earlier deleted, timeline looks tidy
[ ] Mic levels checked; OBS records both windows via Alt-Tab scene
