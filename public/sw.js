// Service worker: lets Yojana Saathi open fast, install on the phone, and match schemes offline.
// Bump VERSION whenever the app files change so phones pick up the new version.
const VERSION = 'v21';
const SHELL = `ys-shell-${VERSION}`;
const DATA = 'ys-data';
const SHELL_FILES = ['/', '/index.html', '/style.css', '/i18n.js', '/parse.js', '/match.js', '/app.js', '/yojana.html', '/profile.html', '/saathi.js', '/saathi.css', '/profile.js', '/claim.html', '/claim.js', '/ghar.html', '/ghar.js', '/wallet.js', '/benefits.css', '/operator.html', '/operator.js', '/consent.html', '/consent.js', '/share.html', '/share.js', '/doc-share-core.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('ys-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return; // matching calls (POST) go straight to the network
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // Scheme list: try the network first so data stays fresh, fall back to the saved copy offline.
  if (url.pathname === '/api/schemes') {
    e.respondWith(
      fetch(req).then((res) => { const copy = res.clone(); caches.open(DATA).then((c) => c.put(req, copy)); return res; })
        .catch(() => caches.match(req))
    );
    return;
  }
  if (url.pathname.startsWith('/api/') || url.pathname === '/health') return;

  // App files: network first (so updates arrive), saved copy when offline.
  e.respondWith(
    fetch(req).then((res) => { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('/index.html')))
  );
});
