// Service worker for the installable admin app.
// It keeps a copy of the app files so the admin opens quickly. It never stores student data or Firebase calls.
const V = 'omni-admin-v1';
const SHELL = ['/admin/', '/assets/css/site.css', '/assets/css/admin.css', '/assets/js/admin.js', '/assets/js/lib.js', '/assets/js/firebase.js', '/assets/js/defaults.js', '/assets/img/logo.png', '/assets/img/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  e.respondWith(fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(V).then((c) => c.put(r, copy)); } return res; })
    .catch(() => caches.match(r).then((m) => m || caches.match('/admin/'))));
});
