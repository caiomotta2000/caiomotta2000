/* Service worker: guarda o app para funcionar offline e força a versão nova.
 * Ao lançar versão nova, mude APP_VERSION, CACHE_NAME e o ?v= dos assets. */
const APP_VERSION = '2.4.0';
const CACHE_NAME = 'mesada-amigo-v2.4.0';
const CACHE_PREFIX = 'mesada-amigo-';
// SDK do Firebase (só baixado quando a sincronização está ligada): guardado para abrir offline
const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/';
const ASSETS = [
  './', './index.html?v=2.4.0', './manifest.webmanifest?v=2.4.0', './css/app.css?v=2.4.0',
  './js/version.js?v=2.4.0', './js/i18n.js?v=2.4.0', './js/logic.js?v=2.4.0', './js/missions.js?v=2.4.0', './js/market.js?v=2.4.0', './js/tree.js?v=2.4.0', './js/lili.js?v=2.4.0',
  './js/firebase-config.js?v=2.4.0', './js/adapters/firestore-adapter.js?v=2.4.0', './js/store.js?v=2.4.0', './js/sync-core.js?v=2.4.0', './js/sync.js?v=2.4.0', './js/ui.js?v=2.4.0', './js/sounds.js?v=2.4.0', './js/feedback.js?v=2.4.0', './js/app.js?v=2.4.0',
  './icons/icon-192.png?v=2.4.0', './icons/icon-512.png?v=2.4.0', './icons/apple-touch-icon.png?v=2.4.0'
];
self.addEventListener('install', e => {
  // cache:'reload' ignora o HTTP cache ao popular; skipWaiting só depois de
  // o cache novo estar completo, para o aparelho não ficar esperando clique.
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method === 'GET' && req.url.startsWith(FIREBASE_SDK)) { // arquivos versionados: cache primeiro
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req, { cache: 'no-store' }))
      .catch(() => caches.match('./index.html', { ignoreSearch: true }))
  );
});
