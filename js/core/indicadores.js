// Indicadores: catálogo (lo de serie + lo que cambias en la app), valores del mes o acumulados del año,
// total de Barcelona, objetivo, variaciones y formato. Todo se calcula a partir de los registros
// `indicador` (un valor por hotel · indicador · mes) y `catalogo` (tus cambios a cada indicador).
// El total de Barcelona no se calcula: se carga como un hotel más, con el código BCN.

import { list, get, save, dataVersion, notify } from './store.js';
import { INDICADORES, BCN } from './schema.js';

export { BCN };

/** ¿Tiene sentido comparar un hotel con el total de Barcelona? Sí en tasas, días y puntos; no en sumas (personas, euros). */
export const comparaConBcn = (i) => ['%', 'días', 'pts'].includes(i?.unidad);

/** Cómo se calcula el acumulado del año. «ratio» no se elige: se recalcula con otros indicadores. */
export const ACUMULA = { suma: 'Se suman', media: 'Media', ultimo: 'Dato de cierre' };

/** Unidades posibles de un indicador (también de los que das de alta tú). */
export const UNIDADES = ['%', 'n', 'días', 'pts', '€'];

/** Acumulado por defecto de un indicador nuevo: los euros se suman; las personas, el dato de cierre; el resto, la media. */
export const acumulaDefecto = (unidad) => (unidad === '€' ? 'suma' : unidad === 'n' ? 'ultimo' : 'media');

// ── Lo que estás mirando: mes o acumulado, y qué mes ────────────────────────

const CLAVE = 'bcn-ind';
let vista = (() => {
  try {
    return { modo: 'mes', periodo: null, ver: 'visibles', ...JSON.parse(localStorage.getItem(CLAVE) || '{}') };
  } catch {
    return { modo: 'mes', periodo: null, ver: 'visibles' };
  }
})();

export const modo = () => (vista.modo === 'acum' ? 'acum' : 'mes');
/** En la pestaña: solo los visibles (los que eliges en el catálogo) o todos. */
export const ver = () => (vista.ver === 'todos' ? 'todos' : 'visibles');

export function setVista(cambios) {
  vista = { ...vista, ...cambios };
  try {
    localStorage.setItem(CLAVE, JSON.stringify(vista));
  } catch {}
  notify({ indicadores: true });
}

// ── Índice de valores ────────────────────────────────────────────────────────

let cache = null;
function idx() {
  if (cache && cache.v === dataVersion()) return cache;
  const valores = new Map();
  const periodos = new Set();
  const meta = new Map(); // periodo → { cierre, fechaCorte } (el más prudente de los hoteles)
  for (const r of list('indicador')) {
    const d = r.data;
    if (!d.hotelId || !d.indicador || !/^\d{4}-\d{2}$/.test(d.periodo) || typeof d.valor !== 'number') continue;
    valores.set(`${d.hotelId}|${d.indicador}|${d.periodo}`, d.valor);
    periodos.add(d.periodo);
    const m = meta.get(d.periodo) || { cierre: true, fechaCorte: '' };
    meta.set(d.periodo, { cierre: m.cierre && !!d.cierre, fechaCorte: [m.fechaCorte, d.fechaCorte || ''].sort().pop() });
  }
  const ajustes = new Map(list('catalogo').map((c) => [c.data.indicador, c.data]));
  // Los indicadores que das de alta tú (desde el Excel del catálogo) van detrás de los de serie.
  const deSerie = new Set(INDICADORES.map((i) => i.code));
  const propios = [...ajustes.values()]
    .filter((a) => a.indicador && !deSerie.has(a.indicador) && a.nombre && UNIDADES.includes(a.unidad))
    .map((a) => ({ code: a.indicador, nombre: a.nombre, corto: a.corto || a.nombre, unidad: a.unidad, mejor: '', acumula: acumulaDefecto(a.unidad), def: '', propio: true }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
  const cat = [...INDICADORES, ...propios].map((i) => {
    const a = ajustes.get(i.code) || {};
    return {
      ...i,
      def: a.definicion ?? i.def,
      mejor: a.mejor ?? i.mejor,
      objetivo: typeof a.objetivo === 'number' ? a.objetivo : null,
      visible: a.visible ?? i.visible !== false,
      acumula: i.acumula !== 'ratio' && ACUMULA[a.acumula] ? a.acumula : i.acumula,
    };
  });
  cache = { v: dataVersion(), valores, periodos: [...periodos].sort(), meta, cat, porCodigo: new Map(cat.map((i) => [i.code, i])) };
  return cache;
}

// ── Catálogo ────────────────────────────────────────────────────────────────

/** Todos los indicadores, con tus cambios encima de los de serie. */
export const catalogo = () => idx().cat;
/** Los que marcas como visibles en el catálogo: salen en la ficha del hotel y en «Visibles». */
export const visibles = () => catalogo().filter((i) => i.visible);
/** Los que enseña la pestaña según «Visibles» / «Todos». */
export const enPestana = () => (ver() === 'todos' ? catalogo() : visibles());
export const indicador = (code) => idx().porCodigo.get(code);

/** Guarda tus cambios a un indicador del catálogo (viajan al sincronizar). */
export async function ajustar(code, cambios) {
  const id = `cat_${code}`;
  const prev = get(id)?.data || { indicador: code };
  await save('catalogo', id, { ...prev, ...cambios, indicador: code });
}

// ── Periodos ────────────────────────────────────────────────────────────────

export const periodos = () => idx().periodos;
export function periodoActual() {
  const ps = periodos();
  return ps.includes(vista.periodo) ? vista.periodo : ps[ps.length - 1] || null;
}
export const infoPeriodo = (p) => idx().meta.get(p) || null;

const [Y, M] = [(p) => Number(p.slice(0, 4)), (p) => Number(p.slice(5, 7))];
export function mover(p, n) {
  const d = new Date(Y(p), M(p) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
const mesesDelAno = (p) => Array.from({ length: M(p) }, (_, i) => `${Y(p)}-${String(i + 1).padStart(2, '0')}`);

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
export const nombreMes = (p) => MESES[M(p) - 1];
export const nombrePeriodo = (p) => `${nombreMes(p)} ${Y(p)}`;

// ── Valores ─────────────────────────────────────────────────────────────────

const crudo = (h, code, p) => idx().valores.get(`${h}|${code}|${p}`);
const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const suma = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) : null);
const desv = (real, ppto) => (real == null || !ppto ? null : ((real - ppto) / ppto) * 100);
const con = (xs) => xs.filter((x) => x != null);

/** Valor de un hotel: del mes o acumulado del año hasta ese mes. */
export function valor(hotelId, code, p, m = modo()) {
  const i = indicador(code);
  if (!i || !p) return null;
  const meses = m === 'acum' ? mesesDelAno(p) : [p];
  if (i.acumula === 'ratio') {
    const r = desv(suma(con(meses.map((q) => crudo(hotelId, 'coste_social', q)))), suma(con(meses.map((q) => crudo(hotelId, 'presupuesto', q)))));
    // Sin coste o presupuesto cargados, vale la desviación del mes si viene en el Excel.
    return r ?? (m === 'mes' ? crudo(hotelId, code, p) ?? null : null);
  }
  const xs = con(meses.map((q) => crudo(hotelId, code, q)));
  if (m === 'mes' || i.acumula === 'ultimo') return xs.length ? xs[xs.length - 1] : null;
  return i.acumula === 'suma' ? suma(xs) : media(xs);
}

/** Total de Barcelona: el que cargas con el código BCN, acumulado igual que un hotel. */
export const bcn = (code, p, m = modo()) => valor(BCN, code, p, m);

/** Objetivo: el mensual; en el acumulado, si el indicador se suma, el mensual por los meses que van. */
export function objetivo(code, p, m = modo()) {
  const i = indicador(code);
  if (!i || i.objetivo == null || !p) return null;
  return m === 'acum' && i.acumula === 'suma' ? i.objetivo * M(p) : i.objetivo;
}

const de = (hotelId, code, q, m) => valor(hotelId || BCN, code, q, m);

/**
 * Meses del gráfico: en «mes», los 12 últimos hasta `p`; en «acumulado», de enero a `p`
 * (el acumulado vuelve a empezar cada año, así que no tiene sentido cruzar de año).
 */
export const mesesGrafico = (p, m = modo()) => (m === 'acum' ? mesesDelAno(p) : Array.from({ length: 12 }, (_, k) => mover(p, k - 11)));

/**
 * Las series del gráfico: la del hotel (o el total de Barcelona si hotelId es null), el total para comparar
 * y el objetivo. Si el indicador es una suma (personas, euros), el total no se compara con un hotel
 * ni con el objetivo, que es por hotel.
 */
export function series(hotelId, code, p, m = modo()) {
  const ps = mesesGrafico(p, m);
  const comparable = comparaConBcn(indicador(code));
  return {
    periodos: ps,
    valor: ps.map((q) => de(hotelId, code, q, m)),
    bcn: hotelId && comparable ? ps.map((q) => bcn(code, q, m)) : null,
    objetivo: hotelId || comparable ? ps.map((q) => objetivo(code, q, m)) : ps.map(() => null),
  };
}

/**
 * Todo lo que enseña una tarjeta: el valor y sus tres comparaciones, cada una con su juicio.
 * En el acumulado, «vs mes anterior» compara con el acumulado hasta el mes anterior (en enero no hay);
 * si el indicador se suma, esa diferencia es lo que añadió el mes y no se juzga.
 */
export function comparar(hotelId, code, p, m = modo()) {
  const i = indicador(code);
  const v = de(hotelId, code, p, m);
  const prev = m === 'acum' && M(p) === 1 ? null : de(hotelId, code, mover(p, -1), m);
  const comparable = comparaConBcn(i);
  const b = hotelId && comparable ? bcn(code, p, m) : null;
  const o = hotelId || comparable ? objetivo(code, p, m) : null;
  const dif = (x) => (v == null || x == null ? null : redondear(code, v - x));
  const dMes = dif(prev);
  const dBcn = dif(b);
  const dObj = dif(o);
  const sumaMes = m === 'acum' && i?.acumula === 'suma';
  return {
    v, prev, bcn: b, objetivo: o,
    dMes, jMes: sumaMes ? '' : juicio(code, dMes),
    dBcn, jBcn: juicio(code, dBcn),
    dObj, jObj: juicio(code, dObj, { objetivo: true }),
  };
}

/**
 * Cómo de buena es una diferencia según el indicador: 'bien', 'mal' o '' (sin juicio).
 * Para el objetivo, cumplirlo justo cuenta como bien.
 */
export function juicio(code, d, { objetivo: esObjetivo = false } = {}) {
  const i = indicador(code);
  if (d == null || !i?.mejor) return '';
  if (Math.abs(d) < 1e-9) return esObjetivo ? 'bien' : '';
  return (i.mejor === 'baja') === d < 0 ? 'bien' : 'mal';
}

// ── Formato ─────────────────────────────────────────────────────────────────

const nf = (dec) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const decimales = (u) => (u === '%' ? 1 : 0);

/** 4,8 % · 5 · 32 días · +18 · 412 k€ */
export function fmt(code, v) {
  return fmtBase(code, v).replace('-', '−');
}
function fmtBase(code, v) {
  if (v == null || Number.isNaN(v)) return '—';
  const u = indicador(code)?.unidad;
  if (u === '€') return Math.abs(v) >= 1e6 ? `${nf(2).format(v / 1e6)} M€` : `${nf(0).format(v / 1e3)} k€`;
  if (u === 'pts') return `${v > 0 ? '+' : ''}${nf(0).format(v)}`;
  if (u === 'días') return `${nf(0).format(v)} ${Math.abs(Math.round(v)) === 1 ? 'día' : 'días'}`;
  if (u === '%') return `${nf(1).format(v)} %`;
  return nf(0).format(v);
}

/** Una diferencia redondeada a lo que se enseña (décimas en %, miles en €, unidades en el resto). */
export function redondear(code, d) {
  if (d == null || Number.isNaN(d)) return null;
  const u = indicador(code)?.unidad;
  const paso = u === '%' ? 0.1 : u === '€' ? 1000 : 1;
  const r = Math.round(d / paso) * paso;
  return Object.is(r, -0) ? 0 : Number(r.toFixed(1));
}

/** +0,3 pp · −2 · +3 días · +4 pts · +12 k€ */
export function fmtDelta(code, d) {
  d = redondear(code, d);
  if (d == null) return '—';
  const u = indicador(code)?.unidad;
  const s = d > 0 ? '+' : d < 0 ? '−' : '±';
  const a = Math.abs(d);
  if (u === '€') return `${s}${a >= 1e6 ? `${nf(2).format(a / 1e6)} M€` : `${nf(0).format(a / 1e3)} k€`}`;
  if (u === '%') return `${s}${nf(1).format(a)} pp`;
  if (u === 'días') return `${s}${nf(0).format(a)} ${Math.round(a) === 1 ? 'día' : 'días'}`;
  if (u === 'pts') return `${s}${nf(0).format(a)} pts`;
  return `${s}${nf(decimales(u)).format(a)}`;
}

/** Número corto para los ejes del gráfico. */
export function fmtEje(code, v) {
  const u = indicador(code)?.unidad;
  if (u === '€') return Math.abs(v) >= 1e6 ? `${nf(1).format(v / 1e6)} M` : `${nf(0).format(v / 1e3)} k`;
  return nf(Number.isInteger(v) ? 0 : 1).format(v);
}
