const CACHE_NAME = 'cardiac-ward-v42-1';
const CORE_ASSETS = [
  './',
  './index.html',
  './hospital-error-reporter.html',
  './manifest.json',
  './lib/clinical-core.js',
  './lib/v39-upgrade.js',
  './lib/v39-styles.css',
  './lib/v40-upgrade.js',
  './lib/v40-fluent.css',
  './lib/v41-bento-redesign.js',
  './lib/v41-bento-redesign.css',
  './lib/v42-styles.css',
  './lib/v42-search-grounding.js',
  './lib/v42-three-heart.js',
  './vendor/three/three.module.js',
  './vendor/three/three.core.js',
  './vendor/three/OrbitControls.js',
  './vendor/three/RoomEnvironment.js',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Never cache health checks, API endpoints, webhooks, or Digital Asset Links
  if (
    url.pathname === '/health' ||
    url.pathname.startsWith('/webhook/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws/') ||
    url.pathname.startsWith('/.well-known/')
  ) {
    return;
  }

  // Network-first for HTML pages, navigation, manifest, and /lib/ modules so TWA updates arrive immediately
  if (
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/manifest.json') ||
    url.pathname.startsWith('/lib/')
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  // Stale-while-revalidate for static assets (icons, etc.)
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
