// Always shows the newest version of the site. The saved copy is only for when there is no
// connection or the site is restarting, so the name below stays the same from update to update.
const CACHE = 'haha-latest';
const STATIC = ['/', '/keep.js', '/manifest.json', '/icons/icon-192.png'];

self.addEventListener('install', e => {
  // Straight to the server. Without this, Chrome loses what a page sends while somebody leaves it.
  if (e.addRoutes) e.waitUntil(e.addRoutes({ condition: { urlPattern: '/api/*' }, source: 'network' }).catch(() => {}));
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(STATIC.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    // Until this version, visitors got the saved copy first. Swap the old page they see now, once.
    if (old.length) {
      for (const page of await self.clients.matchAll({ type: 'window' })) {
        if (new URL(page.url).pathname === '/') page.navigate(page.url).catch(() => {});
      }
    }
  })());
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || /^\/(api|share|likes|login|confirm|rate|unsubscribe|admin|audio|video)\b/.test(url.pathname)) return;

  e.respondWith((async () => {
    const saved = () => caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' });
    try {
      const res = await fetch(e.request);
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
      } else if (res.status >= 502 && res.status <= 504) {
        return await saved() || res;
      }
      return res;
    } catch (err) {
      return await saved() || new Response('Offline', { status: 503 });
    }
  })());
});
