// Opens from the phone's own copy at once, then quietly checks for a newer one to use next time.
const C = 'train21', FILES = ['./', 'manifest.json', 'icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  const fresh = fetch(e.request.url, { cache: 'no-cache' }).then(async r => { if (r.ok) await (await caches.open(C)).put(key, r.clone()); return r; });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(caches.open(C).then(c => c.match(key)).then(hit => hit || fresh));
});
