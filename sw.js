/* Service worker básico: cachea los archivos estáticos de la app.
 * Al desplegar cambios, sube CACHE (p. ej. 'gastos-familia-v2') para forzar la actualización. */
var CACHE = 'gastos-familia-v321';
var CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
var ASSETS = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './lib.js',
  './app.js',
  './personal.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/logo.webp',
  './icons/title-light.webp',
  './icons/title-dark.webp',
  './icons/apple-touch-icon.png',
  './icons/icon-maskable-512.png',
  './icons/favicon-64.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(ASSETS.map(function (url) {
        return cache.add(url).catch(function () {});
      })).then(function () {
        // El script de Supabase es de otro origen: se guarda como respuesta opaca.
        return fetch(new Request(CDN, { mode: 'no-cors' })).then(function (res) {
          return cache.put(CDN, res);
        }).catch(function () {});
      });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
        return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var sameOrigin = url.origin === self.location.origin;
  // Las llamadas a Supabase (API y auth) no se cachean.
  if (!sameOrigin && req.url !== CDN) return;

  // Red primero: así llega siempre la última versión. Sin red, se usa la copia guardada.
  event.respondWith(
    caches.open(CACHE).then(function (cache) {
      // Los archivos de la app se piden siempre comprobando con el servidor (sin la copia del navegador),
      // para no cargar una versión antigua al abrir la app o al volver con el botón Atrás.
      var netReq = sameOrigin ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req);
      return netReq.then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) {
          cache.put(req.url, res.clone());
        }
        return res;
      }).catch(function () {
        return cache.match(req.url);
      });
    })
  );
});
