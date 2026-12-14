const CACHE_NAME = 'infositemrsm-shell-v2';
const APP_SHELL = [
  '/',
  '/offline.html',
  '/gateway.css',
  '/gateway.js',
  '/api-config.js',
  '/manifest.webmanifest',
  '/icons/signage.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith('infositemrsm-shell-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  event.respondWith((async () => {
    try {
      return await fetch(request);
    } catch {
      if (request.mode === 'navigate') {
        return (await caches.match('/offline.html')) || Response.error();
      }
      if (APP_SHELL.includes(url.pathname)) {
        return (await caches.match(url.pathname)) || Response.error();
      }
      return Response.error();
    }
  })());
});
