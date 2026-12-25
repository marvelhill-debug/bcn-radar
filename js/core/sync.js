// Sincronización manual entre dispositivos con archivos JSON, y copias de seguridad.
//
// Exportar: un archivo con TODOS los registros (también las marcas de borrado), con su versión,
// su historial de versiones y una huella para detectar archivos dañados.
//
// Importar, registro a registro, sin aplicar nada hasta que confirmas:
//   · no existe aquí                          → nuevo
//   · misma versión                           → igual
//   · la del archivo desciende de la de aquí  → se actualiza (o se borra, si viene borrado)
//   · la de aquí desciende de la del archivo  → se conserva la de aquí, que es más reciente
//   · las dos cambiaron por separado          → se combinan campo a campo partiendo de la última
//     versión común; si los dos cambiaron el mismo campo de forma distinta, es un conflicto 🔴
//     y eliges tú. Un borrado frente a una modificación también es un conflicto.
//     Excepción: los datos de indicadores no dan conflicto (gana el cierre o el corte más reciente).
// Nada que no venga en el archivo se toca. Antes de aplicar cambios sobre datos existentes
// se guarda una copia de seguridad, y todo se escribe de una vez (o nada).

import { allRecords, getRaw, getMeta, commit, nowISO, huella, sinContenido } from './store.js';
import { getAll, write } from './db.js';
import { TYPES, SCHEMA_VERSION } from './schema.js';
import { hash, stableStringify, sameContent, newId, newRev, slug } from './ids.js';
import { flushAll } from './autosave.js';
import { APP_VERSION } from './version.js';

export const FORMATO = 1;
const MAX_REVS = 50;
const MAX_COPIAS = 10;
const MAX_BYTES = 60 * 1024 * 1024;

const str = stableStringify;
const union = (...listas) => [...new Set(listas.flat())];
const pad = (n) => String(n).padStart(2, '0');

// ── Exportar ────────────────────────────────────────────────────────────────

/** Registro tal como viaja en el archivo: sin el estado local (pendiente/compartido). */
function paraArchivo(r) {
  const { pending, shared, base, ...rest } = r;
  // La base solo viaja si hay cambios sin exportar desde ella: sirve para combinar en el otro dispositivo.
  return base && pending ? { ...rest, base } : rest;
}

function archivo(records, { kind, exportedAt }) {
  const device = getMeta('device') || {};
  const recs = records.map(sinContenido).map(paraArchivo).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return {
    app: 'bcn-radar',
    format: FORMATO,
    schema: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    kind,
    exportedAt,
    device: { id: device.id || '', name: device.name || '' },
    author: getMeta('author') || '',
    count: recs.length,
    checksum: hash(str(recs)),
    records: recs,
  };
}

/** Archivo con todos los datos de este dispositivo. */
export async function crearExportacion() {
  await flushAll();
  return archivo(allRecords(), { kind: 'export', exportedAt: nowISO() });
}

/** «bcn-radar_pc-oficina_2026-12-19_2215.bcnr» (cifrado; ver cifrado.js) */
export function nombreArchivo(f, { copia = false } = {}) {
  const d = new Date(f.exportedAt);
  const cuando = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `bcn-radar_${copia ? 'copia_' : ''}${slug(f.device?.name) || 'dispositivo'}_${cuando}.bcnr`;
}

export const textoArchivo = (f) => JSON.stringify(f);

/**
 * Tras exportar: lo exportado deja de estar pendiente. Si algo cambió mientras tanto conservando
 * su versión, recibe una versión nueva para que nunca haya dos contenidos con la misma versión.
 */
export async function marcarExportado(f, nombre) {
  const put = [];
  for (const e of f.records) {
    const L = getRaw(e.id);
    if (!L || L.rev !== e.rev) continue;
    if (L.updatedAt === e.updatedAt) {
      if (L.pending || !L.shared || L.base) put.push({ ...L, pending: false, shared: true, base: null });
    } else {
      put.push({
        ...L,
        rev: newRev(),
        revs: [L.rev, ...L.revs].slice(0, MAX_REVS),
        pending: true,
        shared: false,
        base: { rev: e.rev, data: e.data, deleted: !!e.deleted },
      });
    }
  }
  await commit({ put, meta: { lastExportAt: f.exportedAt, lastExportFile: nombre } });
}

// ── Leer un archivo ─────────────────────────────────────────────────────────

/** Valida un archivo. Devuelve { info, records } o lanza un error con un mensaje para el usuario. */
export function leerArchivo(texto) {
  if (typeof texto !== 'string' || !texto.trim()) throw new Error('El archivo está vacío.');
  if (texto.length > MAX_BYTES) throw new Error('El archivo es demasiado grande para ser de BCN Radar.');
  let f;
  try {
    f = JSON.parse(texto);
  } catch {
    throw new Error('Este archivo no es una exportación de BCN Radar: no se puede leer.');
  }
  if (!f || f.app !== 'bcn-radar' || !Array.isArray(f.records)) {
    throw new Error('Este archivo no es una exportación de BCN Radar.');
  }
  if (!(f.format >= 1) || f.format > FORMATO || f.schema > SCHEMA_VERSION) {
    throw new Error('Este archivo viene de una versión más nueva de BCN Radar. Actualiza la app y vuelve a importarlo.');
  }
  if (f.count !== f.records.length || f.checksum !== hash(str(f.records))) {
    throw new Error('El archivo está incompleto o dañado (no cuadra su huella). Vuelve a exportarlo en el otro dispositivo.');
  }
  const ids = new Set();
  // Un tipo de registro que esta versión no conoce: el archivo viene de una versión más nueva de la app.
  if (f.records.some((r) => r && typeof r.type === 'string' && !TYPES[r.type])) {
    throw new Error('Este archivo viene de una versión más nueva de BCN Radar. Actualiza la app y vuelve a importarlo.');
  }
  for (const r of f.records) {
    const ok =
      r && typeof r.id === 'string' && r.id && !ids.has(r.id) && TYPES[r.type] &&
      typeof r.rev === 'string' && Array.isArray(r.revs) &&
      r.data && typeof r.data === 'object' && !Array.isArray(r.data);
    if (!ok) throw new Error('El archivo tiene registros que no se entienden. No se ha importado nada.');
    ids.add(r.id);
  }
  return {
    info: {
      kind: f.kind || 'export',
      exportedAt: f.exportedAt || '',
      device: { id: f.device?.id || '', name: f.device?.name || 'otro dispositivo' },
      author: f.author || '',
      count: f.count,
      appVersion: f.appVersion || '',
    },
    records: f.records,
  };
}

// ── Combinar ────────────────────────────────────────────────────────────────

/** Campos que se eligen juntos en un conflicto. */
const GRUPO = { responsableId: 'responsable', encuadre: 'foto' };
export const MIEMBROS = { responsable: ['responsable', 'responsableId'], foto: ['foto', 'encuadre'] };

/** Última versión común conocida de dos versiones paralelas (o null). */
function baseComun(L, R) {
  if (L.base && (L.base.rev === R.rev || R.revs.includes(L.base.rev))) return L.base;
  if (R.base && (R.base.rev === L.rev || L.revs.includes(R.base.rev))) return R.base;
  return null;
}

const esListaIds = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Listas de IDs (personas de una interacción): suma lo añadido en cada lado y quita lo quitado en cualquiera. */
function combinarListas(b = [], l, r) {
  const B = new Set(b);
  const Ls = new Set(l);
  const Rs = new Set(r);
  const out = [...l, ...r.filter((x) => !B.has(x) && !Ls.has(x))];
  return out.filter((x) => !(B.has(x) && (!Ls.has(x) || !Rs.has(x))));
}

/**
 * Combinación a tres bandas. Devuelve { data, deleted, campos[], borrado }:
 * `campos` son los que chocan; `borrado` indica un choque entre borrar y modificar.
 */
function fusionar(L, R, base) {
  const lDel = !!L.deleted;
  const rDel = !!R.deleted;
  if (lDel && rDel) return { data: L.data, deleted: true, campos: [], borrado: false };
  if (lDel !== rDel) {
    const vivo = lDel ? R : L;
    // Si el lado que no borró no cambió nada desde la versión común, gana el borrado. (De la versión común
    // de un borrado solo se guarda la huella: ver sinContenido en store.js.)
    const sinCambios = base && !base.deleted && (base.data ? str(vivo.data) === str(base.data) : base.h === huella(vivo.data));
    if (sinCambios) return { data: vivo.data, deleted: true, campos: [], borrado: false };
    return { data: null, deleted: null, campos: [], borrado: true };
  }
  const b = base && !base.deleted ? base.data || null : null;
  const data = {};
  const campos = [];
  for (const k of union(Object.keys(L.data), Object.keys(R.data), b ? Object.keys(b) : [])) {
    const l = L.data[k];
    const r = R.data[k];
    let v = l;
    if (str(l) !== str(r)) {
      if (b && str(l) === str(b[k])) v = r; // solo cambió en el archivo
      else if (b && str(r) === str(b[k])) v = l; // solo cambió aquí
      else if (b && esListaIds(l) && esListaIds(r) && (b[k] === undefined || esListaIds(b[k]))) v = combinarListas(b[k], l, r);
      else campos.push(k);
    }
    if (v !== undefined) data[k] = v;
  }
  return { data, deleted: false, campos, borrado: false };
}

/**
 * Dos versiones del mismo dato (hotel · indicador · mes) cargadas por separado: gana el cierre sobre el
 * provisional; entre dos iguales, el de fecha de corte más reciente (y, si empatan, el último cargado).
 */
export function ganaIndicador(L, R) {
  const rango = (x) => `${x.data.cierre ? 1 : 0}|${x.data.fechaCorte || ''}|${x.updatedAt || ''}`;
  const [gana, pierde] = rango(R) > rango(L) ? [R, L] : [L, R];
  const foto = (d) => ({ valor: d.valor, fechaCorte: d.fechaCorte || '', cierre: !!d.cierre, archivo: d.archivo || '' });
  const visto = new Set([str(foto(gana.data))]);
  const historial = [...(gana.data.historial || []), foto(pierde.data), ...(pierde.data.historial || [])].filter((h) => {
    const k = str(h);
    if (visto.has(k)) return false;
    visto.add(k);
    return true;
  });
  return { ...gana.data, historial: historial.slice(0, 24) };
}

/** Registro resultante de combinar L (aquí) y R (archivo) en `data`/`deleted`. */
function resultado(L, R, data, deleted, ahora, device) {
  const todas = (sin) => union([L.rev], L.revs, [R.rev], R.revs).filter((x) => x !== sin).slice(0, MAX_REVS);
  if (str(data) === str(R.data) && deleted === !!R.deleted) {
    // Queda exactamente lo del archivo: el otro dispositivo ya lo tiene.
    return { ...R, revs: todas(R.rev), pending: false, shared: true, base: null };
  }
  const baseR = { rev: R.rev, data: R.data, deleted: !!R.deleted };
  if (str(data) === str(L.data) && deleted === !!L.deleted) {
    return { ...L, revs: todas(L.rev), pending: true, shared: !!L.shared, base: baseR };
  }
  const primero = (L.createdAt || '') <= (R.createdAt || '') ? L : R;
  return {
    ...L,
    data,
    deleted,
    rev: newRev(),
    revs: todas(null),
    createdAt: primero.createdAt,
    createdBy: primero.createdBy,
    updatedAt: ahora,
    updatedBy: device,
    pending: true,
    shared: false,
    base: baseR,
  };
}

function aplicarEleccion(L, R, f, grupos, eleccion, defecto, defectoBorrado) {
  if (f.borrado) {
    const src = (eleccion.borrado || defectoBorrado) === 'local' ? L : R;
    return { data: src.data, deleted: !!src.deleted };
  }
  const data = { ...f.data };
  for (const g of grupos) {
    const src = (eleccion[g] || defecto) === 'local' ? L : R;
    for (const k of MIEMBROS[g] || [g]) {
      if (src.data[k] === undefined) delete data[k];
      else data[k] = src.data[k];
    }
  }
  return { data, deleted: false };
}

/**
 * Qué pasaría al importar estos registros (sin escribir nada).
 * `elecciones`: { [id]: { [campo]: 'local'|'remote', borrado: 'local'|'remote' } }
 */
export function planificar(entrantes, elecciones = {}) {
  const device = getMeta('device')?.id || '';
  const ahora = nowISO();
  const plan = { nuevos: 0, actualizados: 0, borrados: 0, combinados: 0, iguales: 0, aqui: 0, ignorados: 0, conflictos: [], put: [], tocaExistentes: false };
  for (const R0 of entrantes) {
    const R = { ...R0, base: R0.base || null };
    const L = getRaw(R.id);
    if (!L) {
      plan.put.push({ ...R, pending: false, shared: true, base: null });
      if (!R.deleted) plan.nuevos++;
      continue;
    }
    if (L.type !== R.type) {
      plan.ignorados++;
      continue;
    }
    // Dos borrados son el mismo contenido aunque uno sea de antes de la 1.5 y aún guarde lo borrado.
    const mismoContenido = (L.deleted && R.deleted) || (sameContent(L.data, R.data) && !!L.deleted === !!R.deleted);
    if (L.rev === R.rev && mismoContenido) {
      plan.iguales++;
      if (L.pending || !L.shared || L.base) plan.put.push({ ...L, pending: false, shared: true, base: null });
      continue;
    }
    if (R.revs.includes(L.rev)) {
      // El archivo trae una versión posterior a la de aquí.
      plan.put.push({ ...R, pending: false, shared: true, base: null });
      if (mismoContenido) plan.iguales++; // solo cambia el historial, no el contenido
      else {
        if (R.deleted && !L.deleted) plan.borrados++;
        else if (!R.deleted) plan.actualizados++;
        plan.tocaExistentes = true;
      }
      continue;
    }
    if (L.revs.includes(R.rev)) {
      plan.aqui++; // lo de aquí es más reciente: se conserva
      continue;
    }
    // Versiones paralelas.
    if (mismoContenido) {
      // Mismo contenido por caminos distintos (p. ej., el mismo hotel dado de alta en los dos).
      const gana = L.rev > R.rev ? L : R;
      plan.put.push({ ...gana, revs: union([L.rev], L.revs, [R.rev], R.revs).filter((x) => x !== gana.rev).slice(0, MAX_REVS), pending: false, shared: true, base: null });
      plan.iguales++;
      continue;
    }
    if (L.type === 'indicador' && !L.deleted && !R.deleted) {
      // Los datos de indicadores nunca dan conflicto: se queda el más nuevo y el otro pasa al historial.
      plan.put.push(resultado(L, R, ganaIndicador(L, R), false, ahora, device));
      plan.combinados++;
      plan.tocaExistentes = true;
      continue;
    }
    const f = fusionar(L, R, baseComun(L, R));
    const grupos = [...new Set(f.campos.map((k) => GRUPO[k] || k))];
    plan.tocaExistentes = true;
    if (!f.borrado && !grupos.length) {
      plan.put.push(resultado(L, R, f.data, f.deleted, ahora, device));
      if (f.deleted && !L.deleted) plan.borrados++;
      else plan.combinados++;
      continue;
    }
    const defecto = (R.updatedAt || '') > (L.updatedAt || '') ? 'remote' : 'local';
    const defectoBorrado = L.deleted ? 'remote' : 'local'; // por defecto, no perder lo modificado
    const eleccion = elecciones[R.id] || {};
    const r = aplicarEleccion(L, R, f, grupos, eleccion, defecto, defectoBorrado);
    plan.put.push(resultado(L, R, r.data, r.deleted, ahora, device));
    plan.conflictos.push({
      id: R.id,
      type: R.type,
      L,
      R,
      grupos,
      borrado: f.borrado,
      eleccion: f.borrado
        ? { borrado: eleccion.borrado || defectoBorrado }
        : Object.fromEntries(grupos.map((g) => [g, eleccion[g] || defecto])),
    });
  }
  return plan;
}

/** Aplica la importación de una vez, con copia de seguridad previa si cambia datos existentes. */
export async function importar(pendiente, elecciones = {}) {
  await flushAll();
  const plan = planificar(pendiente.records, elecciones);
  const { info } = pendiente;
  const ahora = nowISO();
  const backup = plan.tocaExistentes ? copia(`Antes de importar ${info.fileName || 'un archivo'}`) : null;
  const desde = { ...(getMeta('importedFrom') || {}) };
  if (info.device.id) desde[info.device.id] = info.exportedAt;
  const resumen = { nuevos: plan.nuevos, actualizados: plan.actualizados, borrados: plan.borrados, combinados: plan.combinados, conflictos: plan.conflictos.length };
  const log = [{ at: ahora, file: info.fileName || '', from: info.device.name, ...resumen }, ...(getMeta('importLog') || [])].slice(0, 20);
  await commit({
    put: plan.put,
    meta: { lastImportAt: ahora, lastImportFrom: info.device.name, importedFrom: desde, importLog: log },
    metaDel: ['pendingImport', 'importChoices'],
    backup,
  });
  if (backup) await podarCopias();
  return plan;
}

// ── Copias de seguridad ─────────────────────────────────────────────────────

export function copia(motivo) {
  const recs = allRecords();
  return {
    id: newId('bak'),
    createdAt: nowISO(),
    motivo,
    dispositivo: getMeta('device')?.name || '',
    total: recs.filter((r) => !r.deleted).length,
    records: structuredClone(recs.map(sinContenido)),
  };
}

/** Las copias de seguridad caducan: pasados estos días se borran solas (RGPD, art. 5: guardar solo lo necesario). */
export const DIAS_COPIAS = 30;

/** Quita de todas las copias de seguridad estos registros (al borrar a una persona «de verdad»). → cuántas copias cambian */
export async function quitarDeCopias(ids) {
  const fuera = new Set(ids);
  const cambian = (await listarCopias())
    .filter((b) => b.records.some((r) => fuera.has(r.id)))
    .map((b) => {
      const records = b.records.filter((r) => !fuera.has(r.id));
      return { ...b, records, total: records.filter((r) => !r.deleted).length };
    });
  if (cambian.length) await write('backups', (s) => cambian.forEach((b) => s.backups.put(b)));
  return cambian.length;
}

/** Pasa cada registro de las copias de seguridad por `fn` (para quitar de ellas lo que ya no se guarda). → cuántas cambian */
export async function limpiarCopias(fn) {
  const cambian = (await listarCopias())
    .map((b) => {
      const records = b.records.map(fn);
      return records.some((r, i) => r !== b.records[i]) ? { ...b, records } : null;
    })
    .filter(Boolean);
  if (cambian.length) await write('backups', (s) => cambian.forEach((b) => s.backups.put(b)));
  return cambian.length;
}

export async function listarCopias() {
  return (await getAll('backups')).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function podarCopias() {
  const limite = new Date(Date.now() - DIAS_COPIAS * 864e5).toISOString();
  const sobran = (await listarCopias()).filter((b, i) => i >= MAX_COPIAS || b.createdAt < limite);
  if (sobran.length) await write('backups', (s) => sobran.forEach((b) => s.backups.delete(b.id)));
}

export async function crearCopia(motivo = 'Copia manual') {
  await flushAll();
  await write('backups', (s) => s.backups.put(copia(motivo)));
  await podarCopias();
}

/** Vuelve a una copia. Antes guarda otra del estado actual, por si hay que deshacerlo. */
export async function restaurarCopia(id, motivo) {
  await flushAll();
  const b = (await listarCopias()).find((x) => x.id === id);
  if (!b) throw new Error('Esa copia ya no existe.');
  await commit({ put: structuredClone(b.records), reemplazar: true, backup: copia(motivo || 'Antes de restaurar una copia') });
  await podarCopias();
}

/**
 * Empezar de cero: deja este dispositivo como recién instalado (sin datos y sin historial de exportar,
 * importar ni cargas), después de guardar una copia de seguridad. Se conservan tu nombre y el del
 * dispositivo. No es un borrado que viaje: los demás dispositivos no se tocan, y lo de allí vuelve
 * si importas su archivo. Se deshace restaurando la copia.
 */
export async function empezarDeCero() {
  await flushAll();
  await commit({
    reemplazar: true,
    backup: copia('Antes de empezar de cero'),
    metaDel: ['lastExportAt', 'lastExportFile', 'lastImportAt', 'lastImportFrom', 'importedFrom', 'importLog', 'lastExcelAt', 'pendingImport', 'importChoices', 'contexto'],
  });
  await podarCopias();
}

/** Una copia como archivo importable (no cambia el estado de exportación). */
export function copiaComoArchivo(b) {
  return archivo(b.records, { kind: 'backup', exportedAt: b.createdAt });
}
