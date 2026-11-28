
from playwright.sync_api import sync_playwright
import json
out = {}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe", headless=True)
    # normal motion
    ctx = b.new_context(viewport={"width": 390, "height": 780})
    pg = ctx.new_page()
    pg.goto("https://w26047798.nuwebspace.co.uk/", wait_until="networkidle")
    # welcome page (signed out): Drift shapes present?
    drift = pg.evaluate("""() => {
      const spans = [...document.querySelectorAll('span')].filter(s => {
        const a = getComputedStyle(s).animationName; return a && a.includes('meow-float');
      });
      return spans.length;
    }""")
    out["drift_shapes_normal"] = drift
    # hover the brand: does .cat-mark pick up the wag animation?
    pg.hover("a[href='/'] .cat-mark")
    pg.wait_for_timeout(200)
    out["logo_anim"] = pg.evaluate("""() => getComputedStyle(document.querySelector('.cat-mark')).animationName""")
    out["eyelids_anim"] = pg.evaluate("""() => getComputedStyle(document.querySelector('.cat-eyelids')).animationName""")
    # timeline card entrance animation declared?
    pg.goto("https://w26047798.nuwebspace.co.uk/timeline", wait_until="networkidle")
    out["card_anim"] = pg.evaluate("""() => {
      const c = document.querySelector('article'); if (!c) return 'no-card';
      return getComputedStyle(c).animationName;
    }""")
    ctx.close()
    # reduced motion
    ctx2 = b.new_context(viewport={"width": 390, "height": 780}, reduced_motion="reduce")
    pg2 = ctx2.new_page()
    pg2.goto("https://w26047798.nuwebspace.co.uk/timeline", wait_until="networkidle")
    out["card_duration_reduced"] = pg2.evaluate("""() => {
      const c = document.querySelector('article'); if (!c) return 'no-card';
      return getComputedStyle(c).animationDuration;
    }""")
    pg2.goto("https://w26047798.nuwebspace.co.uk/", wait_until="networkidle")
    out["drift_duration_reduced"] = pg2.evaluate("""() => {
      const spans = [...document.querySelectorAll('span')].filter(s => getComputedStyle(s).animationName.includes('meow-float'));
      return spans.length ? getComputedStyle(spans[0]).animationDuration : 'none';
    }""")
    b.close()
print(json.dumps(out))
