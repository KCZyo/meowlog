# MeowLog Figma wireframes

Low-fidelity SVG wireframes for Figma import, regenerated from the **shipped app**
(service worker meowlog-v31, Nov 2026). 26 artboards: 13 screens x desktop 1440x900
and mobile 390x844.

## Screens
| Screen | Route | Notes |
|---|---|---|
| welcome | / | signed-out gate |
| auth | /login, /register | register adds username + e-mail code step |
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
- `png/` - 1:1 previews rendered with headless Chrome for quick review.
- `gen_wireframes.py` - edit and re-run `python gen_wireframes.py` to regenerate;
  re-render PNGs with Playwright/Chrome if needed.
