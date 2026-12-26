'use strict';
/* ExpiryGuard service worker — stale-while-revalidate app shell.
   Cached shell is served instantly (offline works), and a fresh copy is
   fetched in the background so deploys actually reach installed users
   instead of the first cached version living forever. */
const CACHE = 'expiryguard-v4';
const CACHE_PREFIX = 'expiryguard-';
const SHELL = [
  '.',
  'index.html',
  'styles.css',
  'app.js',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      // Cache Storage is per-origin, not per-path: on a shared origin such as
      // username.github.io, other apps live under other subpaths. Only ever
      // delete this app's own old caches.
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; // never intercept third-party requests
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(event.request, { ignoreSearch: true });
    const network = fetch(event.request).then(async response => {
      if (response.status === 200) {
        await cache.put(event.request, response.clone()).catch(() => {});
      }
      return response;
    });
    if (cached) {
      event.waitUntil(network.catch(() => {})); // refresh in the background
      return cached;
    }
    try {
      return await network;
    } catch (e) {
      if (event.request.mode === 'navigate') {
        const shell = await cache.match('index.html');
        if (shell) return shell;
      }
      return new Response('Offline and not cached.', { status: 504, statusText: 'Offline' });
    }
  })());
});
