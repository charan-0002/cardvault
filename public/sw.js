/* CardVault Service Worker
 * Caches the app shell for instant loading and caches Tesseract.js OCR engine
 * and language model files after their first download so scanning works offline.
 *
 * NOTE: Business card images are NEVER uploaded or sent to external servers.
 */

const SHELL_CACHE = 'cardvault-shell-v2';
const OCR_CACHE = 'cardvault-ocr-v1';

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/logo.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
];

const OCR_HOSTS = new Set([
  'cdn.jsdelivr.net',
  'tessdata.projectnaptha.com',
  'paddle-model-ecology.bj.bcebos.com',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const allowed = new Set([SHELL_CACHE, OCR_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !allowed.has(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cache-first for Tesseract.js engine & traineddata models (offline OCR!)
  if (OCR_HOSTS.has(url.hostname) || url.pathname.startsWith('/ocr/')) {
    event.respondWith(
      caches.open(OCR_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && (response.ok || response.type === 'opaque')) {
          cache.put(request, response.clone());
        }
        return response;
      }),
    );
    return;
  }

  // Only handle same-origin requests for app shell assets
  if (url.origin !== self.location.origin) return;

  // Navigation requests: always fetch fresh index.html (no-store) so chunk hashes
  // stay in sync after a new Vercel deploy; fall back to cache only when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request.url, { cache: 'no-store' }))
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  // Content-hashed build assets (/assets/*): network-first on miss, cache only valid non-HTML responses
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        const contentType = response.headers.get('content-type') || '';
        if (response.ok && !contentType.includes('text/html')) {
          cache.put(request, response.clone());
        }
        return response;
      }),
    );
    return;
  }

  // Static app assets: stale-while-revalidate
  event.respondWith(
    caches.open(SHELL_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    }),
  );
});
