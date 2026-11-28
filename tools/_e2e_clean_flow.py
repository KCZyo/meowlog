# tools/_e2e_clean_flow.py - throwaway "clean Chrome profile full flow" check
# (action plan 2026-11-27 section 2): fresh profile -> register -> code ->
# auto-login -> post -> edit -> delete -> sign out, against the local API with
# the repo's smtp-spy capturing the 6-digit codes. Not part of the graded suites.
import re, sys, socket, threading, subprocess, time, os, http.client, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "frontend" / "dist"
PHP = r"C:\\xampp\\php\\php.exe"

codes, mail_log = [], []

def spy_reader(pipe):
    # iter(readline, "") streams line-by-line; `for line in pipe` read-aheads
    # in 8 KB chunks on an OS pipe and would stall until the spy exits.
    for line in iter(pipe.readline, ""):
        mail_log.append(line)
        m = re.search(r"(\d{6})", line)
        if m: codes.append(m.group(1))

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _proxy(self, method):
        length = int(self.headers.get("Content-Length", 0) or 0)
        body = self.rfile.read(length) if length else None
        fwd = {k: v for k, v in self.headers.items()
               if k.lower() in ("content-type", "x-csrf-token", "cookie")}
        conn = http.client.HTTPConnection("127.0.0.1", 8093, timeout=30)
        try:
            conn.request(method, self.path, body, fwd)
            resp = conn.getresponse(); payload = resp.read()
        except Exception as problem:
            print("PROXY-ERR", method, self.path, repr(problem)[:200])
            self.send_response(502); self.end_headers(); self.wfile.write(b"proxy error")
            conn.close(); return
        self.send_response(resp.status)
        for k, v in resp.getheaders():
            if k.lower() in ("content-type", "set-cookie"): self.send_header(k, v)
        self.end_headers(); self.wfile.write(payload); conn.close()
    def do_GET(self):
        if self.path.startswith("/api/"): self._proxy("GET"); return
        rel = urllib.parse.urlparse(self.path).path
        target = DIST / rel.lstrip("/")
        if not target.exists() or target.is_dir(): target = DIST / "index.html"
        ctype = {"html":"text/html","js":"application/javascript","css":"text/css",
                 "webmanifest":"application/manifest+json","png":"image/png"}.get(
                     target.suffix.lstrip("."), "text/plain")
        data = target.read_bytes()
        self.send_response(200); self.send_header("Content-Type", ctype)
        self.end_headers(); self.wfile.write(data)
    def do_POST(self): self._proxy("POST")
    def do_PUT(self): self._proxy("PUT")
    def do_DELETE(self): self._proxy("DELETE")

checks = []
def check(name, ok, extra=""):
    checks.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name + (("  " + extra) if extra else ""))

# --- servers: smtp spy, php API (smoke overlay -> spies), static+proxy site ---
spy_proc = subprocess.Popen([PHP, str(ROOT / "tools" / "smtp-spy.php"), "2525"], cwd=ROOT,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            text=True, encoding="utf-8", errors="replace")
threading.Thread(target=spy_reader, args=(spy_proc.stdout,), daemon=True).start()
for _ in range(10):
    try:
        socket.create_connection(("127.0.0.1", 2525), timeout=1).close()
        print("spy listening on 2525"); break
    except OSError:
        time.sleep(0.5)

env = dict(os.environ, MEOWLOG_SMOKE="1")
php = subprocess.Popen([PHP, "-S", "127.0.0.1:8093", "-t", "api", "api/index.php"],
                       cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
site = ThreadingHTTPServer(("127.0.0.1", 8094), Handler)
threading.Thread(target=site.serve_forever, daemon=True).start()
time.sleep(2)

from playwright.sync_api import sync_playwright
import random, string
user = "clean" + "".join(random.choices(string.ascii_lowercase + string.digits, k=5))
email = user + "@example.com"
pw = "MeowLog" + "2026" + chr(33)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=r"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
            headless=True)
        page = browser.new_context(viewport={"width": 390, "height": 780}).new_page()
        page.goto("http://127.0.0.1:8094/", wait_until="networkidle")
        check("fresh profile sees the Welcome gate",
              page.get_by_role("heading", name="Welcome to MeowLog").count() == 1)

        page.get_by_role("link", name=re.compile("Create account")).click()
        page.wait_for_timeout(500)
        inputs = page.locator("form input")
        for i, val in enumerate([user, email, pw]):
            inputs.nth(i).fill(val)
        api_seen = []
        page.on("response", lambda r: api_seen.append((r.status, r.url.split("route=")[-1])) if "route=" in r.url else None)
        page.locator("form button[type=submit]").first.click()
        page.wait_for_timeout(2000)
        print("API after register submit:", api_seen[-5:])
        print("MAIN:", page.evaluate("() => (document.querySelector('main')||document.body).innerText.slice(0,300)").replace(chr(10)," | "))
        check("register asks for the code",
              page.get_by_text(re.compile("confirmation code|6-digit", re.I)).count() >= 1)

        deadline = time.time() + 10
        while not codes and time.time() < deadline: time.sleep(0.2)
        check("a 6-digit code left through SMTP", len(codes) >= 1,
              "code=" + (codes[0] if codes else "none"))
        if codes:
            page.locator("input[type=email]").first.fill(email)
            code_field = page.locator("input[inputmode=numeric]").first
            code_field.fill(codes[0])
            check("verify page offers a code field", code_field.count() >= 1)
            page.get_by_role("button", name=re.compile("Confirm my email")).click()
            page.wait_for_timeout(2500)
            print("MAIN after verify:", page.evaluate("() => (document.querySelector('main')||document.body).innerText.slice(0,250)").replace(chr(10)," | "))
            check("verify signs the newcomer straight in (composer shows)",
                  page.get_by_role("heading", name="New post").count() == 1)

        page.locator("textarea").first.fill("clean-profile check " + chr(0x1F43E))
        page.get_by_role("button", name=re.compile("Post it")).click()
        page.wait_for_timeout(1200)
        check("the new post appears on the timeline",
              page.get_by_text("clean-profile check").count() >= 1)

        card = page.get_by_text("clean-profile check").first.locator("xpath=ancestor::article")
        card.get_by_role("link", name=re.compile("Edit the post")).click()
        page.wait_for_timeout(700)
        page.locator("textarea").first.fill("clean-profile check edited " + chr(0x1F43E))
        page.get_by_role("button", name=re.compile("Save|Update")).first.click()
        page.wait_for_timeout(1200)
        check("edited text returns with an edited mark",
              page.get_by_text(re.compile("clean-profile check edited")).count() >= 1
              and page.get_by_text(re.compile("edited", re.I)).count() >= 1)

        card = page.get_by_text("clean-profile check edited").first.locator("xpath=ancestor::article")
        card.get_by_role("button", name=re.compile("Delete the post")).click()
        page.wait_for_timeout(400)
        page.get_by_role("button", name=re.compile("Yes, delete it")).click()
        page.wait_for_timeout(900)
        check("the card leaves the timeline after the fade",
              page.get_by_text(re.compile("clean-profile check")).count() == 0)

        page.locator("button[aria-label='Account menu'], button[aria-label*='ccount']").first.click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name=re.compile("Sign out")).click()
        page.wait_for_timeout(1000)
        check("sign out returns to the Welcome gate",
              page.get_by_role("heading", name="Welcome to MeowLog").count() == 1)
        browser.close()
finally:
    php.terminate(); site.shutdown()
    try: spy_proc.kill()
    except Exception: pass

# fixture cleanup (API has no delete-account endpoint - same two lines the
# deploy guide gives for phpMyAdmin, run with the XAMPP client here)
cleanup = subprocess.run(
    [r"C:\\xampp\\mysql\\bin\\mysql.exe", "-u", "root", "meowlog", "-e",
     f"DELETE FROM users WHERE username='{user}';"],
    capture_output=True, text=True)
print("fixture cleanup:", "ok" if cleanup.returncode == 0 else cleanup.stderr[:120])

passed = sum(1 for _, ok in checks if ok)
print(f"\n{passed}/{len(checks)} clean-flow checks passed.")
sys.exit(0 if passed == len(checks) else 1)
