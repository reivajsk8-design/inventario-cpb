// sw.js — Service Worker para Inventario CPB
// CACHE_NAME se incrementa automáticamente via git pre-commit hook
const CACHE_NAME = 'cpb-v137';

const PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
  './icons/cpb-logo.png',
  './icons/icon-192.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/icon-512.png',
  './icons/icon-180.png',
  './icons/favicon-32.png',
  './css/base.css',
  './css/components.css',
  './js/app.js',
  './js/db.js',
  './js/ui.js',
  './js/filters.js',
  './js/scanner.js',
  './js/eans.js',
  './js/lista.js',
  './js/conteos.js',
  './js/camera-scanner.js',
  './js/stock.js',
  './js/pedidos.js',
  './js/pedidos-core.js',
  './js/pedidos-export.js',
  './js/proveedores-tf.js',
  './js/equivs.js',
  './js/tabaco-core.js',
  './js/tabaco-store.js',
  './js/tabaco.js',
  './js/tabaco-inventario.js',
  './js/tabaco-pedido.js',
  './js/tabaco-historico.js',
  './js/resumen.js',
  './js/export-core.js',
  './js/export-datos.js',
  './js/albaranes.js',
  './js/recepcion-core.js',
  './js/recepcion-pedido-core.js',
  './js/recepcion.js',
  './js/recorte.js',
  './js/recorte-core.js',
  './js/tienda-core.js',
  './js/tienda.js',
  './js/terminales.js',
  'https://cdn.jsdelivr.net/npm/pako@2.1.0/dist/pako.min.js',
];

// Instalación: pre-cachea todos los archivos estáticos
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(PRECACHE)));
  self.skipWaiting();
});

// Activación: elimina cachés antiguas
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // Network-first para la BD y EANs extra (se actualizan con frecuencia)
  if (url.pathname.endsWith('db.json.gz') || url.pathname.endsWith('db-version.json') || url.pathname.endsWith('eans-extra.json') || url.pathname.endsWith('equivs.json')) {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          caches.open(CACHE_NAME).then(c => c.put(e.request, res.clone()));
          return res;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // Cache-first para el resto (app funciona sin internet)
  e.respondWith(
    caches.match(e.request).then(hit => {
      if (hit) return hit;
      return fetch(e.request).then(res => {
        if (res.ok && e.request.method === 'GET') {
          caches.open(CACHE_NAME).then(c => c.put(e.request, res.clone()));
        }
        return res;
      });
    })
  );
});
