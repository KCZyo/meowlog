# Cline Prompt — Build MeowLog from scratch

> Paste everything below the line into Cline as the first task. The folder `MeowLogApp/` is EMPTY — build from scratch. Do not read or depend on any other folder except where explicitly stated.

---

You are building **MeowLog**, a cat-themed text-based microblogging web app, for a university coursework project. This specification is complete and self-contained — follow it exactly. Deviating from the required stack can invalidate the coursework.

## 1. Hard constraints (pass/fail — never violate)

- Frontend: **JavaScript + React + Vite** only. No TypeScript, no Next.js, no other frameworks.
- Styling: **global CSS AND Emotion (`@emotion/react` + `@emotion/styled`)** — both must genuinely be used (CSS for global reset/tokens, Emotion for components).
- Backend: **plain PHP (no framework) + MariaDB**. No Laravel/Slim etc.
- State management: React component-local state + Fetch API. NO Redux/Zustand/MobX/react-query.
- The app will be deployed on shared hosting (nuwebspace, nginx front). Do not rely on Apache rewrite magic — the frontend calls the API in **query-string mode** (see section 4).
- The student must be able to explain EVERY line of code in a demo video: keep code simple, well organised, consistently formatted, every file and non-trivial function commented.

## 2. Product spec

MeowLog = short text posts (max **280 Unicode code points**) on a shared public timeline. Cat-themed visual identity, but content is NOT limited to cats. Emoji are typed as text (stored in the post content, never as image files, never a separate mood table).

**Explicitly OUT of scope (do NOT build):** comments, likes, private messages, image uploads, emoji picker libraries, offline post syncing.

In-app emoji shortcut bar inserts these at the cursor: (cat) (sleepy) (paw) (coffee) — a predefined array, no library.

## 3. Repository layout (create exactly this)

```
MeowLogApp/
  api/                      # PHP backend (uploads to web root as /api/)
    index.php               # front controller + router
    .htaccess               # deny all except index.php (see section 8)
    src/
      db.php                # config loader + shared PDO connection
      http.php              # JSON response helpers
      security.php          # session + CSRF helpers
      validation.php        # shared server-side validators
      handlers/             # one file per resource: session, auth, posts, users
    config.example.php      # template (committed); config.php/config.local.php are gitignored
  db/
    schema-local.sql        # for XAMPP dev (CREATE DATABASE meowlog ...)
    schema-nuwebspace.sql   # for phpMyAdmin (no CREATE DATABASE/USE)
    seed-demo.sql           # demo accounts for the marking video (bcrypt hashes, never plaintext)
  frontend/                 # Vite + React app
    package.json, vite.config.js, .env.production, index.html
    public/  (manifest.webmanifest, icons/, offline.html)
    src/
      main.jsx, App.jsx, api.js      # api client helper
      styles/global.css               # reset + CSS custom properties (palette)
      components/  (PostCard, Composer, EmojiBar, NavBar, ConfirmDialog, forms...)
      pages/       (one file per route in section 6)
    sw.js served from public scope
```

## 4. Database schema (exact)

```sql
CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(30) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE posts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  content VARCHAR(280) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_posts_user (user_id),
  KEY idx_posts_timeline (created_at, id),
  CONSTRAINT fk_posts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

Timeline ordering is always `ORDER BY created_at DESC, id DESC` (stable tie-break). Editing a post must NOT change its position (only `updated_at` moves).

Local dev: XAMPP MariaDB, PHP at `C:\xampp\php\php.exe`. `config.local.php` uses `host=localhost`, db `meowlog`, user `root`, empty password, `session_secure_cookies => false`. The committed `config.example.php` shows the production shape (`db_host=nuwebspace_db`, db/user = hosting id `w26047798`, password placeholder). **Never commit or print real production credentials.**

## 5. API contract (JSON only)

Front controller `api/index.php` reads the route from query param **`meowlog_route`** FIRST (e.g. `index.php?meowlog_route=posts/12`), falling back to PATH_INFO. Every response: JSON, `Cache-Control: no-store`. Status semantics: 400 validation / 401 auth / 403 ownership / 404 not found / 500 server (generic message, no internals leaked).

| Route (meowlog_route) | Method | Auth | Behaviour |
|---|---|---|---|
| `session` | GET | optional | `{user:{id,username}, csrfToken}` or `{user:null, csrfToken}` |
| `register` | POST | - | `{username,email,password}` -> create with `password_hash()`, auto-login, `session_regenerate_id(true)` |
| `login` | POST | - | `{email,password}` -> `password_verify`, regenerate id |
| `logout` | POST | yes | `session_destroy()` |
| `posts` | GET | - | public timeline + author username |
| `posts` | POST | yes | create; validate content |
| `posts/{id}` | GET | - | single post (deep link) |
| `posts/{id}` | PUT | yes | update - SQL `WHERE id=:id AND user_id=:uid`; 403 if the post exists but owned by someone else, 404 if missing |
| `posts/{id}` | DELETE | yes | same ownership rule |
| `users/{username}` | GET | - | `{username}` + that user's posts; 404 unknown user |

Validation (server-side, mirrors client):
- username: `/^[a-zA-Z0-9_]{3,30}$/`, unique
- email: `FILTER_VALIDATE_EMAIL`, max 255 chars, unique
- password: 8-72 chars (bcrypt truncates past 72 - reject instead)
- post content: trim; reject empty/whitespace-only; length via **`mb_strlen($s,'UTF-8') <= 280`** (code points, matching the client counter)

Security requirements (all mandatory, the design doc promises them):
- PDO with `charset=utf8mb4`, `ERRMODE_EXCEPTION`, `EMULATE_PREPARES=false`; **prepared statements everywhere, bind even LIMIT values**
- Login failure message must not reveal whether the email exists ("Invalid email or password")
- DB errors: `error_log()` internally, generic JSON 500 to client - never echo SQL or paths
- Session cookie: `HttpOnly`, `SameSite=Lax`, `Secure` via config flag; `session_regenerate_id(true)` on login; server-side destroy on logout
- CSRF token in session, returned by `GET session`, sent by frontend as `X-CSRF-Token` header on every POST/PUT/DELETE, verified with `hash_equals`
- Post JSON responses include author **username only, never email**
- React renders post content as plain text - **never `dangerouslySetInnerHTML`**

Client API helper (`frontend/src/api.js`): base from `import.meta.env.VITE_API_BASE`; `.env.production` sets `VITE_API_BASE=/api/index.php?meowlog_route=`; dev proxy in vite.config.js maps `/api` to `http://localhost:8080/api/index.php` (query preserved). Always `credentials: 'include'`, JSON bodies, attach CSRF header for mutating calls, surface non-OK responses as errors.

## 6. Frontend routes (SPA, react-router - minimum requirement is 8 pages, build these 10)

| Route | Page |
|---|---|
| `/` | Timeline: composer on top + all posts, newest first; loading / empty / error states each with own copy |
| `/signin` | Login form |
| `/register` | Registration form |
| `/about` | What MeowLog is, rules, 280-code-point limit |
| `/u/:username` | Public profile: that user's posts |
| `/me` | My posts + management (login required, redirect to /signin) |
| `/p/:id` | Post permalink detail page (must work on direct entry/refresh) |
| `/p/:id/edit` | Edit page: textarea + emoji shortcuts + Save/Cancel |
| `/settings` | Change password, sign out |
| `*` | Not-found page; service worker offline fallback to a static `/offline` page |

Delete requires a confirmation dialog. Edit/delete buttons appear only on own posts (UX layer - real enforcement is server-side). Client character counter counts **code points** (`[...text].length`), shows `n/280`, blocks submit past 280. Validation errors keep the typed text intact. Offline: composer shows that posting needs a connection.

## 7. Visual identity (from the approved design doc - use exactly)

| Element | Colour | Purpose |
|---|---|---|
| Background | `#FFF8E7` | Warm cream page |
| Text | `#332720` | Body text |
| Primary | `#5D4037` | Header and buttons |
| Accent | `#D98B5F` | Decorative highlights |
| Surface | `#FFFFFF` | Cards and forms |
| Error | `#A32626` | Errors, always with explanatory text |

System sans-serif stack (no webfont downloads). Desktop: sidebar nav next to a centred reading column. Mobile: single column. Composer stays near the top. Accessible names on all controls, visible keyboard focus, colour never the only error indicator. Cat-balloon motif for the logo/icons.

## 8. PWA (quality requirement - must be installable in Chrome)

- `manifest.webmanifest`: name, short_name, start_url `/`, `display: standalone`, theme/background colours from the palette, icons 192 + 512 + maskable.
- **Icons must be generated as opaque flat-colour PNGs (e.g. with Python/PIL - simple cat silhouette on the accent colour) and VERIFIED: more than 30% of pixels must be opaque. Previous attempts produced fully-transparent icons that broke Chrome installation. Verify and report the opaque-pixel ratio.**
- Service worker: precache the app shell (HTML/JS/CSS/icons/offline page); **network-first for everything under `/api/` and NEVER cache API responses or user data**; offline navigation fallback to cached shell / offline page for unknown routes.
- Testable in Chrome: install prompt appears, offline fallback works.

## 9. Deployment notes (build for this from day 1)

Hosting: nginx front, no reliable .htaccess rewrites - hence query-string API mode. `api/.htaccess` must be:

```apache
<FilesMatch "^(?!index\.php$).*$">
  Require all denied
</FilesMatch>
```

(single rule - do not use separate grant + blanket .php deny blocks; merge order is undefined). Keep the build output simple: `frontend/dist/*` copies to web root, `api/` folder copies alongside it.

## 10. Build order (follow strictly, don't churn)

1. `db/` schema + seed files; load into local MariaDB
2. Backend: config/db -> http -> security -> validation -> handlers -> router; test with curl against `C:\xampp\php\php.exe -S localhost:8080 -t api`
3. Frontend scaffold (Vite + React + react-router + Emotion + global CSS palette)
4. Auth pages + session handling
5. Timeline + composer + emoji bar + CRUD + confirm dialog
6. Remaining routes (profile, me, permalink, edit, settings, about, 404/offline)
7. PWA (manifest, verified icons, service worker)
8. Responsive pass (mobile/desktop), accessibility pass
9. `npm run build`, smoke-test the built app (dist served + api)

## 11. Definition of done - run these checks yourself and report results

1. `php -l` passes on every PHP file
2. Fresh register -> login -> post (with emoji) -> refresh -> post still there, emoji intact
3. Edit keeps the post in the same timeline position; delete asks for confirmation
4. Whitespace-only post rejected; 281-code-point post rejected, 280 accepted (test with an emoji-heavy string)
5. Second account: PUT/DELETE another user's post directly via API -> 403
6. Logout -> reuse old session cookie -> `GET session` returns `user:null`
7. POST without CSRF header -> 400
8. Duplicate username/email rejected; login with unknown email gives the same generic error as wrong password
9. No API response contains a user email or SQL/paths
10. Deep link `/p/1` works on direct entry after build; `/u/alex` works
11. Chrome DevTools shows the app installable; icons verified opaque
12. Mobile (375px) and desktop (1280px) layouts both sane in Chrome
13. Every file commented, consistent formatting, no dead code, no leftover console.log/debug

Work through section 10 in order, running the relevant section 11 checks after each stage. Do not move on with a failing check.
