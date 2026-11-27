// =====================================================================================
// frontend/public/sw.js
// -------------------------------------------------------------------------------------
// The service worker. It is served from the site root, so its scope is the whole site.
//
// What may be cached:
//   - the app shell: index.html, the built JS/CSS, the icons, the manifest, offline.html
// What must never be cached:
//   - anything under /api/ - post content and session data always come from the network,
//     so an offline visitor is told the posts are unavailable instead of being shown a
//     stale list or a fake one.
//
// The cache names carry VERSION, so shipping a new worker deletes the old caches.
// =====================================================================================

const VERSION = 'meowlog-v25'; // v25: sticker-sheet redraw of Mochi (per-pose POSE_ART silhouettes + hand-wobble filter); v24: /cats precached: 2026 UI batch; v21: editor testid + Vitest suite (issue #16)
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;

const PRECACHE_URLS = [
  '/',
  '/cats', // the corner needs no login and no API - worth shipping to the shell
  '/offline.html',
  '/manifest.webmanifest',
  '/pwa-icons/icon-192.png',
  '/pwa-icons/icon-512.png',
];

// Put the app shell in the cache straight away, then become active without waiting.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

// Drop caches left over from previous versions and take control of open tabs.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith('meowlog-') && name !== STATIC_CACHE && name !== PAGE_CACHE)
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

/** True for every API call, including the dev-server proxy path. */
function isApiRequest(request) {
  const url = new URL(request.url);
  return url.pathname === '/api' || url.pathname.startsWith('/api/');
}

self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Writing is never the worker's business: posting, editing, deleting, signing in and
  // out, and the CSRF token all go straight to the network.
  if (request.method !== 'GET') {
    return;
  }

  // Post content and session state: no caching, no fallback, just the network.
  if (isApiRequest(request)) {
    return;
  }

  if (request.mode === 'navigate') {
    // Pages: network first, so a deploy that renames hashed assets is picked up at once.
    // If the network fails: the copy of this exact page from the last time it was opened,
    // otherwise the static offline page. Never a half-empty app that pretends to be online.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(PAGE_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cachedPage = await caches.match(request);
          if (cachedPage) {
            return cachedPage;
          }
          const offlinePage = await caches.match('/offline.html');
          return offlinePage || Response.error();
        })
    );
    return;
  }

  // Everything the shell needs (its own JS, CSS, icons, manifest): cache first, network
  // once, so a reload offline still paints the app.
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request)
          .then((response) => {
            if (response.ok && new URL(request.url).origin === self.location.origin) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => Response.error())
    )
  );
});
