const CACHE_NAME = 'workshift-pwa-v7';
const ASSETS = [
  './',
  './index.html',
  './manifest.json?v=20261213v7',
  './css/styles.css?v=20261213v7',
  './js/shift-engine.js?v=20261213v7',
  './js/widget-template.js?v=20261213v7',
  './js/app.js?v=20261213v7',
  './assets/apple-touch-icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// 改採「網路優先 (Network-First) + 離線快取備援」，確保每次更新程式碼後重新整理即刻生效，不再殘留舊版檔案！
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request)
      .then((networkResp) => {
        if (networkResp && networkResp.status === 200) {
          const clone = networkResp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        }
        return networkResp;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
