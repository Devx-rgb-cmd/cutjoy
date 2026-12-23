// Keeps a copy of the page so it works with no internet. New versions are picked up whenever there is a connection.
const KEEP = 'cutjoy';
const PAGE = ['./', 'style.css', 'app.js', 'plan.js', 'film.js', 'tune.js', 'listen.js', 'editor.html', 'editor.css', 'editor.js', 'edit.js', 'stage.js', 'store.js', 'icon.svg', 'docs/example-short.jpg', 'vendor/gabarito.woff2', 'vendor/mediabunny.js'];
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(KEEP).then(c => c.addAll(PAGE))); });
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || e.request.headers.has('range')) return;
  e.respondWith((async () => {
    const c = await caches.open(KEEP), old = await c.match(e.request);
    if (old && u.pathname.includes('/vendor/')) return old; // the big files don't change
    try { const r = await fetch(e.request); if (r.status === 200) e.waitUntil(c.put(e.request, r.clone()).catch(() => {})); return r; } catch (x) { if (old) return old; throw x; }
  })());
});
