# MeowLog - Project Status & Requirements Map
Updated: 2026-12-03 (review round 4 applied: Part 1 cover AI statement names the
Cline coding agent; GitHub project board Roadmap screenshot embedded as Figure 9;
live redeployed the same day - tunnelled SFTP, 25 files md5-verified, live now
serves sw meowlog-v36 + index-C5VnbTUZ.js; migrate-v11 run once on the live DB;
live API/header probes + fresh Lighthouse 2026-12-03 in tools/)

## 1. What the assessment asks for (KV6025 Part 1 + Part 2)

Part 1 - Design for an interactive application (submit before 14 Jan 2027, 16:00)
- Report (~2200 words) covering: purpose/users, core functions, visual identity and
  screen design, technical overview (architecture, database, security), development
  approach (incremental delivery, tools, testing, risk, feedback), AI-use declaration.
- Evidence: wireframes, architecture + schema diagrams, colour/identity system,
  roadmap, draft-feedback response table.
- Required stack: JavaScript/React frontend, styling framework (Emotion/CSS),
  PHP + MySQL backend, deployed on Northumbria nuwebspace hosting.
- Core product shape: text microblog with accounts, one shared timeline, CRUD of
  own posts, 280-char limit with emoji, installable responsive PWA.

Part 2 - Implementation + demonstration (due 21 Jan 2027, 16:00)
- Working deployed application (already live ahead of plan).
- ~15-minute demonstration video (0-5 min app demo mobile-first + responsive
  desktop; 5-15 min key-code walkthrough). Script: DEMO_SCRIPT.md (Cantonese) + DEMO_SCRIPT_EN.md (English), issue #21.
- Submission archives: frontend zip (no node_modules), backend zip (no config*.php),
  final live-URL smoke on 2027-01-20 (issue #22; zips already built - see 4).

## 2. Feature inventory (all shipped on https://w26047798.nuwebspace.co.uk)

Core
- Accounts: register (unique username + e-mail + password), 6-digit e-mail code
  confirmation with auto sign-in, sign-in/out (two-factor: new accounts also need
  a 6-digit sign-in code; the four demo accounts are exempt and can enrol from
  Settings), login throttling (5 tries),
  forgotten-password reset via 1-hour single-use SMTPS link, password change
  behind another e-mail code.
- Timeline: single shared feed + Following-only scope tabs; stable ordering
  (created_at DESC, id DESC); cursor pagination; keyword search row.
- Posts: 280 Unicode code points (client counter + server validation), emoji
  shortcut bar, edit (keeps original timestamp) / delete (confirm) - owner only.
- My posts (/me): own profile stats + composer (create posts here) + own cards
  with edit/delete + link to own public profile.
- My profile (account menu): own public page /u/:name exactly as visitors see it.
- Engagement: one like per account per post (optimistic UI), comment threads
  (280 cp, max 50/post with 3/account, author-delete), comment counts on cards.
- Hashtags: server-parsed, tag pages, weekly trending panel (last 7 days).
- Mentions: @name resolves to accounts, feeds notifications.
- Notifications: bell + unread badge + Alerts tab (mentions/likes/replies/follows).
- Follow graph: follow/unfollow, followers/following list pages (walkable),
  Following-only feed.
- Moderation: /admin for the moderator role only - hide / restore / delete,
  never rewrite; hidden posts 404 for everyone but author + moderator.
- MeowAssist (AI): composer "AI shorten", "Summarise the timeline", Coco help
  dock; llama model via private endpoint behind the same PHP API; 10 calls /
  15 min per account quota; prompt-injection guard; UI hides itself when no
  model is configured in api/config.php.

Experience / platform
- Responsive: desktop bar + centred column; phone top bar + 4-tab bottom bar.
- Dark mode from one token set (stored preference); relative timestamps;
  initials avatars; skeleton loading; motion batch with prefers-reduced-motion.
- PWA: manifest + icons (/pwa-icons/, not /icons/ which Apache reserves),
  service worker (app shell precached, API never cached; stale lists explain
  the connection need), offline shell verified in Chrome.
- Accessibility: contrast AA tokens, visible focus, accessible names, keyboard.
- Security headers: CSP/HSTS/nosniff/referrer-policy from the API; config.php
  403 on the host; CSRF token on every change; httponly/samesite session cookie.

## 3. Quality evidence
- Vitest component suite: 65 tests, 10 files - green 2026-12-03.
- API smoke suite (tools/): 266 checks (incl. the two-factor cases and the
  2026-12-01 review hardening checks); browser PWA
  suite: 54 checks - local by construction (they seed the local DB), re-run
  before submission; against live the check ladder is the API auth/timeline/
  header probes + the PWA install path (Part 1 quotes these counts).
- GitHub Actions CI on every push: PHP lint + npm build + component suite.
- STRIDE one-page threat model + ZAP/curl probes (issue #18).
- Lighthouse live: 2026-11-26 mobile 100/100/100/100; re-audited after the
  2026-12-03 redeploy - mobile 93/100/100/100, desktop 99/100/100/100
  (performance/a11y/best-practices/SEO); both JSON reports saved in tools/.
- Figma wireframe set: 13 screens x desktop 1440x900 + mobile 390x844 (issue #19
  closed; share link in the issue; PDFs + SVG sources in figma-wireframes/).
  Re-exported 2026-11-30: auth screens annotate the two-factor code step; mascot
  overflow fixed; build_pdfs.py added for reproducible exports.

## 4. Submission assets (built 2026-11-28; REBUILT 2026-12-03 from 8083d72;
##    moved 2026-12-04 into KV6025_Porject\Code_Submission_Part2\)
- C:\Users\hung\Desktop\KV6025_Porject\Code_Submission_Part2\meowlog-frontend.zip
  (60 files, git-tracked frontend/ incl. src/ + __tests__, no node_modules or
  dist; sha256 398def800abbf354…, byte-matched HEAD file by file)
- C:\Users\hung\Desktop\KV6025_Porject\Code_Submission_Part2\meowlog-backend.zip
  (30 files: api/ + db/ incl. schema + migrations + demo seeds;
  config.php/local/nuwebspace/smoke excluded, credential-scanned clean;
  sha256 29db68edd01574e1… (rebuilt after the schema IF NOT EXISTS fix),
  byte-matched HEAD file by file)
- DEMO_SCRIPT.md (15-min plan, live-site click path, code walkthrough order)
- Part 1 report: `../MeowLog_Part1_v12_2026-12-03.docx` (word count excluding the
  cover page confirmed below 2200; see the report's own cover) - docx metadata
  scrubbed 2026-12-04 (author/title/last-author now the submitting student; the
  cover-sheet template's original creator string was removed; body text, page
  count and the PDF are unchanged) - v12 embeds the
  implemented-design Figma wireframe composites (Figures 3-6, mobile-first), the
  architecture diagram (Figure 7, AI) and an author-created schema diagram
  (Figure 8), and answers the 2026-12-03 review points
- figma-wireframes/: MeowLogWireframes_Desktop.pdf, MeowLogWireframes_Mobile.pdf,
  ShareLink_AnyoneCanView.txt, svg/ (26), png/ (26), gen_wireframes.py,
  build_pdfs.py

## 5. Issue board (KCZyo/meowlog)
Closed: #1-#20, #23-#27, #29, #30 (all build/quality/design work).
Open:
- #21 demonstration video - script done; recording still to do (record after
  final code freeze).
- #22 submission packages - zips built + verified (kept OPEN for the 2027-01-20
  live-URL smoke; owner to confirm before closing).
- #28 Part 1 final proof + roadmap screenshot + submit - Part 1 content review
  done (see Part 1 review notes); roadmap screenshot DONE (project board
  Roadmap view embedded as Figure 9, 2026-12-03); still needs: final proof
  pass, upload before 14 Jan 16:00.

## 6. Known deferred / out of scope
- Offline posting & sync; image/upload posts; DM; emoji search libraries/stickers.
- Mochi's Corner (/cats) removed at owner request (issue #30).
- Search and tag pages intentionally not nav tabs (search row on timeline; tag
  pages from chips) - documented in wireframes + Part 1.
