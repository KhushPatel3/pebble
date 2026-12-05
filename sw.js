// network first, so updates show immediately; the cache is only the offline fallback
const CACHE = 'wall-v5', FILES = ['./', 'index.html', 'style.css', 'config.js', 'logic.js', 'scheduler.js', 'app.js', 'planner.js', 'manifest.json', 'icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))));
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || !(u.origin === location.origin || /jsdelivr|fonts\.g/.test(u.host))) return; e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }))); });
