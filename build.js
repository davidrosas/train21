// Makes two single-file versions of the page:
//   dist/index.html  for the Claude artifact
//   docs/            for GitHub Pages: works offline and can be added to a home screen
const fs = require('fs'), path = require('path'), at = f => path.join(__dirname, f);
const html = fs.readFileSync(at('index.html'), 'utf8').replace(/<script src="(\w+\.js)"><\/script>/g, (_, f) => `<script>\n${fs.readFileSync(at(f), 'utf8')}</script>`);
const put = (f, s) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), s); };
put('dist/index.html', html);
put('docs/index.html', html.replace('</title>', () => `</title>
<link rel="manifest" href="manifest.json"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="icon-192.png"><meta name="theme-color" content="#062638">
<script>window.T21_HOSTED = true; navigator.serviceWorker?.register('sw.js'); navigator.storage?.persist?.();</script>`));
put('docs/manifest.json', JSON.stringify({ name: 'Train 21', short_name: 'Train 21', start_url: './', scope: './', display: 'standalone', background_color: '#0d4a6b', theme_color: '#062638',
  icons: [192, 512].map(n => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })) }, null, 2));
put('docs/sw.js', `// Opens from the phone's own copy at once, then quietly checks for a newer one to use next time.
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
`);
put('docs/.nojekyll', '');
