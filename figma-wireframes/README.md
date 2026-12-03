# MeowLog Figma wireframes

Low-fidelity SVG wireframes for Figma import, regenerated from the **shipped app**
(service worker meowlog-v36; refreshed 2026-12-01 after the first review round -
comment copy now reads 50 per post / 3 each, and the settings screens show the
two-factor card - and re-exported again 2026-12-03). 26 artboards: 13 screens x
desktop 1440x900 and mobile 390x844.

`MeowLogWireframes_Desktop.pdf` and `MeowLogWireframes_Mobile.pdf` (13 pages each)
are the full working decks for the design phase. The Part 1 submission itself is a
single document: it embeds four composites built from these PNGs - Figure 3 (mobile
core), Figure 4 (mobile account flow), Figure 5 (mobile community) and Figure 6
(desktop counterparts) - instead of pointing at these PDFs, because supplementary
files are not marked. Mobile 390x844 is the primary design target.

## Screens
| Screen | Route | Notes |
|---|---|---|
| welcome | / | signed-out gate |
| auth | /login, /register | register adds username + e-mail code step; two-factor accounts get the same 6-digit code screen after Sign in |
| verify | (after register) | 6-digit code, auto-login |
| reset-password | /forgot + link page | |
| timeline | / | All/Following scope tabs, composer, search, trending, MeowAssist summarise + AI shorten, Coco help corner |
| post-detail | /p/:id | comment form + list |
| tag | /tag/:name | reached from tag chips / trending, not a nav tab |
| profile | /u/:name | public page; follower/following counts link to the lists |
| **my-posts** | **/me** | **own header + follow counts + composer (create posts here) + edit/delete on own cards** |
| follow-lists | /u/:name/followers, /following | tabbed |
| notifications | /notifications | bell + Alerts tab |
| settings | /settings | password change w/ e-mail code, Admin entry (moderator only) |
| moderator | /admin | hide / restore / delete only |

## Nav model (matches the app)
- Desktop: logo | Timeline, About | theme toggle, bell (unread badge), @username
  pill -> My profile / Notifications / My posts / Settings / Sign out.
- Mobile: top bar (logo, theme, bell, person, hamburger) + bottom bar
  Timeline / About / Alerts / My posts.

## Files
- `svg/` - import these into Figma (File > Import, or drag onto a page).
- `png/` - 1:1 previews rendered from the SVGs for quick review.
- `MeowLogWireframes_Desktop.pdf` / `MeowLogWireframes_Mobile.pdf` - the submission
  decks, one page per screen (verify, welcome, auth, follow-lists, moderator,
  my-posts, notifications, post-detail, profile, reset-password, settings, tag,
  timeline).
- `gen_wireframes.py` - edit and re-run `python gen_wireframes.py` to regenerate
  the SVGs.
- `build_pdfs.py` - rebuilds the two PDF decks and refreshes `png/` from the SVGs
  (needs PyMuPDF).
