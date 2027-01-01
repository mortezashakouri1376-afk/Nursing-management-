const CACHE_NAME = 'cardiac-ward-v59-12';
const CORE_ASSETS = [
  './',
  './index.html',
  './hospital-error-reporter.html',
  './shift-planner.html',
  './lib/shift-v59-studio.css',
  './lib/shift-v59-studio.js',
  './manifest.json',
  './firebase-applet-config.json',
  './lib/clinical-core.js',
  './lib/v39-upgrade.js',
  './lib/v39-styles.css',
  './lib/v40-upgrade.js',
  './lib/v40-fluent.css',
  './lib/v41-bento-redesign.js',
  './lib/v41-bento-redesign.css',
  './lib/v42-styles.css',
  './lib/v42-search-grounding.js',
  './lib/v42-ecg-engine.js',
  './lib/v42-three-heart.js',
  './lib/v42-firebase-cloud.css',
  './lib/v42-firebase-cloud.js',
  './lib/v52-pro-billing.css',
  './lib/v52-pro-billing.js',
  './lib/v44-accreditation.css',
  './lib/v44-accreditation-data.js',
  './lib/v44-accreditation.js',
  './lib/v45-styles.css',
  './lib/v45-three-core.js',
  './lib/v45-code99-pump.js',
  './lib/v45-3d-labs.js',
  './lib/v46-specialties-styles.css',
  './lib/v46-specialties-config.js',
  './lib/v46-workspaces.js',
  './lib/v47-extended-workspaces.js',
  './lib/v48-specialty-3d-styles.css',
  './lib/v48-specialty-3d-models.js',
  './lib/v48-specialty-3d-studio.js',
  './lib/v53-iv-cannulation-game.css',
  './lib/v53-iv-cannulation-game.js',
  './vendor/three/three.module.js',
  './vendor/three/three.core.js',
  './vendor/three/OrbitControls.js',
  './vendor/three/RoomEnvironment.js',
  './vendor/three/GLTFLoader.js',
  './vendor/three/BufferGeometryUtils.js',
  './vendor/three/SkeletonUtils.js',
  './models/arm_posterior_dorsal.glb',
  './models/arm_anterior_palmar.glb',
  './vendor/firebase/firebase-app.js',
  './vendor/firebase/firebase-auth.js',
  './vendor/firebase/firebase-firestore.js',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        CORE_ASSETS.map((asset) =>
          fetch(asset, { cache: 'reload' })
            .then((res) => {
              if (res && res.ok) return cache.put(asset, res);
              return null;
            })
            .catch(() => null)
        )
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function matchFromCache(req, fallbackIndex) {
  const exact = await caches.match(req);
  if (exact) return exact;
  const noSearch = await caches.match(req, { ignoreSearch: true });
  if (noSearch) return noSearch;
  if (fallbackIndex) return caches.match('./index.html');
  return undefined;
}

async function networkFirstWithTimeout(req, fallbackIndex, timeoutMs) {
  const cachedPromise = matchFromCache(req, fallbackIndex);
  const netPromise = fetch(req)
    .then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    })
    .catch(() => null);

  const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs));
  const raced = await Promise.race([netPromise, timeoutPromise]);
  if (raced) return raced;

  const cached = await cachedPromise;
  if (cached) return cached;

  const lateNet = await netPromise;
  if (lateNet) return lateNet;
  return new Response('Offline', { status: 503, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Never cache service worker script, health checks, API endpoints, webhooks, or Digital Asset Links
  if (
    url.pathname.endsWith('/sw.js') ||
    url.pathname === '/health' ||
    /\/(webhook|api|ws|\.well-known)\//.test(url.pathname)
  ) {
    return;
  }

  // Cache-first with background refresh for versioned Three.js, Firebase vendor modules, and 3D GLB assets
  if (/\/vendor\/(three|firebase)\/|\/models\/.*\.glb$/.test(url.pathname)) {
    event.respondWith(
      matchFromCache(req, false).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  // Network-first with 7s timeout race for HTML, manifest, config, and /lib/ modules so VPN/mobile fetches fresh builds before falling back to cache
  if (
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/manifest.json') ||
    url.pathname.endsWith('/firebase-applet-config.json') ||
    /\/lib\//.test(url.pathname)
  ) {
    event.respondWith(networkFirstWithTimeout(req, req.mode === 'navigate', 7000));
    return;
  }

  // Stale-while-revalidate for static assets (icons, etc.)
  event.respondWith(
    matchFromCache(req, false).then((cached) => {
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
