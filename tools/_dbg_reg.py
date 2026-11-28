
import threading, time
from playwright.sync_api import sync_playwright
site_ready = False
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless=True)
    pg = b.new_context(viewport={"width":390,"height":780}).new_page()
    pg.on("console", lambda m: print("CONSOLE:", m.type, m.text[:200]))
    pg.on("pageerror", lambda e: print("PAGEERROR:", str(e)[:300]))
    pg.goto("http://127.0.0.1:8094/register", wait_until="networkidle")
    ins = pg.locator("form input")
    print("inputs:", ins.count())
    ins.nth(0).fill("dbguser1"); ins.nth(1).fill("dbguser1@example.com"); ins.nth(2).fill("MeowLog2026" + chr(33))
    pg.locator("form button[type=submit]").first.click()
    pg.wait_for_timeout(2500)
    print("URL after submit:", pg.url)
    print("BODY:", pg.evaluate("() => document.querySelector('main').innerText.slice(0,600)").replace("\n"," | "))
    b.close()
