// Consultas entre registros (hoteles, personas, asignaciones, interacciones, notas y tareas).
// Se calculan una vez por versión de los datos y se reutilizan hasta el siguiente cambio.

import { list, get, dataVersion } from './store.js';
import { slug } from './ids.js';
import { TIPO_VISITA, UMBRAL_CONTACTO, UMBRAL_CONTACTO_DIRECCION, esDireccionHotel, tipoInteraccion, esCentro } from './schema.js';
import { hoyISO, parseISODate, toISODate, diasDesdeHoy } from '../ui.js';

const porNombre = (a, b) => a.data.nombre.localeCompare(b.data.nombre, 'es', { sensitivity: 'base' });
// Primero los centros de operaciones (siempre foco), luego los foco y después el resto.
const rango = (h) => (esCentro(h) ? 2 : h.data.foco ? 1 : 0);
const porFocoNombre = (a, b) => rango(b) - rango(a) || porNombre(a, b);
const cuando = (i) => `${i.data.fecha || ''}T${i.data.hora || '00:00'}`;
const push = (map, k, v) => (map.has(k) ? map.get(k).push(v) : map.set(k, [v]));

let cache = null;

function idx() {
  if (cache && cache.v === dataVersion()) return cache;
  const asgPorPersona = new Map();
  const actuales = new Map(); // persona → puestos abiertos, uno por hotel (el más reciente si hay dos en el mismo)
  const notasPorInt = new Map();
  const tareasPorInt = new Map();
  list('asignacion').forEach((a) => push(asgPorPersona, a.data.personaId, a));
  asgPorPersona.forEach((arr, pid) => {
    arr.sort((a, b) => (b.data.desde || '').localeCompare(a.data.desde || ''));
    const abiertas = [];
    arr.forEach((a) => !a.data.hasta && !abiertas.some((x) => x.data.hotelId === a.data.hotelId) && abiertas.push(a));
    if (abiertas.length) actuales.set(pid, abiertas);
  });
  list('nota').forEach((n) => push(notasPorInt, n.data.interaccionId, n));
  notasPorInt.forEach((arr) => arr.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  list('tarea').forEach((t) => push(tareasPorInt, t.data.interaccionId, t));
  tareasPorInt.forEach((arr) => arr.sort(ordenTareas));
  const interacciones = list('interaccion').sort((a, b) => cuando(b).localeCompare(cuando(a)) || b.createdAt.localeCompare(a.createdAt));
  const intsPorPersona = new Map(); // de la más reciente a la más antigua
  interacciones.forEach((i) => new Set(i.data.personaIds || []).forEach((p) => push(intsPorPersona, p, i)));
  const marcas = list('marca').sort(porNombre);
  cache = {
    v: dataVersion(),
    marcas,
    marcaPorNombre: new Map(marcas.map((m) => [slug(m.data.nombre), m])),
    hoteles: list('hotel').sort(porFocoNombre),
    personas: list('persona').sort(porNombre),
    interacciones,
    intsPorPersona,
    asgPorPersona,
    actuales,
    notasPorInt,
    tareasPorInt,
    pendientes: list('tarea').filter((t) => t.data.estado !== 'completada').sort(ordenTareas),
  };
  return cache;
}

/** Pendientes primero, por fecha prevista (sin fecha al final); después las completadas, la más reciente arriba. */
export function ordenTareas(a, b) {
  const ca = a.data.estado === 'completada';
  const cb = b.data.estado === 'completada';
  if (ca !== cb) return ca ? 1 : -1;
  if (ca) return (b.data.fechaFin || '').localeCompare(a.data.fechaFin || '');
  return (a.data.fechaPrevista || '9999').localeCompare(b.data.fechaPrevista || '9999') || a.createdAt.localeCompare(b.createdAt);
}

// ── Hoteles ─────────────────────────────────────────────────────────────────

export const hoteles = () => idx().hoteles;

/** Marca de un hotel (se reconoce por el nombre, sin tildes ni mayúsculas), o null. */
export const marcaDe = (hotel) => marcaLlamada(hotel?.data.marca);

/** Marca guardada con ese nombre (sin tildes ni mayúsculas), o null. */
export const marcaLlamada = (nombre) => (slug(nombre) ? idx().marcaPorNombre.get(slug(nombre)) || null : null);

/**
 * Marcas para Ajustes: las guardadas y las que solo aparecen escritas en algún hotel,
 * cada una con sus hoteles. → [{ nombre, marca (registro o null), hoteles[] }]
 */
export function marcasConHoteles() {
  const { marcas, hoteles } = idx();
  const out = new Map(marcas.map((m) => [slug(m.data.nombre), { nombre: m.data.nombre, marca: m, hoteles: [] }]));
  for (const h of hoteles) {
    const k = slug(h.data.marca);
    if (!k) continue;
    if (!out.has(k)) out.set(k, { nombre: h.data.marca.trim(), marca: null, hoteles: [] });
    out.get(k).hoteles.push(h);
  }
  return [...out.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
}

// ── Personas ────────────────────────────────────────────────────────────────

// Una persona puede tener varios puestos abiertos a la vez, uno por hotel (por ejemplo, un cluster manager
// de dos hoteles, o dos departamentos en dos hoteles). Cada uno con su puesto, departamento y fechas.

/** Dirección del hotel: quien está ahora en él con puesto de dirección en ese hotel (sale sola de Personas). */
export const direccionDe = (hotelId) => personasDe(hotelId).filter((p) => esDireccion(p.id, hotelId));

/** ¿Es dirección? En ese hotel o, sin hotel, en alguno de los suyos. */
export const esDireccion = (personaId, hotelId = null) =>
  hotelId ? esDireccionHotel(asignacionActual(personaId, hotelId)?.data.puesto) : asignacionesActuales(personaId).some((a) => esDireccionHotel(a.data.puesto));

/** Personas que estuvieron en un hotel y ya no están en él (de la más reciente a la más antigua). */
export function antesEn(hotelId) {
  const { personas, asgPorPersona } = idx();
  return personas
    .map((p) => ({ persona: p, asg: (asgPorPersona.get(p.id) || []).find((a) => a.data.hotelId === hotelId && a.data.hasta) }))
    .filter((x) => x.asg && !asignacionActual(x.persona.id, hotelId))
    .sort((a, b) => (b.asg.data.hasta || '').localeCompare(a.asg.data.hasta || ''));
}

export const asignacionesDe = (personaId) => idx().asgPorPersona.get(personaId) || [];
/** Puestos abiertos de una persona, uno por hotel, el más reciente primero. */
export const asignacionesActuales = (personaId) => idx().actuales.get(personaId) || [];
/** Su puesto abierto en ese hotel o, sin hotel, el más reciente. */
export const asignacionActual = (personaId, hotelId = null) => {
  const xs = asignacionesActuales(personaId);
  return (hotelId ? xs.find((a) => a.data.hotelId === hotelId) : xs[0]) || null;
};
/** Todos sus puestos abiertos en un hotel (normalmente uno; dos si se cruzaron cambios de dos dispositivos). */
export const abiertasEn = (personaId, hotelId) => asignacionesDe(personaId).filter((a) => !a.data.hasta && a.data.hotelId === hotelId);
/** Hoteles en los que está ahora (ids). */
export const hotelesDe = (personaId) => asignacionesActuales(personaId).map((a) => a.data.hotelId);

/** Personas que están ahora en un hotel (o todas, con hotelId null). */
export function personasDe(hotelId) {
  const { personas } = idx();
  return hotelId ? personas.filter((p) => asignacionActual(p.id, hotelId)) : personas;
}

export const nombrePersona = (id) => get(id)?.data.nombre || 'Persona eliminada';

/**
 * Título de una interacción: su asunto o, si no tiene, uno automático. «Individual con Marta Soler»,
 * «Briefing con Marta Soler y 3 más», «Visita a Hotel Alfa» (sin personas) u «Otro en Hotel Alfa».
 */
export function tituloInteraccion(i) {
  if (i.data.titulo) return i.data.titulo;
  const tipo = tipoInteraccion(i.data.tipo) || 'Interacción';
  const ns = (i.data.personaIds || []).map(nombrePersona);
  if (ns.length) return `${tipo} con ${ns.length === 2 ? `${ns[0]} y ${ns[1]}` : ns.length > 2 ? `${ns[0]} y ${ns.length - 1} más` : ns[0]}`;
  const hotel = get(i.data.hotelId)?.data.nombre || 'un hotel borrado';
  return tipo === TIPO_VISITA ? `Visita a ${hotel}` : `${tipo} en ${hotel}`;
}

// ── Interacciones, notas y tareas ───────────────────────────────────────────

export function interaccionesDe({ hotelId = null, personaId = null } = {}) {
  return idx().interacciones.filter(
    (i) => (!hotelId || i.data.hotelId === hotelId) && (!personaId || (i.data.personaIds || []).includes(personaId)),
  );
}

export const notasDe = (intId) => idx().notasPorInt.get(intId) || [];
export const tareasDe = (intId) => idx().tareasPorInt.get(intId) || [];

export function resumenTareas(intId) {
  const t = tareasDe(intId);
  const hechas = t.filter((x) => x.data.estado === 'completada').length;
  return { abiertas: t.length - hechas, hechas, total: t.length };
}

/** Tareas pendientes de un hotel (o de todos), por fecha prevista. */
export function tareasPendientes(hotelId = null) {
  const p = idx().pendientes;
  return hotelId ? p.filter((t) => get(t.data.interaccionId)?.data.hotelId === hotelId) : p;
}

/** Tareas pendientes de las interacciones en las que ha estado una persona. */
export const tareasConPersona = (personaId) =>
  idx().pendientes.filter((t) => (get(t.data.interaccionId)?.data.personaIds || []).includes(personaId));

/** Hotel de una tarea (a través de su interacción). */
export const hotelDeTarea = (t) => get(get(t.data.interaccionId)?.data.hotelId) || null;

// ── Radar de contacto (inicio) ──────────────────────────────────────────────
// Solo cuenta lo que ya ha pasado: una interacción con fecha futura no es una visita ni un contacto.

const yaPaso = (i, hoy) => !!i.data.fecha && i.data.fecha <= hoy;
const diasDesde = (i) => (i ? -diasDesdeHoy(i.data.fecha) : null);
const masDias = (x) => (x.dias == null ? Infinity : x.dias);

/** Última visita a un hotel (interacción de tipo «Visita» en él) y días que han pasado (null = nunca). */
export function ultimaVisita(hotelId) {
  const hoy = hoyISO();
  const i = idx().interacciones.find((x) => x.data.hotelId === hotelId && x.data.tipo === TIPO_VISITA && yaPaso(x, hoy)) || null;
  return { interaccion: i, dias: diasDesde(i) };
}

/**
 * Hoteles para el selector: primero los centros de operaciones (por nombre: no se visitan), luego los foco y,
 * dentro de cada grupo, los que llevan más días sin visita (nunca = primero).
 */
export function hotelesPorVisita() {
  return hoteles()
    .map((hotel) => ({ hotel, ...ultimaVisita(hotel.id) }))
    .sort((a, b) => rango(b.hotel) - rango(a.hotel) || (esCentro(a.hotel) ? 0 : masDias(b) - masDias(a)) || porNombre(a.hotel, b.hotel));
}

/** Última interacción (de cualquier tipo) con una persona y días que han pasado (null = nunca). */
export function ultimoContacto(personaId) {
  const hoy = hoyISO();
  const i = (idx().intsPorPersona.get(personaId) || []).find((x) => yaPaso(x, hoy)) || null;
  return { interaccion: i, dias: diasDesde(i) };
}

/** Días sin contacto a partir de los cuales una persona se marca: menos para la dirección del hotel. */
export const umbralContacto = (personaId) => (esDireccion(personaId) ? UMBRAL_CONTACTO_DIRECCION : UMBRAL_CONTACTO);

/**
 * Radar de personas: a quién te toca ver. Con hotel: las que están ahora en él. Sin hotel: todas menos las
 * que ya no están en ninguno. Solo quien pasa de su umbral o no tiene ninguna interacción; quien está al
 * día no sale. Orden (`toca`): primero la dirección de cada hotel, después las que pasan del umbral (las que
 * llevan más días, arriba) y al final las que no tienen ninguna interacción, por nombre.
 *  · fuera: cuántas pasan de su umbral · nunca: cuántas no tienen ninguna interacción.
 */
export function radarPersonas(hotelId = null) {
  const { actuales, asgPorPersona } = idx();
  const gente = hotelId ? personasDe(hotelId) : personasDe(null).filter((p) => actuales.has(p.id) || !asgPorPersona.has(p.id));
  const toca = [];
  gente.forEach((persona) => {
    const c = ultimoContacto(persona.id);
    const direccion = esDireccion(persona.id, hotelId); // con hotel: dirección de ese hotel (va primero)
    const umbral = umbralContacto(persona.id); // el umbral es de la persona: 30 si dirige alguno de sus hoteles
    const fuera = c.dias != null && c.dias > umbral;
    if (c.dias == null || fuera) toca.push({ persona, ...c, umbral, fuera, direccion });
  });
  const peso = (x) => (x.direccion ? 0 : x.fuera ? 1 : 2);
  toca.sort((a, b) => peso(a) - peso(b) || (b.dias ?? Infinity) - (a.dias ?? Infinity) || porNombre(a.persona, b.persona));
  return { toca, fuera: toca.filter((x) => x.fuera).length, nunca: toca.filter((x) => x.dias == null).length };
}

/** Agrupa tareas pendientes: vencidas, esta semana, más adelante y sin fecha. */
export function gruposPendientes(tareas) {
  const hoy = hoyISO();
  const d = parseISODate(hoy);
  const finSemana = new Date(d);
  finSemana.setDate(d.getDate() + ((7 - d.getDay()) % 7)); // hasta el domingo
  const fin = toISODate(finSemana);
  const g = [
    { key: 'vencidas', label: 'Vencidas', items: [] },
    { key: 'semana', label: 'Esta semana', items: [] },
    { key: 'despues', label: 'Más adelante', items: [] },
    { key: 'sinfecha', label: 'Sin fecha', items: [] },
  ];
  tareas.forEach((t) => {
    const f = t.data.fechaPrevista;
    const k = !f ? 3 : f < hoy ? 0 : f <= fin ? 1 : 2;
    g[k].items.push(t);
  });
  return g.filter((x) => x.items.length);
}
