const CACHE_NAME = 'lastwar-todo-shell-v1';
const APP_SHELL_ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Strictly bypass non-GET requests (e.g., GitHub Gist POST/PATCH)
  if (request.method !== 'GET') {
    return;
  }

  // Strictly bypass cross-origin requests (api.github.com, cpt-hedge.com, etc.)
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first with cache fallback for same-origin navigation & static assets
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const cloned = response.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, cloned))
            .catch(() => {});
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) {
          return cached;
        }
        if (request.mode === 'navigate') {
          const fallback =
            (await caches.match('./index.html')) || (await caches.match('./'));
          if (fallback) {
            return fallback;
          }
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      }),
  );
});
