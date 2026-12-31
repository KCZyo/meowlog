# MeowLog

A cat-themed microblog: one shared public timeline, posts of at most 280 characters,
accounts, editing and deleting your own posts, public profiles, staff moderation of the
timeline by a moderator role, and an installable PWA that keeps the pages you have opened
readable when the connection disappears.

**Stack (fixed by the coursework brief):** React 18 + Vite + Emotion + global CSS on the
front, plain PHP (no framework) + MariaDB/MySQL on the back, session cookies + CSRF token
for authentication. No Redux, no PHP framework, no TypeScript.

---


> **Repository note (2026-12-28).** This repository was made public and its
> history sanitized for the public release: some commit hashes changed, including
> several cited in the Part 1 report (submitted 2026-12-01). The pre-sanitization
> history is preserved privately; an old-to-new hash mapping for the cited commits
> ships with the Part 2 submission package.

## 1. Layout

```
api/                  PHP API - uploaded to the host as /api/
  index.php           front controller + router (the only runnable PHP file)
  .htaccess           denies everything in api/ except index.php
  config.example.php  committed template; real credentials live in gitignored files
  src/db.php          configuration layering + the one shared PDO connection
  src/http.php        JSON answers + ApiException
  src/security.php    session bootstrap, "who is signed in", roles, CSRF tokens
  src/validation.php  the server-side rules (mirrored by the React forms)
  src/handlers/       auth.php, posts.php, session.php, users.php, admin.php
db/
  schema-local.sql        ALL tables for the local XAMPP/MariaDB database
  schema-nuwebspace.sql   the same tables without CREATE DATABASE/USE, for phpMyAdmin
                        (the schema files are complete; the migrate-v*.sql files are
                        only for upgrading an OLDER database, never for a fresh one)
  migrate-v2-admin.sql    one-off ALTERs that bring an older database up to the admin version
  migrate-v3..v11.sql     later one-off migrations (engagement, reset tokens, e-mail codes, hashtags, assist throttle)
  seed-demo.sql           four demo accounts and eight demo posts
  seed-social-demo.sql    the follow graph, tags, mentions, notifications and
                          recent posts that make those features visible
frontend/
  index.html            the shell: title, theme colour, manifest, icons
  public/               manifest.webmanifest, sw.js, offline.html, pwa-icons/
  src/                  App.jsx, pages/, components/, api.js, constants.js, styles,
                        src/__tests__/ (65 Vitest + Testing Library component
                        tests in 10 files, npm test)
  .env.production       points the built app at /api/index.php?meowlog_route=
_deploy/                the exact upload copy for nuwebspace (see DEPLOY_nuwebspace.md)
tools/
  smoke-api.php         266 checks against a running API
  smtp-spy.php          throwaway SMTP server the smoke suite mails into
  ollama-spy.php        throwaway stand-in for Ollama (assist checks need no GPU)
  verify-pwa.mjs        54 checks against the built app in real Chrome
  ui-dock-check.py      13 checks driving the corner help desk in real Chrome
  pwa-install-check.py  live-site PWA installability audit over the DevTools Protocol
  db-cleanup.php        look inside the database / remove smoke-test leftovers
  make-icons.ps1        regenerates the PWA icon PNGs from the cat-balloon mark
  _dbg_reg.py, _rm_check.py, _e2e_clean_flow.py - one-off debug probes kept for
                        traceability; scratch, not part of any suite (excluded
                        from the Part 2 submission zip)
```

Lighthouse (mobile profile) against the live site on 2026-11-26: **100 / 100 / 100 / 100**
(performance / accessibility / best practices / SEO) - raw report kept at
tools/lighthouse-live-2026-11-26.json; open it at https://googlechrome.github.io/lighthouse/viewer/

The cat mark is one consistent drawing - an emoji-style cat head on a balloon string
(ears with pale inner triangles, big eyes with catchlights, blush, "w" mouth, whiskers) -
drawn as inline SVG in `NavBar.jsx` and `offline.html`, and rasterised to the icon PNGs by
`tools/make-icons.ps1`. The icons live under `pwa-icons/` rather than `icons/` because the
shared host reserves the `/icons/` URL path for its own error pages.

---

## 2. Requirements

- PHP 8.1 or newer (this machine uses the XAMPP PHP 8.2 at `C:\xampp\php\php.exe`).
- MySQL or MariaDB with `utf8mb4` (XAMPP: `C:\xampp\mysql\bin\mysql.exe`). Emoji are
  ordinary post text, so the character set is not optional.
- Node 18+ and npm for the frontend.
- Chrome, only for `tools/verify-pwa.mjs`.

---

## 3. Setting it up on a fresh machine

```powershell
# 1. Database: schema, then the demo data
C:\xampp\mysql\bin\mysql.exe --default-character-set=utf8mb4 -u root < db/schema-local.sql
C:\xampp\mysql\bin\mysql.exe --default-character-set=utf8mb4 -u root meowlog < db/seed-demo.sql
C:\xampp\mysql\bin\mysql.exe --default-character-set=utf8mb4 -u root meowlog < db/seed-social-demo.sql

# 2. Configuration. api/config.local.php is gitignored; start from the template.
Copy-Item api\config.example.php api\config.local.php
```

For local development `api/config.local.php` needs:

```php
return [
    'db_host' => 'localhost',
    'db_port' => '3306',
    'db_name' => 'meowlog',
    'db_user' => 'root',
    'db_password' => '',
    'session_secure_cookies' => false, // a Secure cookie never comes back over http://
];
```

Configuration is layered inside `api/src/db.php`: defaults, then `api/config.php`
(the hosting), then `api/config.local.php` (this machine). Only the template is committed,
so real credentials never reach the repository.

Review 2026-12-03, task 5 note: the config above is enough to browse and to sign in as
the four seeded demo accounts (their seeded flag is two_factor = 0, so no e-mail is
needed). Registration, two-factor sign-in and the password-reset flow all mail a code:
without SMTP keys the API answers them with an honest 503 instead of creating accounts
nobody can activate. To try those flows locally, copy the four `smtp_*` / `mail_from`
keys from `api/config.example.php` into `api/config.local.php` and point them at the
bundled throwaway server `tools/smtp-spy.php` (plain SMTP on 127.0.0.1:2525, accepts any
credentials, prints every message it receives) - exactly the setup `api/config.smoke.php`
uses when the smoke suite runs.
   The suite also aims the AI checks at `tools/ollama-spy.php` (127.0.0.1:11434), so set
   `'assist_url' => 'http://127.0.0.1:11434'` in the same file - and never start the two
   spies by hand: `tools/smoke-api.php` starts them itself and exits if a port is busy.

```powershell
# 3. The API on port 8080 (api/ is its web root)
C:\xampp\php\php.exe -S localhost:8080 -t api

# 4. The frontend on port 5173, which forwards /api/... to port 8080
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and sign in with an **email address** from the Demo-accounts table below - the sign-in form
asks for the e-mail, not the username. `frontend/vite.config.js` carries the proxy for both `dev` and
`preview`, and strips the leading `/api` because that PHP server's root already is `api/`.

### Demo accounts

| Username | Email | Password | Role |
| --- | --- | --- | --- |
| alex | `alex@meowlog.example` | `MeowLog2026!` | user |
| mia | `mia@meowlog.example` | `MeowLog2026!` | user |
| sam | `sam@meowlog.example` | `MeowLog2026!` | user |
| moderator | `moderator@meowlog.example` | `MeowLog2026!` | **admin** |

The database only ever holds bcrypt output; the plaintext above appears in a comment in
`db/seed-demo.sql` so the demo can be recorded. The moderator row exists only in the seed
(or `db/migrate-v2-admin.sql` for an existing database): the API has no way to register
into the admin role, which is the point of the exercise.

To watch the two-factor flow yourself, register a fresh account at
`/register` - it mails a 6-digit signup code first, and new accounts
default to `two_factor = 1`, so the sign-in afterwards asks for a second
mailed code (both stay valid for 15 minutes). The switch also lives under
`/settings`. Leave the four seeded accounts on one-step sign-in, though:
their addresses are placeholders, so no code can ever reach them, and
turning two-factor on would lock an account out - the toggle only works
from a signed-in session.

**Marker demo account - two-factor ON.** `s9twofa` / `meowlogdemo+s9@gmail.com` / `F4YhnwPKo@Dns!aX`
was registered live on the deployed site while capturing the demo video's
two-factor section, and - unlike the four seeded accounts - it keeps
two-factor sign-in ON, so a marker can try the full v10 flow on a
pre-built account without registering anything. Signing in asks for the
password AND a 6-digit code e-mailed to the account's own mailbox; the
code is mailed right after the password check passes, and each address is
budgeted 3 sign-in codes per 15 minutes (`VERIFY_MAX_SENDS`). The mailbox
is a disposable demo Gmail - no personal data, created only for this
project. Open it at mail.google.com as `meowlogdemo@gmail.com` / `MeowLog!2627`
and read the "MeowLog verification code" mail directly; a `+suffix`
address like the one above delivers to the same inbox. Once the second
factor is redeemed everything works normally: posting, the timeline,
`/settings` (switching two-factor back off asks for the current password
first).

---

## 4. Pages

| Route | Page |
| --- | --- |
| `/` | Welcome gate (big cat card + two buttons) while signed out; the Timeline once signed in |
| `/timeline` | Timeline for everybody, including visitors who have no account |
| `/signin` | Sign in - its own page, kept friendly like the rest of the app |
| `/register` | Create an account - likewise its own page |
| `/verify-email` | Enter the 6-digit code that opens a new account |
| `/forgot-password` | Ask for a reset link by e-mail |
| `/reset-password` | Follow the link's token and choose a new password |
| `/about` | What MeowLog is, the writing rules, the demo accounts, how it is kept safe |
| `/u/:username` | Public profile with that account's posts |
| `/me` | My posts (an anonymous visitor is sent to `/signin`) |
| `/p/:id` | One post |
| `/tag/:tag` | Every visible post carrying that hashtag, cursor-paged like the timeline |
| `/notifications` | The bell's inbox: mention, like, comment and follow events (sign-in only; opening the page marks them read) |
| `/u/:username/followers` and `/u/:username/following` | The follow graph of any account |
| `/p/:id/edit` | Edit form (only the author; a visitor is invited to sign in, a signed-in non-author is told why not) |
| `/settings` | Two-factor switch + change password (an anonymous visitor is sent to `/signin`) |
| `/admin` | Moderation panel - opens only for the moderator account |
| anything else | Not-found page, offering both the timeline and the front page |

Unknown post numbers and unknown usernames get their own pages rather than a blank screen.
The navigation is a full-width sticky bar at every window size: logo left, page links
centred on a desktop; at tablet/phone widths (1024px and below) the links move behind a
three-lines button and the account actions behind a person button, both top-right.

---

## 5. The API

Base: `api/index.php?meowlog_route=<route>` - query-string mode, the proven-safe routing
on this host (nginx fronts Apache; `.htaccess` works live for the `api/` files-deny rule
and the web-root SPA fallback - 403/200 verified - but its rewrite and header directives
are not dependable through the nginx front end, so routing travels as the query string
and security headers come from PHP). Every answer is JSON with
`Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.

| Route | Method | Sign-in | Notes |
| --- | --- | --- | --- |
| `session` | GET | no | who is signed in (including the role), plus the CSRF token |
| `register` | POST | no | username 3-30 chars, valid email, password 8+; creates a **pending** account and e-mails a 6-digit signup code (nobody is signed in until it is redeemed); always role `user` |
| `login` | POST | no | failure always says `Invalid email or password.`; accounts with two-factor ON answer `twoFactorRequired` plus a mailed code instead of a session |
| `logout` | POST | yes | destroys the session server-side |
| `password` | POST | yes | the current password has to verify, then the session id is replaced |
| `password/forgot` | POST | no | e-mails a one-hour reset link; the answer is identical for known and unknown addresses; three requests per address per 15 minutes |
| `password/reset` | POST | no | redeems the token from the link; the row is deleted the moment it is used |
| `register` + `email/verify` | POST | no | register e-mails a 6-digit code and leaves the account pending; login answers 403 until the code opens it |
| `email/resend` | POST | no | a fresh signup code, same throttle shape as the rest |
| `two-factor/verify` | POST | no | redeems the 6-digit sign-in code; only then does the session open |
| `two-factor` | POST | yes | the /settings switch: flip two-factor sign-in on or off |
| `password/send-code` | POST | yes | the 6-digit code that unlocks a change on /settings |
| `posts` | GET | no | the newest **visible** posts, five per cursor page (`ORDER BY created_at DESC, id DESC` + `before` cursor); a `?q=` search instead answers up to 50 matches |
| `posts` | POST | yes | 1-280 code points, each emoji counting once |
| `posts/:id` | GET | no | one post; a hidden post answers 404 unless you wrote it |
| `posts/:id/comments` | GET/POST | POST needs sign-in | the thread (oldest first, capped at 50 per post and 3 per account) / add a comment under the same 280-code-point rule |
| `posts/:id/comments/:cid` | DELETE | yes | the author removes their own comment; anyone else gets 403 |
| `posts/:id` | PUT | yes | author only (403 otherwise); `created_at` does not move |
| `posts/:id` | DELETE | yes | author only |
| `users/:username` | GET | no | profile plus that account's visible posts, never an email or a hash |
| `assist` | POST | yes | MeowAssist: `shorten` a draft, `summarise` the timeline or `help` (Coco, the help desk) - only when a model URL is configured; 10 calls per account per 15 minutes |
| `tags/:tag` | GET | no | one cursor page of visible posts carrying that hashtag (normalised lower-case) |
| `trending` | GET | no | the most-used hashtags of the past seven days (visible posts only) |
| `notifications` | GET | yes | the signed-in account's inbox; delivering a row marks it read. This GET is on the sign-in guard list - a private inbox is not public just because the verb is GET |
| `users/:username/follow` | POST/DELETE | yes | follow / unfollow (one edge per pair, a UNIQUE key makes duplicates impossible) |
| `users/:username/followers` and `/following` | GET | no | the account's follow graph, usernames only |
| `admin/posts` | GET | admin | every post with author, status and timestamps, for moderation |
| `admin/posts/:id/status` | PUT | admin | hide or restore; `updated_at` deliberately does **not** move |
| `admin/posts/:id` | DELETE | admin | moderator-side delete |

Two guard rails cover every POST, PUT and DELETE: you have to be signed in (401), and the
request has to carry the session's CSRF token in the `X-CSRF-Token` header (400). The
session cookie is `meowlog_session`, HttpOnly, SameSite=Lax, and Secure whenever the site
is served over https. Signing in calls `session_regenerate_id(true)`.

All SQL goes through prepared statements, and the `email` column is never selected, so it
cannot leak through a post or a profile answer.

### Moderation and roles (the coursework extension)

- The role lives in `users.role` and is **re-read from the database on every admin
  request**, so a session cannot keep an old role after the database changes. A signed-out
  caller of an admin route gets 401, a signed-in ordinary user gets 403.
- A moderator can list, hide, restore and delete posts - but **cannot edit anyone's text**:
  the normal `PUT posts/:id` stays author-only, and there is no admin edit endpoint at all.
- A hidden post leaves the public timeline and profile lists, and answering its direct URL
  is a **404, not a 403** - the API never confirms that a moderated post exists. The author
  still sees their own hidden post, flagged "Hidden by a moderator", and can edit or delete
  it as usual.
- Hiding and restoring leave `updated_at` alone, so a moderated post never gains a fake
  "edited" label.
- The moderation panel shows only id, author, status, timestamps and content - no email
  addresses and no hashes.

---

## 6. Checking it works

### The API

```powershell
C:\xampp\php\php.exe -l tools\smoke-api.php      # syntax only
C:\xampp\php\php.exe tools\smoke-api.php         # needs the API running on localhost:8080 + the spy config above
```

Options: `--base=http://other-host:port`, and `--keep` to leave the throwaway accounts
behind for looking at by hand.

The test registers throwaway accounts and then proves: the session handshake and cookie
flags; that answers are JSON, uncached and not sniffer-bait; that visitors and CSRF-less
requests are refused; every register, login and password rule (including the identical
answer for a wrong password and an unknown address); the 280-character rule counted in
code points (281 emoji rejected, 280 letters accepted); timeline order and that editing
does not move a post down; that a second account cannot edit or delete the first one's post
(403) and cannot do it by adding extra fields either; that profiles never expose an email
address or a hash; that the admin routes answer 401 while signed out and 403 for an
ordinary account; that hiding a post takes it out of the timeline and profile lists, turns
its direct URL into a 404 for strangers, shows the author their own post flagged as
hidden, and leaves `updated_at` untouched; that restoring brings it back; that even the
moderator cannot change anyone's text; that the 400/404/405 shapes for bad ids, unknown
routes and unsupported methods are right; that text which looks like an attack comes back
as text; and that a deleted post is gone. Afterwards it deletes its own accounts and posts
unless `--keep` was passed, and it exits non-zero when anything failed. Current result:
**266 checks, 266 passed** (12 of them the v10 two-factor sign-in step plus the
2026-12-01 code-review hardening cases; it also covers search, cursor
pagination, the login throttle, likes, comments (including an author deleting their own),
the social layer (trending tags, @mentions with the notification bell, the follow graph
and the Following-only feed),
the cascade cleanup, the whole password-reset flow, and the two code flows (signup
confirmation and change-password). The suite runs against a throwaway SMTP server
(`tools/smtp-spy.php`) from start to finish and reads the codes and links straight out of
the captured e-mails, proving the API's answers match what actually left the server).

### The PWA

```powershell
node tools\verify-pwa.mjs
node tools\verify-pwa.mjs --chrome "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

The script starts `vite preview` and `vite dev` by itself and drives real Chrome through
the DevTools Protocol. It checks that the manifest is served, linked from the page and
parsed by Chrome without errors; that both icons exist at their declared sizes and are
square PNGs; that the built app registers a service worker scoped to the whole site which
controls the page after a reload; that the cache names carry the `meowlog-` version
prefix; that `offline.html` is precached; that nothing under `/api/` is cached, before or
after API traffic; that all fifteen route paths answer with their own page - the Welcome
gate on `/`, the public timeline on `/timeline`, the sign-in hints for `/me`, `/settings`
and `/admin` while nobody is signed in; that the 404 page offers both the timeline and the
front page; that `index.html` and `offline.html` carry the same brown theme colour; that
the navigation at phone width is a sticky top bar whose links sit behind the person and
three-lines buttons, and at desktop width a full-width bar with the content column
centred under it and capped at a readable width; that the skip-to-content link is present;
that the development server registers no worker at all; and that after the servers are
killed a page opened earlier still opens, while a page never opened before gets the static
offline page. Current result: **54/54 checks passed**.

`verify-pwa.mjs` serves `frontend/dist`, so run `npm run build` in `frontend/` first
whenever frontend code has changed.

`tools/pwa-install-check.py` does the same job against the **live** site through Edge's
remote debugging port (manifest parsed, icons fetchable, worker active, offline page) and
exits non-zero on any failure - useful after every nuwebspace deployment.

### The database

```powershell
C:\xampp\php\php.exe tools\db-cleanup.php            # show accounts, posts, leftovers
C:\xampp\php\php.exe tools\db-cleanup.php --clean    # delete the smoke-test leftovers
```

It loads its settings through `api/src/db.php`, so it always talks to the same database as
the API. Leftovers are matched by username only (`smoke...`, `rsmoke...`, `unique_smoke...`
and the older `tester...` / `rival...` names), which means alex, mia and sam can never be
removed by it. For a completely clean start:

```powershell
C:\xampp\mysql\bin\mysql.exe --default-character-set=utf8mb4 -u root < db/schema-local.sql
C:\xampp\mysql\bin\mysql.exe --default-character-set=utf8mb4 -u root meowlog < db/seed-demo.sql
C:\xampp\mysql\bin\mysql.exe --default-character-set=utf8mb4 -u root meowlog < db/seed-social-demo.sql
```

---

## 7. Offline behaviour, on purpose

The service worker precaches the app shell (`/`, `/offline.html`, the manifest, the icons)
and keeps navigations it has already fetched, but it never caches anything under `/api/`.
That is a decision rather than an omission: an out-of-date timeline is worse than an
unavailable one. So offline you can still open the app and the pages you have already seen,
a notice says the connection is missing, the composer explains that posting needs a
connection, and a page you never opened before is answered with `offline.html`.

Development mode deliberately registers no service worker at all - `main.jsx` guards the
registration behind `import.meta.env.PROD` - because caching the files that are being
edited makes `npm run dev` impossible to work with.

When the app code, the icons or the offline page change, bump `VERSION` in
`frontend/public/sw.js` so every installed copy throws its old caches away on next visit.

---

## 8. Deploying to the host

The step-by-step runbook (in Chinese, with the post-upload verification ladder) is
`DEPLOY_nuwebspace.md`. The short version:

1. Upload the contents of `frontend/dist/` into the web root and the `api/` folder next to
   it, so the API lives at `https://<yoursite>/api/index.php`. `.env.production` already
   points the frontend at `/api/index.php?meowlog_route=`. Never upload
   `api/config.local.php`; the host copy is `api/config.php`.
2. Import `db/schema-nuwebspace.sql` through phpMyAdmin (the panel creates the schema, so
   that file leaves out `CREATE DATABASE` and `USE`), then `db/seed-demo.sql` if the demo
   data is wanted there too. A database from before the admin feature is upgraded instead
   with `db/migrate-v2-admin.sql`.
3. Create `api/config.php` from `api/config.example.php` with the panel's database name,
   user and password, `'session_secure_cookies' => true` - the site is https - and the SMTP
   block (host, port 465, Gmail address, app password). The host has no working `mail()`
   (no local mail daemon), so the app speaks SMTPS to the provider itself in `src/mailer.php`.
4. Make sure unknown paths return `index.html`: the router owns them, so a direct link to
   `/u/alex` has to reach the single-page app. On nuwebspace that is a `.htaccess` in the
   web root with a rewrite fallback plus an `ErrorDocument 404 /index.html` - verified
   live, as is `api/.htaccess`, which really does return 403 for everything inside `api/`
   except `index.php` on this host despite the nginx front end.
5. Keep the icon folder named `pwa-icons/`: the host reserves the URL path `/icons/` for
   its own error pages, so files under `/icons/` return 404 no matter what is on disk.
6. One-off helper PHP scripts, if ever needed, go in the web root, never inside `api/` -
   the `FilesMatch` rule there only lets `index.php` through.

---

## 9. Known limits

- No private messages, user blocks or image uploads. Likes, comments (an author may
  delete their own), signup confirmation codes, change-password codes and password reset
  by e-mail DO exist (one like per account per post enforced by a UNIQUE key, comments
  share the 280-code-point rule and are capped at 50 per post with 3 per account, every code and reset token
  is stored only as SHA-256 and is single-use); so does the social layer - a follow graph
  with a Following-only feed, @mentions, trending tags and a notification bell (a mention
  notifies each resolved account once per post, deduplicated in the INSERT itself, and
  editing a post diffs the mentions instead of re-pinging everyone). Replies-to-replies,
  blocks and a report queue stay out of scope and are written up in the report.
- Posts are plain text. React renders the content as a text child, so markup typed into a
  post stays harmless text - the API stores it exactly as it arrived.
- One shared timeline. It is paginated with a cursor (five posts per page plus an
  "Older posts" button) and searchable with `?q=` over post text. Posts can carry `#hashtags`: the server derives them from the text (lower-cased, max 10 per post, letters first) and each tag gets its own cursor-paged page at `/tag/:tag`. MeowAssist (optional, off by default) shortens a draft or summarises the newest 20 posts through a home-run Ollama model behind a free tunnel - `docs/meowassist-setup.md`. A signed-in account
  can follow others and switch the timeline to a Following-only feed; the trending panel
  and the bell live in the navigation.
- Moderation covers hide / restore / delete only. Banning accounts, a report queue and an
  audit log of moderation actions are natural next steps but were left out on purpose to
  keep the extension explainable.
- Offline means "the pages you have already opened", not a queue that posts later.
- The API is a small hand-written router rather than a framework: enough for the
  API routes, and every line is explainable in the demo video.
