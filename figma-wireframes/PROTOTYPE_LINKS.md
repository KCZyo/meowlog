# Prototype link map (issue #19)

Two Figma pages: "Desktop" (1440x900) and "Mobile" (390x844).
Rename frames to the IDs below so this map is easy to follow.

Desktop: D1 welcome-desktop, D2 auth-desktop, D3 verify-desktop,
D4 reset-password-desktop, D5 timeline-desktop, D6 post-detail-desktop,
D7 profile-desktop, D8 follow-lists-desktop, D9 settings-desktop,
D10 moderator-desktop, D11 tag-desktop, D12 notifications-desktop.
Mobile: M1..M12 with the same order and suffix -mobile.

## A. Universal top-bar links (wire once, same on every frame)
Desktop nav bar (all D frames):
  Timeline link -> D5 | Search link -> D11 | bell -> D12 | avatar -> D9
Mobile top bar (all M frames):
  bell -> D? no: bell -> M12 | avatar -> M9 | logo -> M1
Mobile bottom tab bar (all M frames):
  Timeline -> M5 | Search -> M11 | + FAB -> no link | Bell -> M12 | Me -> M7

## B. Screen-specific links
D1 welcome: "Join the timeline" -> D2 | "Sign in" -> D2
D2 auth: "Sign in" button -> D5 | "Join the timeline" -> D3 | "Forgot password?" -> D4
D3 verify: "Verify" -> D5
D4 reset: "Save password" -> D2
D5 timeline: post card body (card 1) -> D6 | first #tag chip -> D11 |
   any trending hashtag -> D11
D6 post-detail: "Back to the timeline" -> D5 | author avatar/name -> D7
D7 profile: "Settings" -> D9 | "Followers / Following lists" dashed box -> D8 |
   post card -> D6
D8 follow-lists: "Back to the profile" -> D7
D9 settings: "Admin" -> D10 | "Sign out" -> D1
D10 moderator: post row body -> D6
D11 tag/search: post card -> D6
D12 notifications: "@name liked your post" row -> D6 |
   "@name started following you" row -> D7

M1 welcome: "Join the timeline" -> M2 | "Sign in" -> M2
M2 auth: "Sign in" -> M5 | "Join the timeline" -> M3 | "Forgot password?" -> M4
M3 verify: "Verify" -> M5
M4 reset: "Save password" -> M2
M5 timeline: post card -> M6 | #tag chip -> M11
M6 post-detail: "< Back to the timeline" -> M5 | author -> M7
M7 profile: post card -> M6
M8 follow-lists: draw a small hotspot over the header card -> M7
M9 settings: "Sign out" -> M1 | (optional, to cover M10) hotspot beside
   "Signed in as" card -> M10, label it moderator-only
M11 tag/search: post card -> M6
M12 notifications: liked row -> M6 | followed row -> M7

Do NOT wire: dashed "Following feed" toggle, dashed HIDDEN card buttons,
"0 / 280" counters, emoji squares, "Resend code".

## C. Demo paths to sanity-check in prototype play mode
1 register:  M1 -> M2 -> M3 -> M5 -> M6
2 engage:    M5 -> M6 -> (bell) M12 -> M6
3 moderate:  D9 -> D10 -> D6
4 recover:   D2 -> D4 -> D2 -> D5

## D. How to make one hotspot in Figma
1 Select the frame, switch to Prototype tab (right panel, or Shift+E).
2 For text/button hotspots: hover the layer, a + circle appears on its edge;
   drag it to the target frame. PNGs are single layers, so instead:
   press R, draw a rectangle over the button/row, set its fill opacity to 0%,
   then drag the + from that rectangle to the target.
3 In the popup set: Trigger On click | Action Navigate to |
   Animation Instant (keep Instant everywhere; Smart Animate between PNG
   frames looks wrong).
4 Set the starting point: in Prototype panel, Starting point = D1 (desktop)
   and M1 (mobile). Press Present to walk the four demo paths.

Totals: ~26 desktop + ~30 mobile hotspots.
