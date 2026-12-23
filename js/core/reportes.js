// Reportes: resumen de un hotel (un mes), actividad semanal (de lunes a domingo) y actividad mensual.
// Aquí solo se calculan: cada reporte es un modelo (título, periodo y secciones con bloques de datos) que la
// vista pinta como página (para leer o imprimir) y como texto (para copiar o compartir).
// Qué secciones salen se configura por reporte y viaja al sincronizar (registros rep_hotel, rep_semanal y
// rep_mensual). Solo cuenta lo que ya ha pasado: lo que tiene fecha futura no es visita ni contacto.

import { get, list, save } from './store.js';
import {
  hoteles, personasDe, interaccionesDe, notasDe, tituloInteraccion, hotelDeTarea, tareasPendientes, ultimaVisita,
  ultimoContacto, umbralContacto, radarPersonas, direccionDe, asignacionActual, hotelesDe, diasEnPuesto, aniversarios,
  termometroDe, preocupan, termometroHotel, semanaDe, sumarDias, nombrePersona,
} from './consultas.js';
import { TIPO_VISITA, TIPOS_INTERACCION, tipoInteraccion, esCentro, HITOS_NUEVO, fmtPuesto } from './schema.js';
import { visibles, comparar, infoPeriodo, fmt, comparaConBcn } from './indicadores.js';
import { hoyISO, parseISODate, toISODate, fmtFecha, plural } from '../ui.js';

// ── Secciones de cada reporte (id, nombre en «Configurar», de serie) ─────────

export const REPORTES = [
  ['hotel', 'Hotel'],
  ['semanal', 'Semanal'],
  ['mensual', 'Mensual'],
];

const COMUNES = {
  cifras: 'Cifras: visitas, interacciones, personas vistas y tareas',
  visitas: 'Visitas: qué hotel y qué día',
  hoteles: 'Por hotel: interacciones y a quién viste',
  tareas: 'Tareas cerradas y vencidas',
  interacciones: 'Lista de interacciones con su asunto',
  preocupan: 'Te preocupan',
};

export const SECCIONES = {
  hotel: [
    ['cabecera', 'Cabecera: quién lo dirige, última visita y visitas del mes', true],
    ['indicadores', 'Indicadores visibles del mes: valor, objetivo, mes anterior y total BCN', true],
    ['pendiente', 'Lo pendiente: tareas abiertas (las vencidas, en rojo)', true],
    ['actividad', 'Actividad del mes: visitas, interacciones por tipo y personas vistas', true],
    ['personas', 'Personas: a quién te toca ver, primeros 90 días y aniversarios del mes', true],
    ['clave', 'Personas clave y su último contacto', false],
    ['notas', 'Notas del mes', false],
    ['termometro', 'Termómetro y «Te preocupan»', false],
  ],
  semanal: [
    ['cifras', COMUNES.cifras, true],
    ['visitas', COMUNES.visitas, true],
    ['hoteles', COMUNES.hoteles, true],
    ['tareas', COMUNES.tareas, true],
    ['viene', 'Lo que viene la semana próxima: tareas, días 30/60/90 y aniversarios', true],
    ['interacciones', COMUNES.interacciones, false],
    ['preocupan', COMUNES.preocupan, false],
  ],
  mensual: [
    ['cifras', COMUNES.cifras, true],
    ['comparacion', 'Comparación con el mes anterior (▲▼)', true],
    ['visitas', COMUNES.visitas, true],
    ['hoteles', COMUNES.hoteles, true],
    ['cobertura', 'Cobertura: personas vistas dentro de su umbral y máximo de días sin visita, por hotel', true],
    ['tareas', COMUNES.tareas, true],
    ['indicadores', 'Indicadores del mes: total BCN frente al objetivo', true],
    ['viene', 'Lo que viene el mes próximo: tareas, días 30/60/90 y aniversarios', true],
    ['interacciones', COMUNES.interacciones, false],
    ['claveSin', 'Personas clave sin contacto', false],
    ['preocupan', COMUNES.preocupan, false],
  ],
};
/** Secciones que son solo para ti (el termómetro): salen marcadas como tales. */
export const PRIVADAS = new Set(['termometro', 'preocupan']);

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
export const esDeSerie = (tipo) => !Object.keys(get(`rep_${tipo}`)?.data || {}).some((k) => k.startsWith('s_'));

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
 * Periodo de un reporte. Semanal: `ref` es una fecha y vale su semana. Hotel y mensual: `ref` es un mes (AAAA-MM).
 * → { desde, hasta, ref, etiqueta, actual (incluye hoy), futuro (empieza después de hoy) }
 */
export function periodo(tipo, ref) {
  const hoy = hoyISO();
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
export const moverPeriodo = (tipo, ref, n) => (tipo === 'semanal' ? sumarDias(semanaDe(ref).lunes, 7 * n) : moverMes(ref, n));

/** «Semana del 21 al 27 dic 2026» · «Semana del 28 dic 2026 al 3 ene 2027» */
function etiquetaSemana(a, b) {
  const [da, db] = [parseISODate(a), parseISODate(b)];
  const f = (d, conMes, conAnio) => `${d.getDate()}${conMes ? ` ${MESES_C[d.getMonth()]}` : ''}${conAnio ? ` ${d.getFullYear()}` : ''}`;
  const mismoAnio = da.getFullYear() === db.getFullYear();
  const mismoMes = mismoAnio && da.getMonth() === db.getMonth();
  return `Semana del ${f(da, !mismoMes, !mismoAnio)} al ${f(db, true, true)}`;
}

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
const fechaLocal = (ts) => (ts ? toISODate(new Date(ts)) : '');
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
  const ts = tareasDe(hotelId);
  return {
    visitas: ints.filter(esVisita).length,
    interacciones: ints.filter((i) => !esVisita(i)).length,
    personas: personasVistas(ints).size,
    creadas: ts.filter((t) => enRango(fechaLocal(t.createdAt), a, b)).length,
    cerradas: ts.filter((t) => t.data.estado === 'completada' && enRango(t.data.fechaFin, a, b)).length,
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
    items: [it('Visitas', 'visitas'), it('Interacciones', 'interacciones'), it('Personas distintas', 'personas'), it('Tareas creadas', 'creadas'), it('Tareas cerradas', 'cerradas')],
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
    preocupan(hotelId).map(({ persona: p, dias }) => ({ txt: `${p.data.nombre}${estrella(p)}`, meta: [quien(p.id, hotelId, conHotel), `marcado ${hace(dias)}`].filter(Boolean).join(' · '), cls: 'mal' })),
    'Nadie: lo último marcado de cada persona no es «Me preocupa».',
  );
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

// ── Los tres reportes ───────────────────────────────────────────────────────

const seccion = (tipo, id, titulo, bloques) => ({ id, titulo, privado: PRIVADAS.has(id), bloques });

/** Resumen de un hotel en un mes. */
export function reporteHotel(hotelId, mes) {
  const h = get(hotelId);
  const per = periodo('hotel', mes);
  const cfg = configReporte('hotel');
  const centro = esCentro(h);
  const ints = intsEn(per.desde, per.hasta, hotelId);
  const out = [];
  if (!h) return { tipo: 'hotel', titulo: 'Resumen de hotel', sub: per.etiqueta, periodo: per, secciones: [] };

  if (cfg.cabecera) {
    const dir = direccionDe(hotelId).map((p) => p.data.nombre);
    const uv = ultimaVisita(hotelId);
    const items = [[centro ? 'Dirige el centro' : 'Dirige', dir.length ? dir.join(', ') : 'Sin dirección en Personas']];
    if (!centro) {
      items.push(['Última visita', uv.dias == null ? 'Ninguna' : `${fmtFecha(uv.interaccion.data.fecha)} (${hace(uv.dias)})`]);
      items.push(['Visitas en el mes', String(ints.filter(esVisita).length)]);
    }
    items.push(['Personas', String(personasDe(hotelId).length)]);
    out.push(seccion('hotel', 'cabecera', centro ? 'Centro de operaciones' : 'El hotel', [{ t: 'kv', items }]));
  }
  if (cfg.indicadores) out.push(seccion('hotel', 'indicadores', 'Indicadores del mes', bloquesIndicadores(hotelId, mes)));
  if (cfg.pendiente) {
    const hoy = hoyISO();
    const ps = tareasPendientes(hotelId).map((t) => {
      const f = t.data.fechaPrevista;
      const vencida = f && f < hoy;
      return { txt: t.data.descripcion, meta: !f ? 'sin fecha' : vencida ? `venció ${fmtFecha(f)}` : `para el ${fmtFecha(f)}`, cls: vencida ? 'mal' : '' };
    });
    out.push(seccion('hotel', 'pendiente', `Lo pendiente · ${ps.length}`, [lista(ps, 'Nada pendiente.')]));
  }
  if (cfg.actividad) {
    const gente = personasDe(hotelId);
    const vistas = personasVistas(ints);
    const items = [];
    if (!centro) items.push({ l: 'Visitas', v: String(ints.filter(esVisita).length) });
    TIPOS_INTERACCION.filter((t) => t !== TIPO_VISITA).forEach((t) => items.push({ l: t, v: String(ints.filter((i) => tipoInteraccion(i.data.tipo) === t).length) }));
    items.push({ l: 'Personas vistas', v: `${gente.filter((p) => vistas.has(p.id)).length} de ${gente.length}` });
    out.push(seccion('hotel', 'actividad', 'Actividad del mes', [{ t: 'cifras', items }]));
  }
  if (cfg.personas) {
    const toca = radarPersonas(hotelId).toca.map((x) => ({
      txt: `${x.persona.data.nombre}${estrella(x.persona)}`,
      meta: [puesto(x.persona.id, hotelId), x.hito ? `día ${x.hito}` : x.dias == null ? 'sin contacto' : hace(x.dias)].filter(Boolean).join(' · '),
      cls: x.hito ? '' : 'mal',
    }));
    const nuevos = personasDe(hotelId)
      .map((p) => ({ p, e: diasEnPuesto(p.id) }))
      .filter(({ e }) => e && e.dias <= 90)
      .sort((x, y) => x.e.dias - y.e.dias)
      .map(({ p, e }) => ({ txt: `${p.data.nombre}${estrella(p)}`, meta: [puesto(p.id, hotelId), `día ${e.dias} de 90`].filter(Boolean).join(' · ') }));
    const aniv = aniversarios(per.desde, per.hasta, hotelId).map((x) => ({ txt: `${x.persona.data.nombre}${estrella(x.persona)}`, meta: `${plural(x.anios, 'año', 'años')} · ${diaCorto(x.fecha)}` }));
    out.push(
      seccion('hotel', 'personas', 'Personas', [
        { t: 'sub', txt: `A quién te toca ver · ${toca.length}` },
        lista(toca, 'Nadie: todos dentro de su umbral.'),
        { t: 'sub', txt: `Primeros 90 días · ${nuevos.length}` },
        lista(nuevos, 'Nadie.'),
        { t: 'sub', txt: `Aniversarios del mes · ${aniv.length}` },
        lista(aniv, 'Ninguno.'),
      ]),
    );
  }
  if (cfg.clave) {
    const xs = personasDe(hotelId)
      .filter((p) => p.data.clave)
      .map((p) => {
        const c = ultimoContacto(p.id);
        return { txt: `${p.data.nombre} ★`, meta: [puesto(p.id, hotelId), c.dias == null ? 'sin contacto' : `último contacto ${hace(c.dias)}`].filter(Boolean).join(' · '), cls: c.dias == null || c.dias > umbralContacto(p.id) ? 'mal' : '' };
      });
    out.push(seccion('hotel', 'clave', `Personas clave · ${xs.length}`, [lista(xs, 'Ninguna persona clave en este hotel.')]));
  }
  if (cfg.notas) {
    const ns = ints.flatMap((i) => notasDe(i.id).map((n) => ({ txt: n.data.texto, meta: `${diaCorto(i.data.fecha)} · ${tituloInteraccion(i)}` })));
    out.push(seccion('hotel', 'notas', `Notas del mes · ${ns.length}`, [lista(ns, 'Ninguna nota.')]));
  }
  if (cfg.termometro) {
    const t = termometroHotel(hotelId);
    const tot = t.bien + t.regular + t.preocupa;
    out.push(
      seccion('hotel', 'termometro', 'Termómetro', [
        tot ? { t: 'kv', items: [['Lo último marcado', `${t.bien} bien · ${t.regular} regular · ${t.preocupa} te preocupa`]] } : nada('Todavía no has marcado «¿Cómo lo ves?» con nadie de este hotel.'),
        ...(t.preocupa ? [{ t: 'sub', txt: `Te preocupan · ${t.preocupa}` }, bloquePreocupan(hotelId)] : []),
      ]),
    );
  }
  return { tipo: 'hotel', titulo: `Resumen de ${h.data.nombre}`, sub: `${per.etiqueta}${per.actual ? ' · en curso' : ''}`, periodo: per, secciones: out };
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
  if (cfg.preocupan) out.push(seccion(tipo, 'preocupan', `Te preocupan · ${preocupan(hotelId).length}`, [bloquePreocupan(hotelId)]));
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
  return tipo === 'hotel' ? reporteHotel(hotelId, ref) : reporteActividad(tipo, ref, hotelId);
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

