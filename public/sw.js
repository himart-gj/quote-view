const CACHE_NAME = 'quote-view-shell-v77';
const DATA_CACHE_NAME = 'quote-view-data-v77';
const APP_SHELL = ['./', './index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        APP_SHELL.map((u) =>
          fetch(u, { cache: 'no-store' })
            .then((res) => (res && res.ok ? cache.put(u, res) : null))
            .catch(() => {})
        )
      )
    )
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        const priorShells = keys
          .filter((k) => k.startsWith('quote-view-shell-v') && k !== CACHE_NAME)
          .sort((a, b) => {
            const na = Number(a.replace('quote-view-shell-v', '')) || 0;
            const nb = Number(b.replace('quote-view-shell-v', '')) || 0;
            return nb - na;
          });
        const keepPrevShell = priorShells[0] || null;
        return Promise.all(
          keys
            .filter(
              (k) =>
                k !== CACHE_NAME &&
                k !== DATA_CACHE_NAME &&
                k !== keepPrevShell
            )
            .map((k) => caches.delete(k))
        );
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/q/')) return;

  const isHtmlNav =
    request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('.html');

  if (isHtmlNav) {
    event.respondWith(
      fetch(request.url, { cache: 'no-store' })
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((res) => res || caches.match('./index.html'))
        )
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
