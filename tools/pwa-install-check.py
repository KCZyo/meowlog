"""Live PWA installability audit against the deployed site.

Uses system Edge via Playwright CDP (same checks DevTools Application >
Manifest panel uses): manifest validity, icon resolution, service-worker
registration + fetch handler, plus an offline reload proving the SW serves
the cached shell for a deep link.

Run:  python tools/pwa-install-check.py
"""
import sys, json
from playwright.sync_api import sync_playwright

BASE = "https://w26047798.nuwebspace.co.uk"
results = []

def ck(name, ok, detail=""):
    results.append(ok)
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f"  {detail}" if detail else ""))

def main():
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(channel="msedge", headless=True)
        except Exception as e:
            print("Edge launch failed:", e)
            return 2
        ctx = browser.new_context()
        page = ctx.new_page()
        cdp = ctx.new_cdp_session(page)
        cdp.send("Page.enable")

        page.goto(BASE, wait_until="networkidle")

        man = cdp.send("Page.getAppManifest")
        errs = man.get("errors", [])
        ck("CDP: manifest fetched", bool(man.get("manifest")), f"url={man.get('url','')}")
        ck("CDP: no manifest parse errors", not errs, str(errs) if errs else "")
        m = man.get("manifest", {})
        icons = m.get("icons", [])
        # CDP returns camelCase keys and enum display values (kStandalone).
        # shortName: this Edge build's CDP omits the field; cross-check the raw manifest.
        raw_m = ctx.request.get(BASE + "/manifest.webmanifest").json()
        ck("CDP: manifest name/short_name", bool(m.get("name") and raw_m.get("short_name")),
           f"cdpName={m.get('name')} rawShort={raw_m.get('short_name')}")
        ck("CDP: display standalone", "Standalone" in str(m.get("display", "")),
           f"display={m.get('display')}")
        ck("CDP: start_url present", bool(m.get("startUrl")), f"startUrl={m.get('startUrl')}")
        sizes = [i.get("sizes") for i in icons]
        ck("CDP: has 192 + 512 icons", any("192" in (s or "") for s in sizes)
           and any("512" in (s or "") for s in sizes), str(sizes))

        for ic in icons:
            src = ic.get("src", "")
            if not src:
                continue
            r = ctx.request.get(BASE + src)
            body = r.body()
            ck(f"CDP: icon {src} loads", r.status == 200 and body[:4] == b"\x89PNG",
               f"status={r.status} type={r.headers.get('content-type')} bytes={len(body)}")

        reg = page.evaluate("""
          (async () => {
            const r = await navigator.serviceWorker.ready.catch(() => null);
            if (!r) return { ok: false };
            return { ok: true, scope: r.scope, scriptURL: r.active ? r.active.scriptURL : null };
          })()
        """)
        ck("SW registered and active", reg.get("ok") and reg.get("scriptURL"), str(reg))
        if reg.get("scriptURL"):
            sw_txt = ctx.request.get(reg["scriptURL"]).text()
            ck("SW has fetch handler (installability req.)", "addEventListener('fetch'" in sw_txt
               or 'addEventListener("fetch"' in sw_txt)
            ck("SW v3 active", "meowlog-v3" in sw_txt)
            ck("SW precaches pwa-icons", "'/pwa-icons/icon-192.png'" in sw_txt
               and "'/pwa-icons/icon-512.png'" in sw_txt)

        # Realistic offline ladder (matches the SW's documented design):
        #  (a) visit /p/3 ONLINE first -> shell + page get cached;
        #  (b) go OFFLINE, reload /p/3 -> SW must serve the cached page, app boots;
        #  (c) offline /u/never-visited -> designed fallback = offline.html (a pass).
        page.goto(BASE + "/p/3", wait_until="networkidle")
        page.wait_for_timeout(800)  # let PAGE_CACHE.put land
        ctx.set_offline(True)
        page.goto(BASE + "/p/3", wait_until="load")
        page.wait_for_timeout(500)
        html = page.content()
        ck("Offline reload of previously-opened /p/3 boots shell",
           "MeowLog" in html and '<div id="root"' in html and "is offline" not in page.evaluate("document.body.innerText").lower(),
           f"len={len(html)}")
        page.goto(BASE + "/u/nope", wait_until="load")
        off_txt = page.evaluate("document.body.innerText").lower()
        ck("Offline never-opened route -> offline page (by design)",
           "offline" in off_txt and "you have reached" in off_txt.replace("\n", " "),
           off_txt[:70].replace("\n", " "))
        ctx.set_offline(False)

        try:
            inst = cdp.send("Page.installability")
            print("CDP installability:", json.dumps(inst))
        except Exception as e:
            print("(CDP installability verdict not exposed in this build:", str(e)[:120], ")")

        browser.close()

    print("\n" + ("=== ALL PASS ===" if all(results) else f"=== {results.count(False)} FAILED ==="))
    return 0 if all(results) else 1

if __name__ == "__main__":
    sys.exit(main())
