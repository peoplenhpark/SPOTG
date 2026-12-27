// Generated as sw.js by build.mjs. Only the public shell goes into Cache Storage.
const assets = ["./index.html","./manifest.webmanifest","./icons/car-180.png","./icons/car-192.png","./icons/car-512.png","./icons/car-maskable.png","./vendor/pdfjs/pdf.min.js","./vendor/pdfjs/pdf.worker.min.js","./vendor/pdfjs/openjpeg_nowasm_fallback.js","./vendor/pdfjs/Adobe-Korea1-UCS2.bcmap"];
const root = self.registration.scope;
const prefix = 'spotg-shell:' + root + ':';
const version = prefix + '88ec7425dfb460a7';
const paths = new Set(assets.map(path => new URL(path, root).href));
const entry = new URL('./index.html', root).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    await cache.addAll([...paths].map(url => new Request(url, { cache: 'reload', redirect: 'error' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k.startsWith(prefix) && k !== version);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = url.hash = '';
  const path = url.href === root ? entry : url.href;
  if (!paths.has(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    const hit = await cache.match(path);
    if (hit) return hit;
    const response = await fetch(path);
    if (response.ok && !response.redirected) {
      try { await cache.put(path, response.clone()); } catch {}
    }
    return response;
  })());
});
