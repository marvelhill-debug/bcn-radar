// Reportes: situación a hoy (foto de hoy y el año hasta hoy), actividad semanal (de lunes a domingo), actividad
// mensual y género. Aquí solo se calculan: cada reporte es un modelo (título, periodo y secciones con bloques de
// datos) que la vista pinta como página (para leer o imprimir) y como texto (para copiar o compartir).
// Qué secciones salen se configura por reporte y viaja al sincronizar (registros rep_hoy, rep_semanal,
// rep_mensual y rep_genero). Solo cuenta lo que ya ha pasado: lo que tiene fecha futura no es visita ni contacto.
// El ánimo (el semáforo de «¿Cómo lo ves?») va como sección en cada reporte, marcada «Solo para ti».

import { get, list, save } from './store.js';
import {
  hoteles, personasDe, interaccionesDe, tituloInteraccion, hotelDeTarea, tareasPendientes, ultimaVisita,
  ultimoContacto, umbralContacto, radarPersonas, direccionDe, asignacionActual, hotelesDe, diasEnPuesto, aniversariosTodos, cumpleanos,
  preocupan, semanaDe, sumarDias, esDireccion, termometroA, intsDePersona, caducidadTermo,
} from './consultas.js';
import { TIPO_VISITA, tipoInteraccion, esCentro, HITOS_NUEVO, fmtPuesto, nombreTermometro, GENEROS, PIE_CONFIDENCIAL } from './schema.js';
import { visibles, comparar, infoPeriodo, fmt, fmtDelta, juicio, series, comparaConBcn, periodos, nombreMes } from './indicadores.js';
import { hoyISO, parseISODate, toISODate, fmtFecha, plural } from '../ui.js';
import { VERSION_CORTA } from './version.js';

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
  visitas: 'Visitas: qué hotel y qué día',
  hoteles: 'Por hotel: la visita y a quién viste (con el color de su semáforo)',
  tareas: 'Tareas: hechas y vencidas, con sus días de retraso',
  interacciones: 'Lista de interacciones con su asunto',
};

export const SECCIONES = {
  hoy: [
    ['situacion', 'El hotel: quién lo dirige, última visita y cobertura a hoy (con todos, el tablero: lo más urgente arriba)', true],
    ['animo', 'Qué necesita el equipo: el índice, el equipo en bolitas (con todos, el semáforo por hotel), lo que dicen los datos y quién necesita apoyo', true],
    ['personas', 'Personas: clave sin contacto, a quién te toca ver, primeros 90 días, aniversarios y cumpleaños de los próximos 30 días', true],
    ['pendiente', 'Lo pendiente: lo vencido por antigüedad y lo que está por vencer', true],
    ['indicadores', 'Indicadores: tarjetas con el último dato frente al objetivo, el año y 12 meses', true],
    ['anio', 'El año hasta hoy: visitas, interacciones y personas, mes a mes', true],
  ],
  semanal: [
    ['cifras', 'Cifras: visitas, interacciones y personas, los 7 días y los hoteles que has tocado', true],
    ['visitas', COMUNES.visitas, true],
    ['hoteles', COMUNES.hoteles, true],
    ['tareas', COMUNES.tareas, true],
    ['animo', 'Qué necesita el equipo: el índice al acabar la semana y quién necesita apoyo', true],
    ['viene', 'Lo que viene la semana próxima: tareas, días 30/60/90, aniversarios y cumpleaños, día a día', true],
    ['datos', 'Lo que dicen los datos de la semana', true],
    ['interacciones', COMUNES.interacciones, false],
  ],
  mensual: [
    ['cifras', 'Portada: el titular del mes y las cifras con sus 6 últimos meses', true],
    ['comparacion', 'Comparación con el mes anterior (▲▼)', true],
    ['visitas', 'Visitas: el mes en un calendario y qué hotel qué día', true],
    ['hoteles', COMUNES.hoteles, true],
    ['cobertura', 'Cobertura: personas vistas dentro de su umbral y máximo de días sin visita, por hotel', true],
    ['tareas', COMUNES.tareas, true],
    ['indicadores', 'Indicadores del mes: tarjetas con 12 meses frente al objetivo', true],
    ['animo', 'Qué necesita el equipo: el índice, el semáforo por hotel, 8 semanas en un mapa de calor y quién necesita apoyo', true],
    ['viene', 'Lo que viene el mes próximo: tareas, días 30/60/90, aniversarios y cumpleaños', true],
    ['datos', 'Lo que dicen los datos del mes', true],
    ['interacciones', COMUNES.interacciones, false],
    ['claveSin', 'Personas clave sin contacto, frente a su umbral', false],
  ],
  genero: [
    ['numero', 'El número: % de mujeres frente al objetivo', true],
    ['niveles', 'Pirámide por nivel (dirección y jefaturas) y los departamentos', true],
    ['antiguedad', 'Pirámide por años en el puesto', true],
    ['hoteles', 'Por hotel: % de mujeres frente al objetivo', true],
    ['atencion', 'Tu atención por género: contacto, vistas a tiempo y quién necesita apoyo', true],
    ['datos', 'Lo que dicen los datos', true],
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
/** «14 años en la compañía» o «5 años en Hotel Alfa». */
const dondeAniv = (x) => `${plural(x.anios, 'año', 'años')} en ${x.tipo === 'antig' ? 'la compañía' : nombreHotel(x.hotelId)}`;

function delta(cur, prev, etiqueta) {
  if (prev == null) return null;
  const d = cur - prev;
  return { txt: `${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${d ? Math.abs(d) : ''}`.trim(), signo: Math.sign(d), vs: etiqueta };
}

function bloqueCifras(c, prev = null, etiquetaPrev = '', seis = null) {
  const it = (l, k) => ({ l, v: String(c[k]), d: prev ? delta(c[k], prev[k], etiquetaPrev) : null, ...(seis ? { serie: seis.map((x) => x[k]) } : {}) });
  return {
    t: 'cifras',
    items: [it('Visitas', 'visitas'), it('Interacciones', 'interacciones'), it('Personas distintas', 'personas')],
  };
}

function bloqueVisitas(ints) {
  return lista(ints.filter(esVisita).map((i) => ({ txt: nombreHotel(i.data.hotelId), meta: diaCorto(i.data.fecha) })), 'Ninguna visita.');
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
  const aniv = aniversariosTodos(a, b, hotelId).map((x) => ({ txt: `${x.persona.data.nombre}${estrella(x.persona)} · ${dondeAniv(x)}`, meta: diaCorto(x.fecha) }));
  const cumples = cumpleanos(a, b, hotelId).map((x) => ({ txt: `${x.persona.data.nombre}${estrella(x.persona)}${x.anios == null ? '' : ` · ${plural(x.anios, 'año', 'años')}`}`, meta: [quien(x.persona.id, hotelId, conHotel), diaCorto(x.fecha)].filter(Boolean).join(' · ') }));
  return [
    { t: 'sub', txt: `Tareas que vencen · ${tareas.length}` },
    lista(tareas, 'Ninguna.'),
    { t: 'sub', txt: `Primeros 90 días · ${hitos.length}` },
    lista(hitos.map(({ txt, meta }) => ({ txt, meta })), 'Nadie llega al día 30, 60 o 90.'),
    { t: 'sub', txt: `Aniversarios · ${aniv.length}` },
    lista(aniv, 'Ninguno.'),
    { t: 'sub', txt: `Cumpleaños · ${cumples.length}` },
    lista(cumples, 'Ninguno.'),
  ];
}

function bloqueInteracciones(ints, conHotel) {
  return lista(
    ints.map((i) => ({ txt: tituloInteraccion(i), meta: [diaCorto(i.data.fecha), tipoInteraccion(i.data.tipo), conHotel ? nombreHotel(i.data.hotelId) : ''].filter(Boolean).join(' · ') })),
    'Ninguna interacción.',
  );
}

/**
 * Fuera de la app (copiar, compartir, imprimir), quién necesita apoyo sale sin nombres: solo cuántas personas
 * y, con todos los hoteles, cuántas en cada uno. «3 personas necesitan apoyo — 2 en Hotel Alfa · 1 en Hotel Beta»
 */
export function resumenApoyo(personas, hotelId = null) {
  if (!personas.length) return { t: 'lista', items: [{ txt: 'Nadie necesita apoyo.' }] };
  const porHotel = new Map();
  if (!hotelId)
    personas.forEach((p) =>
      hotelesDe(p.id).forEach((h) => {
        const n = nombreHotel(h);
        porHotel.set(n, (porHotel.get(n) || 0) + 1);
      }),
    );
  const meta = [...porHotel].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).map(([h, n]) => `${n} en ${h}`).join(' · ');
  return { t: 'lista', items: [{ txt: personas.length === 1 ? '1 persona necesita apoyo' : `${personas.length} personas necesitan apoyo`, meta, cls: 'mal' }] };
}
/** Un bloque con su versión sin nombres para fuera de la app. */
const conAnon = (bloque, anon) => ({ ...bloque, anon });

function bloquePreocupan(hotelId) {
  const conHotel = !hotelId;
  const xs = preocupan(hotelId);
  return conAnon(
    lista(
      xs.map(({ persona: p, dias }) => {
        const c = ultimoContacto(p.id).dias;
        const despues = c != null && c < dias ? `último contacto ${hace(c)}` : dias >= 15 ? 'sin contacto desde entonces' : '';
        return { txt: `${p.data.nombre}${estrella(p)}`, meta: [quien(p.id, hotelId, conHotel), `marcado ${hace(dias)}`, despues].filter(Boolean).join(' · '), cls: 'mal' };
      }),
      'Nadie: lo último marcado de cada persona no es «Necesita apoyo».',
    ),
    resumenApoyo(xs.map((x) => x.persona), hotelId),
  );
}

// ── Ánimo (el semáforo de «¿Cómo lo ves?») ──────────────────────────────────

const termoHasta = termometroA;
/** Cuántos bien, regular, preocupa y sin marcar hay en un grupo de personas a un día. */
function repartoAnimo(gente, ref) {
  const r = { bien: 0, regular: 0, preocupa: 0, sin: 0 };
  gente.forEach((p) => r[termoHasta(p.id, ref)?.valor || 'sin']++);
  return r;
}

/** Quién necesitaba apoyo a un día (lo último marcado hasta ese día, sin caducar, es «Necesita apoyo»). */
function bloquePreocupanA(gente, ref, hotelId) {
  const xs = gente
    .map((p) => ({ p, t: termoHasta(p.id, ref) }))
    .filter(({ t }) => t?.valor === 'preocupa')
    .sort((a, b) => b.t.fecha.localeCompare(a.t.fecha) || a.p.data.nombre.localeCompare(b.p.data.nombre, 'es'));
  return {
    n: xs.length,
    bloque: conAnon(
      lista(
        xs.map(({ p, t }) => ({ txt: `${p.data.nombre}${estrella(p)}`, meta: [quien(p.id, hotelId, !hotelId), `marcado el ${fmtFecha(t.fecha)}`].filter(Boolean).join(' · '), cls: 'mal' })),
        'Nadie.',
      ),
      resumenApoyo(xs.map((x) => x.p), hotelId),
    ),
  };
}
/** Personas de un hotel (o de todos, sin repetir): las de ahora. */
const genteDe = (hotelId) => (hotelId ? personasDe(hotelId) : [...new Map(hoteles().flatMap((h) => personasDe(h.id)).map((p) => [p.id, p])).values()]);

/** Índice del equipo: 0 a 100 sobre las personas marcadas (todo en orden 100, seguir de cerca 50, necesita apoyo 0). */
export function indiceAnimo(r) {
  const n = r.bien + r.regular + r.preocupa;
  return n ? Math.round((r.bien * 100 + r.regular * 50) / n) : null;
}
/**
 * Grupos pequeños: con menos de 5 personas no se da el reparto (ni el mosaico) y con menos de 5 marcadas no se
 * da el índice, para que no se pueda saber quién es quién.
 */
// Las pruebas hechas con equipos pequeños lo bajan con globalThis.__bcnMinGrupo (en la app, siempre 5).
export const MIN_GRUPO = Number(globalThis.__bcnMinGrupo) || 5;
// Las frases, además, nunca con menos de 3 personas (con menos no dicen nada).
const MIN_FRASE = Math.max(3, MIN_GRUPO);
const marcadasDe = (r) => r.bien + r.regular + r.preocupa;
/** El índice solo con al menos MIN_GRUPO personas marcadas (si no, null). */
export const indiceSeguro = (r) => (marcadasDe(r) >= MIN_GRUPO ? indiceAnimo(r) : null);
/** El índice de todo el equipo (o de un hotel) a un día: lo último marcado hasta ese día. */
export const indiceEn = (fecha, hotelId = null) => indiceSeguro(repartoAnimo(genteDe(hotelId), fecha));
/** Las fechas de 8 semanas que acaban en `ref` (la última, `ref`; las otras, de 7 en 7 días hacia atrás). */
const ochoSemanas = (ref, n = 8) => Array.from({ length: n }, (_, k) => sumarDias(ref, -7 * (n - 1 - k)));

/** El índice de un grupo a un día, con su reparto, ▲▼ frente a otro día y cómo ha ido en 8 semanas. */
function bloqueIndice(gente, ref, { antes = null, vs = '' } = {}) {
  const r = repartoAnimo(gente, ref);
  const valor = indiceSeguro(r);
  const prev = antes ? indiceSeguro(repartoAnimo(gente, antes)) : null;
  return {
    t: 'indice',
    valor,
    delta: valor != null && prev != null ? valor - prev : null,
    vs,
    serie: ochoSemanas(ref).map((f) => indiceSeguro(repartoAnimo(gente, f))),
    reparto: gente.length >= MIN_GRUPO ? r : null,
    total: gente.length,
    marcadas: marcadasDe(r),
    min: MIN_GRUPO,
  };
}

/** El semáforo de cada hotel a un día: barra con su reparto y su índice; lo que más preocupa, arriba. */
function bloqueSemaforo(hs, ref) {
  const filas = hs
    .map((h) => {
      const r = repartoAnimo(personasDe(h.id), ref);
      const n = r.bien + r.regular + r.preocupa + r.sin;
      // Menos de 5 personas: sin reparto ni índice (solo cuántas son).
      return n < MIN_GRUPO ? { nombre: h.data.nombre, bien: 0, regular: 0, preocupa: 0, sin: 0, n, pocos: true, indice: null } : { nombre: h.data.nombre, ...r, n, indice: indiceSeguro(r) };
    })
    .filter((f) => f.n)
    .sort((a, b) => !!a.pocos - !!b.pocos || (a.indice ?? 999) - (b.indice ?? 999) || b.preocupa - a.preocupa || a.nombre.localeCompare(b.nombre, 'es'));
  return filas.length ? { t: 'semaforo', filas, min: MIN_GRUPO } : nada('Sin personas.');
}

/** El departamento de una persona en un hotel: { k (para agrupar), nombre }. */
function departamentoDe(pid, hotelId) {
  const d0 = fmtPuesto(asignacionActual(pid, hotelId)?.data.departamento || '');
  const nombre = d0 ? d0.charAt(0).toLocaleUpperCase('es') + d0.slice(1) : 'Sin departamento';
  return { k: nombre.toLocaleLowerCase('es'), nombre };
}

/** Una bolita por persona (su color, lo último marcado): con todos, una fila por hotel; con uno, por departamento. */
function bloqueMosaico(hotelId, ref) {
  const orden = { preocupa: 0, regular: 1, bien: 2, '': 3 };
  const punto = (p) => {
    const e = diasEnPuesto(p.id);
    return { v: termoHasta(p.id, ref)?.valor || '', clave: !!p.data.clave, nuevo: !!(e && e.dias <= 90), nombre: p.data.nombre };
  };
  const fila = (nombre, ps) => {
    const puntos = ps.map(punto).sort((a, b) => orden[a.v] - orden[b.v] || a.nombre.localeCompare(b.nombre, 'es'));
    const r = { bien: 0, regular: 0, preocupa: 0 };
    puntos.forEach((x) => x.v && r[x.v]++);
    return { nombre, puntos, indice: indiceSeguro(r) };
  };
  let filas;
  if (hotelId) {
    const deps = new Map();
    personasDe(hotelId).forEach((p) => {
      const d = departamentoDe(p.id, hotelId);
      if (!deps.has(d.k)) deps.set(d.k, { nombre: d.nombre, ps: [] });
      deps.get(d.k).ps.push(p);
    });
    filas = [...deps.values()].map((d) => fila(d.nombre, d.ps));
  } else filas = hoteles().map((h) => fila(h.data.nombre, personasDe(h.id)));
  filas = filas.filter((f) => f.puntos.length);
  // Los grupos de menos de 5 se juntan en uno; si aun así no llegan a 5, no salen.
  const pequenos = filas.filter((f) => f.puntos.length < MIN_GRUPO);
  filas = filas.filter((f) => f.puntos.length >= MIN_GRUPO);
  const juntos = pequenos.flatMap((f) => f.puntos);
  let fuera = 0;
  if (juntos.length >= MIN_GRUPO) {
    const r = { bien: 0, regular: 0, preocupa: 0 };
    juntos.forEach((x) => x.v && r[x.v]++);
    filas.push({ nombre: hotelId ? 'Resto de departamentos' : 'Resto de hoteles', puntos: juntos.sort((a, b) => orden[a.v] - orden[b.v] || a.nombre.localeCompare(b.nombre, 'es')), indice: indiceSeguro(r), resto: true });
  } else fuera = juntos.length;
  filas.sort((a, b) => !!a.resto - !!b.resto || (a.indice ?? 999) - (b.indice ?? 999) || a.nombre.localeCompare(b.nombre, 'es'));
  if (!filas.length) return nada(fuera ? `Menos de ${MIN_GRUPO} personas: el mosaico no se da, para que no se pueda saber quién es quién.` : 'Sin personas.');
  return { t: 'mosaico', porDepartamento: !!hotelId, filas, fuera, min: MIN_GRUPO };
}

/** El índice de cada hotel en 8 semanas (hasta `ref`): un mapa de calor. */
function bloqueCalor(hs, ref) {
  const fechas = ochoSemanas(ref);
  const filas = hs
    .map((h) => ({ nombre: h.data.nombre, valores: fechas.map((f) => indiceSeguro(repartoAnimo(personasDe(h.id), f))) }))
    .filter((f) => f.valores.some((v) => v != null));
  if (!filas.length) return nada('Todavía no hay semáforos marcados en estas 8 semanas.');
  return { t: 'calor', fechas, etiquetas: fechas.map((f) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`), filas };
}

/** «A, B y C» */
const enumerar = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);

/**
 * Lo que dicen los datos del ánimo, a hoy: frases que salen de reglas fijas sobre tus datos (nada sale de
 * fuera de la app). Cada regla solo habla si hay algo que decir y con gente suficiente; como mucho, 5.
 * → [{ ic, b (lo importante), txt, cls ('mal' | 'ok' | ''), acc (qué hacer) }]
 */
export function frasesAnimo(hotelId = null) {
  const hoy = hoyISO();
  const gente = genteDe(hotelId);
  const marcado = (p) => termoHasta(p.id, hoy);
  const out = [];
  // 1. Alguien con «Necesita apoyo» y sin hablar desde entonces (el que más tiempo lleva).
  const rojos = preocupan(hotelId).filter(({ persona: p, dias }) => {
    const c = ultimoContacto(p.id).dias;
    return dias >= 14 && (c == null || c >= dias);
  });
  if (rojos.length) {
    const x = rojos.reduce((m, y) => (y.dias > m.dias ? y : m));
    const mas = rojos.length > 1 ? ` (y ${plural(rojos.length - 1, 'persona más', 'personas más')})` : '';
    out.push({
      ic: '⏳',
      b: `${x.persona.data.nombre} lleva ${x.dias} días con «Necesita apoyo»`,
      // Fuera de la app (copiar, compartir, imprimir), sin el nombre.
      bAnon: `${rojos.length > 1 ? `${rojos.length} personas llevan` : 'Una persona lleva'} ${rojos.length > 1 ? 'hasta ' : ''}${x.dias} días con «Necesita apoyo»`,
      txt: `y no has vuelto a hablar desde entonces${mas}.`,
      txtAnon: 'y no has vuelto a hablar desde entonces.',
      cls: 'mal',
      acc: x.persona.data.clave ? 'Te toca: es persona clave.' : '',
    });
  }
  // 2. Un hotel concentra a la mayoría de quien necesita apoyo.
  if (!hotelId) {
    const total = preocupan(null).length;
    const porHotel = hoteles().map((h) => ({ h, n: preocupan(h.id).length })).sort((a, b) => b.n - a.n);
    if (total >= 2 && porHotel[0]?.n >= 2 && porHotel[0].n / total >= 0.5)
      out.push({ ic: '🔥', b: `${porHotel[0].h.data.nombre} concentra ${porHotel[0].n} de las ${total} personas que necesitan apoyo.`, txt: '', cls: 'mal' });
  }
  // 3. Hoteles con gente y ningún semáforo.
  if (!hotelId) {
    const ciegos = hoteles().filter((h) => {
      const ps = personasDe(h.id);
      return ps.length >= MIN_PCT && !ps.some(marcado);
    });
    if (ciegos.length === 1) out.push({ ic: '👀', b: `${ciegos[0].data.nombre}: ${personasDe(ciegos[0].id).length} personas y ninguna con semáforo.`, txt: 'No sabes cómo están.', cls: '' });
    else if (ciegos.length > 1) out.push({ ic: '👀', b: `${ciegos.length} hoteles sin ningún semáforo:`, txt: `${enumerar(ciegos.map((h) => h.data.nombre))}.`, cls: '' });
  }
  // 4. El departamento más tocado (seguir de cerca o necesita apoyo).
  const deps = new Map();
  (hotelId ? [get(hotelId)] : hoteles()).filter(Boolean).forEach((h) =>
    personasDe(h.id).forEach((p) => {
      const t = marcado(p);
      if (!t) return;
      const d = departamentoDe(p.id, h.id);
      if (d.k === 'sin departamento') return;
      if (!deps.has(d.k)) deps.set(d.k, { nombre: d.nombre, ps: new Map(), hs: new Set() });
      deps.get(d.k).ps.set(p.id, t.valor);
      deps.get(d.k).hs.add(h.id);
    }),
  );
  const tocado = [...deps.values()]
    .map((d) => ({ ...d, n: d.ps.size, mal: [...d.ps.values()].filter((v) => v !== 'bien').length }))
    .filter((d) => d.n >= MIN_FRASE && d.mal / d.n >= 0.6)
    .sort((a, b) => b.mal / b.n - a.mal / a.n || b.n - a.n)[0];
  if (tocado) out.push({ ic: '🧩', b: `${tocado.nombre} es el departamento más tocado:`, txt: `${tocado.mal} de ${tocado.n} necesitan seguimiento o apoyo${!hotelId && tocado.hs.size > 1 ? `, en ${tocado.hs.size} hoteles` : ''}.`, cls: 'mal' });
  // 5. Los nuevos (primeros 90 días) frente al resto.
  const conTermo = gente.map((p) => ({ p, t: marcado(p) })).filter((x) => x.t);
  const idxDe = (xs) => {
    const r = { bien: 0, regular: 0, preocupa: 0 };
    xs.forEach((x) => r[x.t.valor]++);
    return indiceAnimo(r);
  };
  const esNuevo = (p) => {
    const e = diasEnPuesto(p.id);
    return !!(e && e.dias <= 90);
  };
  const nuevos = conTermo.filter((x) => esNuevo(x.p));
  const veteranos = conTermo.filter((x) => !esNuevo(x.p));
  if (nuevos.length >= MIN_FRASE && veteranos.length >= MIN_FRASE) {
    const [a, b2] = [idxDe(nuevos), idxDe(veteranos)];
    if (Math.abs(a - b2) >= 15) out.push({ ic: '🌱', b: `Los nuevos lo llevan ${a < b2 ? 'peor' : 'mejor'}:`, txt: `índice ${a} en sus primeros 90 días; el resto, ${b2}.`, cls: a < b2 ? 'mal' : 'ok' });
  }
  // 6. La dirección frente a las jefaturas.
  const dir = conTermo.filter((x) => esDireccion(x.p.id));
  const jef = conTermo.filter((x) => !esDireccion(x.p.id));
  if (dir.length >= MIN_FRASE && jef.length >= MIN_FRASE) {
    const [a, b2] = [idxDe(dir), idxDe(jef)];
    if (Math.abs(a - b2) >= 15) out.push({ ic: '🧭', b: `La dirección está ${a > b2 ? 'mejor' : 'peor'} que las jefaturas:`, txt: `${a} frente a ${b2}.`, cls: a > b2 ? '' : 'mal' });
  }
  // 7. Marcas que caducan en los próximos 7 días (cada una vale lo que diga Ajustes → Privacidad).
  const pronto = conTermo.filter((x) => caducidadTermo() - diasEntre(x.t.fecha, hoy) <= 7).length;
  if (pronto) out.push({ ic: '🕰️', b: `${plural(pronto, 'marca caduca', 'marcas caducan')} en los próximos 7 días:`, txt: 'si sigue haciendo falta, vuelve a marcarla en la próxima interacción.', cls: '' });
  // 8. Todo en orden.
  const r = repartoAnimo(gente, hoy);
  if (!out.length && marcadasDe(r) >= MIN_FRASE && !r.preocupa && indiceAnimo(r) >= 75)
    out.push({ ic: '✅', b: 'Nadie necesita apoyo ahora mismo', txt: `y el índice está en ${indiceAnimo(r)}.`, cls: 'ok' });
  return out.slice(0, 5);
}
const bloqueFrases = (items, vacio = 'Nada que destacar.') => (items.length ? { t: 'frases', items } : { t: 'nota', txt: vacio });

// ── Bloques visuales de A hoy, semanal y mensual ───────────────────────────
// Cada uno lleva los datos ya calculados; la vista los pinta (reportes-graficos.js) y textoBloque los pasa a texto.

const DIAS_C = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const UMBRAL_VISITA = 15;
/** «Xavi Ros» → «XR» (para las bolitas con iniciales). */
const iniciales = (nombre) =>
  String(nombre || '?')
    .split(/\s+/)
    .filter((w) => w && !/^(de|del|la|las|los|y|i)$/i.test(w))
    .slice(0, 2)
    .map((w) => w.charAt(0).toLocaleUpperCase('es'))
    .join('') || '?';
const termoValor = (pid, ref) => termoHasta(pid, ref)?.valor || '';
/** Días desde la última visita a un hotel hasta `ref` (null si no hay ninguna). */
function diasSinVisita(hotelId, ref) {
  const v = interaccionesDe({ hotelId }).find((i) => esVisita(i) && i.data.fecha && i.data.fecha <= ref);
  return v ? diasEntre(v.data.fecha, ref) : null;
}

/** H1: con todos, una fila por hotel (lo más urgente arriba): días sin visita, cobertura y vencidas. */
function bloqueTablero(hoy) {
  const filas = hoteles().map((x) => {
    const cob = cobertura(x.id, hoy, hoy);
    return {
      nombre: x.data.nombre,
      centro: esCentro(x),
      dias: esCentro(x) ? null : ultimaVisita(x.id).dias,
      cob: cob.pct,
      dentro: cob.dentro,
      total: cob.total,
      venc: tareasPendientes(x.id).filter((t) => t.data.fechaPrevista && t.data.fechaPrevista < hoy).length,
    };
  });
  const peso = (f) => (f.centro ? -1 : f.dias == null ? 1e6 : f.dias);
  filas.sort((a, b) => peso(b) - peso(a) || (a.cob ?? 101) - (b.cob ?? 101) || a.nombre.localeCompare(b.nombre, 'es'));
  return filas.length ? { t: 'tablero', filas, umbral: UMBRAL_VISITA } : nada('Sin hoteles.');
}

/** H2: personas con su bolita (iniciales y color del semáforo) y una etiqueta con el porqué. */
const itemGente = (p, meta, tag, tagCls = '') => ({ txt: `${p.data.nombre}${estrella(p)}`, meta, tag, tagCls, ini: iniciales(p.data.nombre), v: termoValor(p.id, hoyISO()) });
const bloqueGente = (items, vacio) => (items.length ? { t: 'gente', items } : nada(vacio));

/** H2: primeros 90 días, cada persona en su pista (0, 30, 60 y 90). */
const bloquePista = (items, vacio) => (items.length ? { t: 'pista', items } : nada(vacio));

/** H2: aniversarios de los próximos 30 días en una tira de 31 días, con su lista. */
function bloqueTira(desde, n, xs) {
  if (!xs.length) return nada('Ninguno.');
  return {
    t: 'tira',
    n,
    marcas: [...new Set(xs.map((x) => diasEntre(desde, x.fecha)))],
    items: xs.map((x) => ({ txt: `${x.persona.data.nombre}${estrella(x.persona)}`, meta: x.meta })),
  };
}

/** H3: lo vencido por antigüedad (menos de 7 días, de 7 a 30 y más de 30) y las más viejas. */
function bloqueVencidas(vencidas, hoy, conHotel, max = 5) {
  const xs = vencidas
    .map((t) => ({ t, dias: diasEntre(t.data.fechaPrevista, hoy) }))
    .sort((a, b) => b.dias - a.dias);
  const tramos = { a: xs.filter((x) => x.dias < 7).length, b: xs.filter((x) => x.dias >= 7 && x.dias <= 30).length, c: xs.filter((x) => x.dias > 30).length };
  return {
    t: 'retraso',
    tramos,
    total: xs.length,
    mas: Math.max(0, xs.length - max),
    items: xs.slice(0, max).map(({ t, dias }) => ({ txt: t.data.descripcion, meta: [conHotel ? hotelDeTarea(t)?.data.nombre : '', `venció ${fmtFecha(t.data.fechaPrevista)}`].filter(Boolean).join(' · '), dias })),
  };
}

/** Línea de un indicador: «▲ 0,1 pp vs nov». */
function deltaInd(code, d, vs) {
  if (d == null) return null;
  const txt = fmtDelta(code, d).replace(/^[+−±]/, '');
  return { txt: `${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d) < 1e-9 ? '' : txt} ${vs}`.replace(/\s+/g, ' ').trim() };
}

/**
 * H4 y M4: una tarjeta por indicador visible con su valor, frente al objetivo y los últimos 12 meses.
 * A hoy (`mes` null): el último dato cargado de cada uno, con la barra frente al objetivo y el año.
 * Mensual: el dato de ese mes, con ▲▼ frente al mes anterior.
 */
function bloquesKpis(hotelId, mes = null) {
  const hoy = !mes;
  const mesHoy = mesDe();
  const ps = periodos().filter((p) => p <= mesHoy).reverse();
  const datos = visibles()
    .map((i) => ({ i, p: mes || ps.find((q) => comparar(hotelId, i.code, q, 'mes').v != null) }))
    .filter(({ i, p }) => {
      if (!p) return false;
      const c = comparar(hotelId, i.code, p, 'mes');
      return c.v != null || (!hoy && c.prev != null);
    });
  if (!datos.length) return [nada(hoy ? 'Todavía no hay datos de indicadores cargados.' : `Sin datos de indicadores de ${nombreMesLargo(mes).toLowerCase()}.`)];
  const ult = datos.reduce((m, x) => (x.p > m ? x.p : m), datos[0].p);
  const items = datos.map(({ i, p }) => {
    const c = comparar(hotelId, i.code, p, 'mes');
    const s = series(hotelId, i.code, p, 'mes');
    const a = hoy ? comparar(hotelId, i.code, p, 'acum') : null;
    const vsMes = MESES_C[Number(moverMes(p, -1).slice(5, 7)) - 1];
    return {
      nombre: i.corto || i.nombre,
      v: fmt(i.code, c.v),
      num: c.v,
      j: c.jObj,
      obj: c.objetivo != null ? fmt(i.code, c.objetivo) : null,
      objNum: c.objetivo,
      serie: s.valor,
      mes: hoy && p !== ult ? nombreMes(p) : '',
      delta: hoy ? null : deltaInd(i.code, c.dMes, `vs ${vsMes}`),
      jd: hoy ? '' : c.jMes,
      bcn: hotelId && comparaConBcn(i) && c.bcn != null ? fmt(i.code, c.bcn) : null,
      anio: a?.v != null ? fmt(i.code, a.v) : null,
    };
  });
  const info = infoPeriodo(hoy ? ult : mes);
  const estado = info?.cierre ? 'cierre de mes' : info?.fechaCorte ? `provisional, con corte a ${fmtFecha(info.fechaCorte)}` : '';
  const nota = hoy
    ? `Último dato cargado: ${nombreMesLargo(ult).toLowerCase()}${estado ? ` (${estado})` : ''}. La barra: el valor; la raya, el objetivo. La línea: los últimos 12 meses. Año: de enero a ese mes.`
    : `${estado ? `${mayus(estado)}. ` : ''}La línea: los últimos 12 meses; la discontinua, el objetivo. El punto: este mes (verde si cumple).`;
  return [{ t: 'kpis', bala: hoy, items }, { t: 'nota', txt: nota }];
}

/** H5: el año mes a mes (visitas e interacciones). */
function bloqueMeses(anio, hotelId) {
  const mesHoy = mesDe();
  const items = Array.from({ length: 12 }, (_, k) => {
    const mes = `${anio}-${String(k + 1).padStart(2, '0')}`;
    const futuro = mes > mesHoy;
    const c = futuro ? { visitas: 0, interacciones: 0 } : cifras(`${mes}-01`, finDeMes(mes), hotelId);
    return { l: MESES_C[k], mes, visitas: c.visitas, interacciones: c.interacciones, futuro };
  });
  const conDatos = items.filter((x) => !x.futuro && x.visitas + x.interacciones);
  const mejor = conDatos.reduce((m, x) => (!m || x.visitas + x.interacciones > m.visitas + m.interacciones ? x : m), null);
  return [
    { t: 'meses', items },
    ...(mejor && conDatos.length > 1 ? [{ t: 'nota', txt: `Tu mejor mes: ${MESES[Number(mejor.mes.slice(5)) - 1]} (${mejor.visitas + mejor.interacciones} entre visitas e interacciones).` }] : []),
  ];
}

/** S1: los 7 días de la semana (interacciones de cada día y si hubo visita) y los hoteles que has tocado. */
function bloquesSemanaDias(per, ints, hotelId) {
  const hoy = hoyISO();
  const dias = Array.from({ length: 7 }, (_, k) => {
    const f = sumarDias(per.desde, k);
    const xs = ints.filter((i) => i.data.fecha === f);
    return { f, l: `${DIAS_C[k]} ${Number(f.slice(8, 10))}`, n: xs.filter((i) => !esVisita(i)).length, visita: xs.some(esVisita), futuro: f > hoy };
  });
  const out = [{ t: 'dias', items: dias }];
  if (!hotelId) {
    const tocados = new Set(ints.map((i) => i.data.hotelId));
    const hs = hoteles();
    out.push({ t: 'sub', txt: `Hoteles que has tocado · ${hs.filter((h) => tocados.has(h.id)).length} de ${hs.length}` }, { t: 'chips', items: hs.map((h) => ({ txt: h.data.nombre, ok: tocados.has(h.id) })) });
  }
  return out;
}

/** M1: las cifras del mes, cada una con sus 6 últimos meses. */
function seisMeses(mes, hotelId) {
  return Array.from({ length: 6 }, (_, k) => {
    const m = moverMes(mes, k - 5);
    return cifras(`${m}-01`, finDeMes(m), hotelId);
  });
}

/** M1: el titular del mes, de reglas fijas: lo más destacado de las cifras y, si lo hay, el hotel que se queda sin verte. */
function titularMes(per, hotelId, c, prev) {
  if (!c.visitas && !c.interacciones) return { t: 'titular', partes: [{ txt: per.actual ? 'Mes en curso: todavía sin actividad registrada.' : 'Un mes sin actividad registrada.' }] };
  const cambio = (a, b, min) => (b >= min ? Math.round(((a - b) / b) * 100) : null);
  const pv = per.actual ? null : cambio(c.visitas, prev.visitas, 3);
  const pi = per.actual ? null : cambio(c.interacciones, prev.interacciones, 5);
  let partes;
  let tono = 0;
  if (pv != null && pv >= 20) [partes, tono] = [[{ txt: 'Un mes de mucha calle: ' }, { txt: `+${pv} % de visitas`, cls: 'ok' }], 1];
  else if (pv != null && pv <= -20) [partes, tono] = [[{ txt: 'Un mes de más despacho: ' }, { txt: `−${-pv} % de visitas`, cls: 'mal' }], -1];
  else if (pi != null && pi >= 20) [partes, tono] = [[{ txt: 'Más conversaciones: ' }, { txt: `+${pi} % de interacciones`, cls: 'ok' }], 1];
  else if (pi != null && pi <= -20) [partes, tono] = [[{ txt: 'Menos conversaciones: ' }, { txt: `−${-pi} % de interacciones`, cls: 'mal' }], -1];
  else
    partes = [
      { txt: per.actual ? 'En lo que va de mes: ' : 'Un mes de ' },
      { txt: `${plural(c.visitas, 'visita', 'visitas')} y ${plural(c.interacciones, 'interacción', 'interacciones')}`, cls: 'dest' },
      { txt: ` con ${plural(c.personas, 'persona distinta', 'personas distintas')}` },
    ];
  if (!hotelId) {
    const ref = per.actual ? hoyISO() : per.hasta;
    const sin = hoteles().filter((h) => !esCentro(h) && personasDe(h.id).length && !intsEn(per.desde, ref, h.id).some(esVisita));
    if (sin.length) {
      const une = tono > 0 ? ', pero ' : ', y ';
      const txt =
        sin.length === 1
          ? per.actual
            ? `todavía no has ido a ${sin[0].data.nombre}`
            : `${sin[0].data.nombre} se queda sin verte`
          : `${sin.length} hoteles se quedan sin visita`;
      partes.push({ txt: une }, { txt, cls: 'mal' });
    }
  }
  partes.push({ txt: '.' });
  return { t: 'titular', partes };
}

/** M2: el mes en un calendario (interacciones de cada día, los días con visita) y qué hotel se visitó qué día. */
function bloquesCalendario(per, ints) {
  const hoy = hoyISO();
  const n = Number(per.hasta.slice(8, 10));
  const dias = Array.from({ length: n }, (_, k) => {
    const f = sumarDias(per.desde, k);
    const xs = ints.filter((i) => i.data.fecha === f);
    return { f, d: k + 1, n: xs.filter((i) => !esVisita(i)).length, visitas: xs.filter(esVisita).map((i) => nombreHotel(i.data.hotelId)), futuro: f > hoy };
  });
  const porHotel = new Map();
  dias.forEach((x) => x.visitas.forEach((h) => (porHotel.get(h) || porHotel.set(h, []).get(h)).push(x.d)));
  const mesC = MESES_C[Number(per.ref.slice(5, 7)) - 1];
  const hoteles_ = [...porHotel].map(([nombre, ds]) => ({ nombre, txt: `${enumerar(ds.map(String))} ${mesC}` }));
  // Lo que dice el calendario: el día de la semana fuerte y la racha más larga sin visitas.
  const notas = [];
  const pasados = dias.filter((x) => !x.futuro);
  const porDia = Array(7).fill(0);
  pasados.forEach((x) => (porDia[(parseISODate(x.f).getDay() + 6) % 7] += x.n));
  const total = porDia.reduce((a, b) => a + b, 0);
  const top = porDia.indexOf(Math.max(...porDia));
  if (total >= 8 && porDia[top] / total >= 0.3) notas.push(`Los ${['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'][top]}, tu día fuerte (${porDia[top]} de ${total} interacciones).`);
  let racha = null;
  let ini = null;
  pasados.forEach((x, k) => {
    if (!x.visitas.length) {
      ini ??= x.d;
      const largo = x.d - ini + 1;
      if (!racha || largo > racha.largo) racha = { ini, fin: x.d, largo };
    } else ini = null;
    if (k === pasados.length - 1) ini = null;
  });
  if (racha && racha.largo >= 7 && racha.largo < pasados.length) notas.push(`Del ${racha.ini} al ${racha.fin}, ${racha.largo} días seguidos sin visitas.`);
  return [{ t: 'calendario', primero: (parseISODate(per.desde).getDay() + 6) % 7, dias, hoteles: hoteles_ }, ...(notas.length ? [{ t: 'nota', txt: notas.join(' ') }] : [])];
}

/** M3: cobertura por hotel en barras (lo peor arriba) con el máximo de días sin visita. */
function bloqueCobertura(hs, per) {
  const filas = hs
    .map((h) => {
      const c = cobertura(h.id, per.desde, per.hasta);
      return { nombre: h.data.nombre, pct: c.pct, dentro: c.dentro, total: c.total, centro: esCentro(h), max: c.maxSinVisita };
    })
    .sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101) || a.nombre.localeCompare(b.nombre, 'es'));
  return filas.length ? { t: 'cobertura', filas, umbral: UMBRAL_VISITA } : nada('Sin hoteles.');
}

/** S2: por hotel, la visita y a quién viste (una bolita por persona, con el color de su semáforo). */
function bloquePorHotel(ints, hotelId, ref, cuando) {
  const porHotel = new Map();
  ints.forEach((i) => (porHotel.get(i.data.hotelId) || porHotel.set(i.data.hotelId, []).get(i.data.hotelId)).push(i));
  const ids = hotelId ? [hotelId] : hoteles().map((h) => h.id);
  [...porHotel.keys()].forEach((id) => !ids.includes(id) && (!hotelId || id === hotelId) && ids.push(id));
  const filas = ids.map((hid) => {
    const xs = porHotel.get(hid) || [];
    const vis = xs.filter(esVisita).length;
    const otras = xs.length - vis;
    const gente = [...personasVistas(xs)].map((pid) => get(pid)).sort((a, b) => a.data.nombre.localeCompare(b.data.nombre, 'es'));
    return {
      nombre: nombreHotel(hid),
      cuenta: [otras ? plural(otras, 'interacción', 'interacciones') : '', vis ? plural(vis, 'visita', 'visitas') : ''].filter(Boolean).join(' · '),
      visitas: vis,
      personas: gente.map((p) => ({ ini: iniciales(p.data.nombre), nombre: `${p.data.nombre}${estrella(p)}`, v: termoValor(p.id, ref) })),
    };
  });
  const con = filas.filter((f) => f.cuenta);
  if (!con.length) return nada('Ninguna interacción.');
  // Primero los que tienen actividad (en el orden de siempre); luego, los que se quedan sin tocar.
  const peso = (f) => (f.cuenta ? 0 : 1);
  filas.sort((a, b) => peso(a) - peso(b));
  return { t: 'porhotel', filas, cuando };
}

/** S3: las tareas hechas en el periodo y las vencidas a hoy, con sus días de retraso. */
function bloquesTareasVisual(a, b, hotelId, conHotel, cuando) {
  const hoy = hoyISO();
  const hechas = tareasDe(hotelId)
    .filter((t) => t.data.estado === 'completada' && enRango(t.data.fechaFin, a, b))
    .sort((x, y) => x.data.fechaFin.localeCompare(y.data.fechaFin))
    .map((t) => ({ txt: t.data.descripcion, meta: [conHotel ? hotelDeTarea(t)?.data.nombre : '', diaCorto(t.data.fechaFin)].filter(Boolean).join(' · ') }));
  const vencidas = tareasPendientes(hotelId).filter((t) => t.data.fechaPrevista && t.data.fechaPrevista < hoy);
  return [
    { t: 'sub', txt: `Hechas ${cuando} · ${hechas.length}` },
    hechas.length ? { t: 'hechas', items: hechas } : nada('Ninguna.'),
    { t: 'sub', txt: `Vencidas, a día de hoy · ${vencidas.length}` },
    vencidas.length ? bloqueVencidas(vencidas, hoy, conHotel, 8) : nada('Ninguna.'),
  ];
}

/** S4: la semana próxima en 7 casillas (tareas ✓, días 30/60/90 🌱 y aniversarios 🎂) y su lista. */
function bloqueAgenda(a, hotelId) {
  const conHotel = !hotelId;
  const b = sumarDias(a, 6);
  const xs = [];
  tareasPendientes(hotelId)
    .filter((t) => enRango(t.data.fechaPrevista, a, b))
    .forEach((t) => xs.push({ f: t.data.fechaPrevista, ic: '✓', k: 'tarea', txt: t.data.descripcion, meta: conHotel ? hotelDeTarea(t)?.data.nombre || '' : '' }));
  personasDe(hotelId).forEach((p) => {
    const e = diasEnPuesto(p.id);
    if (!e) return;
    HITOS_NUEVO.forEach((h) => {
      const f = sumarDias(e.asignacion.data.desde, h);
      if (enRango(f, a, b)) xs.push({ f, ic: '🌱', k: 'hito', txt: `Día ${h} · ${p.data.nombre}${estrella(p)}`, meta: quien(p.id, e.asignacion.data.hotelId, conHotel) });
    });
  });
  cumpleanos(a, b, hotelId).forEach((x) => xs.push({ f: x.fecha, ic: '🎂', k: 'cumple', txt: `${x.persona.data.nombre}${estrella(x.persona)} · ${x.anios == null ? 'cumpleaños' : `cumple ${x.anios}`}`, meta: quien(x.persona.id, hotelId, conHotel) }));
  aniversariosTodos(a, b, hotelId).forEach((x) => xs.push({ f: x.fecha, ic: '🎉', k: 'aniv', txt: `${x.persona.data.nombre}${estrella(x.persona)} · ${dondeAniv(x)}`, meta: x.tipo === 'antig' ? quien(x.persona.id, hotelId, conHotel) : '' }));
  xs.sort((x, y) => x.f.localeCompare(y.f));
  const dias = Array.from({ length: 7 }, (_, k) => {
    const f = sumarDias(a, k);
    return { f, d: DIAS_C[k], n: Number(f.slice(8, 10)), items: xs.filter((x) => x.f === f).map(({ ic, k: tipo }) => ({ ic, k: tipo })) };
  });
  return { t: 'agenda', dias, items: xs.map((x) => ({ ...x, dia: diaCorto(x.f) })) };
}

/** M5: personas clave sin contacto, con sus días frente a su umbral. */
function bloqueUmbral(xs, vacio) {
  return xs.length ? { t: 'umbral', items: xs } : nada(vacio);
}

/**
 * Lo que dicen los datos de una semana: frases de reglas fijas sobre tus datos (nada sale de la app).
 * Cada regla habla solo si hay algo que decir; como mucho, 5.
 */
export function frasesSemana(ref, hotelId = null) {
  const per = periodo('semanal', ref);
  const hoy = hoyISO();
  const fin = per.hasta < hoy ? per.hasta : hoy;
  const ints = intsEn(per.desde, per.hasta, hotelId);
  const hs = hotelId ? [get(hotelId)].filter(Boolean) : hoteles();
  const out = [];
  // 1. Hoteles que llevan más de 15 días sin visita (y esta semana tampoco).
  const lejos = hs.filter((h) => !esCentro(h) && personasDe(h.id).length && !ints.some((i) => esVisita(i) && i.data.hotelId === h.id)).map((h) => ({ h, d: diasSinVisita(h.id, fin) })).filter((x) => x.d == null || x.d > UMBRAL_VISITA);
  if (lejos.length === 1) out.push({ ic: '👣', b: `${lejos[0].h.data.nombre}: ${lejos[0].d == null ? 'ninguna visita registrada' : `${lejos[0].d} días sin pisarlo`}.`, txt: 'Esta semana tampoco.', cls: 'mal' });
  else if (lejos.length > 1) out.push({ ic: '👣', b: `${lejos.length} hoteles llevan más de ${UMBRAL_VISITA} días sin visita:`, txt: `${enumerar(lejos.map((x) => x.h.data.nombre))}.`, cls: 'mal' });
  // 2. Un hotel se lleva buena parte de la semana.
  const conv = ints.filter((i) => !esVisita(i));
  if (!hotelId && conv.length >= 6) {
    const cuenta = new Map();
    conv.forEach((i) => cuenta.set(i.data.hotelId, (cuenta.get(i.data.hotelId) || 0) + 1));
    const [hid, n] = [...cuenta].sort((a, b) => b[1] - a[1])[0];
    const pct = Math.round((n / conv.length) * 100);
    if (pct >= 40) out.push({ ic: '🎯', b: `El ${pct} % de la semana, en ${nombreHotel(hid)}`, txt: `(${n} de ${conv.length} interacciones).`, cls: '' });
  }
  // 3. Personas clave: a cuántas viste y quién se sale de su umbral.
  const clave = [...new Map(hs.flatMap((h) => personasDe(h.id)).filter((p) => p.data.clave).map((p) => [p.id, p])).values()];
  if (clave.length >= 2) {
    const vistas = personasVistas(ints);
    const k = clave.filter((p) => vistas.has(p.id)).length;
    const fuera = clave.filter((p) => {
      const d = contactoHasta(p.id, fin);
      return d == null || d > umbralContacto(p.id);
    });
    const nombres = fuera.map((p) => p.data.nombre);
    const lista_ = nombres.length > 3 ? `${nombres.slice(0, 3).join(', ')} y ${nombres.length - 3} más` : enumerar(nombres);
    if (k || fuera.length)
      out.push({ ic: '★', b: `Viste a ${k} de tus ${clave.length} personas clave.`, txt: fuera.length ? `Fuera de su umbral: ${lista_}.` : '', cls: fuera.length ? 'mal' : k === clave.length ? 'ok' : '' });
  }
  // 4. Tu semana frente a las 8 anteriores (personas distintas).
  const c = personasVistas(ints).size;
  const antes = Array.from({ length: 8 }, (_, k) => {
    const d = sumarDias(per.desde, -7 * (k + 1));
    return personasVistas(intsEn(d, sumarDias(d, 6), hotelId)).size;
  });
  const conDatos = antes.filter((x) => x > 0);
  if (conDatos.length >= 3) {
    const media = Math.round(conDatos.reduce((a, b) => a + b, 0) / conDatos.length);
    if (c > Math.max(...antes)) out.push({ ic: '📈', b: 'Tu mejor semana en 2 meses:', txt: `${plural(c, 'persona distinta', 'personas distintas')} (la media, ${media}).`, cls: 'ok' });
    else if (!per.actual && media >= 4 && c <= media / 2) out.push({ ic: '🌙', b: 'Semana tranquila:', txt: `${plural(c, 'persona distinta', 'personas distintas')}, la mitad o menos de tu media (${media}).`, cls: '' });
  }
  // 5. Tareas vencidas que se acumulan.
  const venc = tareasPendientes(hotelId).filter((t) => t.data.fechaPrevista && t.data.fechaPrevista < hoy);
  if (venc.length >= 3) {
    const viejas = venc.filter((t) => diasEntre(t.data.fechaPrevista, hoy) > 30).length;
    out.push({ ic: '⏰', b: `Se te acumulan ${venc.length} tareas vencidas`, txt: viejas ? `(${viejas} de hace más de 30 días).` : '', cls: 'mal' });
  }
  return out.slice(0, 5);
}

/**
 * Lo que dicen los datos de un mes: frases de reglas fijas sobre tus datos (nada sale de la app).
 * Cada regla habla solo si hay algo que decir; como mucho, 5.
 */
export function frasesMes(mes, hotelId = null) {
  const per = periodo('mensual', mes);
  const hoy = hoyISO();
  const fin = per.hasta < hoy ? per.hasta : hoy;
  const ints = intsEn(per.desde, per.hasta, hotelId);
  const hs = hotelId ? [get(hotelId)].filter(Boolean) : hoteles();
  const out = [];
  const visitas = ints.filter(esVisita);
  // 1. Hoteles sin ninguna visita en el mes.
  if (!hotelId) {
    const sin = hs.filter((h) => !esCentro(h) && personasDe(h.id).length && !visitas.some((i) => i.data.hotelId === h.id));
    const enCurso = per.actual ? ' (de momento)' : '';
    if (sin.length === 1) {
      const c = cobertura(sin[0].id, per.desde, per.hasta);
      out.push({ ic: '🏨', b: `${sin[0].data.nombre}: 0 visitas en el mes${enCurso}`, txt: c.pct != null ? `y cobertura del ${c.pct} %.` : '', cls: 'mal' });
    } else if (sin.length > 1) out.push({ ic: '🏨', b: `${sin.length} hoteles sin ninguna visita en el mes${enCurso}:`, txt: `${enumerar(sin.map((h) => h.data.nombre))}.`, cls: 'mal' });
  }
  // 2. Las visitas, concentradas en dos hoteles.
  const visitables = hs.filter((h) => !esCentro(h));
  if (!hotelId && visitas.length >= 5 && visitables.length >= 4) {
    const cuenta = new Map();
    visitas.forEach((i) => cuenta.set(i.data.hotelId, (cuenta.get(i.data.hotelId) || 0) + 1));
    const top = [...cuenta].sort((a, b) => b[1] - a[1]).slice(0, 2);
    const pct = Math.round((top.reduce((n, [, x]) => n + x, 0) / visitas.length) * 100);
    if (top.length === 2 && pct >= 60) out.push({ ic: '⚖️', b: `El ${pct} % de tus visitas, a 2 hoteles`, txt: `(${enumerar(top.map(([id]) => nombreHotel(id)))}).`, cls: '' });
  }
  // 3. Un indicador que empeora 3 meses seguidos (en un hotel o en el total).
  const sitios = hotelId ? [{ id: hotelId, nombre: nombreHotel(hotelId) }] : [...hs.map((h) => ({ id: h.id, nombre: h.data.nombre })), { id: null, nombre: 'el total BCN' }];
  const ms = [moverMes(per.ref, -2), moverMes(per.ref, -1), per.ref];
  let empeora = null;
  for (const i of visibles()) {
    if (empeora) break;
    for (const s of sitios) {
      const vs = ms.map((m) => comparar(s.id, i.code, m, 'mes').v);
      if (vs.some((v) => v == null)) continue;
      if (juicio(i.code, vs[1] - vs[0]) === 'mal' && juicio(i.code, vs[2] - vs[1]) === 'mal') {
        empeora = { i, s, vs };
        break;
      }
    }
  }
  if (empeora) out.push({ ic: '📉', b: `${empeora.i.corto || empeora.i.nombre} en ${empeora.s.nombre}: 3 meses seguidos empeorando`, txt: `(${empeora.vs.map((v) => fmt(empeora.i.code, v)).join(' → ')}).`, cls: 'mal' });
  // 4. El mejor dato del año de un indicador (con al menos 3 meses cargados).
  const meses = Array.from({ length: Number(per.ref.slice(5, 7)) }, (_, k) => `${per.ref.slice(0, 4)}-${String(k + 1).padStart(2, '0')}`);
  for (const i of visibles()) {
    if (!i.mejor) continue;
    const vs = meses.map((m) => comparar(hotelId, i.code, m, 'mes').v);
    const v = vs[vs.length - 1];
    const otros = vs.slice(0, -1).filter((x) => x != null);
    if (v == null || otros.length < 2) continue;
    const mejor = i.mejor === 'baja' ? otros.every((x) => v < x) : otros.every((x) => v > x);
    if (mejor) {
      const o = comparar(hotelId, i.code, per.ref, 'mes').objetivo;
      out.push({ ic: '✅', b: `${i.corto || i.nombre}: el mejor dato del año`, txt: `(${fmt(i.code, v)}${o != null ? `, objetivo ${fmt(i.code, o)}` : ''}).`, cls: 'ok' });
      break;
    }
  }
  // 5. Tu mes con más personas distintas.
  const c = personasVistas(ints).size;
  const antes = Array.from({ length: 5 }, (_, k) => {
    const m = moverMes(per.ref, -(k + 1));
    return personasVistas(intsEn(`${m}-01`, finDeMes(m), hotelId)).size;
  });
  if (antes.filter((x) => x > 0).length >= 3 && c > Math.max(...antes)) out.push({ ic: '🏆', b: 'Tu mes con más personas distintas de los últimos 6:', txt: `${c} (antes, como mucho ${Math.max(...antes)}).`, cls: 'ok' });
  // 6. Hoteles por debajo del 50 % de cobertura.
  const bajos = hs.filter((h) => {
    const p = cobertura(h.id, per.desde, fin).pct;
    return p != null && p < 50;
  });
  if (bajos.length) out.push({ ic: '🎯', b: `${plural(bajos.length, 'hotel', 'hoteles')} por debajo del 50 % de cobertura:`, txt: `${enumerar(bajos.map((h) => h.data.nombre))}.`, cls: '' });
  return out.slice(0, 5);
}

// ── Los reportes ────────────────────────────────────────────────────────────

const seccion = (tipo, id, titulo, bloques) => ({ id, titulo, privado: PRIVADAS.has(id), bloques });

const MAX_LISTA = 12;
/** Corta una lista larga: las primeras y «y N más». */
const recortar = (items, max = MAX_LISTA) => (items.length > max ? [...items.slice(0, max), { txt: `y ${items.length - max} más`, cls: 'mas' }] : items);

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
      out.push(
        seccion('hoy', 'situacion', 'Los hoteles', [
          bloqueTablero(hoy),
          { t: 'nota', txt: `La barra: días sin visita (la raya, ${UMBRAL_VISITA}). El anillo: personas con contacto dentro de su umbral (90 días; 30 la dirección). En rojo: más de ${UMBRAL_VISITA} días sin visita, menos del 50 % o tareas vencidas.` },
        ]),
      );
    }
  }
  if (cfg.animo) {
    const gente = genteDe(hotelId);
    const n = preocupan(hotelId).length;
    const antes = finDeMes(moverMes(mesDe(hoy), -1));
    out.push(
      seccion('hoy', 'animo', 'Qué necesita el equipo', [
        bloqueIndice(gente, hoy, { antes, vs: `vs fin de ${MESES_C[Number(antes.slice(5, 7)) - 1]}` }),
        ...(h ? [] : [{ t: 'sub', txt: 'Por hotel' }, bloqueSemaforo(hoteles(), hoy)]),
        { t: 'sub', txt: h ? 'El equipo, por departamento' : 'El equipo' },
        bloqueMosaico(hotelId, hoy),
        { t: 'sub', txt: 'Lo que dicen los datos' },
        bloqueFrases(frasesAnimo(hotelId)),
        { t: 'sub', txt: `Necesitan apoyo · ${n}` },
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
      .map(({ p, c }) => itemGente(p, quien(p.id, hotelId, conHotel), c.dias == null ? 'nunca' : `${c.dias} días`, 'mal'));
    const yaClave = new Set(gente.filter((p) => p.data.clave).map((p) => p.id));
    const toca = radarPersonas(hotelId)
      .toca.filter((x) => !yaClave.has(x.persona.id) || x.hito)
      .map((x) => itemGente(x.persona, quien(x.persona.id, hotelId, conHotel), x.hito ? `día ${x.hito}` : x.dias == null ? 'nunca' : `${x.dias} días`, x.hito ? 'hito' : x.dias == null ? '' : 'mal'));
    const nuevos = gente
      .map((p) => ({ p, e: diasEnPuesto(p.id) }))
      .filter(({ e }) => e && e.dias <= 90)
      .sort((x, y) => x.e.dias - y.e.dias)
      .map(({ p, e }) => ({ txt: `${p.data.nombre}${estrella(p)}`, meta: quien(p.id, hotelId || e.asignacion.data.hotelId, conHotel), dia: e.dias }));
    const aniv = aniversariosTodos(hoy, sumarDias(hoy, 30), hotelId).map((x) => ({
      ...x,
      meta: (x.tipo === 'antig' ? [quien(x.persona.id, hotelId, conHotel), `${plural(x.anios, 'año', 'años')} en la compañía`, diaCorto(x.fecha)] : [conHotel ? nombreHotel(x.hotelId) : '', `${plural(x.anios, 'año', 'años')}`, diaCorto(x.fecha)]).filter(Boolean).join(' · '),
    }));
    const cumples = cumpleanos(hoy, sumarDias(hoy, 30), hotelId).map((x) => ({ ...x, meta: [quien(x.persona.id, hotelId, conHotel), x.anios == null ? 'cumpleaños' : `cumple ${x.anios}`, diaCorto(x.fecha)].filter(Boolean).join(' · ') }));
    out.push(
      seccion('hoy', 'personas', 'Personas', [
        { t: 'sub', txt: `Personas clave sin contacto · ${claveSin.length}` },
        bloqueGente(recortar(claveSin), 'Ninguna: todas dentro de su umbral.'),
        { t: 'sub', txt: `A quién te toca ver · ${toca.length}` },
        bloqueGente(recortar(toca), 'Nadie: todos dentro de su umbral.'),
        { t: 'sub', txt: `Primeros 90 días · ${nuevos.length}` },
        bloquePista(nuevos, 'Nadie.'),
        { t: 'sub', txt: `Aniversarios de los próximos 30 días · ${aniv.length}` },
        bloqueTira(hoy, 31, aniv),
        { t: 'sub', txt: `Cumpleaños de los próximos 30 días · ${cumples.length}` },
        bloqueTira(hoy, 31, cumples),
      ]),
    );
  }
  if (cfg.pendiente) {
    const ps = tareasPendientes(hotelId);
    const venc = ps.filter((t) => t.data.fechaPrevista && t.data.fechaPrevista < hoy);
    const resto = ps
      .filter((t) => !venc.includes(t))
      .sort((x, y) => (x.data.fechaPrevista || '9999').localeCompare(y.data.fechaPrevista || '9999'))
      .map((t) => ({ txt: t.data.descripcion, meta: [conHotel ? hotelDeTarea(t)?.data.nombre : '', t.data.fechaPrevista ? `para el ${fmtFecha(t.data.fechaPrevista)}` : 'sin fecha'].filter(Boolean).join(' · ') }));
    out.push(
      seccion('hoy', 'pendiente', `Lo pendiente · ${ps.length}${venc.length ? ` (${venc.length} ${venc.length === 1 ? 'vencida' : 'vencidas'})` : ''}`, [
        { t: 'sub', txt: `Vencidas · ${venc.length}` },
        venc.length ? bloqueVencidas(venc, hoy, conHotel) : nada('Nada vencido.'),
        { t: 'sub', txt: `Por vencer · ${resto.length}` },
        lista(recortar(resto, 10), 'Nada más pendiente.'),
      ]),
    );
  }
  if (cfg.indicadores) out.push(seccion('hoy', 'indicadores', hotelId ? 'Indicadores' : 'Indicadores · total BCN', bloquesKpis(hotelId)));
  if (cfg.anio) {
    out.push(
      seccion('hoy', 'anio', `El año ${hoy.slice(0, 4)} hasta hoy`, [
        bloqueCifras(cifras(per.desde, hoy, hotelId)),
        ...bloqueMeses(hoy.slice(0, 4), hotelId),
        { t: 'nota', txt: `Del 1 de enero al ${fmtFecha(hoy)}. Cada barra, un mes: interacciones abajo y visitas encima.` },
      ]),
    );
  }
  return { tipo: 'hoy', titulo: 'Situación a hoy', sub: `${per.etiqueta} · ${h ? h.data.nombre : 'Todos los hoteles'}`, hotelId: h ? h.id : null, periodo: per, secciones: out };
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

const ANIO = 365;
const TRAMOS_ANTIGUEDAD = [
  ['10 o más', 10 * ANIO, Infinity],
  ['5 a 10', 5 * ANIO, 10 * ANIO],
  ['3 a 5', 3 * ANIO, 5 * ANIO],
  ['1 a 3', ANIO, 3 * ANIO],
  ['Menos de 1', 0, ANIO],
];
/** Una fila de mujeres y hombres de un grupo, con su % de mujeres (null con menos de MIN_PCT). */
const filaGen = (nombre, gente, extra = {}) => {
  const c = cuentaGenero(gente);
  return { nombre, m: c.mujer, h: c.hombre, otro: c.otro, sin: c[''], pct: pctMujeres(c), ...extra };
};

/** Los grupos de un ámbito: nivel (dirección o jefaturas) y departamento; una persona, una vez en cada grupo. */
function gruposGenero(hs) {
  const niveles = new Map([['Dirección de hotel', new Map()], ['Jefaturas', new Map()]]);
  const deps = new Map();
  hs.forEach((x) =>
    personasDe(x.id).forEach((p) => {
      niveles.get(esDireccion(p.id, x.id) ? 'Dirección de hotel' : 'Jefaturas').set(p.id, p);
      const d = departamentoDe(p.id, x.id);
      if (!deps.has(d.k)) deps.set(d.k, { nombre: d.nombre, gente: new Map() });
      deps.get(d.k).gente.set(p.id, p);
    }),
  );
  return { niveles, deps };
}

/** Tu atención a mujeres y a hombres: interacciones por persona (90 días), vistas a tiempo y quién necesita apoyo. */
function atencionGenero(gente) {
  const hoy = hoyISO();
  const desde = sumarDias(hoy, -89);
  const de = (k) => gente.filter((p) => generoDe(p) === k);
  const datos = (ps) => {
    const ints = ps.reduce((n, p) => n + intsDePersona(p.id).filter((i) => !esVisita(i) && i.data.fecha >= desde && i.data.fecha <= hoy).length, 0);
    const dentro = ps.filter((p) => {
      const c = ultimoContacto(p.id).dias;
      return c != null && c <= umbralContacto(p.id);
    }).length;
    return { n: ps.length, porPersona: ps.length ? ints / ps.length : 0, dentro, preocupan: ps.filter((p) => termoHasta(p.id, hoy)?.valor === 'preocupa').length };
  };
  return { m: datos(de('mujer')), h: datos(de('hombre')) };
}
const num1 = (v) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 });

/**
 * Lo que dicen los datos de género: frases de reglas fijas sobre tus datos (nada sale de fuera). Solo con
 * grupos de al menos MIN_PCT personas con género indicado; sin nombres.
 */
function frasesGenero(hs, gente, obj) {
  const out = [];
  const { niveles, deps } = gruposGenero(hs);
  const dir = filaGen('', [...niveles.get('Dirección de hotel').values()]);
  const jef = filaGen('', [...niveles.get('Jefaturas').values()]);
  if (dir.pct != null && jef.pct != null && jef.pct - dir.pct >= 10)
    out.push({ ic: '🪜', b: 'Techo de cristal:', txt: `las mujeres son el ${jef.pct} % de las jefaturas, pero el ${dir.pct} % de la dirección.`, cls: 'mal' });
  else if (dir.pct != null && jef.pct != null && dir.pct - jef.pct >= 10)
    out.push({ ic: '🧭', b: `La dirección tiene más mujeres (${dir.pct} %)`, txt: `que las jefaturas (${jef.pct} %).`, cls: 'ok' });
  if (hs.length > 1) {
    const sinMujer = hs.filter((x) => {
      const c = cuentaGenero(personasDe(x.id).filter((p) => esDireccion(p.id, x.id)));
      return c.mujer + c.hombre + c.otro > 0 && !c.mujer;
    });
    if (sinMujer.length === 1) out.push({ ic: '🏨', b: `${sinMujer[0].data.nombre} no tiene ninguna mujer en la dirección.`, txt: '', cls: 'mal' });
    else if (sinMujer.length > 1) out.push({ ic: '🏨', b: `${sinMujer.length} hoteles sin ninguna mujer en la dirección:`, txt: `${enumerar(sinMujer.map((x) => x.data.nombre))}.`, cls: 'mal' });
  }
  const filasDep = [...deps.values()].map((d) => filaGen(d.nombre, [...d.gente.values()])).filter((f) => f.pct != null && f.nombre !== 'Sin departamento');
  const altos = filasDep.filter((f) => f.pct >= 80).sort((a, b) => b.pct - a.pct);
  const bajos = filasDep.filter((f) => f.pct <= 20).sort((a, b) => a.pct - b.pct);
  if (altos.length || bajos.length) {
    const partes = [
      altos.length ? `${enumerar(altos.map((f) => `${f.nombre} (${f.pct} %)`))}, casi todo mujeres` : '',
      bajos.length ? `${enumerar(bajos.map((f) => `${f.nombre} (${f.pct} %)`))}, casi todo hombres` : '',
    ].filter(Boolean);
    out.push({ ic: '🧩', b: 'Departamentos muy segregados:', txt: `${partes.join('; ')}.`, cls: '' });
  }
  const altas = gente.filter((p) => {
    const e = diasEnPuesto(p.id);
    return e && e.dias <= ANIO;
  });
  const pa = pctMujeres(cuentaGenero(altas));
  if (pa != null)
    out.push(
      pa >= obj
        ? { ic: '🌱', b: 'Vas hacia el objetivo:', txt: `de quien empezó en su puesto en los últimos 12 meses, el ${pa} % son mujeres.`, cls: 'ok' }
        : { ic: '🌱', b: 'Las altas no te acercan al objetivo:', txt: `de quien empezó en su puesto en los últimos 12 meses, el ${pa} % son mujeres (objetivo ${obj} %).`, cls: 'mal' },
    );
  const at = atencionGenero(gente);
  if (at.m.n >= MIN_PCT && at.h.n >= MIN_PCT && Math.max(at.m.porPersona, at.h.porPersona) > 0) {
    const [menos, mas, quien] = at.m.porPersona < at.h.porPersona ? [at.m.porPersona, at.h.porPersona, 'las mujeres'] : [at.h.porPersona, at.m.porPersona, 'los hombres'];
    const dif = Math.round((1 - menos / mas) * 100);
    if (dif >= 25) out.push({ ic: '👀', b: `Ves menos a ${quien}:`, txt: `${num1(menos)} interacciones por persona frente a ${num1(mas)} (un ${dif} % menos).`, cls: '' });
  }
  const sin = cuentaGenero(gente)[''];
  if (sin) out.push({ ic: '❔', b: `${plural(sin, 'persona', 'personas')} sin género indicado:`, txt: 'el % puede cambiar cuando lo pongas (en su ficha o en la plantilla de Personas).', cls: '' });
  return out.slice(0, 6);
}

/** Género: el número, las pirámides por nivel y por años en el puesto, cada hotel, los departamentos y tu atención. */
export function reporteGenero(hotelId = null) {
  const per = periodo('genero');
  const cfg = configReporte('genero');
  const h = hotelId ? get(hotelId) : null;
  if (hotelId && !h) hotelId = null;
  const hs = h ? [h] : hoteles();
  const gente = genteDe(hotelId);
  const total = filaGen('Total BCN', gente);
  const obj = objetivoGenero();
  const out = [];
  const notaPct = { t: 'nota', txt: `% de mujeres sobre las personas con género indicado; con menos de ${MIN_PCT}, no se da. Objetivo: ${obj} % (se cambia en «Configurar»).` };

  if (cfg.numero) {
    out.push(
      seccion('genero', 'numero', 'Mujeres en tus equipos', [
        { t: 'numero', pct: total.pct, m: total.m, h: total.h, otro: total.otro, sin: total.sin, objetivo: obj },
        ...(total.pct == null && gente.length ? [{ t: 'nota', txt: `Hacen falta al menos ${MIN_PCT} personas con género indicado para dar el %.` }] : []),
      ]),
    );
  }
  if (cfg.niveles) {
    const { niveles, deps } = gruposGenero(hs);
    const filasN = [...niveles].filter(([, m]) => m.size).map(([n, m]) => filaGen(n, [...m.values()]));
    const [d, j] = [filasN.find((f) => f.nombre === 'Dirección de hotel'), filasN.find((f) => f.nombre === 'Jefaturas')];
    const filasD = [...deps.values()]
      .map((x) => filaGen(x.nombre, [...x.gente.values()]))
      .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.m + b.h - (a.m + a.h) || a.nombre.localeCompare(b.nombre, 'es'));
    out.push(
      seccion('genero', 'niveles', 'Pirámide por nivel', [
        filasN.length ? { t: 'piramide', filas: filasN, objetivo: obj } : nada('Nadie en Personas.'),
        ...(d?.pct != null && j?.pct != null ? [{ t: 'embudo', pasos: [{ nombre: 'jefaturas', pct: j.pct }, { nombre: 'dirección', pct: d.pct, mal: d.pct < obj }], txt: '% de mujeres al subir de nivel' }] : []),
        { t: 'sub', txt: 'Departamentos, de más mujeres a más hombres' },
        filasD.length ? { t: 'barras100', filas: filasD, objetivo: null } : nada('Nadie en Personas.'),
        notaPct,
      ]),
    );
  }
  if (cfg.antiguedad) {
    const conFecha = gente.map((p) => ({ p, e: diasEnPuesto(p.id) })).filter((x) => x.e);
    const filas = TRAMOS_ANTIGUEDAD.map(([nombre, a, b]) => filaGen(nombre, conFecha.filter((x) => x.e.dias >= a && x.e.dias < b).map((x) => x.p)));
    const sinFecha = gente.length - conFecha.length;
    out.push(
      seccion('genero', 'antiguedad', 'Pirámide por años en el puesto', [
        conFecha.length ? { t: 'piramide', filas, objetivo: obj } : nada('Nadie tiene la fecha de «Desde» en su puesto.'),
        ...(sinFecha ? [{ t: 'nota', txt: `${plural(sinFecha, 'persona', 'personas')} sin fecha de «Desde» en su puesto: no cuentan aquí.` }] : []),
      ]),
    );
  }
  if (cfg.hoteles) {
    const filas = hs.map((x) => filaGen(x.data.nombre, personasDe(x.id))).filter((f) => f.m + f.h + f.otro + f.sin);
    if (!h && hs.length > 1) filas.unshift({ ...total, total: true });
    out.push(seccion('genero', 'hoteles', 'Por hotel', [filas.length ? { t: 'barras100', filas, objetivo: obj } : nada('Sin hoteles.'), notaPct]));
  }
  if (cfg.atencion) {
    const at = atencionGenero(gente);
    const pctDe = (x) => (x.n ? Math.round((x.dentro / x.n) * 100) : 0);
    const vistas = (x) => (x.n >= MIN_PCT ? `${pctDe(x)} %` : `${x.dentro} de ${x.n}`);
    const filas = [
      { l: 'Interacciones por persona (90 días)', m: at.m.porPersona, h: at.h.porPersona, tm: num1(at.m.porPersona), th: num1(at.h.porPersona) },
      { l: 'Vistas a tiempo', m: pctDe(at.m), h: pctDe(at.h), tm: vistas(at.m), th: vistas(at.h) },
      { l: 'Necesitan apoyo', m: at.m.n >= MIN_GRUPO ? at.m.preocupan : 0, h: at.h.n >= MIN_GRUPO ? at.h.preocupan : 0, tm: at.m.n >= MIN_GRUPO ? String(at.m.preocupan) : '—', th: at.h.n >= MIN_GRUPO ? String(at.h.preocupan) : '—' },
    ];
    out.push(
      seccion('genero', 'atencion', 'Tu atención por género', [
        at.m.n || at.h.n ? { t: 'espejo', filas, nm: at.m.n, nh: at.h.n } : nada('Nadie con género indicado.'),
        { t: 'nota', txt: `Interacciones de los últimos 90 días, sin contar las visitas. Vistas a tiempo: con contacto dentro de su umbral (con menos de ${MIN_PCT}, cuántas de cuántas). Necesitan apoyo: lo último marcado (con menos de ${MIN_GRUPO} personas, no se da).` },
      ]),
    );
  }
  if (cfg.datos) out.push(seccion('genero', 'datos', 'Lo que dicen los datos', [bloqueFrases(frasesGenero(hs, gente, obj))]));
  return { tipo: 'genero', titulo: 'Género', sub: `${per.etiqueta} · ${h ? h.data.nombre : 'Todos los hoteles'}`, hotelId: h ? h.id : null, periodo: per, secciones: out };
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
    const enCurso = per.actual ? [{ t: 'nota', txt: `${mensual ? 'Mes' : 'Semana'} en curso: hasta hoy.` }] : [];
    if (mensual) {
      const ant = periodo('mensual', moverMes(per.ref, -1));
      out.push(
        seccion(tipo, 'cifras', 'Cifras', [
          titularMes(per, hotelId, c, cifras(ant.desde, ant.hasta, hotelId)),
          bloqueCifras(c, prev, et, seisMeses(per.ref, hotelId)),
          { t: 'nota', txt: `Las barritas: los últimos 6 meses; la de color, este.${per.actual ? ' Mes en curso: hasta hoy.' : ''} El titular sale de reglas fijas sobre tus datos.` },
        ]),
      );
    } else out.push(seccion(tipo, 'cifras', 'Cifras', [bloqueCifras(c, prev, et), ...bloquesSemanaDias(per, ints, hotelId), ...enCurso]));
  }
  if (cfg.visitas) out.push(seccion(tipo, 'visitas', `Visitas · ${ints.filter(esVisita).length}`, mensual ? bloquesCalendario(per, ints) : [bloqueVisitas(ints)]));
  if (cfg.hoteles) {
    const fin = per.hasta < hoyISO() ? per.hasta : hoyISO();
    out.push(
      seccion(tipo, 'hoteles', hotelId ? 'Interacciones y a quién viste' : 'Por hotel', [
        bloquePorHotel(ints, hotelId, fin, mensual ? 'este mes' : 'esta semana'),
        { t: 'nota', txt: 'Cada bolita, una persona: su color, cómo la ves (lo último marcado).' },
      ]),
    );
  }
  if (mensual && cfg.cobertura) {
    const hs = hotelId ? [get(hotelId)].filter(Boolean) : hoteles();
    out.push(
      seccion(tipo, 'cobertura', 'Cobertura', [
        bloqueCobertura(hs, per),
        { t: 'nota', txt: `A tiempo: personas con contacto dentro de su umbral (90 días; 30 la dirección) ${per.actual ? 'a día de hoy' : `a ${fmtFecha(per.hasta)}`}; la raya, el 50 %. «Sin visita»: los días seguidos sin visita más largos del mes (más de ${UMBRAL_VISITA}, en rojo).` },
      ]),
    );
  }
  if (cfg.tareas) out.push(seccion(tipo, 'tareas', 'Tareas', bloquesTareasVisual(per.desde, per.hasta, hotelId, conHotel, mensual ? 'en el mes' : 'esta semana')));
  if (mensual && cfg.indicadores) out.push(seccion(tipo, 'indicadores', hotelId ? 'Indicadores del mes' : 'Indicadores del mes · total BCN', bloquesKpis(hotelId, per.ref)));
  if (cfg.animo) {
    const gente = genteDe(hotelId);
    const fin = per.hasta < hoyISO() ? per.hasta : hoyISO();
    const antes = mensual ? finDeMes(moverMes(per.ref, -1)) : sumarDias(per.desde, -1);
    const vs = mensual ? `vs fin de ${MESES_C[Number(antes.slice(5, 7)) - 1]}` : 'vs semana anterior';
    const bloques = [
      bloqueIndice(gente, fin, { antes, vs }),
      ...(mensual && !hotelId
        ? [{ t: 'sub', txt: 'Por hotel' }, bloqueSemaforo(hoteles(), fin), { t: 'sub', txt: '8 semanas, hotel a hotel' }, bloqueCalor(hoteles(), fin)]
        : []),
      { t: 'nota', txt: `Lo último marcado ${per.actual ? 'a hoy' : `a ${fmtFecha(per.hasta)}`}. Índice: todo en orden 100, seguir de cerca 50 y necesita apoyo 0, sobre las personas con semáforo. Cada marca vale ${caducidadTermo()} días.` },
    ];
    // Necesitan apoyo: en el periodo en curso, como en el resto de la app; en uno pasado, como estaba al acabar.
    const pre = per.actual ? { n: preocupan(hotelId).length, bloque: bloquePreocupan(hotelId) } : bloquePreocupanA(gente, fin, hotelId);
    out.push(
      seccion(tipo, 'animo', 'Qué necesita el equipo', [
        ...bloques,
        { t: 'sub', txt: `Necesitan apoyo${per.actual ? '' : ` a ${fmtFecha(fin)}`} · ${pre.n}` },
        pre.bloque,
      ]),
    );
  }
  if (cfg.viene) out.push(seccion(tipo, 'viene', `Lo que viene ${mensual ? `en ${MESES[Number(sig.ref.slice(5, 7)) - 1]}` : 'la semana próxima'}`, mensual ? bloquesViene(sig.desde, sig.hasta, hotelId) : [bloqueAgenda(sig.desde, hotelId)]));
  if (cfg.datos) out.push(seccion(tipo, 'datos', 'Lo que dicen los datos', [bloqueFrases(mensual ? frasesMes(per.ref, hotelId) : frasesSemana(per.ref, hotelId))]));
  if (cfg.interacciones) out.push(seccion(tipo, 'interacciones', `Interacciones · ${ints.length}`, [bloqueInteracciones(ints, conHotel)]));
  if (mensual && cfg.claveSin) {
    const xs = personasDe(hotelId)
      .filter((p) => p.data.clave && (!hotelId ? hotelesDe(p.id).length : true))
      .map((p) => ({ p, c: ultimoContacto(p.id) }))
      .filter(({ p, c }) => c.dias == null || c.dias > umbralContacto(p.id))
      .sort((a, b) => (b.c.dias ?? 1e6) - (a.c.dias ?? 1e6))
      .map(({ p, c }) => ({ ...itemGente(p, quien(p.id, hotelId, conHotel), c.dias == null ? 'nunca' : `${c.dias} / ${umbralContacto(p.id)} días`, 'mal'), dias: c.dias, umbral: umbralContacto(p.id) }));
    out.push(
      seccion(tipo, 'claveSin', `Personas clave sin contacto · ${xs.length}`, [
        bloqueUmbral(xs, 'Ninguna: todas dentro de su umbral.'),
        ...(xs.length ? [{ t: 'nota', txt: 'La raya: su umbral (30 días la dirección, 90 el resto). Lo que pasa de la raya, a recuperar.' }] : []),
      ]),
    );
  }
  return {
    tipo,
    titulo: mensual ? 'Actividad mensual' : 'Actividad semanal',
    sub: `${per.etiqueta}${per.actual ? ' · en curso' : ''} · ${ambito}`,
    hotelId: hotelId || null,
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

const BOLA = { bien: '🟢', regular: '🟡', preocupa: '🔴', '': '⚪' };
/** Bolitas de colores (para WhatsApp o Teams): las de color, todas; las de sin marcar, hasta llenar 20. */
function bolitas(vals) {
  const color = vals.filter((v) => v);
  const sin = vals.length - color.length;
  const blancas = Math.min(sin, Math.max(0, 20 - color.length));
  return `${color.map((v) => BOLA[v]).join('')}${BOLA[''].repeat(blancas)}${sin > blancas ? ` +${sin - blancas}` : ''}`;
}
const bolitasReparto = (r) => bolitas([...Array(r.preocupa).fill('preocupa'), ...Array(r.regular).fill('regular'), ...Array(r.bien).fill('bien'), ...Array(r.sin).fill('')]);
const signo = (d) => (d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : '=');
const pctTxt = (f) => (f.pct == null ? `menos de ${MIN_PCT} con género indicado` : `${f.pct} % mujeres`);

/** En texto, el mosaico sobra si la sección ya lleva el semáforo por hotel (las bolitas ya están). */
const omitido = (b, sec) => b?.t === 'mosaico' && sec.bloques.some((x) => x.t === 'semaforo');
/** Un bloque en líneas de texto. */
function textoBloque(b0, L, sec) {
  const b = b0.anon || b0; // fuera de la app, sin nombres
  switch (b.t) {
    case 'sub':
      return L.push(`${b.txt}:`);
    case 'nada':
    case 'nota':
      return L.push(b.txt);
    case 'kv':
      return b.items.forEach(([k, v]) => L.push(`· ${k}: ${v}`));
    case 'cifras':
      return b.items.forEach((x) => L.push(`· ${x.l}: ${x.v}${x.d ? ` (${x.d.txt} ${x.d.vs})` : ''}`));
    case 'lista':
      return b.items.forEach((x) => {
        L.push(`· ${x.txt}${x.meta ? ` — ${x.meta}` : ''}`);
        if (x.sub) L.push(`  ${x.sub}`);
      });
    case 'tabla':
      return b.filas.forEach((f) => L.push(`· ${celdaTxt(f[0])}: ${f.slice(1).map((c, k) => `${b.cab[k + 1].toLowerCase()} ${celdaTxt(c)}`).join(' · ')}`));
    case 'indice':
      L.push(`· Índice del equipo: ${b.valor != null ? `${b.valor}/100` : b.marcadas ? `no se da con menos de ${b.min} personas con semáforo` : 'sin semáforos'}${b.delta != null ? ` (${signo(b.delta)} ${b.vs})` : ''}`);
      return b.reparto && L.push(`  🟢 ${b.reparto.bien} en orden · 🟡 ${b.reparto.regular} a seguir de cerca · 🔴 ${b.reparto.preocupa} ${b.reparto.preocupa === 1 ? 'necesita' : 'necesitan'} apoyo · ⚪ ${b.reparto.sin} sin marcar`);
    case 'semaforo':
      return b.filas.forEach((f) => L.push(`· ${f.nombre}: ${f.pocos ? `menos de ${b.min} personas` : `${bolitasReparto(f)}${f.indice != null ? ` (índice ${f.indice})` : ''}`}`));
    case 'mosaico':
      if (omitido(b, sec)) return;
      return b.filas.forEach((f) => L.push(`· ${f.nombre}: ${bolitas(f.puntos.map((x) => x.v))}`));
    case 'calor':
      L.push(`Índice por semana (${b.etiquetas[0]} a ${b.etiquetas[b.etiquetas.length - 1]}):`);
      return b.filas.forEach((f) => L.push(`· ${f.nombre}: ${f.valores.map((v) => v ?? '—').join(' · ')}`));
    case 'frases':
      return b.items.forEach((x) => L.push(x.bAnon ? `· ${x.bAnon}${x.txtAnon ? ` ${x.txtAnon}` : ''}` : `· ${x.b}${x.txt ? ` ${x.txt}` : ''}${x.acc ? ` ${x.acc}` : ''}`));
    case 'numero':
      return L.push(`· Mujeres: ${b.pct == null ? '—' : `${b.pct} %`} (${b.m} mujeres · ${b.h} hombres${b.otro ? ` · ${b.otro} otro` : ''}${b.sin ? ` · ${b.sin} sin indicar` : ''}) · objetivo ${b.objetivo} %`);
    case 'piramide':
    case 'barras100':
      return b.filas.forEach((f) => L.push(`· ${f.nombre}: ${pctTxt(f)} (${f.m} mujeres · ${f.h} hombres)`));
    case 'embudo':
      return L.push(`· ${b.txt}: ${b.pasos.map((x) => `${x.nombre} ${x.pct} %`).join(' → ')}`);
    case 'espejo':
      return b.filas.forEach((f) => L.push(`· ${f.l}: mujeres ${f.tm} · hombres ${f.th}`));
    case 'tablero':
      return b.filas.forEach((f) =>
        L.push(`· ${f.nombre}: ${f.centro ? 'no se visita' : f.dias == null ? 'sin visitas' : `última visita ${hace(f.dias)}`} · cobertura ${f.cob == null ? '—' : `${f.cob} %`} · ${plural(f.venc, 'vencida', 'vencidas')}`),
      );
    case 'gente':
    case 'umbral':
      return b.items.forEach((x) => L.push(`· ${x.txt}${x.meta ? ` — ${x.meta}` : ''}${x.tag ? ` · ${x.tag}` : ''}`));
    case 'pista':
      return b.items.forEach((x) => L.push(`· ${x.txt}${x.meta ? ` — ${x.meta}` : ''} · día ${x.dia} de 90`));
    case 'tira':
    case 'hechas':
      return b.items.forEach((x) => L.push(`· ${x.txt}${x.meta ? ` — ${x.meta}` : ''}`));
    case 'retraso':
      b.items.forEach((x) => L.push(`· ${x.txt}${x.meta ? ` — ${x.meta}` : ''} · ${plural(x.dias, 'día', 'días')} de retraso`));
      return b.mas && L.push(`  y ${b.mas} más`);
    case 'kpis':
      return b.items.forEach((x) =>
        L.push(
          `· ${x.nombre}${x.mes ? ` (${x.mes})` : ''}: ${x.v}${x.obj ? ` · objetivo ${x.obj}${x.j === 'bien' ? ' (cumple)' : x.j === 'mal' ? ' (no cumple)' : ''}` : ''}${x.delta ? ` · ${x.delta.txt}` : ''}${x.bcn ? ` · total BCN ${x.bcn}` : ''}${x.anio ? ` · año ${x.anio}` : ''}`,
        ),
      );
    case 'meses':
      return L.push(`Por meses: ${b.items.filter((x) => !x.futuro).map((x) => `${x.l} ${x.visitas}+${x.interacciones}`).join(' · ')} (visitas+interacciones)`);
    case 'dias':
      return L.push(`Por días: ${b.items.map((x) => `${x.l} ${x.futuro ? '—' : x.n}${x.visita ? ' (visita)' : ''}`).join(' · ')}`);
    case 'chips': {
      const si = b.items.filter((x) => x.ok).map((x) => x.txt);
      const no = b.items.filter((x) => !x.ok).map((x) => x.txt);
      if (si.length) L.push(`· Tocados: ${si.join(', ')}`);
      return no.length && L.push(`· Sin tocar: ${no.join(', ')}`);
    }
    case 'titular':
      return L.push(b.partes.map((x) => x.txt).join(''));
    case 'calendario':
      return b.hoteles.length ? b.hoteles.forEach((x) => L.push(`· ${x.nombre} — ${x.txt}`)) : L.push('Ninguna visita.');
    case 'cobertura':
      return b.filas.forEach((f) =>
        L.push(`· ${f.nombre}: a tiempo ${f.pct == null ? '—' : `${f.pct} %`} (${f.dentro} de ${f.total}) · ${f.centro ? 'no se visita' : f.max == null ? 'sin visitas' : `máx. ${plural(f.max, 'día', 'días')} sin visita`}`),
      );
    case 'porhotel':
      return b.filas.forEach((f) => {
        L.push(`· ${f.nombre} — ${f.cuenta || `sin tocar ${b.cuando}`}`);
        if (f.personas.length) L.push(`  Viste a: ${f.personas.map((p) => p.nombre).join(', ')}`);
      });
    case 'agenda':
      return b.items.length ? b.items.forEach((x) => L.push(`· ${x.dia} — ${x.txt}${x.meta ? ` · ${x.meta}` : ''}`)) : L.push('Nada.');
    default:
  }
}

/** El reporte en texto plano, para pegarlo en un correo, en Teams o en WhatsApp. Con `seccion`, solo esa. */
export function textoReporte(m, { autor: firma = '', seccion: soloSec = '' } = {}) {
  const secs = soloSec ? m.secciones.filter((x) => x.id === soloSec) : m.secciones;
  const L = [soloSec ? `${secs[0]?.titulo.toUpperCase() || ''} · ${m.titulo}` : m.titulo.toUpperCase(), m.sub, ''];
  secs.forEach((s) => {
    if (!soloSec) L.push(`${s.titulo.toUpperCase()}${s.privado ? ' (solo para ti)' : ''}`);
    s.bloques.forEach((b, k) => !(b.t === 'sub' && omitido(s.bloques[k + 1], s)) && textoBloque(b, L, s));
    L.push('');
  });
  L.push(`BCN Radar ${VERSION_CORTA} · ${fmtFecha(hoyISO())}${firma ? ` · ${firma}` : ''}`, PIE_CONFIDENCIAL);
  return L.join('\n');
}

