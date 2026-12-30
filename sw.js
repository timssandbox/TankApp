// Bei jeder Änderung an der App VERSION erhöhen, bei neuen Modellen auch MODELLE.
const VERSION = 'app-4', MODELLE = 'modelle-1';
const HUELLE = ['./', 'app.css', 'manifest.webmanifest', 'icons/auto-180.png', 'icons/auto-192.png', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/ort.wasm.min.mjs', 'vendor/ort-wasm-simd-threaded.mjs',
  ...['app', 'belegleser', 'diagramm', 'hilfen', 'kilometerstand', 'ocr', 'ocr-worker', 'speicher', 'verbrauch', 'wischen'].map(n => `js/${n}.js`)];

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(HUELLE.map(u => new Request(u, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n !== VERSION && n !== MODELLE) await caches.delete(n);
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'aktivieren') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const gross = u.pathname.includes('/modelle/') || u.pathname.endsWith('.wasm');
  e.respondWith((async () => {
    const c = await caches.open(gross ? MODELLE : VERSION);
    const treffer = await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    if (treffer) return treffer;
    const a = await fetch(e.request);
    if (gross && a.status === 200) await c.put(e.request, a.clone());
    return a;
  })());
});
