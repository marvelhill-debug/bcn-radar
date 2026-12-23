// Service worker de BCN Radar: guarda la app en el dispositivo para que funcione sin conexión.
// Al publicar una versión nueva, sube VERSION (y APP_VERSION en js/core/version.js):
// la app avisará con «Hay una versión nueva» y se actualizará cuando el usuario lo pida.

const VERSION = '1.1.0';
const CACHE = `bcn-radar-${VERSION}`;

const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/contexto.js',
  'js/deslizar.js',
  'js/ui.js',
  'js/theme.js',
  'js/sync-label.js',
  'js/core/autosave.js',
  'js/core/carga.js',
  'js/core/reportes.js',
  'js/core/anio.js',
  'js/core/historia.js',
  'js/core/borrado.js',
  'js/core/calendario.js',
  'js/core/consultas.js',
  'js/core/db.js',
  'js/core/ids.js',
  'js/core/imagenes.js',
  'js/core/indicadores.js',
  'js/core/schema.js',
  'js/core/store.js',
  'js/core/sync.js',
  'js/core/ubicacion.js',
  'js/core/version.js',
  'js/core/xlsx.js',
  'js/views/ajustes.js',
  'js/views/carga.js',
  'js/views/zona.js',
  'js/views/visita.js',
  'js/views/borrar.js',
  'js/views/reportes.js',
  'js/views/reportes-graficos.js',
  'js/views/estreno.js',
  'js/views/comun.js',
  'js/views/grafico.js',
  'js/views/hoteles.js',
  'js/views/identidad.js',
  'js/views/indicadores.js',
  'js/views/interacciones.js',
  'js/views/marcas.js',
  'js/views/personas.js',
  'js/views/sincronizar.js',
  'fonts/jost.woff2',
  'fonts/dm-sans.woff2',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/atajo-interaccion.png',
  'icons/atajo-visita.png',
  'icons/atajo-reportes.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('bcn-radar-') && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

// Primero la copia local; la red solo para lo que no esté guardado.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(caches.match('index.html').then((r) => r || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});
