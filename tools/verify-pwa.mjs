#!/usr/bin/env node
// =====================================================================================
// tools/verify-pwa.mjs
// -------------------------------------------------------------------------------------
// Automated PWA check for MeowLog, driven through headless Chrome and the Chrome
// DevTools Protocol. It starts the preview and dev servers itself, so one command
// verifies the real production build:
//
//   node tools/verify-pwa.mjs [--chrome "C:\\path\\to\\chrome.exe"] [--port 4173] [--cdp-port 9333]
//
// What it proves:
//   1. The manifest is served, linked, parses, and carries the fields Chrome installs on.
//   2. Both icons exist, are PNG, are square and match the sizes the manifest claims.
//   3. The production build registers a service worker whose scope covers the app.
//   4. That worker really controls the page.
//   5. The caches hold the shell and offline.html but never an /api/ response - before
//      and after real API traffic.
//   6. Deep links (/p/1, /u/alex) and the not-found page work.
//   7. Development mode registers nothing at all.
//   8. With the servers stopped, a page opened before still opens, and a page that was
//      never opened gets the static offline page.
//
// The PHP API has to be running (php -S localhost:8080 -t api); without it the page
// checks below would prove nothing, so the script stops early and says so.
// =====================================================================================

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const frontendDir = path.join(root, 'frontend');

// --- arguments ------------------------------------------------------------------------
function readFlags(argv) {
  const flags = { chrome: process.env.CHROME_PATH || '', port: 4173, cdpPort: 9333 };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--chrome') {
      flags.chrome = argv[i + 1];
      i += 1;
    } else if (argv[i] === '--port') {
      flags.port = Number(argv[i + 1]);
      i += 1;
    } else if (argv[i] === '--cdp-port') {
      flags.cdpPort = Number(argv[i + 1]);
      i += 1;
    }
  }
  return flags;
}

function findChrome(explicit) {
  const candidates = [
    explicit,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ].filter(Boolean);
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(`Chrome was not found. Pass --chrome "C:\\path\\to\\chrome.exe". Tried:\n  ${candidates.join('\n  ')}`);
  }
  return found;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Reads width and height out of a PNG header, without any image library. */
function pngDimensions(buffer) {
  if (buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    return null;
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

// --- check bookkeeping -----------------------------------------------------------------
const results = [];
function check(label, ok, detail = '') {
  results.push({ label, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` - ${detail}` : ''}`);
}

async function waitFor(predicate, timeoutMs, intervalMs = 250) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await predicate();
    if (value) {
      return value;
    }
    await sleep(intervalMs);
  }
  return null;
}

/** Waits until an HTTP origin answers. */
async function waitForServer(origin) {
  return waitFor(async () => {
    try {
      return (await fetch(`${origin}/`, { signal: AbortSignal.timeout(2000) })).ok;
    } catch {
      return false;
    }
  }, 30000);
}

// --- a very small Chrome DevTools Protocol client ---------------------------------------
class CdpClient {
  constructor(webSocketUrl) {
    this.ws = new WebSocket(webSocketUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = []; // method names of the events seen since the last clearEvents()
  }

  open() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', () => reject(new Error('The DevTools socket failed.')));
      this.ws.addEventListener('message', (event) => {
        const message = JSON.parse(String(event.data));
        if (message.method) {
          this.events.push(message.method);
        }
        if (!message.id || !this.pending.has(message.id)) {
          return;
        }
        const { resolve: done, reject: fail, method } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) {
          fail(new Error(`${method} failed: ${message.error.message}`));
        } else {
          done(message.result);
        }
      });
    });
  }

  send(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject, method }));
  }

  clearEvents() {
    this.events = [];
  }

  /** True if the browser reported this event (for example Page.loadEventFired) by now. */
  async waitForEvent(method, timeoutMs = 20000) {
    const seen = await waitFor(() => this.events.includes(method), timeoutMs);
    this.events = this.events.filter((name) => name !== method);
    return Boolean(seen);
  }

  close() {
    this.ws.close();
  }
}

/** Evaluates an expression in the page and returns the plain value. */
async function evaluate(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(`Page evaluation failed: ${result.exceptionDetails.text}`);
  }
  return result.result.value;
}

/** Like evaluate, but a page that is mid-navigation just answers "not yet". */
async function safeEvaluate(cdp, expression) {
  try {
    return await evaluate(cdp, expression);
  } catch {
    return null;
  }
}

/**
 * Navigates and waits for the new document: the load event first, then proof that this
 * tab really shows the requested address. Without that, a check can easily read the text
 * of the page that was displayed before the navigation.
 *
 * Some routes deliberately bounce (an anonymous visitor opening /me ends up on /signin),
 * so the caller may say which path the browser is allowed to land on instead.
 */
async function navigate(cdp, url, landsOn = null) {
  cdp.clearEvents();
  await cdp.send('Page.navigate', { url });
  const loaded = await cdp.waitForEvent('Page.loadEventFired', 20000);
  if (!loaded) {
    throw new Error(`The page never fired its load event: ${url}`);
  }
  const arrived = await waitFor(async () => {
    if (landsOn === null) {
      return String(await safeEvaluate(cdp, 'location.href') || '').startsWith(url);
    }
    return String(await safeEvaluate(cdp, 'location.pathname') || '') === landsOn;
  }, 10000);
  if (!arrived) {
    throw new Error(
      `The browser did not arrive at ${landsOn ?? url} (it is at ${await safeEvaluate(cdp, 'location.href')})`
    );
  }
  // React needs a moment to paint after the document is loaded.
  await waitFor(async () => (await safeEvaluate(cdp, 'document.body.innerText.length')) > 20, 10000);
}

/** Lists every URL stored in every CacheStorage cache the page can see. */
async function cachedUrls(cdp) {
  const stored = await evaluate(
    cdp,
    `(async () => {
      const names = await caches.keys();
      const perCache = {};
      for (const name of names) {
        const cache = await caches.open(name);
        perCache[name] = (await cache.keys()).map((request) => request.url);
      }
      return { names, perCache };
    })()`
  );
  return { names: stored.names, urls: Object.values(stored.perCache).flat() };
}

// --- the checks -------------------------------------------------------------------------
async function main() {
  const flags = readFlags(process.argv.slice(2));
  const origin = `http://localhost:${flags.port}`;
  const devOrigin = 'http://localhost:5173';

  // The API has to answer, otherwise the page checks below prove nothing.
  let apiAlive = false;
  try {
    apiAlive = (await fetch('http://localhost:8080/index.php?meowlog_route=posts', { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    apiAlive = false;
  }
  check('The PHP API answers on localhost:8080', apiAlive, 'start it with: php -S localhost:8080 -t api');
  if (!apiAlive) {
    return;
  }

  const chromePath = findChrome(flags.chrome);
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meowlog-pwa-'));
  const viteBin = path.join('node_modules', 'vite', 'bin', 'vite.js');

  // The script starts the servers itself, so the whole verification is one command.
  const preview = spawn(process.execPath, [viteBin, 'preview', '--port', String(flags.port)], { cwd: frontendDir, stdio: 'ignore' });
  const dev = spawn(process.execPath, [viteBin, 'dev'], { cwd: frontendDir, stdio: 'ignore' });
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${flags.cdpPort}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    const serverUp = await waitForServer(origin);
    check('The production build is served by vite preview', serverUp, origin);
    if (!serverUp) {
      throw new Error('vite preview did not start');
    }

    // --- 1. the manifest over HTTP -------------------------------------------------------
    const manifestResponse = await fetch(`${origin}/manifest.webmanifest`);
    check('manifest.webmanifest is served', manifestResponse.status === 200, `status ${manifestResponse.status}`);
    const manifest = await manifestResponse.json();
    check('manifest has name and short_name', Boolean(manifest.name && manifest.short_name));
    check('manifest start_url is the app root', manifest.start_url === '/', manifest.start_url);
    check('manifest scope covers the app pages', manifest.scope === '/', manifest.scope);
    check('manifest display is standalone', manifest.display === 'standalone', manifest.display);
    check(
      'manifest colours match the stylesheet palette',
      manifest.theme_color === '#5d4037' && manifest.background_color === '#fff8e7',
      `${manifest.theme_color} / ${manifest.background_color}`
    );

    // --- 2. the icons --------------------------------------------------------------------
    const icons = manifest.icons || [];
    check('manifest declares at least two icons', icons.length >= 2, `${icons.length} declared`);
    const inspected = new Set();
    for (const icon of icons) {
      if (inspected.has(icon.src)) {
        continue; // "any" and "maskable" point at the same file
      }
      inspected.add(icon.src);
      const bytes = Buffer.from(await (await fetch(`${origin}${icon.src}`)).arrayBuffer());
      const dims = pngDimensions(bytes);
      check(
        `icon ${icon.src} is a square PNG matching "${icon.sizes}"`,
        dims !== null && dims.width === dims.height && icon.sizes === `${dims.width}x${dims.height}`,
        dims ? `${dims.width}x${dims.height}` : 'not a PNG'
      );
    }

    // --- 3. Chrome's own reading of the page ---------------------------------------------
    const pageTarget = await waitFor(async () => {
      try {
        const list = await (await fetch(`http://127.0.0.1:${flags.cdpPort}/json/list`)).json();
        return list.find((target) => target.type === 'page') || null;
      } catch {
        return null;
      }
    }, 25000);
    if (!pageTarget) {
      throw new Error('headless Chrome did not expose a debugging target');
    }

    const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    await navigate(cdp, `${origin}/`);
    const firstPaint = await evaluate(cdp, 'document.body.innerText');
    check('The built app renders', firstPaint.includes('MeowLog'), firstPaint.split('\n')[0]);

    const appManifest = await cdp.send('Page.getAppManifest', { url: `${origin}/` });
    check('Chrome finds the manifest through the page link', Boolean(appManifest.url), appManifest.url);
    check('Chrome parses it without errors', (appManifest.errors || []).length === 0, JSON.stringify(appManifest.errors));
    const chromeIconCount = (appManifest.items || []).length || ((appManifest.manifest && appManifest.manifest.icons) || []).length;
    check('Chrome parsed the manifest together with its icons', chromeIconCount >= 2, `${chromeIconCount} icons`);
    check('The page counts as a secure context (localhost does)', await evaluate(cdp, 'isSecureContext'));

    // --- 4. the service worker -----------------------------------------------------------
    const registration = await waitFor(
      async () =>
        evaluate(
          cdp,
          `(async () => {
            const found = await navigator.serviceWorker.getRegistration();
            return found ? { scope: found.scope, active: found.active ? found.active.scriptURL : null } : null;
          })()`
        ),
      15000
    );
    check('The production build registers a service worker', Boolean(registration), JSON.stringify(registration));
    check(
      'Its scope covers the whole app',
      registration !== null && registration.scope === `${origin}/`,
      registration ? registration.scope : 'no registration'
    );

    await navigate(cdp, `${origin}/`);
    const controlled = await waitFor(async () => (await evaluate(cdp, 'navigator.serviceWorker.controller !== null')), 10000);
    check('The worker controls the page after a reload', Boolean(controlled));

    // --- 5. what is cached, and what must never be ----------------------------------------
    const first = await cachedUrls(cdp);
    check(
      'Cache names carry the MeowLog version prefix',
      first.names.length > 0 && first.names.every((name) => name.startsWith('meowlog-')),
      first.names.join(', ')
    );
    check('offline.html is precached', first.urls.some((url) => url.endsWith('/offline.html')));
    check('Nothing from /api/ is cached yet', !first.urls.some((url) => url.includes('/api/')), `${first.urls.length} entries`);

    const apiStatus = await evaluate(
      cdp,
      `(async () => (await fetch('/api/index.php?meowlog_route=posts', { credentials: 'include' })).status)()`
    );
    check('The preview server forwards API calls to PHP', apiStatus === 200, `status ${apiStatus}`);

    const afterApi = await cachedUrls(cdp);
    check('Still nothing from /api/ is cached after API traffic', !afterApi.urls.some((url) => url.includes('/api/')), `${afterApi.urls.length} entries`);

    // --- 6. every route, including deep links straight into the SPA -------------------------
    const textWith = (expectation, timeoutMs = 8000) =>
      waitFor(async () => {
        const text = await safeEvaluate(cdp, 'document.body.innerText');
        return text && text.includes(expectation) ? text : null;
      }, timeoutMs);

    const routes = [
      // While nobody is signed in, / is the welcome gate; the timeline itself answers
      // on /timeline (and takes over / once somebody signs in).
      { path: '/', expect: 'Welcome to MeowLog' },
      { path: '/timeline', expect: 'Timeline' },
      { path: '/about', expect: 'About MeowLog' },
      { path: '/signin', expect: 'Welcome back!' },
      { path: '/register', expect: 'Join the timeline' },
      { path: '/u/alex', expect: '@alex' },
      { path: '/u/nowhere', expect: 'There is no MeowLog account called "nowhere".' },
      { path: '/p/1', expect: 'First! MeowLog is finally up and running' },
      { path: '/p/999999', expect: 'There is no post with the number 999999' },
      // Anonymous visitors to an edit link now get a sign-in hint instead of the
      // "not your post" message (which is reserved for signed-in non-authors).
      { path: '/p/1/edit', expect: 'Sign in to edit this post' },
      // While nobody is signed in these two bounce to the sign-in page, so the check
      // asks for the page they land on rather than the address that was typed.
      { path: '/me', landsOn: '/signin', expect: 'Welcome back!' },
      { path: '/settings', landsOn: '/signin', expect: 'Welcome back!' },
      { path: '/admin', landsOn: '/signin', expect: 'Welcome back!' },
      { path: '/tag/coursework', expect: 'Posts tagged #coursework' },
      { path: '/nothing-here', expect: 'This page does not exist' },
    ];

    for (const route of routes) {
      await navigate(cdp, `${origin}${route.path}`, route.landsOn ?? null);
      const text = await textWith(route.expect);
      const landing = route.landsOn ? `${route.path} lands on ${route.landsOn}` : `Route ${route.path}`;
      check(
        `${landing} answers with its own page`,
        text !== null,
        text === null ? `never showed "${route.expect}"` : `showed "${route.expect}"`
      );
    }

    // The 404 route above left us on the not-found page: both doors are offered by name,
    // so a guest is never sent to a gated URL under a label that does not match.
    check('404 page offers the timeline and the front page', await evaluate(cdp, `
      [...document.querySelectorAll('a')].some(a => a.getAttribute('href') === '/timeline' && /timeline/i.test(a.textContent))
      && [...document.querySelectorAll('a')].some(a => a.getAttribute('href') === '/' && /front page/i.test(a.textContent))
    `));

    // Both hand-written HTML doors (index.html, offline.html) carry the brown theme
    // colour - an old green one slipped in once and nobody noticed.
    const themeColours = await evaluate(cdp, `Promise.all(
      ['/', '/offline.html'].map(u => fetch(u).then(r => r.text()).then(t => (t.match(/theme-color" content="([^"]+)"/i) || [])[1]))
    ).then(([index, offline]) => ({ index, offline }))`);
    check(
      'index.html and offline.html share the brown theme colour',
      String(themeColours.index).toUpperCase() === '#5D4037' && String(themeColours.offline).toUpperCase() === '#5D4037',
      JSON.stringify(themeColours),
    );

    // --- 7. responsive layout: Chrome can pretend to be a phone ----------------------------
    // The navigation is one <nav aria-label="Main navigation"> that is a row above the
    // content on a phone and a sticky sidebar column on a wide window.
    const layoutProbe = `(() => {
      const nav = document.querySelector('nav[aria-label="Main navigation"]');
      if (!nav) return { error: 'the navigation is missing' };
      const main = document.querySelector('main');
      const navRect = nav.getBoundingClientRect();
      const mainRect = main.getBoundingClientRect();
      const navStyle = getComputedStyle(nav);
      const mainStyle = getComputedStyle(main);
      // clientWidth (not innerWidth) excludes the vertical scrollbar, which a tall
      // desktop page grows and a short phone page does not - comparing against
      // innerWidth would blame the layout for the scrollbar's 15 pixels.
      const viewport = document.documentElement.clientWidth;
      const gapLeft = Math.round(mainRect.left);
      const gapRight = Math.round(viewport - mainRect.right);
      return {
        navDirection: navStyle.flexDirection,
        navPosition: navStyle.position,
        navTop: Math.round(navRect.top),
        navWidthOk: navRect.width >= viewport - 1,
        mainBelowNav: mainRect.top >= navRect.bottom - 1,
        gapLeft,
        gapRight,
        mainCentred: Math.abs(gapLeft - gapRight) <= 2 && gapLeft >= 0,
        mainMaxWidth: mainStyle.maxWidth,
        skipLink: document.querySelector('a.visually-hidden') !== null,
      };
    })()`;

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 380, height: 700, deviceScaleFactor: 1, mobile: true });
    await navigate(cdp, `${origin}/`);
    const phone = await evaluate(cdp, layoutProbe);
    check(
      'On a phone-sized window the navigation is a sticky bar at the very top',
      phone.navDirection === 'row' && phone.navPosition === 'sticky' && phone.navTop === 0 && phone.navWidthOk === true,
      JSON.stringify(phone)
    );
    check('The content column sits below the bar', phone.mainBelowNav === true, JSON.stringify(phone));

    // On a phone the middle of the bar is empty: the links hide behind two round icon
    // buttons in the top-right corner (a person for the account, three lines for pages).
    const phoneNav = await evaluate(cdp, `
      (() => {
        const nav = document.querySelector('nav[aria-label="Main navigation"]');
        const navRect = nav.getBoundingClientRect();
        const buttons = [...nav.querySelectorAll('button[aria-label]')].map((b) => {
          const r = b.getBoundingClientRect();
          return { label: b.getAttribute('aria-label'), right: Math.round(navRect.right - r.right), top: Math.round(r.top - navRect.top) };
        });
        // the logo Brand link is an <a> too; the links row would be an extra one
        const linksInBar = nav.querySelectorAll('a[href]').length - 1;
        const linksUl = nav.querySelector('ul');
        return { buttons, linksInBar, hasLinksUl: linksUl !== null, navRight: Math.round(navRect.right) };
      })()
    `);
    const personBtn = (phoneNav.buttons ?? []).find((b) => b.label === 'Account menu');
    const pagesBtn = (phoneNav.buttons ?? []).find((b) => b.label === 'Pages menu');
    check('Phone: links are hidden behind buttons, none sit in the bar', phoneNav.hasLinksUl === false && phoneNav.linksInBar === 0, JSON.stringify(phoneNav));
    check('Phone: person + three-lines buttons sit side by side in the top-right', personBtn && pagesBtn && personBtn.top <= 12 && pagesBtn.top <= 12 && pagesBtn.right <= 20 && personBtn.right > pagesBtn.right && personBtn.right - pagesBtn.right < 60, JSON.stringify(phoneNav.buttons));
    check('The skip-to-content link is in the page', phone.skipLink === true);

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(cdp, `${origin}/`);
    const desktop = await evaluate(cdp, layoutProbe);
    check(
      'On a wide window the navigation stays a full-width sticky bar on top',
      desktop.navDirection === 'row' && desktop.navPosition === 'sticky' && desktop.navTop === 0 && desktop.navWidthOk === true,
      JSON.stringify(desktop)
    );
    check('The content column is centred under the bar', desktop.mainCentred === true && desktop.mainBelowNav === true, JSON.stringify(desktop));
    check('The content column is capped at a readable width', desktop.mainMaxWidth === '680px', desktop.mainMaxWidth);
    await cdp.send('Emulation.clearDeviceMetricsOverride');

    // --- 8. development mode must register nothing ------------------------------------------
    const devUp = await waitForServer(devOrigin);
    if (devUp) {
      await navigate(cdp, `${devOrigin}/`);
      // The dev server compiles on demand, so wait until this tab really is on that origin.
      const onDevOrigin = await waitFor(async () => (await safeEvaluate(cdp, 'location.origin')) === devOrigin, 20000);
      const devRegistration = onDevOrigin
        ? await evaluate(
            cdp,
            `(async () => {
              const found = await navigator.serviceWorker.getRegistration();
              if (!found) return null;
              return {
                scope: found.scope,
                active: found.active ? found.active.scriptURL : null,
                waiting: found.waiting ? found.waiting.scriptURL : null,
              };
            })()`
          )
        : 'the dev page never loaded';
      check('Development mode registers no service worker', devRegistration === null, JSON.stringify(devRegistration));
    } else {
      check('Development mode registers no service worker', false, 'the dev server did not start');
    }
    const mainSource = fs.readFileSync(path.join(frontendDir, 'src', 'main.jsx'), 'utf8');
    check('main.jsx guards the registration behind import.meta.env.PROD', mainSource.includes('import.meta.env.PROD'));

    // --- 8. offline behaviour: stop the servers, keep the same browser ------------------------
    preview.kill();
    dev.kill();
    const connectionGone = await waitFor(async () => {
      try {
        await fetch(`${origin}/`, { signal: AbortSignal.timeout(2000) });
        return false;
      } catch {
        return true;
      }
    }, 20000);
    check('The servers are stopped, which stands in for losing the connection', connectionGone);

    await navigate(cdp, `${origin}/u/alex`);
    const offlineProfile = await evaluate(cdp, 'document.body.innerText');
    check('A page opened before still opens offline', offlineProfile.includes('@alex'), offlineProfile.split('\n')[0]);

    await navigate(cdp, `${origin}/never-opened-at-all`);
    const offlinePage = await evaluate(cdp, 'document.body.innerText');
    check(
      'A page never opened offline gets the static offline page',
      offlinePage.includes('is offline'),
      offlinePage.slice(0, 60).replace(/\s+/g, ' ')
    );

    await cdp.send('Browser.close').catch(() => {});
    cdp.close();
  } finally {
    chrome.kill();
    preview.kill();
    dev.kill();
    // Chrome may still hold the profile directory for a moment, so retry a few times
    // and treat a leftover temporary directory as acceptable.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        fs.rmSync(profileDir, { recursive: true, force: true });
        break;
      } catch {
        await sleep(500);
      }
    }
  }
}

main()
  .catch((problem) => {
    console.error(`The PWA check could not finish: ${problem.message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    const failed = results.filter((entry) => !entry.ok);
    console.log(`\n${results.length - failed.length}/${results.length} PWA checks passed.`);
    if (failed.length > 0) {
      process.exitCode = 1;
    }
  });
