/* NØRTH-BLACK-OPS service worker (M17 phone app). Only this site's own files are handled: the page is fetched from the network
   first (so a new version shows at once) and kept as the offline copy; EVE, zKillboard and our servers are never cached here. */
const CACHE = 'nbo-__VERSION__';
const FILES = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('nbo-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== self.location.origin) return;
  if (/\/(report|build)\.html$/.test(u.pathname)) return; /* the report page is not cached or replaced by the map page */
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then((res) => { if (res.ok && !u.search) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./', copy)); } return res; })
      .catch(() => caches.match('./')));
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then((hit) => hit || fetch(r)));
});
