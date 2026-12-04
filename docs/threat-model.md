# MeowLog threat model (STRIDE)

One-page model written the STRIDE way (Spoofing, Tampering, Repudiation,
Information disclosure, Denial of service, Elevation of privilege). Each row
names the threat, what MeowLog actually does about it (with the file that does
it), how it is proven, and what is knowingly left open at coursework scale.

Scope: the live app at https://w26047798.nuwebspace.co.uk - React SPA + a PHP
front controller (api/index.php) + MariaDB on shared hosting. No payments, no
third-party data, demo accounts only.

| # | Threat | Example attack | Mitigation in the code | Evidence |
|---|--------|----------------|------------------------|----------|
| S | Spoofing a session | Steal or guess the session cookie | `HttpOnly` + `SameSite=Lax` cookies; `session_regenerate_id()` at sign-in (new id after login, so a pre-set id cannot be pinned); bcrypt password hashing (cost 10) | `api/src/security.php`; smoke checks "The session id is replaced at sign-in", cookie-flag checks |
| S | Spoofing a request | CSRF: a foreign page posts on a victim's behalf | Double-submit CSRF token issued server-side, checked with `hash_equals` on every non-GET; `SameSite=Lax` blocks cross-site POST cookies anyway | `api/src/security.php`; smoke "A request without the CSRF token is refused (400)" |
| T | Tampering with data | SQL injection via search, tags or post bodies | Every query is a prepared statement with bound parameters - including `LIMIT` binds and the tag/cursor values; no string concatenation of user input anywhere | all handlers; smoke "Suspicious text is accepted as ordinary text / comes back unchanged" (stored as inert text; React escapes at render - never `dangerouslySetInnerHTML`) |
| T | Tampering with posts | Editing or deleting somebody else's post | Ownership is enforced in SQL (`WHERE id AND user_id`), not just in the UI; wrong-owner answers 403, missing answers 404 | `api/src/handlers/posts.php`; smoke ownership section |
| R | Repudiation | "I never posted that" / "the moderator never touched it" | Posts keep `created_at` and `updated_at`; moderation status changes deliberately preserve `updated_at = updated_at` so an edited mark never lies; full git history for the codebase itself | moderation smoke check "Hiding and restoring never move updated_at" |
| I | Information disclosure | Reading emails/hashes through the API | Post/profile/admin answers never carry an email or hash; error shapes are the same for unknown emails at login (and a dummy `password_verify` equalises response time so even timing does not confirm whether an account exists) | handlers + `auth.php`; smoke "A post answer never exposes an email address" |
| I | Information disclosure | Fetching source/config from the web | `api/.htaccess` denies everything in `api/` except `index.php`; config files live outside the document root naming (`config.php` is 403 even if guessed) | live probe: `/api/config.php` -> 403 |
| D | Denial of service | Grinding the login endpoint | Per-address throttle: 5 failures inside the window -> 429 before even checking the password; counters cleared on success; caps on posts (280 code points), comments per thread (20), tags per post (10), timeline page (5+1) | `auth.php`; smoke throttle section "The sixth try is refused with 429" |
| D | Denial of service | Endless timeline reads | Cursor (keyset) pagination keeps every read O(page size); search answers are one bounded page | `posts.php`; smoke cursor walk |
| E | Elevation of privilege | Normal user calling admin routes, or a forged role in session | Role is re-read from the database on every request (never trusted from the session); admin routes live in their own namespace and answer 401 anonymous / 403 non-admin | `security.php` + `admin.php`; smoke moderation permission matrix |
| E | Elevation of privilege | Moderator editing post content (power creep) | Deliberate design: no route exists for it - admin can hide/restore/delete only | smoke "An admin cannot rewrite content - the route does not exist (404)" |

## Known open risks (accepted at coursework scale, stated honestly)

1. No IP-level throttling - the throttle is per e-mail address, so an attacker
   with a list of addresses can still try a few per address. Shared hosting
   gives no firewall/edge control to fix that properly.
2. No account lockout or recovery questions beyond the e-mail code - the
   mailbox itself is the second factor, and its security is out of scope.
3. Shared hosting runs plain PHP with no WAF; mitigations are therefore all
   in application code, which is exactly what this model documents.
4. TLS is provided by the host; certificate management is out of our control.

## Changes from the 2026-12-01 code review

- Task 2 (e-mail send limit): `recent_verify_sends()` used to count
  `email_verifications`, which keeps one live row per purpose, so the
  VERIFY_MAX_SENDS guard could never fire and `POST email/resend` could mail
  codes without limit. New table `verify_sends` (migrate-v11, also in both
  schema files) records every mailed code; the guard counts those rows per
  user and purpose inside VERIFY_CODE_LIFETIME and answers 429. Smoke gains
  resend-429 and sign-in-429 checks (suite 244).
- Task 3 (assist flood guard): `handle_assist()` recorded the attempt only
  AFTER generation returned, so parallel requests all passed the check and
  failed calls were free. The row is now booked before `assist_generate()`,
  so every validated call - success or upstream failure - spends the quota.
  Smoke drives the Ollama spy into always-failing mode and proves the 11th
  call is a 429 without reaching the model.
- Task 5 (2FA code binding): `handle_two_factor_verify()` used to open a
  session for anyone holding a valid code, so a mailbox reader who never
  passed the password step could race the real user. `handle_login()` now
  stamps the password-step session with `pending_2fa` (user id + expiry), and
  verify only redeems for the stamped browser; every mismatch answers the same
  403 sentence as a wrong code. Smoke sends a valid code from a fresh cookie
  jar and requires 403 (suite 251).
- Task 6 (2FA off needs re-auth): `handle_two_factor_settings()` used to drop
  the second factor with only a live session, so anyone at an unattended
  signed-in laptop could disarm it. Switching OFF now requires
  `currentPassword` verified with password_verify (missing and wrong get the
  same 403); switching ON stays free. SettingsPage shows the password field
  only while the factor is on. Smoke: 403 without password, 403 with the
  wrong one, 200 with the right one (suite 253); Vitest gains three
  SettingsPage cases (59 tests).
- Task 7 (comment cap): MAX_COMMENTS_PER_POST = 20 was one shared budget, so a
  single account could fill a thread and lock every other user out. The shared
  cap rises to 50 and each account may take at most 3 slots
  (MAX_COMMENTS_PER_USER_PER_POST), answered with 409. Smoke proves the 4th
  comment by one user 409s while a second user still gets in, and that the
  51st comment on a post 409s (suite 260).
- Task 8 (draft isolation): the composer autosave key was the fixed
  "meowlog-draft-timeline", so on a shared computer the next signed-in account
  reopened (and could send) the previous account's unsent text. The key now
  carries the owner id (timeline-{id}) and logout removes every
  meowlog-draft-* key from localStorage (try/catch). Vitest gains a Composer
  case proving two user ids use two different keys (60 tests).

## Changes from the 2026-12-03 code review (round 2)

- Task 3 (registration fails closed): `handle_register()` used to create an
  `email_verified = 0` account even when SMTP was not configured, then claim
  a code was on its way although none existed; the newcomer could neither
  sign in (403) nor resend (503). It now answers 503 before any insert, so
  no server state can hold a dead-end account - the same fail-closed rule
  the resend, forgot and sign-in-code guards already follow.
- Task 3 (stale 2FA marker): `start_user_session()` now unsets `pending_2fa`,
  so a browser that abandoned a two-factor sign-in cannot carry that marker
  into a later password-only sign-in for another account.
- Tasks 1-2 (client state truth): the settings two-factor switch and the
  bell count now follow the live session instead of freezing at first mount.
  This is a correctness fix, not a control change, but a settings switch
  that disagrees with the real `two_factor` flag invites a user to believe
  the opposite of what protects their account.
- Task 4 (repeatable local schema): `db/schema-local.sql` now drops all
  fifteen tables child-first, so re-importing cannot half-fail on a foreign
  key and leave a mixed-version local database.

## Accepted risk: sign-in lockout by anyone

`login_attempt_guard` locks an e-mail address out of sign-in for 15 minutes
after 5 failed attempts. That means anyone who knows an address can lock its
owner out briefly (a denial of service against one account). This is a
deliberate trade-off: without it the password endpoint is brute-forceable,
which is the worse problem. A locked user can recover through the forgot
password flow, which has its own separate throttle.

## Accepted risk: the re-auth password is not throttled

`currentPassword` proof (switching two-factor OFF, starting a password change)
runs `password_verify()` with no failure counter. This was reviewed and
accepted: the endpoint only speaks to a live, already-authenticated session,
so the attacker model is an unattended logged-in device - someone who can type
passwords there can also read a saved one. Throttling it server-side would
lock honest users out of their own settings page for the same 15 minutes and
was judged not worth the cost. The device lock and the two-factor switch itself
(the field is now shown before the button and the button stays disabled until
it is filled) are the controls for that model.

## Accepted risk: registration is not one transaction

The register endpoint inserts the user row and its verification row without a
BEGIN/COMMIT wrapper. If the process died between the two statements the
account would exist with `email_verified = 0` and no code row. Reviewed and
accepted at coursework scale: the UNIQUE keys on username and email are the
real consistency guard, the cascade constraints clean up the rest, and the
`email/resend` endpoint re-creates a missing verification row, so the partial
state self-heals on the next click. The upgrade path if this were production
code is a transaction around the two inserts.

## Tooling run against the live site

- The two repo suites (smoke 266 checks, PWA 54 checks) act as regression
  tests for every mitigation above - re-runnable by the marker.
- Manual header probes (CSP, X-Content-Type-Options, Referrer-Policy via PHP
  `header()` + a CSP meta in index.html, because the host front layer ignores
  `.htaccess` Header directives) - recorded in the deploy notes.
