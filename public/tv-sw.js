// Guarda só a página da televisão, para arrancar mesmo sem internet. Os vídeos são guardados pela própria página.
var CACHE = 'uf-tv-shell-1';
var SHELL = '/tv.html';
var LOGO = '/brand/uf-mark-512-v6.png';
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll([SHELL, LOGO]); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(function (res) {
      if (!res.ok) throw new Error('http');
      var copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(SHELL, copy); }));
      return res;
    }).catch(function () { return caches.match(SHELL); }));
  } else if (url.pathname === LOGO) {
    e.respondWith(caches.match(LOGO).then(function (hit) { return hit || fetch(e.request); }));
  }
});
