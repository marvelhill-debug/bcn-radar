// Almacén de registros con control de versiones.
//
// Cada registro guarda:
//   id, type, data            → el contenido de negocio
//   deleted                   → borrado lógico (se conserva para que el borrado viaje a otros dispositivos)
//   rev, revs[]               → versión actual y versiones anteriores (para detectar conflictos al sincronizar)
//   createdAt/By, updatedAt/By, origin ('manual' | 'excel' | 'import')
//   pending                   → hay cambios que todavía no se han exportado
//   shared                    → esta versión ya ha salido del dispositivo (exportada o importada)
//   base                      → la última versión compartida de la que parte (solo mientras hay cambios
//                               sin exportar): permite combinar cambios de dos dispositivos campo a campo
//
// Todo cambio se escribe en IndexedDB antes de darse por bueno: no existe un botón «Guardar».

import { openDB, getAll, write } from './db.js';
import { newId, newRev, sameContent, hash, stableStringify } from './ids.js';
import { TYPES, SCHEMA_VERSION } from './schema.js';

const MAX_REVS = 50;

const records = new Map();
const meta = new Map();
const listeners = new Set();
let channel = null;

export const nowISO = () => new Date().toISOString();
const clone = (v) => structuredClone(v);

// ── Arranque ────────────────────────────────────────────────────────────────

export async function initStore() {
  await openDB();
  await reload();
  await ensureDevice();
  if ('BroadcastChannel' in self) {
    // Varias pestañas o ventanas abiertas: todas ven los mismos datos.
    channel = new BroadcastChannel('bcn-radar');
    channel.onmessage = async () => {
      await reload();
      emit({ remote: true });
    };
  }
}

async function reload() {
  version++;
  const [recs, metas] = await Promise.all([getAll('records'), getAll('meta')]);
  records.clear();
  recs.forEach((r) => records.set(r.id, r));
  meta.clear();
  metas.forEach((m) => meta.set(m.key, m.value));
}

async function ensureDevice() {
  if (!getMeta('device')) {
    const android = /Android/i.test(navigator.userAgent);
    await setMeta('device', { id: newId('dev'), name: android ? 'Android' : 'Ordenador', createdAt: nowISO() });
  }
  if (!getMeta('schemaVersion')) await setMeta('schemaVersion', SCHEMA_VERSION);
}

// ── Avisos de cambio ────────────────────────────────────────────────────────

let version = 0;

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(detail = {}) {
  if (!detail.meta && !detail.ui) version++;
  listeners.forEach((fn) => fn(detail));
}

/** Cambia cada vez que cambia algún registro: sirve para cachear consultas. */
export const dataVersion = () => version;

/** Avisa de un cambio que no es de datos (por ejemplo, la ubicación) para que la pantalla se repinte. */
export function notify(detail = {}) {
  emit({ ui: true, ...detail });
}
function notifyOthers() {
  channel?.postMessage('change');
}

// ── Ajustes y estado local (no se sincronizan) ──────────────────────────────

export const getMeta = (key, fallback = null) => (meta.has(key) ? meta.get(key) : fallback);

export async function setMeta(key, value) {
  await write('meta', (s) => s.meta.put({ key, value }));
  meta.set(key, value);
  emit({ meta: key });
  notifyOthers();
}

// ── Consultas ───────────────────────────────────────────────────────────────

export const get = (id) => {
  const r = records.get(id);
  return r && !r.deleted ? r : null;
};
export const getRaw = (id) => records.get(id) || null;
export const list = (type) => [...records.values()].filter((r) => r.type === type && !r.deleted);
export const allRecords = () => [...records.values()];

// ── Escritura ───────────────────────────────────────────────────────────────

/**
 * Siguiente versión. Una versión que nunca ha salido del dispositivo se actualiza en el sitio.
 * Si ya salió, se crea otra y se recuerda la compartida como «base» para poder combinar después.
 */
function nextRev(prev) {
  if (prev.pending && !prev.shared) {
    return { rev: prev.rev, revs: prev.revs, shared: false, base: prev.base ?? null };
  }
  return {
    rev: newRev(),
    revs: [prev.rev, ...prev.revs].slice(0, MAX_REVS),
    shared: false,
    base: { rev: prev.rev, data: clone(prev.data), deleted: !!prev.deleted },
  };
}

/** Huella del contenido de un registro: sirve para comparar sin guardar el contenido. */
export const huella = (data) => hash(stableStringify(data ?? null));

/**
 * Un registro borrado no guarda lo que se borró (RGPD, art. 17): solo que existió, que se borró y su versión,
 * para que el borrado viaje al otro dispositivo. De la versión anterior queda solo su huella, que basta para
 * saber al combinar si el otro dispositivo la cambió o no. Se aplica a todo lo que se escribe.
 */
export function sinContenido(r) {
  if (!r?.deleted) return r;
  const b = r.base;
  const base = b ? { rev: b.rev, deleted: !!b.deleted, ...(b.deleted ? {} : { h: b.h ?? huella(b.data) }) } : null;
  return { ...r, data: {}, base };
}
/** ¿Guarda todavía contenido un registro borrado? (los de antes de la 1.5) */
export const conRastro = (r) => !!r?.deleted && (Object.keys(r.data || {}).length > 0 || !!r.base?.data);

async function persist(rec0) {
  const rec = sinContenido(rec0);
  await write('records', (s) => s.records.put(rec));
  records.set(rec.id, rec);
  emit({ id: rec.id, type: rec.type });
  notifyOthers();
  return rec;
}

/**
 * El registro tal como quedaría al guardar `data` (sin escribir nada), o null si no cambia nada.
 * Sirve para escribir muchos de una vez con commit() (la carga desde Excel).
 */
export function preparar(type, id, data, { origin = 'manual' } = {}) {
  if (!TYPES[type]) throw new Error(`Tipo de registro desconocido: ${type}`);
  const prev = id ? records.get(id) : null;
  if (prev && prev.type !== type) throw new Error('Ese ID pertenece a otro tipo de registro.');
  if (prev && !prev.deleted && sameContent(prev.data, data)) return null; // nada que guardar
  const device = getMeta('device').id;
  const t = nowISO();
  if (!prev) {
    return {
      id: id || newId(TYPES[type].prefix), type, data: clone(data), deleted: false,
      rev: newRev(), revs: [], createdAt: t, updatedAt: t, createdBy: device, updatedBy: device,
      origin, pending: true, shared: false, base: null,
    };
  }
  return { ...prev, data: clone(data), deleted: false, updatedAt: t, updatedBy: device, pending: true, ...nextRev(prev) };
}

/** Crea o actualiza un registro. Devuelve el registro guardado (ya en disco). */
export async function save(type, id, data, opts = {}) {
  const rec = preparar(type, id, data, opts);
  return rec ? persist(rec) : records.get(id);
}

/** Un registro que nunca ha salido del dispositivo se borra del todo; si no, queda la marca de borrado. */
const sinRastro = (prev) => !prev.shared && prev.revs.length === 0;
const marcaBorrado = (prev) => ({ ...prev, deleted: true, updatedAt: nowISO(), updatedBy: getMeta('device').id, pending: true, ...nextRev(prev) });

/** Borra un registro. Si ya salió del dispositivo se marca como borrado para que el borrado viaje. */
export async function remove(id) {
  const prev = records.get(id);
  if (!prev || prev.deleted) return;
  if (sinRastro(prev)) {
    await write('records', (s) => s.records.delete(id));
    records.delete(id);
    emit({ id, type: prev.type });
    notifyOthers();
    return;
  }
  await persist(marcaBorrado(prev));
}

/**
 * Varios cambios de una vez, todo o nada: borra los registros de `borrar` y guarda los de `guardar`
 * ([{ type, id, data }]). Devuelve lo necesario para deshacerlo con deshacer(), o null si no cambia nada.
 */
export async function cambiarVarios({ borrar = [], guardar = [] } = {}) {
  const antes = new Map();
  const put = [];
  const del = [];
  const fuera = new Set(borrar);
  for (const g of guardar) {
    if (fuera.has(g.id)) continue;
    const r = preparar(g.type, g.id, g.data);
    if (!r) continue;
    antes.set(r.id, records.get(r.id) || null);
    put.push(r);
  }
  for (const id of fuera) {
    const prev = records.get(id);
    if (!prev || prev.deleted) continue;
    antes.set(id, prev);
    if (sinRastro(prev)) del.push(id);
    else put.push(marcaBorrado(prev));
  }
  if (!antes.size) return null;
  await commit({ put, del });
  return { antes };
}

/**
 * Deshace lo hecho con cambiarVarios(). Si aún no ha salido del dispositivo, deja cada registro tal cual
 * estaba; si ya se exportó (o importó) entre medias, lo devuelve como una versión nueva, para que viaje.
 */
export async function deshacer({ antes }) {
  const put = [];
  const del = [];
  const t = nowISO();
  for (const [id, prev] of antes) {
    const cur = records.get(id);
    if (!prev) {
      if (cur && !cur.deleted) {
        if (sinRastro(cur)) del.push(id);
        else put.push(marcaBorrado(cur));
      }
    } else if (!cur || cur.pending) {
      put.push(prev);
    } else {
      put.push({ ...cur, data: clone(prev.data), deleted: !!prev.deleted, updatedAt: t, updatedBy: getMeta('device').id, pending: true, ...nextRev(cur) });
    }
  }
  await commit({ put, del });
}

// ── Escritura en bloque (sincronización y copias) ───────────────────────────

/**
 * Escribe de una sola vez (todo o nada): registros (`put`, y `del` para quitarlos del todo), metadatos y,
 * si se indica, una copia de seguridad.
 * `reemplazar`: borra antes todos los registros (restaurar una copia).
 */
export async function commit({ put: put0 = [], del = [], meta: metaPut = {}, metaDel = [], backup = null, reemplazar = false } = {}) {
  const put = put0.map(sinContenido);
  const names = ['records', 'meta', ...(backup ? ['backups'] : [])];
  await write(names, (s) => {
    if (backup) s.backups.put(backup);
    if (reemplazar) s.records.clear();
    del.forEach((id) => s.records.delete(id));
    put.forEach((r) => s.records.put(r));
    Object.entries(metaPut).forEach(([key, value]) => s.meta.put({ key, value }));
    metaDel.forEach((key) => s.meta.delete(key));
  });
  if (reemplazar) records.clear();
  del.forEach((id) => records.delete(id));
  put.forEach((r) => records.set(r.id, r));
  Object.entries(metaPut).forEach(([k, v]) => meta.set(k, v));
  metaDel.forEach((k) => meta.delete(k));
  emit({ remote: true });
  notifyOthers();
}

export async function deleteMeta(key) {
  await write('meta', (s) => s.meta.delete(key));
  meta.delete(key);
  emit({ meta: key });
  notifyOthers();
}

// ── Estado de sincronización ────────────────────────────────────────────────

/** 'ok' 🟢 · 'pending' 🟠 · 'conflict' 🔴 */
export function syncStatus() {
  let pending = 0;
  records.forEach((r) => { if (r.pending) pending++; });
  const conflicts = getMeta('pendingImport')?.conflicts || 0;
  return {
    state: conflicts > 0 ? 'conflict' : pending > 0 ? 'pending' : 'ok',
    pending,
    conflicts,
    lastExportAt: getMeta('lastExportAt'),
    lastImportAt: getMeta('lastImportAt'),
    lastImportFrom: getMeta('lastImportFrom'),
    lastExcelAt: getMeta('lastExcelAt'),
  };
}

// ── Almacenamiento del navegador ────────────────────────────────────────────

export async function storageInfo() {
  const s = navigator.storage;
  if (!s) return { supported: false };
  const [persisted, est] = await Promise.all([
    s.persisted ? s.persisted() : Promise.resolve(false),
    s.estimate ? s.estimate() : Promise.resolve({}),
  ]);
  return { supported: true, persisted, usage: est.usage ?? null, quota: est.quota ?? null };
}

/** Pide al navegador que no borre los datos por falta de espacio. */
export async function requestPersistence() {
  try {
    return (await navigator.storage?.persist?.()) || false;
  } catch {
    return false;
  }
}
