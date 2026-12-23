// Reportes: situación a hoy (foto de hoy y el año hasta hoy), actividad semanal (de lunes a domingo), actividad
// mensual y género. Aquí solo se calculan: cada reporte es un modelo (título, periodo y secciones con bloques de
// datos) que la vista pinta como página (para leer o imprimir) y como texto (para copiar o compartir).
// Qué secciones salen se configura por reporte y viaja al sincronizar (registros rep_hoy, rep_semanal,
// rep_mensual y rep_genero). Solo cuenta lo que ya ha pasado: lo que tiene fecha futura no es visita ni contacto.
// El ánimo (el semáforo de «¿Cómo lo ves?») va como sección en cada reporte, marcada «Solo para ti».

import { get, list, save } from './store.js';
import {
  hoteles, personasDe, interaccionesDe, tituloInteraccion, hotelDeTarea, tareasPendientes, ultimaVisita,
  ultimoContacto, umbralContacto, radarPersonas, direccionDe, asignacionActual, hotelesDe, diasEnPuesto, aniversarios,
  preocupan, semanaDe, sumarDias, nombrePersona, esDireccion, termometroA, intsDePersona,
} from './consultas.js';
import { TIPO_VISITA, tipoInteraccion, esCentro, HITOS_NUEVO, fmtPuesto, nombreTermometro, GENEROS } from './schema.js';
import { visibles, comparar, infoPeriodo, fmt, comparaConBcn, periodos, nombreMes } from './indicadores.js';
import { hoyISO, parseISODate, toISODate, fmtFecha, plural } from '../ui.js';

// ── Secciones de cada reporte (id, nombre en «Configurar», de serie) ─────────

export const REPORTES = [
  ['hoy', 'A hoy'],
  ['semanal', 'Semanal'],
  ['mensual', 'Mensual'],
  ['genero', 'Género'],
];
/** Reportes que son una foto de hoy (sin flechas de periodo). */
export const SIN_PERIODO = new Set(['hoy', 'genero']);

const COMUNES = {
  cifras: 'Cifras: visitas, interacciones y personas vistas',
  visitas: 'Visitas: qué hotel y qué día',
  hoteles: 'Por hotel: interacciones y a quién viste',
  tareas: 'Tareas cerradas y vencidas',
  interacciones: 'Lista de interacciones con su asunto',
};

export const SECCIONES = {
  hoy: [
    ['situacion', 'El hotel: quién lo dirige, última visita y cobertura a hoy (con todos, una fila por hotel)', true],
    ['animo', 'Ánimo: el semáforo y quién te preocupa', true],
    ['personas', 'Personas: clave sin contacto, a quién te toca ver, primeros 90 días y aniversarios de los próximos 30 días', true],
    ['pendiente', 'Lo pendiente: tareas abiertas, las vencidas primero', true],
    ['indicadores', 'Indicadores: último dato cargado frente al objetivo y al total BCN, y el año', true],
    ['anio', 'El año hasta hoy: visitas, interacciones y personas vistas', true],
  ],
  semanal: [
    ['cifras', COMUNES.cifras, true],
    ['visitas', COMUNES.visitas, true],
    ['hoteles', COMUNES.hoteles, true],
    ['tareas', COMUNES.tareas, true],
    ['animo', 'Ánimo: cómo acaba la semana y quién mejora o empeora', true],
    ['viene', 'Lo que viene la semana próxima: tareas, días 30/60/90 y aniversarios', true],
    ['interacciones', COMUNES.interacciones, false],
  ],
  mensual: [
    ['cifras', COMUNES.cifras, true],
    ['comparacion', 'Comparación con el mes anterior (▲▼)', true],
    ['visitas', COMUNES.visitas, true],
    ['hoteles', COMUNES.hoteles, true],
    ['cobertura', 'Cobertura: personas vistas dentro de su umbral y máximo de días sin visita, por hotel', true],
    ['tareas', COMUNES.tareas, true],
    ['indicadores', 'Indicadores del mes: total BCN frente al objetivo', true],
    ['animo', 'Ánimo: el semáforo por hotel (▲▼ frente al mes anterior) y quién mejora o empeora', true],
    ['viene', 'Lo que viene el mes próximo: tareas, días 30/60/90 y aniversarios', true],
    ['interacciones', COMUNES.interacciones, false],
    ['claveSin', 'Personas clave sin contacto', false],
  ],
  genero: [
    ['hoteles', 'Por hotel: mujeres, hombres y % de mujeres', true],
    ['niveles', 'Por nivel y departamento: dirección, jefaturas y cada departamento, frente al objetivo', true],
    ['atencion', 'Tu atención por género: contacto, umbral, personas clave y semáforo', true],
  ],
};
/** Secciones que son solo para ti (el termómetro): salen marcadas como tales. */
export const PRIVADAS = new Set(['animo', 'atencion']);

export const nombreSeccion = (tipo, id) => SECCIONES[tipo]?.find(([k]) => k === id)?.[1] || id;

/** Qué secciones salen en un reporte: { id: true | false }, con lo de serie debajo de lo que hayas cambiado. */
export function configReporte(tipo) {
  const d = get(`rep_${tipo}`)?.data || {};
  return Object.fromEntries((SECCIONES[tipo] || []).map(([id, , def]) => [id, typeof d[`s_${id}`] === 'boolean' ? d[`s_${id}`] : def]));
}
/** Enciende o apaga una sección (se guarda y viaja al sincronizar). */
export async function ponerSeccion(tipo, id, si) {
  const prev = get(`rep_${tipo}`)?.data || {};
  await save('reporte', `rep_${tipo}`, { ...prev, reporte: tipo, [`s_${id}`]: !!si });
}
/** Vuelve a lo de serie. */
export async function reporteDeSerie(tipo) {
  if (get(`rep_${tipo}`)) await save('reporte', `rep_${tipo}`, { reporte: tipo });
}
export const esDeSerie = (tipo) => !Object.keys(get(`rep_${tipo}`)?.data || {}).some((k) => k.startsWith('s_') || k === 'objetivo');

/** Objetivo de mujeres en los mandos (%), para el reporte de género. De serie, 40. */
export const OBJETIVO_GENERO = 40;
export function objetivoGenero() {
  const v = get('rep_genero')?.data.objetivo;
  return typeof v === 'number' && v >= 0 && v <= 100 ? v : OBJETIVO_GENERO;
}
export async function ponerObjetivoGenero(n) {
  const prev = get('rep_genero')?.data || {};
  await save('reporte', 'rep_genero', { ...prev, reporte: 'genero', objetivo: Math.max(0, Math.min(100, Math.round(Number(n) || 0))) });
}

// ── Periodos ────────────────────────────────────────────────────────────────

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export const mesDe = (iso = hoyISO()) => iso.slice(0, 7);
export function moverMes(mes, n) {
  const d = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
const finDeMes = (mes) => toISODate(new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0));
export const nombreMesLargo = (mes) => `${mayus(MESES[Number(mes.slice(5, 7)) - 1])} ${mes.slice(0, 4)}`;

/**
 * Periodo de un reporte. Semanal: `ref` es una fecha y vale su semana. Mensual: `ref` es un mes (AAAA-MM).
 * A hoy y género: hoy (del 1 de enero a hoy, para lo del año).
 * → { desde, hasta, ref, etiqueta, actual (incluye hoy), futuro (empieza después de hoy) }
 */
export function periodo(tipo, ref) {
  const hoy = hoyISO();
  if (SIN_PERIODO.has(tipo)) return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy, ref: hoy, etiqueta: `A ${fechaLarga(hoy)}`, actual: true, futuro: false };
  if (tipo === 'semanal') {
    const { lunes, domingo } = semanaDe(ref || hoy);
    return { desde: lunes, hasta: domingo, ref: lunes, etiqueta: etiquetaSemana(lunes, domingo), actual: lunes <= hoy && hoy <= domingo, futuro: lunes > hoy };
  }
  const mes = ref || mesDe(hoy);
  const desde = `${mes}-01`;
  const hasta = finDeMes(mes);
  return { desde, hasta, ref: mes, etiqueta: nombreMesLargo(mes), actual: desde <= hoy && hoy <= hasta, futuro: desde > hoy };
}
/** El periodo de al lado (n = −1 el anterior, +1 el siguiente). */
export const moverPeriodo = (tipo, ref, n) => (SIN_PERIODO.has(tipo) ? ref : tipo === 'semanal' ? sumarDias(semanaDe(ref).lunes, 7 * n) : moverMes(ref, n));

/** «Semana del 21 al 27 dic 2026» · «Semana del 28 dic 2026 al 3 ene 2027» */
function etiquetaSemana(a, b) {
  const [da, db] = [parseISODate(a), parseISODate(b)];
  const f = (d, conMes, conAnio) => `${d.getDate()}${conMes ? ` ${MESES_C[d.getMonth()]}` : ''}${conAnio ? ` ${d.getFullYear()}` : ''}`;
  const mismoAnio = da.getFullYear() === db.getFullYear();
  const mismoMes = mismoAnio && da.getMonth() === db.getMonth();
  return `Semana del ${f(da, !mismoMes, !mismoAnio)} al ${f(db, true, true)}`;
}

/** «23 dic 2026» */
const fechaLarga = (iso) => {
  const d = parseISODate(iso);
  return `${d.getDate()} ${MESES_C[d.getMonth()]} ${d.getFullYear()}`;
};

/** «lun 21 dic» */
export function diaCorto(iso) {
  const d = parseISODate(iso);
  return `${d.toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '')} ${d.getDate()} ${MESES_C[d.getMonth()]}`;
}
const diasEntre = (a, b) => Math.round((parseISODate(b) - parseISODate(a)) / 86400000);
const hace = (d) => (d == null ? 'sin contacto' : d === 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`);

// ── Datos de un periodo ─────────────────────────────────────────────────────

const enRango = (f, a, b) => !!f && f >= a && f <= b;
const esVisita = (i) => tipoInteraccion(i.data.tipo) === TIPO_VISITA;
const nombreHotel = (id) => get(id)?.data.nombre || 'Hotel borrado';

/** Interacciones de un periodo (en un hotel o en todos), sin las de fecha futura. Las más antiguas primero. */
function intsEn(a, b, hotelId) {
  const hoy = hoyISO();
  return interaccionesDe({ hotelId })
    .filter((i) => enRango(i.data.fecha, a, b) && i.data.fecha <= hoy)
    .reverse();
}
/** Todas las tareas de un hotel (o de todos), abiertas o cerradas. */
const tareasDe = (hotelId) => list('tarea').filter((t) => !hotelId || hotelDeTarea(t)?.id === hotelId);
const personasVistas = (ints) => new Set(ints.flatMap((i) => i.data.personaIds || []).filter((pid) => get(pid)));

/** Las cifras de un periodo. */
export function cifras(a, b, hotelId = null) {
  const ints = intsEn(a, b, hotelId);
  return {
    visitas: ints.filter(esVisita).length,
    interacciones: ints.filter((i) => !esVisita(i)).length,
    personas: personasVistas(ints).size,
  };
}

/** El último contacto con una persona hasta una fecha (para los meses ya pasados). */
function contactoHasta(pid, ref) {
  const i = interaccionesDe({ personaId: pid }).find((x) => x.data.fecha && x.data.fecha <= ref);
  return i ? diasEntre(i.data.fecha, ref) : null;
}

/** El máximo de días seguidos sin visita a un hotel en un periodo (null si no hay ninguna visita hasta entonces). */
export function maxSinVisita(hotelId, a, ref) {
  const vs = [...new Set(interaccionesDe({ hotelId }).filter((i) => esVisita(i) && i.data.fecha && i.data.fecha <= ref).map((i) => i.data.fecha))].sort();
  let max = null;
  for (let d = a; d <= ref; d = sumarDias(d, 1)) {
    const ultima = vs.filter((v) => v <= d).pop();
    if (ultima) max = Math.max(max ?? 0, diasEntre(ultima, d));
  }
  return max;
}

/** Cobertura de un hotel: personas vistas dentro de su umbral (a fin de periodo, o hoy si es el actual). */
export function cobertura(hotelId, a, b) {
  const ref = b < hoyISO() ? b : hoyISO();
  const gente = personasDe(hotelId);
  const dentro = gente.filter((p) => {
    const d = contactoHasta(p.id, ref);
    return d != null && d <= umbralContacto(p.id);
  }).length;
  return { total: gente.length, dentro, pct: gente.length ? Math.round((dentro / gente.length) * 100) : null, maxSinVisita: esCentro(get(hotelId)) ? null : maxSinVisita(hotelId, a, ref) };
}

// ── Bloques ─────────────────────────────────────────────────────────────────
// { t: 'cifras', items: [{ l, v, d }] } · { t: 'tabla', cab, filas, num } · { t: 'lista', items: [{ txt, meta, cls }] }
// { t: 'kv', items: [[clave, valor]] } · { t: 'sub', txt } (subtítulo) · { t: 'nada', txt } (sin datos)

const nada = (txt) => ({ t: 'nada', txt });
const lista = (items, vacio) => (items.length ? { t: 'lista', items } : nada(vacio));
const puesto = (pid, hotelId) => fmtPuesto((hotelId ? asignacionActual(pid, hotelId) : null)?.data.puesto || '');
const quien = (pid, hotelId, conHotel) => {
  const hs = hotelId ? [hotelId] : hotelesDe(pid);
  return [puesto(pid, hs[0]), conHotel ? hs.map(nombreHotel).join(', ') : ''].filter(Boolean).join(' · ');
};
const estrella = (p) => (p?.data.clave ? ' ★' : '');

function delta(cur, prev, etiqueta) {
  if (prev == null) return null;
  const d = cur - prev;
  return { txt: `${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${d ? Math.abs(d) : ''}`.trim(), signo: Math.sign(d), vs: etiqueta };
}

function bloqueCifras(c, prev = null, etiquetaPrev = '') {
  const it = (l, k) => ({ l, v: String(c[k]), d: prev ? delta(c[k], prev[k], etiquetaPrev) : null });
  return {
    t: 'cifras',
    items: [it('Visitas', 'visitas'), it('Interacciones', 'interacciones'), it('Personas distintas', 'personas')],
  };
}

function bloqueVisitas(ints) {
  return lista(ints.filter(esVisita).map((i) => ({ txt: nombreHotel(i.data.hotelId), meta: diaCorto(i.data.fecha) })), 'Ninguna visita.');
}

function bloquesPorHotel(ints) {
  const porHotel = new Map();
  ints.forEach((i) => (porHotel.get(i.data.hotelId) || porHotel.set(i.data.hotelId, []).get(i.data.hotelId)).push(i));
  if (!porHotel.size) return [nada('Ninguna interacción.')];
  const orden = hoteles().map((h) => h.id).filter((id) => porHotel.has(id));
  [...porHotel.keys()].forEach((id) => !orden.includes(id) && orden.push(id));
  return orden.map((hid) => {
    const xs = porHotel.get(hid);
    const vis = xs.filter(esVisita).length;
    const otras = xs.length - vis;
    const gente = [...personasVistas(xs)].map((pid) => nombrePersona(pid)).sort((a, b) => a.localeCompare(b, 'es'));
    const cuenta = [otras ? plural(otras, 'interacción', 'interacciones') : '', vis ? plural(vis, 'visita', 'visitas') : ''].filter(Boolean).join(' · ');
    return { t: 'lista', items: [{ txt: nombreHotel(hid), meta: cuenta, sub: gente.length ? `Viste a: ${gente.join(', ')}` : '' }] };
  });
}

function bloquesTareas(a, b, hotelId, conHotel) {
  const hoy = hoyISO();
  const ts = tareasDe(hotelId);
  const meta = (t, f) => [conHotel ? hotelDeTarea(t)?.data.nombre : '', f].filter(Boolean).join(' · ');
  const cerradas = ts
    .filter((t) => t.data.estado === 'completada' && enRango(t.data.fechaFin, a, b))
    .sort((x, y) => x.data.fechaFin.localeCompare(y.data.fechaFin))
    .map((t) => ({ txt: t.data.descripcion, meta: meta(t, `hecha ${fmtFecha(t.data.fechaFin)}`), cls: 'ok' }));
  const vencidas = tareasPendientes(hotelId)
    .filter((t) => t.data.fechaPrevista && t.data.fechaPrevista < hoy)
    .map((t) => ({ txt: t.data.descripcion, meta: meta(t, `venció ${fmtFecha(t.data.fechaPrevista)}`), cls: 'mal' }));
  return [
    { t: 'sub', txt: `Cerradas · ${cerradas.length}` },
    lista(cerradas, 'Ninguna.'),
    { t: 'sub', txt: `Vencidas, a día de hoy · ${vencidas.length}` },
    lista(vencidas, 'Ninguna.'),
  ];
}

function bloquesViene(a, b, hotelId) {
  const conHotel = !hotelId;
  const tareas = tareasPendientes(hotelId)
    .filter((t) => enRango(t.data.fechaPrevista, a, b))
    .map((t) => ({ txt: t.data.descripcion, meta: [conHotel ? hotelDeTarea(t)?.data.nombre : '', diaCorto(t.data.fechaPrevista)].filter(Boolean).join(' · ') }));
  const hitos = [];
  personasDe(hotelId).forEach((p) => {
    const e = diasEnPuesto(p.id);
    if (!e) return;
    HITOS_NUEVO.forEach((h) => {
      const f = sumarDias(e.asignacion.data.desde, h);
      if (enRango(f, a, b)) hitos.push({ f, txt: `Día ${h} · ${p.data.nombre}${estrella(p)}`, meta: [quien(p.id, e.asignacion.data.hotelId, conHotel), diaCorto(f)].filter(Boolean).join(' · ') });
    });
  });
  hitos.sort((x, y) => x.f.localeCompare(y.f));
  const aniv = aniversarios(a, b, hotelId).map((x) => ({ txt: `${x.persona.data.nombre}${estrella(x.persona)} · ${plural(x.anios, 'año', 'años')} en ${nombreHotel(x.hotelId)}`, meta: diaCorto(x.fecha) }));
  return [
    { t: 'sub', txt: `Tareas que vencen · ${tareas.length}` },
    lista(tareas, 'Ninguna.'),
    { t: 'sub', txt: `Primeros 90 días · ${hitos.length}` },
    lista(hitos.map(({ txt, meta }) => ({ txt, meta })), 'Nadie llega al día 30, 60 o 90.'),
    { t: 'sub', txt: `Aniversarios · ${aniv.length}` },
    lista(aniv, 'Ninguno.'),
  ];
}

function bloqueInteracciones(ints, conHotel) {
  return lista(
    ints.map((i) => ({ txt: tituloInteraccion(i), meta: [diaCorto(i.data.fecha), tipoInteraccion(i.data.tipo), conHotel ? nombreHotel(i.data.hotelId) : ''].filter(Boolean).join(' · ') })),
    'Ninguna interacción.',
  );
}

function bloquePreocupan(hotelId) {
  const conHotel = !hotelId;
  return lista(
    preocupan(hotelId).map(({ persona: p, dias }) => {
      const c = ultimoContacto(p.id).dias;
      const despues = c != null && c < dias ? `último contacto ${hace(c)}` : dias >= 15 ? 'sin contacto desde entonces' : '';
      return { txt: `${p.data.nombre}${estrella(p)}`, meta: [quien(p.id, hotelId, conHotel), `marcado ${hace(dias)}`, despues].filter(Boolean).join(' · '), cls: 'mal' };
    }),
    'Nadie: lo último marcado de cada persona no es «Me preocupa».',
  );
}

// ── Ánimo (el semáforo de «¿Cómo lo ves?») ──────────────────────────────────

const RANGO = { bien: 0, regular: 1, preocupa: 2 };
const termoHasta = termometroA;
/** Cuántos bien, regular, preocupa y sin marcar hay en un grupo de personas a un día. */
function repartoAnimo(gente, ref) {
  const r = { bien: 0, regular: 0, preocupa: 0, sin: 0 };
  gente.forEach((p) => r[termoHasta(p.id, ref)?.valor || 'sin']++);
  return r;
}
const textoReparto = (r) => `${r.bien} bien · ${r.regular} regular · ${r.preocupa} me preocupa${r.sin ? ` · ${r.sin} sin marcar` : ''}`;

/** Quién te preocupaba a un día (lo último marcado hasta ese día es «Me preocupa»), lo más reciente arriba. */
function bloquePreocupanA(gente, ref, hotelId) {
  const xs = gente
    .map((p) => ({ p, t: termoHasta(p.id, ref) }))
    .filter(({ t }) => t?.valor === 'preocupa')
    .sort((a, b) => b.t.fecha.localeCompare(a.t.fecha) || a.p.data.nombre.localeCompare(b.p.data.nombre, 'es'));
  return {
    n: xs.length,
    bloque: lista(
      xs.map(({ p, t }) => ({ txt: `${p.data.nombre}${estrella(p)}`, meta: [quien(p.id, hotelId, !hotelId), `marcado el ${fmtFecha(t.fecha)}`].filter(Boolean).join(' · '), cls: 'mal' })),
      'Nadie.',
    ),
  };
}
/** Personas de un hotel (o de todos, sin repetir): las de ahora. */
const genteDe = (hotelId) => (hotelId ? personasDe(hotelId) : [...new Map(hoteles().flatMap((h) => personasDe(h.id)).map((p) => [p.id, p])).values()]);

/** Quién mejora y quién empeora entre el día antes de `a` y `b` (solo quien tiene algo marcado en el periodo). */
function cambiosAnimo(gente, a, b, hotelId) {
  const fin = b < hoyISO() ? b : hoyISO();
  const empeoran = [];
  const mejoran = [];
  gente.forEach((p) => {
    const ahora = termoHasta(p.id, fin);
    if (!ahora || ahora.fecha < a) return;
    const antes = termoHasta(p.id, sumarDias(a, -1));
    const de = antes ? `${nombreTermometro(antes.valor)} → ${nombreTermometro(ahora.valor)}` : `${nombreTermometro(ahora.valor)} (primera vez)`;
    const it = { txt: `${p.data.nombre}${estrella(p)}`, meta: [quien(p.id, hotelId, !hotelId), de, diaCorto(ahora.fecha)].filter(Boolean).join(' · ') };
    if (antes ? RANGO[ahora.valor] > RANGO[antes.valor] : ahora.valor === 'preocupa') empeoran.push({ ...it, cls: 'mal' });
    else if (antes && RANGO[ahora.valor] < RANGO[antes.valor]) mejoran.push({ ...it, cls: 'ok' });
  });
  return [
    { t: 'sub', txt: `Empeoran · ${empeoran.length}` },
    lista(empeoran, 'Nadie.'),
    { t: 'sub', txt: `Mejoran · ${mejoran.length}` },
    lista(mejoran, 'Nadie.'),
  ];
}

/** Tabla del semáforo por hotel (y total BCN con todos) a un día; con `antes`, ▲▼ frente a ese otro día. */
function tablaAnimo(hotelId, ref, antes = null) {
  const hs = hotelId ? [get(hotelId)].filter(Boolean) : hoteles();
  const celdaD = (k, cur, prev) => {
    if (prev == null) return { v: String(cur[k]) };
    const d = cur[k] - prev[k];
    const malo = k === 'preocupa' ? d > 0 : k === 'bien' ? d < 0 : false;
    const bueno = k === 'preocupa' ? d < 0 : k === 'bien' ? d > 0 : false;
    return { v: `${cur[k]}${d ? ` ${d > 0 ? '▲' : '▼'}${Math.abs(d)}` : ''}`, cls: malo ? 'mal' : bueno ? 'bien' : '' };
  };
  const fila = (nombre, gente) => {
    const cur = repartoAnimo(gente, ref);
    const prev = antes ? repartoAnimo(gente, antes) : null;
    return [nombre, celdaD('bien', cur, prev), celdaD('regular', cur, prev), celdaD('preocupa', cur, prev), { v: String(cur.sin) }];
  };
  const filas = hs.map((h) => fila(h.data.nombre, personasDe(h.id)));
  if (!hotelId && hs.length > 1) filas.push(fila('Total BCN', genteDe(null)));
  return filas.length ? { t: 'tabla', cab: ['Hotel', 'Bien', 'Regular', 'Me preocupa', 'Sin marcar'], filas, num: true } : nada('Sin hoteles.');
}

/** Tabla de indicadores visibles de un mes: de un hotel (con su total BCN) o, sin hotel, el total BCN. */
function bloquesIndicadores(hotelId, mes) {
  const filas = [];
  visibles().forEach((i) => {
    const c = comparar(hotelId, i.code, mes, 'mes');
    if (c.v == null && c.prev == null) return;
    const celda = (v, cls = '') => ({ v: fmt(i.code, v), cls });
    const marca = c.jObj === 'bien' ? 'bien' : c.jObj === 'mal' ? 'mal' : '';
    filas.push(
      hotelId
        ? [i.corto || i.nombre, celda(c.v, marca), celda(c.objetivo), celda(c.prev), celda(comparaConBcn(i) ? c.bcn : null)]
        : [i.corto || i.nombre, celda(c.v, marca), celda(c.objetivo), celda(c.prev)],
    );
  });
  if (!filas.length) return [nada(`Sin datos de indicadores de ${nombreMesLargo(mes).toLowerCase()}.`)];
  const info = infoPeriodo(mes);
  const estado = info?.cierre ? 'Cierre de mes.' : info?.fechaCorte ? `Provisional, con corte a ${fmtFecha(info.fechaCorte)}.` : '';
  return [
    { t: 'tabla', cab: hotelId ? ['Indicador', 'Valor', 'Objetivo', 'Mes anterior', 'Total BCN'] : ['Indicador', 'Total BCN', 'Objetivo', 'Mes anterior'], filas, num: true },
    ...(estado ? [{ t: 'nota', txt: estado }] : []),
  ];
}

// ── Los reportes ────────────────────────────────────────────────────────────

const seccion = (tipo, id, titulo, bloques) => ({ id, titulo, privado: PRIVADAS.has(id), bloques });

const MAX_LISTA = 12;
/** Corta una lista larga: las primeras y «y N más». */
const recortar = (items, max = MAX_LISTA) => (items.length > max ? [...items.slice(0, max), { txt: `y ${items.length - max} más`, cls: 'mas' }] : items);

/** El último dato cargado de cada indicador visible (hasta este mes), frente al objetivo y al total BCN, y el año. */
function bloquesIndicadoresHoy(hotelId) {
  const mesHoy = mesDe();
  const ps = periodos().filter((p) => p <= mesHoy).reverse();
  const datos = visibles()
    .map((i) => ({ i, p: ps.find((q) => comparar(hotelId, i.code, q, 'mes').v != null) }))
    .filter((x) => x.p);
  if (!datos.length) return [nada('Todavía no hay datos de indicadores cargados.')];
  const ult = datos.reduce((m, x) => (x.p > m ? x.p : m), datos[0].p);
  const marca = (j) => (j === 'bien' ? 'bien' : j === 'mal' ? 'mal' : '');
  const filas = datos.map(({ i, p }) => {
    const c = comparar(hotelId, i.code, p, 'mes');
    const a = comparar(hotelId, i.code, p, 'acum');
    const celda = (v, cls = '') => ({ v: fmt(i.code, v), cls });
    const ultimo = { v: `${fmt(i.code, c.v)}${p !== ult ? ` (${nombreMes(p)})` : ''}`, cls: marca(c.jObj) };
    const anio = celda(a?.v ?? null, marca(a?.jObj));
    return hotelId ? [i.corto || i.nombre, ultimo, celda(c.objetivo), celda(comparaConBcn(i) ? c.bcn : null), anio] : [i.corto || i.nombre, ultimo, celda(c.objetivo), anio];
  });
  const info = infoPeriodo(ult);
  const estado = info?.cierre ? 'cierre de mes' : info?.fechaCorte ? `provisional, con corte a ${fmtFecha(info.fechaCorte)}` : '';
  const mesC = MESES_C[Number(ult.slice(5, 7)) - 1];
  return [
    {
      t: 'tabla',
      cab: hotelId ? ['Indicador', `Último · ${mesC}`, 'Objetivo', 'Total BCN', `Año ${ult.slice(0, 4)}`] : ['Indicador', `Total BCN · ${mesC}`, 'Objetivo', `Año ${ult.slice(0, 4)}`],
      filas,
      num: true,
    },
    { t: 'nota', txt: `Último dato cargado: ${nombreMesLargo(ult).toLowerCase()}${estado ? ` (${estado})` : ''}. Año: de enero a ese mes; los que se suman, la suma; los demás, la media o el dato de cierre.` },
  ];
}

/** La situación a hoy: la foto de hoy (un hotel o todos) y el año hasta hoy. */
export function reporteHoy(hotelId = null) {
  const hoy = hoyISO();
  const per = periodo('hoy');
  const cfg = configReporte('hoy');
  const h = hotelId ? get(hotelId) : null;
  if (hotelId && !h) hotelId = null;
  const conHotel = !hotelId;
  const centro = esCentro(h);
  const out = [];

  if (cfg.situacion) {
    if (h) {
      const dir = direccionDe(hotelId).map((p) => p.data.nombre);
      const uv = ultimaVisita(hotelId);
      const cob = cobertura(hotelId, hoy, hoy);
      const items = [[centro ? 'Dirige el centro' : 'Dirige', dir.length ? dir.join(', ') : 'Sin dirección en Personas']];
      if (!centro) items.push(['Última visita', uv.dias == null ? 'Ninguna' : `${fmtFecha(uv.interaccion.data.fecha)} (${hace(uv.dias)})`, uv.dias == null || uv.dias > 15 ? 'mal' : '']);
      items.push(['Cobertura a hoy', cob.pct == null ? 'Sin personas' : `${cob.pct} % · ${cob.dentro} de ${cob.total} vistas dentro de su umbral`, cob.pct != null && cob.pct < 50 ? 'mal' : '']);
      out.push(seccion('hoy', 'situacion', centro ? 'Centro de operaciones' : 'El hotel', [{ t: 'kv', items }]));
    } else {
      const filas = hoteles().map((x) => {
        const uv = ultimaVisita(x.id);
        const cob = cobertura(x.id, hoy, hoy);
        const venc = tareasPendientes(x.id).filter((t) => t.data.fechaPrevista && t.data.fechaPrevista < hoy).length;
        return [
          x.data.nombre,
          esCentro(x) ? { v: 'no se visita' } : { v: uv.dias == null ? 'sin visitas' : hace(uv.dias), cls: uv.dias == null || uv.dias > 15 ? 'mal' : '' },
          { v: cob.pct == null ? '—' : `${cob.pct} %`, cls: cob.pct != null && cob.pct < 50 ? 'mal' : '' },
          { v: String(venc), cls: venc ? 'mal' : '' },
        ];
      });
      out.push(
        seccion('hoy', 'situacion', 'Los hoteles', [
          filas.length ? { t: 'tabla', cab: ['Hotel', 'Última visita', 'Cobertura', 'Vencidas'], filas, num: true } : nada('Sin hoteles.'),
          { t: 'nota', txt: 'Cobertura: personas con contacto dentro de su umbral (90 días; 30 la dirección). En rojo: más de 15 días sin visita, menos del 50 % o tareas vencidas.' },
        ]),
      );
    }
  }
  if (cfg.animo) {
    const gente = genteDe(hotelId);
    const r = repartoAnimo(gente, hoy);
    const n = preocupan(hotelId).length;
    out.push(
      seccion('hoy', 'animo', 'Ánimo', [
        h ? { t: 'kv', items: [['Lo último marcado', textoReparto(r)]] } : tablaAnimo(null, hoy),
        { t: 'sub', txt: `Te preocupan · ${n}` },
        bloquePreocupan(hotelId),
      ]),
    );
  }
  if (cfg.personas) {
    const gente = hotelId ? personasDe(hotelId) : genteDe(null);
    const claveSin = gente
      .filter((p) => p.data.clave)
      .map((p) => ({ p, c: ultimoContacto(p.id) }))
      .filter(({ p, c }) => c.dias == null || c.dias > umbralContacto(p.id))
      .map(({ p, c }) => ({ txt: `${p.data.nombre} ★`, meta: [quien(p.id, hotelId, conHotel), c.dias == null ? 'sin contacto' : hace(c.dias)].filter(Boolean).join(' · '), cls: 'mal' }));
    const yaClave = new Set(gente.filter((p) => p.data.clave).map((p) => p.id));
    const toca = radarPersonas(hotelId)
      .toca.filter((x) => !yaClave.has(x.persona.id) || x.hito)
      .map((x) => ({
        txt: `${x.persona.data.nombre}${estrella(x.persona)}`,
        meta: [quien(x.persona.id, hotelId, conHotel), x.hito ? `día ${x.hito}` : x.dias == null ? 'sin contacto' : hace(x.dias)].filter(Boolean).join(' · '),
        cls: x.hito ? '' : 'mal',
      }));
    const nuevos = gente
      .map((p) => ({ p, e: diasEnPuesto(p.id) }))
      .filter(({ e }) => e && e.dias <= 90)
      .sort((x, y) => x.e.dias - y.e.dias)
      .map(({ p, e }) => ({ txt: `${p.data.nombre}${estrella(p)}`, meta: [quien(p.id, hotelId || e.asignacion.data.hotelId, conHotel), `día ${e.dias} de 90`].filter(Boolean).join(' · ') }));
    const aniv = aniversarios(hoy, sumarDias(hoy, 30), hotelId).map((x) => ({
      txt: `${x.persona.data.nombre}${estrella(x.persona)}`,
      meta: [conHotel ? nombreHotel(x.hotelId) : '', `${plural(x.anios, 'año', 'años')}`, diaCorto(x.fecha)].filter(Boolean).join(' · '),
    }));
    out.push(
      seccion('hoy', 'personas', 'Personas', [
        { t: 'sub', txt: `Personas clave sin contacto · ${claveSin.length}` },
        lista(recortar(claveSin), 'Ninguna: todas dentro de su umbral.'),
        { t: 'sub', txt: `A quién te toca ver · ${toca.length}` },
        lista(recortar(toca), 'Nadie: todos dentro de su umbral.'),
        { t: 'sub', txt: `Primeros 90 días · ${nuevos.length}` },
        lista(recortar(nuevos), 'Nadie.'),
        { t: 'sub', txt: `Aniversarios de los próximos 30 días · ${aniv.length}` },
        lista(recortar(aniv), 'Ninguno.'),
      ]),
    );
  }
  if (cfg.pendiente) {
    const ps = tareasPendientes(hotelId)
      .map((t) => ({ t, f: t.data.fechaPrevista || '' }))
      .sort((x, y) => (x.f && x.f < hoy ? 0 : 1) - (y.f && y.f < hoy ? 0 : 1) || (x.f || '9999').localeCompare(y.f || '9999'))
      .map(({ t, f }) => {
        const vencida = f && f < hoy;
        const cuando = !f ? 'sin fecha' : vencida ? `venció ${fmtFecha(f)}` : `para el ${fmtFecha(f)}`;
        return { txt: t.data.descripcion, meta: [conHotel ? hotelDeTarea(t)?.data.nombre : '', cuando].filter(Boolean).join(' · '), cls: vencida ? 'mal' : '' };
      });
    const venc = ps.filter((x) => x.cls === 'mal').length;
    out.push(seccion('hoy', 'pendiente', `Lo pendiente · ${ps.length}${venc ? ` (${venc} ${venc === 1 ? 'vencida' : 'vencidas'})` : ''}`, [lista(recortar(ps, 20), 'Nada pendiente.')]));
  }
  if (cfg.indicadores) out.push(seccion('hoy', 'indicadores', hotelId ? 'Indicadores' : 'Indicadores · total BCN', bloquesIndicadoresHoy(hotelId)));
  if (cfg.anio) {
    out.push(
      seccion('hoy', 'anio', `El año ${hoy.slice(0, 4)} hasta hoy`, [
        bloqueCifras(cifras(per.desde, hoy, hotelId)),
        { t: 'nota', txt: `Del 1 de enero al ${fmtFecha(hoy)}.` },
      ]),
    );
  }
  return { tipo: 'hoy', titulo: 'Situación a hoy', sub: `${per.etiqueta} · ${h ? h.data.nombre : 'Todos los hoteles'}`, periodo: per, secciones: out };
}

// ── Género ──────────────────────────────────────────────────────────────────

/** Con menos personas que esto en un grupo no se da el % (para que no se pueda saber de quién se habla). */
export const MIN_PCT = 5;
const CLAVES_GEN = [...GENEROS.map(([k]) => k), ''];
const generoDe = (p) => (GENEROS.some(([k]) => k === p.data.genero) ? p.data.genero : '');
function cuentaGenero(gente) {
  const c = Object.fromEntries(CLAVES_GEN.map((k) => [k, 0]));
  gente.forEach((p) => c[generoDe(p)]++);
  return c;
}
/** % de mujeres sobre las personas con género indicado (null con menos de MIN_PCT). */
function pctMujeres(c) {
  const n = c.mujer + c.hombre + c.otro;
  return n >= MIN_PCT ? Math.round((c.mujer / n) * 100) : null;
}

/** Género: mujeres y hombres por hotel, por nivel y por departamento, y tu atención a cada grupo. Solo cifras. */
export function reporteGenero(hotelId = null) {
  const per = periodo('genero');
  const cfg = configReporte('genero');
  const h = hotelId ? get(hotelId) : null;
  if (hotelId && !h) hotelId = null;
  const hs = h ? [h] : hoteles();
  const gente = genteDe(hotelId);
  const total = cuentaGenero(gente);
  const conOtro = total.otro > 0;
  const conSin = total[''] > 0;
  const obj = objetivoGenero();
  const out = [];
  const colsGen = ['Mujeres', 'Hombres', ...(conOtro ? ['Otro'] : []), ...(conSin ? ['Sin indicar'] : [])];
  const celdasGen = (c) => [c.mujer, c.hombre, ...(conOtro ? [c.otro] : []), ...(conSin ? [c['']] : [])].map((v) => ({ v: String(v) }));
  const celdaPct = (c, conObjetivo) => {
    const pct = pctMujeres(c);
    return { v: pct == null ? '—' : `${pct} %`, cls: conObjetivo && pct != null && pct < obj ? 'mal' : '' };
  };
  const notaSin = conSin ? [{ t: 'nota', txt: `${plural(total[''], 'persona', 'personas')} sin género indicado: ponlo en su ficha (lápiz) o en la plantilla de Personas.` }] : [];

  if (cfg.hoteles) {
    const filas = hs.map((x) => {
      const c = cuentaGenero(personasDe(x.id));
      return [x.data.nombre, ...celdasGen(c), celdaPct(c, false)];
    });
    if (!h && hs.length > 1) filas.push(['Total BCN', ...celdasGen(total), celdaPct(total, false)]);
    out.push(
      seccion('genero', 'hoteles', 'Por hotel', [
        filas.length ? { t: 'tabla', cab: ['Hotel', ...colsGen, '% mujeres'], filas, num: true } : nada('Sin hoteles.'),
        { t: 'nota', txt: `% sobre las personas con género indicado; con menos de ${MIN_PCT}, no se da. En el total, cada persona cuenta una vez.` },
        ...notaSin,
      ]),
    );
  }
  if (cfg.niveles) {
    // Cada puesto de ahora en el ámbito: nivel (dirección del hotel o jefatura) y departamento. Una persona cuenta
    // una vez en cada grupo, aunque esté en varios hoteles.
    const niveles = new Map([['Dirección de hotel', new Map()], ['Jefaturas', new Map()]]);
    const deps = new Map();
    hs.forEach((x) =>
      personasDe(x.id).forEach((p) => {
        const a = asignacionActual(p.id, x.id);
        niveles.get(esDireccion(p.id, x.id) ? 'Dirección de hotel' : 'Jefaturas').set(p.id, p);
        const d0 = fmtPuesto(a?.data.departamento || '');
        const dep = d0 ? d0.charAt(0).toLocaleUpperCase('es') + d0.slice(1) : 'Sin departamento';
        const k = dep.toLocaleLowerCase('es');
        if (!deps.has(k)) deps.set(k, { nombre: dep, gente: new Map() });
        deps.get(k).gente.set(p.id, p);
      }),
    );
    const filaGrupo = (nombre, m) => {
      const c = cuentaGenero([...m.values()]);
      return [nombre, { v: String(c.mujer) }, { v: String(c.hombre) }, celdaPct(c, true)];
    };
    const nivelFilas = [...niveles].filter(([, m]) => m.size).map(([n, m]) => filaGrupo(n, m));
    const depFilas = [...deps.values()].sort((a, b) => b.gente.size - a.gente.size || a.nombre.localeCompare(b.nombre, 'es')).map((d) => filaGrupo(d.nombre, d.gente));
    out.push(
      seccion('genero', 'niveles', 'Por nivel y departamento', [
        { t: 'sub', txt: 'Por nivel' },
        nivelFilas.length ? { t: 'tabla', cab: ['Nivel', 'Mujeres', 'Hombres', '% mujeres'], filas: nivelFilas, num: true } : nada('Nadie en Personas.'),
        { t: 'sub', txt: 'Por departamento' },
        depFilas.length ? { t: 'tabla', cab: ['Departamento', 'Mujeres', 'Hombres', '% mujeres'], filas: depFilas, num: true } : nada('Nadie en Personas.'),
        { t: 'nota', txt: `Objetivo: ${obj} % de mujeres (se cambia en «Configurar»). En rojo, por debajo. Con menos de ${MIN_PCT} personas con género indicado, sin %.` },
      ]),
    );
  }
  if (cfg.atencion) {
    const hoy = hoyISO();
    const desde = sumarDias(hoy, -89);
    const grupos = CLAVES_GEN.filter((k) => total[k] > 0);
    const de = (k) => gente.filter((p) => generoDe(p) === k);
    const nombreG = (k) => (k ? GENEROS.find(([g]) => g === k)[1] : 'Sin indicar');
    const contacto = grupos.map((k) => {
      const ps = de(k);
      const ints = ps.reduce((n, p) => n + intsDePersona(p.id).filter((i) => !esVisita(i) && i.data.fecha >= desde && i.data.fecha <= hoy).length, 0);
      const dentro = ps.filter((p) => {
        const c = ultimoContacto(p.id).dias;
        return c != null && c <= umbralContacto(p.id);
      }).length;
      const pct = ps.length >= MIN_PCT ? Math.round((dentro / ps.length) * 100) : null;
      return [nombreG(k), { v: String(ps.length) }, { v: (ints / ps.length).toLocaleString('es-ES', { maximumFractionDigits: 1 }) }, { v: pct == null ? `${dentro} de ${ps.length}` : `${pct} %`, cls: pct != null && pct < 50 ? 'mal' : '' }];
    });
    const semaforo = grupos.map((k) => {
      const ps = de(k);
      const r = repartoAnimo(ps, hoy);
      return [nombreG(k), { v: String(ps.filter((p) => p.data.clave).length) }, { v: String(r.bien) }, { v: String(r.regular) }, { v: String(r.preocupa), cls: r.preocupa ? 'mal' : '' }];
    });
    out.push(
      seccion('genero', 'atencion', 'Tu atención por género', [
        grupos.length ? { t: 'tabla', cab: ['Género', 'Personas', 'Interacciones por persona (90 días)', 'Vistas a tiempo'], filas: contacto, num: true } : nada('Nadie en Personas.'),
        ...(grupos.length ? [{ t: 'tabla', cab: ['Género', 'Clave', 'Bien', 'Regular', 'Me preocupa'], filas: semaforo, num: true }] : []),
        { t: 'nota', txt: `Interacciones de los últimos 90 días, sin contar las visitas. Vistas a tiempo: con contacto dentro de su umbral (con menos de ${MIN_PCT}, cuántas de cuántas). El semáforo, lo último marcado.` },
      ]),
    );
  }
  return { tipo: 'genero', titulo: 'Género', sub: `${per.etiqueta} · ${h ? h.data.nombre : 'Todos los hoteles'}`, periodo: per, secciones: out };
}

/** Actividad de una semana (de lunes a domingo) o de un mes, en todos los hoteles o en uno. */
export function reporteActividad(tipo, ref, hotelId = null) {
  const per = periodo(tipo, ref);
  const cfg = configReporte(tipo);
  const conHotel = !hotelId;
  const ints = intsEn(per.desde, per.hasta, hotelId);
  const ambito = hotelId ? nombreHotel(hotelId) : 'Todos los hoteles';
  const out = [];
  const mensual = tipo === 'mensual';
  const sig = periodo(tipo, moverPeriodo(tipo, per.ref, 1));

  if (cfg.cifras) {
    const c = cifras(per.desde, per.hasta, hotelId);
    let prev = null;
    let et = '';
    if (mensual && cfg.comparacion) {
      const ant = periodo('mensual', moverMes(per.ref, -1));
      prev = cifras(ant.desde, ant.hasta, hotelId);
      et = `vs ${MESES_C[Number(ant.ref.slice(5, 7)) - 1]}`;
    }
    out.push(seccion(tipo, 'cifras', 'Cifras', [bloqueCifras(c, prev, et), ...(per.actual ? [{ t: 'nota', txt: `${mensual ? 'Mes' : 'Semana'} en curso: hasta hoy.` }] : [])]));
  }
  if (cfg.visitas) out.push(seccion(tipo, 'visitas', `Visitas · ${ints.filter(esVisita).length}`, [bloqueVisitas(ints)]));
  if (cfg.hoteles) out.push(seccion(tipo, 'hoteles', hotelId ? 'Interacciones y a quién viste' : 'Por hotel', bloquesPorHotel(ints)));
  if (mensual && cfg.cobertura) {
    const hs = hotelId ? [get(hotelId)].filter(Boolean) : hoteles();
    const filas = hs.map((h) => {
      const c = cobertura(h.id, per.desde, per.hasta);
      return [
        h.data.nombre,
        { v: c.pct == null ? '—' : `${c.pct} %`, cls: c.pct != null && c.pct < 50 ? 'mal' : '' },
        { v: `${c.dentro} de ${c.total}` },
        { v: esCentro(h) ? 'no se visita' : c.maxSinVisita == null ? 'sin visitas' : plural(c.maxSinVisita, 'día', 'días'), cls: !esCentro(h) && (c.maxSinVisita == null || c.maxSinVisita > 15) ? 'mal' : '' },
      ];
    });
    out.push(
      seccion(tipo, 'cobertura', 'Cobertura', [
        filas.length ? { t: 'tabla', cab: ['Hotel', 'Vistas a tiempo', 'Personas', 'Máx. sin visita'], filas, num: true } : nada('Sin hoteles.'),
        { t: 'nota', txt: `Vistas a tiempo: con contacto dentro de su umbral (90 días; 30 la dirección) ${per.actual ? 'a día de hoy' : `a ${fmtFecha(per.hasta)}`}. Máx. sin visita: los días seguidos sin visita más largos del mes (más de 15, en rojo).` },
      ]),
    );
  }
  if (cfg.tareas) out.push(seccion(tipo, 'tareas', 'Tareas', bloquesTareas(per.desde, per.hasta, hotelId, conHotel)));
  if (mensual && cfg.indicadores) out.push(seccion(tipo, 'indicadores', hotelId ? 'Indicadores del mes' : 'Indicadores del mes · total BCN', bloquesIndicadores(hotelId, per.ref)));
  if (cfg.animo) {
    const gente = genteDe(hotelId);
    const fin = per.hasta < hoyISO() ? per.hasta : hoyISO();
    const bloques = mensual
      ? [tablaAnimo(hotelId, fin, finDeMes(moverMes(per.ref, -1))), { t: 'nota', txt: `Lo último marcado ${per.actual ? 'a hoy' : `a ${fmtFecha(per.hasta)}`}; ▲▼ frente a fin del mes anterior.` }]
      : [{ t: 'kv', items: [[per.actual ? 'A hoy' : 'Al acabar la semana', textoReparto(repartoAnimo(gente, fin))]] }];
    // Te preocupan: en el periodo en curso, como en el resto de la app; en uno pasado, como estaba al acabar.
    const pre = per.actual ? { n: preocupan(hotelId).length, bloque: bloquePreocupan(hotelId) } : bloquePreocupanA(gente, fin, hotelId);
    out.push(
      seccion(tipo, 'animo', 'Ánimo', [
        ...bloques,
        ...cambiosAnimo(gente, per.desde, per.hasta, hotelId),
        { t: 'sub', txt: `Te preocupan${per.actual ? '' : ` a ${fmtFecha(fin)}`} · ${pre.n}` },
        pre.bloque,
      ]),
    );
  }
  if (cfg.viene) out.push(seccion(tipo, 'viene', `Lo que viene ${mensual ? `en ${MESES[Number(sig.ref.slice(5, 7)) - 1]}` : 'la semana próxima'}`, bloquesViene(sig.desde, sig.hasta, hotelId)));
  if (cfg.interacciones) out.push(seccion(tipo, 'interacciones', `Interacciones · ${ints.length}`, [bloqueInteracciones(ints, conHotel)]));
  if (mensual && cfg.claveSin) {
    const xs = personasDe(hotelId)
      .filter((p) => p.data.clave && (!hotelId ? hotelesDe(p.id).length : true))
      .map((p) => ({ p, c: ultimoContacto(p.id) }))
      .filter(({ p, c }) => c.dias == null || c.dias > umbralContacto(p.id))
      .map(({ p, c }) => ({ txt: `${p.data.nombre} ★`, meta: [quien(p.id, hotelId, conHotel), c.dias == null ? 'sin contacto' : hace(c.dias)].filter(Boolean).join(' · '), cls: 'mal' }));
    out.push(seccion(tipo, 'claveSin', `Personas clave sin contacto · ${xs.length}`, [lista(xs, 'Ninguna: todas dentro de su umbral.')]));
  }
  return {
    tipo,
    titulo: mensual ? 'Actividad mensual' : 'Actividad semanal',
    sub: `${per.etiqueta}${per.actual ? ' · en curso' : ''} · ${ambito}`,
    periodo: per,
    secciones: out,
  };
}

/** El reporte que toque. `opc`: { ref, hotelId }. */
export function reporte(tipo, { ref, hotelId = null } = {}) {
  if (tipo === 'hoy') return reporteHoy(hotelId);
  if (tipo === 'genero') return reporteGenero(hotelId);
  return reporteActividad(tipo, ref, hotelId);
}

// ── Texto (para copiar o compartir) ─────────────────────────────────────────

const celdaTxt = (c) => (typeof c === 'object' && c ? c.v : String(c ?? ''));

/** El reporte en texto plano, para pegarlo en un correo o en Teams. */
export function textoReporte(m, { autor: firma = '' } = {}) {
  const L = [m.titulo.toUpperCase(), m.sub, ''];
  m.secciones.forEach((s) => {
    L.push(`${s.titulo.toUpperCase()}${s.privado ? ' (solo para ti)' : ''}`);
    s.bloques.forEach((b) => {
      if (b.t === 'sub') L.push(`${b.txt}:`);
      else if (b.t === 'nada' || b.t === 'nota') L.push(b.txt);
      else if (b.t === 'kv') b.items.forEach(([k, v]) => L.push(`· ${k}: ${v}`));
      else if (b.t === 'cifras') b.items.forEach((x) => L.push(`· ${x.l}: ${x.v}${x.d ? ` (${x.d.txt} ${x.d.vs})` : ''}`));
      else if (b.t === 'lista')
        b.items.forEach((x) => {
          L.push(`· ${x.txt}${x.meta ? ` — ${x.meta}` : ''}`);
          if (x.sub) L.push(`  ${x.sub}`);
        });
      else if (b.t === 'tabla')
        b.filas.forEach((f) => L.push(`· ${celdaTxt(f[0])}: ${f.slice(1).map((c, k) => `${b.cab[k + 1].toLowerCase()} ${celdaTxt(c)}`).join(' · ')}`));
    });
    L.push('');
  });
  L.push(`BCN Radar · ${fmtFecha(hoyISO())}${firma ? ` · ${firma}` : ''}`);
  return L.join('\n');
}

