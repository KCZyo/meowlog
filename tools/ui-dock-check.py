# tools/ui-dock-check.py - corner help desk (Coco) local UI check.
# Serves frontend/dist with an /api proxy to php -S 127.0.0.1:8093, then drives
# Chrome with Playwright: login as mia -> the FAB appears bottom-right -> open ->
# suggestion chip -> Coco bubble answers from the Ollama spy -> close works.
import json
import re
import sys
import threading
import http.client
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "frontend" / "dist"

def proxy(method, path, body, headers):
    conn = http.client.HTTPConnection("127.0.0.1", 8093, timeout=30)
    fwd = {k: v for k, v in headers.items() if k.lower() in ("content-type", "x-csrf-token", "cookie")}
    conn.request(method, path, body, fwd)
    return conn.getresponse()

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _run(self, method):
        if self.path.startswith("/api/"):
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length) if length else None
            resp = proxy(method, self.path, body, dict(self.headers))
            payload = resp.read()
            self.send_response(resp.status)
            for k, v in resp.getheaders():
                if k.lower() in ("content-type", "set-cookie", "cache-control"):
                    self.send_header(k, v)
            self.end_headers()
            self.wfile.write(payload)
            return
        rel = urllib.parse.urlparse(self.path).path.lstrip("/") or "index.html"
        f = DIST / rel
        if not f.is_file():
            f = DIST / "index.html"  # SPA fallback
        data = f.read_bytes()
        suffix = f.suffix.lstrip(".")
        ctype = {"html": "text/html", "js": "application/javascript", "css": "text/css",
                 "webmanifest": "application/manifest+json", "png": "image/png"}.get(suffix, "application/octet-stream")
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self): self._run("GET")
    def do_POST(self): self._run("POST")
    def do_PUT(self): self._run("PUT")
    def do_DELETE(self): self._run("DELETE")

srv = ThreadingHTTPServer(("127.0.0.1", 5199), Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

from playwright.sync_api import sync_playwright

PASS = 0
FAILS = []
def check(label, ok, detail=""):
    global PASS
    if ok:
        PASS += 1
        print(f"PASS  {label}")
    else:
        FAILS.append(label)
        print(f"FAIL  {label} - {detail}")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe", headless=True)
    page = browser.new_page(viewport={"width": 1100, "height": 800})
    page.goto("http://127.0.0.1:5199/signin", wait_until="networkidle")

    page.fill('input[type="email"]', "mia@meowlog.example")
    page.fill('input[type="password"]', "MeowLog2026!")
    page.locator("main button[type=submit]").first.click()
    # sign-in navigates back to "/" (signed-in users get the timeline there)
    page.get_by_text("New post").wait_for(timeout=15000)
    check("mia signed in, timeline loaded", True)

    fab = page.get_by_role("button", name="Open MeowAssist help")
    check("the FAB button exists with an accessible name", fab.count() == 1)
    box = fab.bounding_box()
    vw, vh = page.viewport_size["width"], page.viewport_size["height"]
    check("it really sits in the bottom-right corner",
          box["x"] > vw - 120 and box["y"] > vh - 120, str(box))

    fab.click()
    panel = page.get_by_role("dialog", name="MeowAssist help chat")
    check("clicking opens the help chat dialog", panel.count() == 1)
    check("Coco greets without any model call", "Hi, I\'m Coco" in panel.inner_text())
    chips = panel.get_by_role("button").filter(has_text="hashtags")
    check("a starter suggestion chip is offered", chips.count() == 1)

    chips.first.click()
    spy_bubble = panel.locator("p", has_text="Spy says: posts hold 280 characters.")
    spy_bubble.wait_for(timeout=15000)
    check("the answer bubble shows the spy reply", spy_bubble.count() == 1)
    check("my own question bubble is in the thread", "hashtags work" in panel.inner_text())

    panel.get_by_label("Your question").fill("How do I delete my post?")
    panel.get_by_role("button", name="Ask", exact=True).click()
    page.wait_for_timeout(1500)
    bubbles = panel.locator("p").count()
    check("a typed question also gets an answer bubble", bubbles >= 5, f"bubbles={bubbles}")

    panel.get_by_role("button", name="Close the help chat").click()
    check("closing hides the dialog", page.get_by_role("dialog").count() == 0)
    check("the FAB is still there after closing",
          page.get_by_role("button", name="Open MeowAssist help").count() == 1)

    page.get_by_role("button", name="Switch to the dark theme").click()
    check("theme flips with the dock mounted",
          "dark" in page.evaluate("() => document.documentElement.dataset.theme"))
    page.screenshot(path=str(ROOT / "tools" / "coco-corner-dark.png"))
    page.get_by_role("button", name="Switch to the light theme").click()

    ctx2 = browser.new_context(viewport={"width": 1100, "height": 800})
    p2 = ctx2.new_page()
    p2.goto("http://127.0.0.1:5199/", wait_until="networkidle")
    check("signed-out visitors never see the dock",
          p2.get_by_role("button", name="Open MeowAssist help").count() == 0)

    page.goto("http://127.0.0.1:5199/timeline", wait_until="networkidle")
    page.get_by_role("button", name="Open MeowAssist help").click()
    page.wait_for_timeout(600)
    page.screenshot(path=str(ROOT / "tools" / "coco-corner.png"))
    browser.close()

srv.shutdown()
print(f"\n{PASS} UI checks passed, {len(FAILS)} failed.")
if FAILS:
    print("FAILED:", FAILS)
    sys.exit(1)
