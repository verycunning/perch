/*
 * Perch service worker.
 *
 * Strategy per docs/03 §6.2:
 *  - app shell / static assets : stale-while-revalidate
 *  - navigation                : network-first, fall back to cached shell
 *  - API GET                   : network-first, fall back to cache (and say so in the UI)
 *  - live availability         : network-only (never show a stale "seats free")
 *  - map tiles                 : cache-first, capped
 *  - writes                    : NOT intercepted; the app queues them in localStorage
 *                                so it can also work on iOS Safari (no Background Sync).
 */
const SHELL = 'perch-shell-v2';
const RUNTIME = 'perch-runtime-v2';
const TILES = 'perch-tiles-v2';
const TILE_CAP = 400;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest'])).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => ![SHELL, RUNTIME, TILES].includes(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > max) {
    for (const k of keys.slice(0, keys.length - max)) await cache.delete(k);
  }
}

const isTile = (url) =>
  /tile\.openstreetmap\.org|api\.maptiler\.com|basemaps\.cartocdn\.com/.test(url.hostname);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Map tiles: cache-first, capped.
  if (isTile(url)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(TILES).then((c) => c.put(req, copy)).then(() => trim(TILES, TILE_CAP));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Live status must never be served stale.
  if (url.pathname.endsWith('/availability')) {
    event.respondWith(fetch(req).catch(() => new Response('{"error":{"code":"OFFLINE"}}', {
      status: 503,
      headers: { 'content-type': 'application/json' },
    })));
    return;
  }

  // API: network-first with cache fallback.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(RUNTIME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const hit = await caches.match(req);
          if (hit) {
            const headers = new Headers(hit.headers);
            headers.set('x-perch-cache', 'stale');
            return new Response(hit.body, { status: 200, headers });
          }
          return new Response(JSON.stringify({ error: { code: 'OFFLINE', message: 'You are offline.' } }), {
            status: 503,
            headers: { 'content-type': 'application/json', 'x-perch-cache': 'miss' },
          });
        }),
    );
    return;
  }

  // Navigations: network-first, fall back to the cached shell (SPA routing).
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put('/', copy));
          return res;
        })
        .catch(async () => (await caches.match(req)) || (await caches.match('/')) || Response.error()),
    );
    return;
  }

  // Static assets: stale-while-revalidate.
  event.respondWith(
    caches.match(req).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || network;
    }),
  );
});
