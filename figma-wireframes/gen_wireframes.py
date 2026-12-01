"""MeowLog wireframe generator (issue #19).
Low-fidelity grey-box wireframes, mobile 390x844 + desktop 1440x900.
Regenerated 2026-12-01 (review round: comment cap copy now 50/3-each; settings
screens gain the two-factor card with the switch-OFF password note).
Regenerated 2026-11-30 to match the shipped app (two-factor sign-in step added;
previous regeneration 2026-11-28 for SW meowlog-v31):
- nav: page tabs are Timeline + About only; theme toggle; bell with unread
  badge; one person pill/menu owning My profile / Notifications / My posts /
  Settings / Sign out (My profile = the user's own public page).
- phone chrome: top bar (logo, theme, bell, person, hamburger) + a four-tab
  bottom bar (Timeline / About / Alerts / My posts).
- timeline: All / Following scope tabs, New post composer, search row on the
  page, MeowAssist summarise strip, Coco help corner, like + comment buttons.
- My posts (NEW screen): own profile header with follower/following links,
  composer (create posts here), own posts with edit/delete.
- profile / follow lists / post detail wording matches the shipped copy.
"""
import os, html

HERE = os.path.dirname(os.path.abspath(__file__))
SVGDIR = os.path.join(HERE, "svg")
os.makedirs(SVGDIR, exist_ok=True)

INK = "#3A2E28"; LINE = "#B9AEA4"; FILL = "#ECE7E1"; FILL2 = "#DDD5CC"
ACC = "#E8833A"; PAGE = "#FFFFFF"; MUT = "#8B8078"

def esc(s): return html.escape(str(s), quote=True)

class S:
    def __init__(self, w, h, name, title):
        self.w, self.h = w, h
        self.p = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">',
                  f'<title>{esc(title)}</title>',
                  f'<rect width="{w}" height="{h}" fill="{PAGE}"/>']
        self.name = name
    def r(self, x, y, w, h, fill="none", stroke=LINE, sw=1.5, rx=8, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ''
        self.p.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')
    def c(self, cx, cy, rr, fill="none", stroke=LINE, sw=1.5, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ''
        self.p.append(f'<circle cx="{cx}" cy="{cy}" r="{rr}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')
    def l(self, x1, y1, x2, y2, stroke=LINE, sw=1.5, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ''
        self.p.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke}" stroke-width="{sw}"{d}/>')
    def t(self, x, y, txt, size=13, fill=INK, bold=False, anchor="start"):
        w_ = "600" if bold else "400"
        self.p.append(f'<text x="{x}" y="{y}" font-family="Segoe UI, Arial, sans-serif" font-size="{size}" '
                      f'font-weight="{w_}" fill="{fill}" text-anchor="{anchor}">{esc(txt)}</text>')
    def lbl(self, x, y, txt, size=10, fill=MUT):
        self.t(x, y, txt, size, fill)
    def field(self, x, y, w, h=34, label="", value=""):
        if label: self.t(x, y - 6, label, 10.5, MUT)
        self.r(x, y, w, h, fill="#FBFAF8", rx=6)
        self.t(x + 10, y + h/2 + 4, value if value else "text field", 11.5, MUT if not value else INK)
    def btn(self, x, y, w, h, txt, kind="primary"):
        if kind == "primary": self.r(x, y, w, h, fill=ACC, stroke=ACC, rx=8); self.t(x + w/2, y + h/2 + 4.5, txt, 12.5, "#FFF", True, "middle")
        elif kind == "ghost": self.r(x, y, w, h, fill="none", rx=8); self.t(x + w/2, y + h/2 + 4.5, txt, 12.5, INK, False, "middle")
        else: self.r(x, y, w, h, fill=FILL2, stroke=FILL2, rx=8); self.t(x + w/2, y + h/2 + 4.5, txt, 12.5, INK, False, "middle")
    def lines(self, x, y, w, n, gap=10, sw=2.5):
        for i in range(n):
            ln = w - (i * 26 % 60)
            self.l(x, y + i*gap, x + ln, y + i*gap, stroke="#C9C0B7", sw=sw)
    def chip(self, x, y, w, txt):
        self.r(x, y, w, 22, fill=FILL, stroke=FILL, rx=11); self.t(x + w/2, y + 15, txt, 10.5, INK, False, "middle")
    def avatar(self, cx, cy, rr=16, stroke="#CFC6BC"):
        self.c(cx, cy, rr, fill=FILL, stroke=stroke)
        self.c(cx, cy - rr*0.15, rr*0.32, stroke=stroke, sw=1.2)
        self.p.append(f'<path d="M {cx-rr*0.55} {cy+rr*0.62} Q {cx} {cy-rr*0.05} {cx+rr*0.55} {cy+rr*0.62}" fill="none" stroke="{stroke}" stroke-width="1.2"/>')
    def catmark(self, x, y, sc=1.0):
        s = sc
        self.p.append(
            f'<g stroke="{INK}" stroke-width="1.6" fill="none">'
            f'<path d="M {x-14*s} {y-10*s} l {4*s} {-8*s} l {6*s} {5*s} M {x+14*s} {y-10*s} l {-4*s} {-8*s} l {-6*s} {5*s}"/>'
            f'<circle cx="{x}" cy="{y+2*s}" r="{12*s}"/>'
            f'<path d="M {x-9*s} {y+9*s} q {-3*s} {4*s} {-1*s} {7*s} M {x+9*s} {y+9*s} q {5*s} {1*s} {7*s} {-2*s}"/></g>')
        self.c(x - 4.5*s, y + 1*s, 1.1*s, fill=INK, stroke=INK); self.c(x + 4.5*s, y + 1*s, 1.1*s, fill=INK, stroke=INK)
    def bell(self, x, y):
        self.p.append(f'<path d="M {x-8} {y-6} q 8 -8 16 0 l 0 10 l 8 4 l -32 0 l 8 -4 z" fill="none" stroke="{LINE}"/>')
    def coco(self, cx, cy, rr=26):
        # MeowAssist corner mascot button (Coco), bottom-right of signed-in pages
        self.c(cx, cy, rr, fill=FILL, stroke=ACC, sw=2)
        self.catmark(cx, cy - rr*0.08, rr*0.045)
    def save(self):
        self.p.append("</svg>")
        open(os.path.join(SVGDIR, self.name + ".svg"), "w", encoding="utf-8").write("\n".join(self.p))
        return self.name

D, M = 1440, 900
mw, mh = 390, 844

def desk_nav(s, active=None, account=None):
    """Shipped desktop bar: logo | Timeline About | theme, bell, person pill.
    `account` optionally renders the opened person menu."""
    s.r(0, 0, D, 60, fill=FILL, stroke="none", rx=0)
    s.catmark(40, 30, 0.9); s.t(60, 35, "MeowLog", 15, INK, True)
    x = D/2 - 76
    for name in ["Timeline", "About"]:
        if name == active: s.r(x-8, 16, len(name)*8+16, 28, fill=FILL2, stroke=FILL2, rx=8)
        s.t(x, 35, name, 13, INK, name == active); x += len(name)*8 + 40
    s.c(D-196, 30, 14, fill="none", stroke=LINE)
    s.p.append(f'<path d="M {D-201} 28 a 6 6 0 0 0 10 5 l -4 -1 l -6 -4 z" fill="none" stroke="{LINE}" stroke-width="1.2"/>')
    s.bell(D-152, 26); s.c(D-143, 33, 4, fill=ACC, stroke=ACC)
    s.r(D-124, 14, 104, 32, fill=FILL2, stroke=LINE, rx=16)
    s.avatar(D-106, 30, 11); s.t(D-90, 34, "@username", 11, INK, True)
    s.l(0, 60, D, 60)
    if account:
        s.r(D-244, 66, 224, 172, fill="#FFF", stroke=ACC, rx=10)
        s.t(D-228, 88, "Signed in as @username", 10, MUT)
        items = ["My profile", "Notifications", "My posts", "Settings"]
        for i, item in enumerate(items):
            on = item == account
            if on: s.r(D-234, 96 + i*26, 204, 24, fill=FILL2, stroke=FILL2, rx=6)
            s.t(D-228, 112 + i*26, item, 11.5, INK, on)
        s.l(D-234, 206, D-40, 206)
        s.t(D-228, 226, "Sign out", 11.5, "#6E645C")

def mob_top(s):
    s.r(0, 0, mw, 52, fill=FILL, stroke="none", rx=0)
    s.catmark(28, 26, 0.8); s.t(46, 31, "MeowLog", 14, INK, True)
    s.c(mw-148, 26, 13, fill="none", stroke=LINE)
    s.bell(mw-108, 24); s.c(mw-100, 31, 3.5, fill=ACC, stroke=ACC)
    s.c(mw-64, 26, 13, fill="none", stroke=LINE)
    s.c(mw-64, 22, 4.5); s.p.append(f'<path d="M {mw-71} 33 q 7 -6 14 0" fill="none" stroke="{LINE}" stroke-width="1.2"/>')
    s.c(mw-26, 26, 13, fill="none", stroke=LINE)
    s.l(mw-32, 21, mw-20, 21); s.l(mw-32, 26, mw-20, 26); s.l(mw-32, 31, mw-20, 31)
    s.l(0, 52, mw, 52)

def mob_tabs(s, active=0):
    y = mh - 68
    s.l(0, y, mw, y)
    items = ["Timeline", "About", "Alerts", "My posts"]
    for i, nm in enumerate(items):
        cx = 34 + i * ((mw-68)//3)
        if i == active:
            s.r(cx-30, y+6, 60, 40, fill=FILL, stroke=FILL, rx=10)
        s.r(cx-11, y+12, 22, 16, rx=4)
        s.t(cx, y+44, nm, 8.5, INK if i == active else MUT, i == active, "middle")

def post_card(s, x, y, w, h, with_tags=True, mobile=False, own=False):
    s.r(x, y, w, h, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(x+26, y+26, 14)
    s.t(x+50, y+24, "author", 12.5, INK, True)
    s.t(x+50, y+38, "3h", 9.5, MUT)
    s.lines(x+50, y+56, w-80, 1 if mobile else 2, gap=11)
    if with_tags:
        cy = y + h - (52 if mobile else 60)
        s.chip(x+50, cy, 62, "#tag")
        s.chip(x+120, cy, 52, "#tag")
    yy = y + h - (30 if mobile else 34)
    labels = ["comment 3", "like 12"] + (["edit", "delete"] if own else [])
    for i, lab in enumerate(labels):
        bx = x + 50 + i*(70 if mobile else 84)
        if bx + 56 <= x + w - 12:
            s.t(bx, yy + 4, lab, 10, "#6E645C")

# ============ 1. Timeline ============
def timeline_desktop():
    s = S(D, M, "timeline-desktop", "Timeline - desktop")
    desk_nav(s, "Timeline")
    s.r(100, 84, 64, 30, fill=FILL2, stroke=FILL2, rx=15); s.t(132, 104, "All", 11, INK, True, "middle")
    s.r(172, 84, 96, 30, fill="none", rx=15); s.t(220, 104, "Following", 11, MUT, False, "middle")
    s.lbl(100, 138, "scope tabs: signed-in only")
    s.r(260, 84, 640, 150, fill="#FFF", stroke=LINE, rx=10)
    s.t(280, 110, "New post", 12.5, INK, True)
    s.lines(280, 128, 560, 2, gap=12)
    for i in range(4): s.r(280 + i*34, 168, 26, 26, fill=FILL, stroke=FILL, rx=6)
    s.lbl(280, 208, "emoji shortcuts", 9, MUT)
    s.btn(560, 194, 110, 26, "AI shorten", "ghost")
    s.lbl(560, 228, "MeowAssist rewrite-to-fit", 9, MUT)
    s.t(880, 206, "0 / 280", 10.5, MUT, False, "end")
    s.btn(800, 190, 80, 32, "Post it")
    s.r(940, 84, 220, 200, fill="#FFF", stroke=LINE, rx=10)
    s.t(960, 110, "Trending this week", 12.5, INK, True)
    for i in range(5):
        s.t(962, 136 + i*24, f"#{i+1}", 10.5, MUT); s.t(986, 136 + i*24, "#hashtag", 11.5, INK)
    s.r(260, 254, 470, 36, fill="#FBFAF8", stroke=LINE, rx=8)
    s.t(272, 277, "Search posts (e.g. deadline)", 11.5, MUT)
    s.btn(742, 254, 138, 36, "Clear search", "ghost")
    s.btn(260, 302, 180, 30, "Summarise the timeline")
    s.lbl(462, 322, "MeowAssist (AI): 10 calls / 15 min per account")
    y = 348
    for h in (128, 128):
        post_card(s, 260, y, 640, h); y += h + 18
    s.btn(260, y, 640, 34, "Older posts", "ghost")
    s.coco(D-70, M-90)
    s.lbl(D-70, M-52, "Coco help chat", 9, MUT)
    return s.save()

def timeline_mobile():
    s = S(mw, mh, "timeline-mobile", "Timeline - mobile")
    mob_top(s)
    s.r(14, 66, 54, 26, fill=FILL2, stroke=FILL2, rx=13); s.t(41, 83, "All", 10, INK, True, "middle")
    s.r(74, 66, 78, 26, fill="none", rx=13); s.t(113, 83, "Following", 10, MUT, False, "middle")
    s.r(168, 66, mw-182, 26, fill="#FFF", stroke=LINE, rx=13)
    s.t(180, 83, "#cat  #coffee  #code", 9.5, INK)
    s.r(14, 102, mw-28, 112, fill="#FFF", stroke=LINE, rx=10)
    s.t(28, 122, "New post", 11.5, INK, True)
    s.lines(28, 136, mw-60, 1, gap=12)
    for i in range(4): s.r(28 + i*30, 152, 24, 24, fill=FILL, stroke=FILL, rx=6)
    s.t(mw-128, 202, "0 / 280", 9.5, MUT, False, "end"); s.btn(mw-118, 182, 84, 26, "Post it")
    s.r(14, 226, mw-28, 32, fill="#FBFAF8", stroke=LINE, rx=8)
    s.t(28, 246, "Search posts", 10.5, MUT)
    s.btn(14, 268, 150, 28, "Summarise the timeline")
    s.lbl(176, 287, "MeowAssist (AI)")
    y = 310
    for h in (116, 116):
        post_card(s, 14, y, mw-28, h, mobile=True); y += h + 12
    s.btn(14, y, mw-28, 30, "Older posts", "ghost")
    s.coco(mw-44, mh-132, 22)
    mob_tabs(s, 0)
    return s.save()

# ============ 2. Post detail ============
def post_desktop():
    s = S(D, M, "post-detail-desktop", "Post detail - desktop")
    desk_nav(s)
    s.t(260, 96, "< Back to the timeline", 11.5, MUT)
    s.r(260, 112, 640, 200, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(292, 144, 18)
    s.t(324, 140, "author", 13.5, INK, True); s.t(324, 156, "12 Nov 2026, 18:04", 10, MUT)
    s.lines(290, 186, 580, 3, gap=13)
    s.chip(290, 246, 62, "#tag"); s.chip(360, 246, 54, "#tag")
    s.t(880, 268, "like 12   comment 3", 11, MUT, False, "end")
    s.l(270, 282, 890, 282)
    s.r(260, 296, 640, 86, fill="#FBFAF8", stroke=LINE, rx=10)
    s.t(280, 320, "Add a comment (max 280, 50 per post, 3 each)", 11, MUT)
    s.lines(280, 334, 480, 1, gap=12)
    s.t(880, 368, "0 / 280", 10, MUT, False, "end"); s.btn(790, 352, 90, 26, "Comment")
    y = 400
    for i in range(3):
        s.r(260, y, 640, 74, fill="#FFF", stroke=LINE, rx=10)
        s.avatar(288, y+24, 12); s.t(312, y+22, "commenter", 11.5, INK, True); s.t(312, y+36, "1h", 9, MUT)
        s.lines(312, y+52, 540, 1, gap=10)
        y += 86
    s.coco(D-70, M-90)
    return s.save()

def post_mobile():
    s = S(mw, mh, "post-detail-mobile", "Post detail - mobile")
    mob_top(s)
    s.t(16, 78, "< Back to the timeline", 10.5, MUT)
    s.r(14, 90, mw-28, 190, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(40, 118, 14); s.t(64, 114, "author", 12.5, INK, True); s.t(64, 128, "3h", 9.5, MUT)
    s.lines(30, 148, mw-60, 4, gap=13)
    s.chip(30, 216, 58, "#tag"); s.chip(96, 216, 50, "#tag")
    s.t(30, 258, "like 12   comment 3", 10.5, MUT)
    s.r(14, 296, mw-28, 72, fill="#FBFAF8", stroke=LINE, rx=10)
    s.t(28, 316, "Add a comment", 10.5, MUT); s.lines(28, 330, mw-80, 1, gap=12)
    s.btn(mw-110, 340, 84, 22, "Comment")
    y = 382
    for i in range(3):
        s.r(14, y, mw-28, 70, fill="#FFF", stroke=LINE, rx=10)
        s.avatar(38, y+22, 11); s.t(58, y+20, "commenter", 11, INK, True); s.t(58, y+33, "1h", 8.5, MUT)
        s.lines(58, y+48, mw-90, 1, gap=10)
        y += 80
    mob_tabs(s, 0)
    return s.save()

# ============ 3. Auth ============
def auth_desktop():
    s = S(D, M, "auth-desktop", "Sign in / register - desktop")
    s.catmark(D/2 - 60, 150, 2.4)
    s.t(D/2 + 20, 158, "MeowLog", 30, INK, True)
    s.t(D/2, 210, "Welcome back!", 18, INK, True, "middle")
    s.t(D/2, 232, "Sign in to post and follow the timeline.", 12, MUT, False, "middle")
    cx = D/2
    s.field(cx-240, 270, 480, 38, "E-mail", "you@example.com")
    s.field(cx-240, 330, 480, 38, "Password", "password")
    s.btn(cx-240, 392, 480, 40, "Sign in")
    s.t(cx-240, 452, "Forgot password?", 11, MUT); s.t(cx+240, 452, "Join the timeline", 11, ACC, False, "end")
    s.l(cx-240, 486, cx+240, 486, dash="4 3")
    s.t(cx, 512, "register form: unique username + e-mail + password; 6-digit e-mail code follows", 10.5, MUT, False, "middle")
    s.t(cx, 532, "failed sign-in is throttled after five tries per address", 10.5, MUT, False, "middle")
    s.t(cx, 552, "two-factor accounts: the same 6-digit code screen follows Sign in, then the session opens", 10.5, MUT, False, "middle")
    return s.save()

def auth_mobile():
    s = S(mw, mh, "auth-mobile", "Sign in / register - mobile")
    s.catmark(mw/2 - 34, 130, 1.7)
    s.t(mw/2 + 8, 136, "MeowLog", 22, INK, True)
    s.t(mw/2, 190, "Welcome back!", 16, INK, True, "middle")
    s.field(26, 236, mw-52, 36, "E-mail"); s.field(26, 296, mw-52, 36, "Password")
    s.btn(26, 356, mw-52, 38, "Sign in")
    s.t(26, 412, "Forgot password?", 10.5, MUT); s.t(mw-26, 412, "Join the timeline", 10.5, ACC, False, "end")
    s.l(26, 444, mw-26, 444, dash="4 3")
    s.t(mw/2, 468, "one form column; buttons full width", 10, MUT, False, "middle")
    s.t(mw/2, 486, "two-factor accounts: the 6-digit code", 10, MUT, False, "middle")
    s.t(mw/2, 500, "screen follows Sign in, then the session opens", 10, MUT, False, "middle")
    return s.save()

# ============ 4. Verify ============
def verify_desktop():
    s = S(D, M, "verify-desktop", "E-mail verification - desktop")
    s.t(D/2, 220, "One step more", 20, INK, True, "middle")
    s.t(D/2, 248, "We sent a 6-digit code to you@example.com.", 12.5, MUT, False, "middle")
    x = D/2 - 186
    for i in range(6):
        s.r(x + i*66, 290, 54, 60, fill="#FBFAF8", stroke=INK, rx=8)
    s.t(D/2, 386, "auto-login once the code matches", 10.5, MUT, False, "middle")
    s.btn(D/2-110, 410, 220, 38, "Verify")
    s.t(D/2, 476, "Resend code (30 s cooldown)", 11, MUT, False, "middle")
    return s.save()

def verify_mobile():
    s = S(mw, mh, "verify-mobile", "E-mail verification - mobile")
    s.t(mw/2, 180, "One step more", 17, INK, True, "middle")
    s.t(mw/2, 206, "Code sent to you@example.com", 11.5, MUT, False, "middle")
    x = 36
    for i in range(6):
        s.r(x + i*54, 240, 44, 52, fill="#FBFAF8", stroke=INK, rx=8)
    s.btn(26, 322, mw-52, 36, "Verify")
    s.t(mw/2, 384, "Resend code (30 s)", 10.5, MUT, False, "middle")
    return s.save()

# ============ 5. Forgot / reset ============
def reset_desktop():
    s = S(D, M, "reset-password-desktop", "Forgot + reset password - desktop")
    s.t(D/2, 190, "Forgotten password?", 19, INK, True, "middle")
    s.t(D/2, 216, "Enter your e-mail; we send a one-hour single-use link.", 12, MUT, False, "middle")
    s.field(D/2-240, 250, 480, 38, "E-mail"); s.btn(D/2-240, 306, 480, 38, "Send reset link")
    s.l(D/2-240, 372, D/2+240, 372, dash="4 3")
    s.t(D/2, 398, "Choose a new password", 15, INK, True, "middle")
    s.field(D/2-240, 424, 480, 38, "New password"); s.field(D/2-240, 484, 480, 38, "Confirm password")
    s.btn(D/2-240, 544, 480, 38, "Save password")
    s.t(D/2, 602, "every address gets the same reply, so accounts stay private", 10.5, MUT, False, "middle")
    return s.save()

def reset_mobile():
    s = S(mw, mh, "reset-password-mobile", "Forgot + reset password - mobile")
    s.t(mw/2, 150, "Forgotten password?", 15.5, INK, True, "middle")
    s.field(26, 184, mw-52, 36, "E-mail"); s.btn(26, 240, mw-52, 36, "Send reset link")
    s.l(26, 300, mw-26, 300, dash="4 3")
    s.t(mw/2, 326, "Choose a new password", 13.5, INK, True, "middle")
    s.field(26, 352, mw-52, 34, "New password"); s.field(26, 406, mw-52, 34, "Confirm password")
    s.btn(26, 460, mw-52, 36, "Save password")
    return s.save()

# ============ 6. Profile (public page /u/username) ============
def profile_desktop():
    s = S(D, M, "profile-desktop", "Profile - desktop")
    desk_nav(s)
    s.r(260, 84, 640, 130, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(306, 130, 26)
    s.t(352, 122, "@username", 16, INK, True)
    s.t(352, 146, "12 followers      9 following", 11.5, ACC, True)
    s.lbl(352, 166, "the two numbers link to the followers / following lists")
    s.btn(760, 108, 110, 32, "Follow", "primary")
    s.lbl(760, 160, "visitors only; on your own page the menu says My profile", 9.5, MUT)
    y = 230
    for h in (120, 120):
        post_card(s, 260, y, 640, h); y += h + 16
    s.coco(D-70, M-90)
    return s.save()

def profile_mobile():
    s = S(mw, mh, "profile-mobile", "Profile - mobile")
    mob_top(s)
    s.r(14, 66, mw-28, 118, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(46, 108, 22)
    s.t(84, 98, "@username", 14.5, INK, True)
    s.t(84, 122, "12 followers   9 following", 11, ACC, True)
    s.lbl(84, 142, "tap a number to open the list")
    s.btn(mw-116, 76, 88, 28, "Follow")
    y = 198
    for h in (112, 112):
        post_card(s, 14, y, mw-28, h, mobile=True); y += h + 12
    mob_tabs(s, 0)
    return s.save()

# ============ 6b. My posts (route /me) - NEW screen ============
def myposts_desktop():
    s = S(D, M, "my-posts-desktop", "My posts - desktop")
    desk_nav(s, account="My posts")
    s.r(260, 84, 640, 130, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(306, 130, 26)
    s.t(352, 118, "My posts", 16, INK, True)
    s.t(352, 142, "12 followers      9 following", 11.5, ACC, True)
    s.t(352, 164, "View my public profile", 11.5, INK, True)
    s.lbl(560, 142, "numbers link to my follow lists")
    s.r(260, 226, 640, 118, fill="#FFF", stroke=LINE, rx=10)
    s.t(280, 252, "New post", 12.5, INK, True)
    s.lines(280, 270, 560, 1, gap=12)
    s.t(880, 330, "0 / 280", 10.5, MUT, False, "end")
    s.btn(800, 314, 80, 30, "Post it")
    s.lbl(280, 360, "same composer as the timeline - new posts appear below instantly")
    y = 384
    for h in (120, 120):
        post_card(s, 260, y, 640, h, own=True); y += h + 16
    s.lbl(260, y + 8, "own cards carry edit / delete; the time links to the post page")
    s.coco(D-70, M-90)
    return s.save()

def myposts_mobile():
    s = S(mw, mh, "my-posts-mobile", "My posts - mobile")
    mob_top(s)
    s.r(14, 66, mw-28, 96, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(46, 100, 20)
    s.t(84, 92, "My posts", 14.5, INK, True)
    s.t(84, 114, "12 followers   9 following", 10.5, ACC, True)
    s.t(84, 132, "View my public profile", 10.5, INK, True)
    s.r(14, 176, mw-28, 96, fill="#FFF", stroke=LINE, rx=10)
    s.t(28, 196, "New post", 11.5, INK, True)
    s.lines(28, 210, mw-60, 1, gap=12)
    s.t(mw-118, 260, "0 / 280", 9.5, MUT, False, "end"); s.btn(mw-108, 240, 80, 26, "Post it")
    y = 286
    for h in (108, 108):
        post_card(s, 14, y, mw-28, h, mobile=True, own=True); y += h + 12
    s.coco(mw-44, mh-132, 22)
    mob_tabs(s, 3)
    return s.save()

# ============ 7. Settings ============
def settings_desktop():
    s = S(D, M, "settings-desktop", "Settings - desktop")
    desk_nav(s)
    s.t(260, 104, "Settings", 17, INK, True)
    s.r(260, 122, 640, 52, fill="#FBFAF8", stroke=LINE, rx=10)
    s.avatar(292, 148, 15); s.t(320, 144, "Signed in as @username", 12, INK); s.t(320, 160, "e-mail hidden from the public", 9.5, MUT)
    s.r(260, 190, 640, 190, fill="#FFF", stroke=LINE, rx=10)
    s.t(280, 216, "Change password (6-digit e-mail code required)", 12.5, INK, True)
    s.field(280, 236, 600, 34, "Current password")
    s.field(280, 286, 600, 34, "New password")
    s.btn(280, 336, 140, 32, "Send code")
    s.r(260, 400, 640, 84, fill="#FFF", stroke=LINE, rx=10)
    s.t(280, 426, "Two-factor sign-in (on by default for new accounts)", 12.5, INK, True)
    s.t(280, 446, "a 6-digit e-mail code follows the password at sign-in; switching it OFF asks for the current password", 11, MUT)
    s.btn(792, 412, 88, 30, "On / Off", "ghost")
    s.r(260, 500, 640, 84, fill="#FFF", stroke=LINE, rx=10)
    s.t(280, 526, "Moderator access", 12.5, INK, True)
    s.t(280, 546, "Admin entry only appears for moderator accounts", 11, MUT)
    s.btn(800, 512, 100, 30, "Admin", "ghost")
    s.btn(260, 612, 140, 34, "Sign out", "ghost")
    return s.save()

def settings_mobile():
    s = S(mw, mh, "settings-mobile", "Settings - mobile")
    mob_top(s)
    s.t(16, 84, "Settings", 15, INK, True)
    s.r(14, 98, mw-28, 46, fill="#FBFAF8", stroke=LINE, rx=10)
    s.avatar(42, 121, 13); s.t(66, 117, "Signed in as @username", 11, INK); s.t(66, 132, "e-mail hidden", 9, MUT)
    s.r(14, 158, mw-28, 190, fill="#FFF", stroke=LINE, rx=10)
    s.t(28, 182, "Change password", 12, INK, True)
    s.field(28, 196, mw-56, 32, "Current"); s.field(28, 244, mw-56, 32, "New")
    s.btn(28, 294, 120, 30, "Send code")
    s.r(14, 362, mw-28, 96, fill="#FFF", stroke=LINE, rx=10)
    s.t(28, 386, "Two-factor (on by default)", 12, INK, True)
    s.t(28, 410, "6-digit code after the password;", 9.5, MUT)
    s.t(28, 426, "switching it OFF needs the current password", 9.5, MUT)
    s.btn(mw-118, 374, 90, 28, "On / Off", "ghost")
    s.btn(14, 482, 120, 32, "Sign out", "ghost")
    mob_tabs(s, 3)
    return s.save()

# ============ 8. Moderator panel ============
def admin_desktop():
    s = S(D, M, "moderator-desktop", "Moderator panel - desktop")
    desk_nav(s)
    s.t(260, 104, "Admin", 17, INK, True)
    s.t(260, 124, "Hide, restore or delete posts. Moderators never rewrite post text.", 11.5, MUT)
    s.field(260, 142, 480, 34, "", "search posts / filter hidden")
    s.r(260, 192, 640, 108, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(292, 222, 14); s.t(320, 218, "author", 12, INK, True); s.t(320, 233, "2h", 9.5, MUT)
    s.lines(320, 250, 520, 2, gap=11)
    s.btn(700, 208, 52, 26, "Hide", "ghost"); s.btn(762, 208, 62, 26, "Restore", "ghost"); s.btn(832, 208, 52, 26, "Delete", "ghost")
    s.r(260, 314, 640, 108, fill="#F6F2EE", stroke=LINE, rx=10, dash="5 3")
    s.t(284, 340, "HIDDEN", 10, ACC, True)
    s.lines(284, 356, 520, 2, gap=11)
    s.btn(832, 330, 62, 26, "Restore", "ghost")
    s.t(260, 448, "hiding a post also mutes its comments; outsiders see 404 like a deleted post", 10.5, MUT)
    return s.save()

def admin_mobile():
    s = S(mw, mh, "moderator-mobile", "Moderator panel - mobile")
    mob_top(s)
    s.t(16, 84, "Admin", 15, INK, True)
    s.t(16, 102, "Hide / restore / delete only", 10, MUT)
    s.field(14, 116, mw-28, 32, "", "search posts")
    s.r(14, 162, mw-28, 116, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(40, 190, 12); s.t(60, 186, "author", 11.5, INK, True); s.t(60, 200, "2h", 9, MUT)
    s.lines(60, 214, mw-100, 1, gap=10)
    s.btn(232, 240, 48, 24, "Hide", "ghost"); s.btn(286, 240, 56, 24, "Restore", "ghost")
    s.r(14, 292, mw-28, 116, fill="#F6F2EE", stroke=LINE, rx=10, dash="5 3")
    s.t(30, 316, "HIDDEN", 9.5, ACC, True); s.lines(30, 330, mw-80, 1, gap=10)
    s.btn(286, 370, 56, 24, "Restore", "ghost")
    mob_tabs(s, 0)
    return s.save()

# ============ 9. Hashtag page (reached from tag chips / trending) ============
def tag_desktop():
    s = S(D, M, "tag-desktop", "Hashtag page - desktop")
    desk_nav(s)
    s.r(940, 84, 220, 190, fill="#FFF", stroke=LINE, rx=10)
    s.t(960, 108, "Trending this week", 12.5, INK, True)
    for i in range(5):
        s.t(962, 132 + i*24, f"#{i+1}", 10.5, MUT); s.t(986, 132 + i*24, "#hashtag", 11.5, INK)
    s.t(260, 110, "< Back via the logo or the Timeline tab", 10.5, MUT)
    s.t(260, 148, "#coffee", 22, INK, True)
    s.t(260, 170, "23 posts this week", 11, MUT)
    y = 190
    for h in (122, 122, 122):
        post_card(s, 260, y, 640, h); y += h + 16
    s.coco(D-70, M-90)
    return s.save()

def tag_mobile():
    s = S(mw, mh, "tag-mobile", "Hashtag page - mobile")
    mob_top(s)
    s.t(16, 78, "#coffee", 18, INK, True); s.t(16, 96, "23 posts this week", 10, MUT)
    y = 112
    for h in (112, 112):
        post_card(s, 14, y, mw-28, h, mobile=True); y += h + 12
    mob_tabs(s, 0)
    return s.save()

# ============ 10. Notifications ============
def notif_desktop():
    s = S(D, M, "notifications-desktop", "Notifications - desktop")
    desk_nav(s)
    s.t(260, 104, "Notifications", 17, INK, True)
    y = 126
    kinds = ["@name liked your post", "@name replied to your post", "@name mentioned you", "@name started following you"]
    for i, k in enumerate(kinds):
        s.r(260, y, 640, 56, fill=("#FFF" if i % 2 else "#F6F2EE"), stroke=LINE, rx=10)
        s.avatar(290, y+28, 12)
        s.t(316, y+26, k, 12, INK, i < 2)
        s.t(316, y+42, "1h", 9.5, MUT)
        if i < 2: s.c(876, y+28, 4, fill=ACC, stroke=ACC)
        y += 66
    s.t(260, y+18, "new activity arrives for mentions, likes, replies and follows", 10.5, MUT)
    return s.save()

def notif_mobile():
    s = S(mw, mh, "notifications-mobile", "Notifications - mobile")
    mob_top(s)
    s.t(16, 84, "Notifications", 15, INK, True)
    y = 100
    kinds = ["@name liked your post", "@name replied to your post", "@name mentioned you", "@name started following you"]
    for i, k in enumerate(kinds):
        s.r(14, y, mw-28, 54, fill=("#FFF" if i % 2 else "#F6F2EE"), stroke=LINE, rx=10)
        s.avatar(40, y+27, 11); s.t(60, y+24, k, 11, INK, i < 2); s.t(60, y+38, "1h", 9, MUT)
        if i < 2: s.c(mw-34, y+27, 3.5, fill=ACC, stroke=ACC)
        y += 62
    mob_tabs(s, 2)
    return s.save()

# ============ 11. Welcome ============
def welcome_desktop():
    s = S(D, M, "welcome-desktop", "Welcome gate - desktop")
    s.catmark(D/2 - 70, 250, 3.2)
    s.t(D/2 + 30, 260, "MeowLog", 36, INK, True)
    s.t(D/2, 330, "Welcome to MeowLog", 18, INK, True, "middle")
    s.t(D/2, 356, "Short notes about everyday life, cat-styled.", 13, MUT, False, "middle")
    s.btn(D/2-250, 400, 230, 44, "Join the timeline"); s.btn(D/2+20, 400, 230, 44, "Sign in", "ghost")
    s.t(D/2, 486, "About page: writing rules, demo accounts, offline notes", 11, MUT, False, "middle")
    for (fx, fy, fr) in [(180, 620, 46), (1180, 200, 34), (1050, 660, 26)]:
        s.c(fx, fy, fr, fill="none", stroke="#D8D0C7", sw=1.2, dash="6 5")
    s.lbl(D/2, 560, "floating shapes drift slowly; reduced-motion flattens them")
    return s.save()

def welcome_mobile():
    s = S(mw, mh, "welcome-mobile", "Welcome gate - mobile")
    s.catmark(mw/2 - 40, 200, 2.2)
    s.t(mw/2 + 14, 206, "MeowLog", 26, INK, True)
    s.t(mw/2, 270, "Welcome to MeowLog", 15.5, INK, True, "middle")
    s.t(mw/2, 292, "Short notes about everyday life.", 11.5, MUT, False, "middle")
    s.btn(26, 330, mw-52, 40, "Join the timeline"); s.btn(26, 382, mw-52, 40, "Sign in", "ghost")
    s.t(mw/2, 448, "About page", 10.5, MUT, False, "middle")
    s.c(60, 640, 34, fill="none", stroke="#D8D0C7", sw=1.2, dash="6 5")
    s.c(320, 560, 24, fill="none", stroke="#D8D0C7", sw=1.2, dash="6 5")
    return s.save()

# ============ 12. Follow lists ============
def follow_desktop():
    s = S(D, M, "follow-lists-desktop", "Followers / following lists - desktop")
    desk_nav(s)
    s.r(260, 84, 640, 96, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(300, 122, 20); s.t(336, 112, "@username", 15, INK, True)
    s.t(336, 132, "12 followers    9 following", 11.5, INK)
    s.t(336, 150, "Back to the profile", 10, MUT)
    s.r(260, 192, 300, 34, fill=FILL2, stroke=FILL2, rx=8); s.t(410, 214, "Followers", 12, INK, True, "middle")
    s.r(600, 192, 300, 34, fill="none", rx=8); s.t(750, 214, "Following", 12, MUT, False, "middle")
    y = 244
    for i in range(4):
        s.r(260, y, 640, 56, fill="#FFF", stroke=LINE, rx=10)
        s.avatar(292, y+28, 13); s.t(320, y+33, "@follower", 12.5, ACC, True)
        s.t(860, y+33, "tap to walk the graph", 9.5, MUT, False, "end")
        y += 66
    return s.save()

def follow_mobile():
    s = S(mw, mh, "follow-lists-mobile", "Followers / following lists - mobile")
    mob_top(s)
    s.r(14, 66, mw-28, 74, fill="#FFF", stroke=LINE, rx=10)
    s.avatar(44, 100, 17); s.t(76, 94, "@username", 13.5, INK, True); s.t(76, 112, "12 followers   9 following", 10.5, INK)
    s.r(14, 152, (mw-36)//2, 30, fill=FILL2, stroke=FILL2, rx=8); s.t(14+(mw-36)//4, 171, "Followers", 11, INK, True, "middle")
    s.r(22+(mw-36)//2, 152, (mw-36)//2, 30, fill="none", rx=8); s.t(22+3*(mw-36)//4, 171, "Following", 11, MUT, False, "middle")
    y = 196
    for i in range(4):
        s.r(14, y, mw-28, 50, fill="#FFF", stroke=LINE, rx=10)
        s.avatar(40, y+25, 12); s.t(62, y+30, "@follower", 12, ACC, True)
        y += 58
    mob_tabs(s, 0)
    return s.save()

names = []
for fn in [timeline_desktop, timeline_mobile, post_desktop, post_mobile, auth_desktop, auth_mobile,
           verify_desktop, verify_mobile, reset_desktop, reset_mobile, profile_desktop, profile_mobile,
           myposts_desktop, myposts_mobile,
           settings_desktop, settings_mobile, admin_desktop, admin_mobile, tag_desktop, tag_mobile,
           notif_desktop, notif_mobile, welcome_desktop, welcome_mobile, follow_desktop, follow_mobile]:
    names.append(fn())
print("generated", len(names), "svgs")
for n in names: print(" ", n)
