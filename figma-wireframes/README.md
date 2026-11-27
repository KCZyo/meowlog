# MeowLog Figma wireframes (issue #19)

Low-fidelity grey-box wireframes for every key screen, generated from the
real component structure in frontend/src (labels match the shipped UI).

Sizes: desktop 1440x900, mobile 390x844 (as the issue requires).
24 screens: timeline, post detail + comments, sign-in/register,
e-mail verify, forgot/reset password, profile, settings, moderator panel,
search/hashtag, notifications, welcome gate, follower/following lists.

## Files
- svg/    vector source (editable)
- png/    2x renders, drop straight into Figma
- gen_wireframes.py    regenerate everything: `python3 gen_wireframes.py`
  (then re-render PNGs with headless Chrome)

## Importing into Figma (about 30-45 min)
1. figma.com -> New design file, name it "MeowLog wireframes".
2. Drag the 12 *-desktop.png into the canvas; space them in a row.
3. Drag the 12 *-mobile.png below, aligned under their desktop twin.
4. Optional but nice: select all -> name frames; or re-draw as real
   Figma frames (the PNGs are 2x so they snap to exact 1440/390 widths
   when you set the image to 50% scale).
5. Prototype mode: link e.g. Welcome -> Sign in -> Timeline -> Post detail
   to give the reviewer a click path (5-8 links is enough).
6. Share -> "Anyone with the link can view" -> paste the URL into issue #19,
   then close the issue.
