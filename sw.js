// Use a new cache version whenever the app shell changes.
const prefix = 'habit-tracker-shell:';
const cacheName = prefix + '10';
const assets = [
  './', './index.html', './styles.css', './app.js', './model.js',
  './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(assets.map(path => new Request(path, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  const asset = event.request.mode === 'navigate' ? './' :
    assets.find(path => new URL(path, self.registration.scope).href === url.href);
  if (asset) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match(asset)) || fetch(event.request)));
  }
});
