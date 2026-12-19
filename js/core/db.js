// Acceso a IndexedDB. Capa fina y sin dependencias.
// Almacenes:
//   records  → todos los registros de negocio (hoteles, personas, interacciones…), con versión
//   meta     → ajustes y estado local de este dispositivo (autor, nombre del dispositivo, fechas de sincronización…)
//   backups  → copias de seguridad (antes de cada importación que cambia datos, y manuales)

const DB_NAME = 'bcn-radar';
const DB_VERSION = 1;

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('records')) {
        const s = db.createObjectStore('records', { keyPath: 'id' });
        s.createIndex('type', 'type');
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('backups')) {
        const b = db.createObjectStore('backups', { keyPath: 'id' });
        b.createIndex('createdAt', 'createdAt');
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Si otra pestaña actualiza la estructura, cerramos para no bloquearla.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('La base de datos está bloqueada por otra pestaña de BCN Radar.'));
  });
  return dbPromise;
}

const done = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Transacción cancelada'));
    tx.onerror = () => reject(tx.error);
  });

const request = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export async function getAll(storeName) {
  const db = await openDB();
  return request(db.transaction(storeName).objectStore(storeName).getAll());
}

/**
 * Escritura atómica: o se guarda todo o no se guarda nada.
 * `fn` recibe un objeto { nombreAlmacén: IDBObjectStore }.
 * Durabilidad estricta: la promesa solo se resuelve cuando los datos están en disco.
 */
export async function write(storeNames, fn) {
  const db = await openDB();
  const names = Array.isArray(storeNames) ? storeNames : [storeNames];
  let tx;
  try {
    tx = db.transaction(names, 'readwrite', { durability: 'strict' });
  } catch {
    tx = db.transaction(names, 'readwrite');
  }
  const stores = Object.fromEntries(names.map((n) => [n, tx.objectStore(n)]));
  fn(stores);
  await done(tx);
}
