// Service worker de BCN Radar: guarda la app en el dispositivo para que funcione sin conexión.
// Al publicar una versión nueva, sube VERSION (y APP_VERSION en js/core/version.js):
// la app avisará con «Hay una versión nueva» y se actualizará cuando el usuario lo pida.

const VERSION = '1.6.0';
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
  'js/core/privacidad.js',
  'js/core/cifrado.js',
  'js/core/office-cifrado.js',
  'js/core/bloqueo.js',
  'js/core/biometria.js',
  'js/views/ajustes.js',
  'js/views/carga.js',
  'js/views/zona.js',
  'js/views/visita.js',
  'js/views/borrar.js',
  'js/views/reportes.js',
  'js/views/reportes-graficos.js',
  'js/views/estreno.js',
  'js/views/avisos.js',
  'js/views/comun.js',
  'js/views/grafico.js',
  'js/views/hoteles.js',
  'js/views/identidad.js',
  'js/views/indicadores.js',
  'js/views/interacciones.js',
  'js/views/marcas.js',
  'js/views/personas.js',
  'js/views/sincronizar.js',
  'js/views/contrasena.js',
  'js/views/acceso.js',
  'js/views/privacidad.js',
  'js/views/bloqueo.js',
  'js/views/delicado.js',
  'js/views/nacimiento.js',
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

// ── Avisos de cumpleaños, aniversarios y días 30/60/90 ────────────────────
// Chrome o Edge despiertan la app instalada más o menos una vez al día (sincronización periódica, etiqueta
// «bcn-hoy»). La app deja preparado en su base de datos qué hay cada día (meta «avisosDias», sin nombres); aquí
// solo se mira si hoy hay algo y no se ha avisado ya.
const hoyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** La base de datos de la app, sin crearla nunca desde aquí (si no existe, null). */
function abrirBase() {
  return new Promise((resolve) => {
    const req = indexedDB.open('bcn-radar');
    req.onupgradeneeded = () => req.transaction.abort(); // no existía: que la cree la app
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

const leerMeta = (db, key) =>
  new Promise((resolve) => {
    const r = db.transaction('meta').objectStore('meta').get(key);
    r.onsuccess = () => resolve(r.result?.value ?? null);
    r.onerror = () => resolve(null);
  });

const ponerMeta = (db, key, value) =>
  new Promise((resolve) => {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put({ key, value });
    tx.oncomplete = tx.onerror = () => resolve();
  });

async function avisarHoy() {
  const db = await abrirBase();
  if (!db || !db.objectStoreNames.contains('meta')) return;
  try {
    const hoy = hoyLocal();
    const [on, dias, ultimo] = await Promise.all([leerMeta(db, 'avisos'), leerMeta(db, 'avisosDias'), leerMeta(db, 'avisosUltimo')]);
    const texto = dias?.[hoy];
    if (!on || !texto || ultimo === hoy) return;
    await self.registration.showNotification('BCN Radar', { body: texto, tag: 'bcn-hoy', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: './#personas' } });
    await ponerMeta(db, 'avisosUltimo', hoy);
  } finally {
    db.close();
  }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'bcn-hoy') event.waitUntil(avisarHoy());
});

// Tocar la notificación abre Personas (o la trae al frente si ya está abierta).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || './#personas', self.registration.scope).href;
  event.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const v = ventanas[0];
      if (v) {
        await v.focus();
        return v.navigate ? v.navigate(url).catch(() => {}) : null;
      }
      return self.clients.openWindow(url);
    })(),
  );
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
