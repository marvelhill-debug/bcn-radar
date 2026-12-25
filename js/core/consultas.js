// Consultas entre registros (hoteles, personas, asignaciones, interacciones, notas y tareas).
// Se calculan una vez por versión de los datos y se reutilizan hasta el siguiente cambio.

import { list, get, dataVersion, getMeta } from './store.js';
import { slug } from './ids.js';
import { TIPO_VISITA, UMBRAL_CONTACTO, UMBRAL_CONTACTO_DIRECCION, esDireccionHotel, tipoInteraccion, esCentro, HITOS_NUEVO, MARGEN_HITO, FIN_NUEVO, MIN_FECHA_CARGA } from './schema.js';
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
  const porHotelDia = new Map(); // «hotel|fecha» → lo de ese día, de la primera a la última hora
  [...interacciones].reverse().forEach((i) => i.data.hotelId && push(porHotelDia, `${i.data.hotelId}|${i.data.fecha}`, i));
  const marcas = list('marca').sort(porNombre);
  // Fechas «Desde» de una carga masiva: las que comparten MIN_FECHA_CARGA personas o más.
  const porDesde = new Map();
  list('asignacion').forEach((a) => a.data.desde && push(porDesde, a.data.desde, a.data.personaId));
  const carga = new Map();
  porDesde.forEach((pids, f) => new Set(pids).size >= MIN_FECHA_CARGA && carga.set(f, new Set(pids).size));
  cache = {
    v: dataVersion(),
    marcas,
    marcaPorNombre: new Map(marcas.map((m) => [slug(m.data.nombre), m])),
    hoteles: list('hotel').sort(porFocoNombre),
    personas: list('persona').sort(porNombre),
    interacciones,
    intsPorPersona,
    porHotelDia,
    asgPorPersona,
    actuales,
    notasPorInt,
    tareasPorInt,
    pendientes: list('tarea').filter((t) => t.data.estado !== 'completada').sort(ordenTareas),
    carga,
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
 * «Briefing con Marta Soler y 3 más», «Visita a Hotel Alfa» (sin personas) u «Grupal en Hotel Alfa».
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

/** Lo que pasó en un hotel un día, de la primera a la última hora; sin `excepto` (la propia visita). */
export const intsDelDia = (hotelId, fecha, excepto = null) =>
  (idx().porHotelDia.get(`${hotelId}|${fecha}`) || []).filter((i) => i.id !== excepto);

/** La visita de un hotel un día, si la hay (sin contar `excepto`). */
export const visitaDelDia = (hotelId, fecha, excepto = null) =>
  (hotelId && fecha && intsDelDia(hotelId, fecha, excepto).find((i) => i.data.tipo === TIPO_VISITA)) || null;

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
 * día no sale, salvo en sus primeros 90 días (hito pendiente). Orden (`toca`): primero la dirección de cada
 * hotel, luego las personas clave, después las que pasan del umbral (las que llevan más días, arriba), las de
 * los primeros 90 días y al final las que no tienen ninguna interacción, por nombre.
 *  · fuera: cuántas pasan de su umbral · nuevos: en sus primeros 90 días · nunca: sin ninguna interacción.
 */
export function radarPersonas(hotelId = null) {
  const toca = [];
  gente(hotelId).forEach((persona) => {
    const c = ultimoContacto(persona.id);
    const direccion = esDireccion(persona.id, hotelId); // con hotel: dirección de ese hotel (va primero)
    const umbral = umbralContacto(persona.id); // el umbral es de la persona: 30 si dirige alguno de sus hoteles
    const hito = hitoNuevo(persona.id)?.hito || null; // primeros 90 días: día 30, 60 o 90 sin hablar con ella
    const fuera = !hito && c.dias != null && c.dias > umbral;
    if (c.dias == null || fuera || hito) toca.push({ persona, ...c, umbral, fuera, hito, direccion, clave: !!persona.data.clave });
  });
  // La dirección, las personas clave, quien pasa del umbral, quien está en sus primeros 90 días y quien no tiene nada.
  const peso = (x) => (x.direccion ? 0 : x.clave ? 1 : x.fuera ? 2 : x.hito ? 3 : 4);
  toca.sort((a, b) => peso(a) - peso(b) || (b.dias ?? Infinity) - (a.dias ?? Infinity) || porNombre(a.persona, b.persona));
  return {
    toca,
    fuera: toca.filter((x) => x.fuera).length,
    nuevos: toca.filter((x) => x.hito).length,
    nunca: toca.filter((x) => x.dias == null && !x.hito).length,
  };
}

/** Con hotel: quien está ahora en él. Sin hotel: todas menos las que ya no están en ninguno. */
function gente(hotelId) {
  const { actuales, asgPorPersona } = idx();
  return hotelId ? personasDe(hotelId) : personasDe(null).filter((p) => actuales.has(p.id) || !asgPorPersona.has(p.id));
}

// ── ¿Qué necesita? (el termómetro) ──────────────────────────────────────────

/** Opciones de caducidad de una marca de «¿Qué necesita?», en días (Ajustes → Privacidad). */
export const CADUCIDADES = [30, 60, 90];
/** Días que vale una marca: pasados, deja de contar (no sale en listas ni reportes) si no la renuevas. */
export const caducidadTermo = () => (CADUCIDADES.includes(getMeta('caducidadTermo')) ? getMeta('caducidadTermo') : 60);
/** Días entre dos fechas ISO (b − a). */
const entre = (a, b) => Math.round((parseISODate(b) - parseISODate(a)) / 864e5);

/** Lo último que marcaste de una persona, si no ha caducado: { valor, interaccion, dias, quedan } o null. */
export function termometroDe(personaId) {
  const hoy = hoyISO();
  const i = (idx().intsPorPersona.get(personaId) || []).find((x) => x.data.termometro && yaPaso(x, hoy)) || null;
  const dias = diasDesde(i);
  const max = caducidadTermo();
  return i && dias <= max ? { valor: i.data.termometro, interaccion: i, dias, quedan: max - dias } : null;
}

/** Lo último marcado hasta un día (incluido), si a ese día no había caducado. → { valor, fecha } | null */
export function termometroA(personaId, fecha) {
  const i = (idx().intsPorPersona.get(personaId) || []).find((x) => x.data.termometro && x.data.fecha && x.data.fecha <= fecha);
  return i && entre(i.data.fecha, fecha) <= caducidadTermo() ? { valor: i.data.termometro, fecha: i.data.fecha } : null;
}

/** Las interacciones de una persona, de la más reciente a la más antigua. */
export const intsDePersona = (personaId) => idx().intsPorPersona.get(personaId) || [];

/** Quién está ahora (en el hotel o en alguno) y necesita apoyo: lo último marcado (sin caducar). Lo más reciente arriba. */
export function preocupan(hotelId = null) {
  return gente(hotelId)
    .map((persona) => ({ persona, ...termometroDe(persona.id) }))
    .filter((x) => x.valor === 'preocupa')
    .sort((a, b) => a.dias - b.dias || porNombre(a.persona, b.persona));
}

/** Termómetro de un hotel: cuántas de sus personas están en cada valor (según lo último marcado). */
export function termometroHotel(hotelId) {
  const n = { bien: 0, regular: 0, preocupa: 0 };
  personasDe(hotelId).forEach((p) => {
    const t = termometroDe(p.id);
    if (t && t.valor in n) n[t.valor]++;
  });
  return n;
}

// ── Primeros 90 días y aniversarios ─────────────────────────────────────────

/** Fechas «Desde» que vienen de una carga masiva sin fecha → [{ fecha, personas }], la más reciente primero. */
export const fechasDeCarga = () => [...idx().carga].map(([fecha, personas]) => ({ fecha, personas })).sort((a, b) => b.fecha.localeCompare(a.fecha));
const esDeCarga = (f) => idx().carga.has(f);
export const sumarDias = (iso, n) => {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};

/** Días en su puesto más reciente (desde su «Desde»), si es una fecha real: { asignacion, dias } o null. */
export function diasEnPuesto(personaId) {
  const a = asignacionesActuales(personaId)
    .filter((x) => x.data.desde && !esDeCarga(x.data.desde))
    .sort((x, y) => y.data.desde.localeCompare(x.data.desde))[0];
  if (!a) return null;
  const dias = -diasDesdeHoy(a.data.desde);
  return dias >= 0 ? { asignacion: a, dias } : null;
}

/**
 * Primeros 90 días: el último hito alcanzado (día 30, 60 o 90) si no has hablado con ella desde 15 días antes
 * de ese día. Deja de salir pasado el día 120. → { hito, dias } o null.
 */
export function hitoNuevo(personaId) {
  const e = diasEnPuesto(personaId);
  if (!e || e.dias < HITOS_NUEVO[0] || e.dias > FIN_NUEVO) return null;
  const hito = [...HITOS_NUEVO].reverse().find((h) => e.dias >= h);
  const desde = sumarDias(e.asignacion.data.desde, hito - MARGEN_HITO);
  const c = ultimoContacto(personaId).interaccion;
  return c && c.data.fecha >= desde ? null : { hito, dias: e.dias };
}

/** Desde cuándo está en un hotel sin cortes (aunque haya cambiado de puesto dentro). null si no hay fecha real. */
export function enHotelDesde(personaId, hotelId) {
  const xs = asignacionesDe(personaId).filter((a) => a.data.hotelId === hotelId && a.data.desde);
  const actual = xs.find((a) => !a.data.hasta);
  if (!actual) return null;
  let desde = actual.data.desde;
  for (let seguir = true; seguir; ) {
    seguir = false;
    for (const a of xs) {
      if (a.data.hasta && a.data.desde < desde && a.data.hasta >= sumarDias(desde, -1)) {
        desde = a.data.desde;
        seguir = true;
      }
    }
  }
  return esDeCarga(desde) ? null : desde;
}

/** ¿Es una fecha sin año (solo día y mes, '--MM-DD')? Así se guarda la fecha de nacimiento (ver core/privacidad.js). */
export const sinAnio = (v) => typeof v === 'string' && v.startsWith('--');
/** La fecha de nacimiento sin el año: 'AAAA-MM-DD' → '--MM-DD'. */
export const quitarAnio = (v) => (v && !sinAnio(v) ? `--${v.slice(5)}` : v);

/** El mismo día y mes en otro año (el 29 de febrero, el 28 si el año no es bisiesto). Vale también sin año. */
export function mismoDia(iso, anio) {
  const [m, d] = iso.slice(-5).split('-').map(Number);
  const dd = m === 2 && d === 29 && !(anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0)) ? 28 : d;
  return `${anio}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/** Aniversarios en un hotel (años cumplidos en él, desde 1) entre dos fechas incluidas: [{ persona, hotelId, anios, fecha }]. */
export function aniversarios(desdeISO, hastaISO, hotelId = null) {
  const out = [];
  personasDe(hotelId).forEach((persona) => {
    const hs = hotelId ? [hotelId] : hotelesDe(persona.id);
    hs.forEach((hid) => {
      const ini = enHotelDesde(persona.id, hid);
      if (!ini) return;
      for (let y = Number(desdeISO.slice(0, 4)); y <= Number(hastaISO.slice(0, 4)); y++) {
        const fecha = mismoDia(ini, y);
        const anios = y - Number(ini.slice(0, 4));
        if (anios >= 1 && fecha >= desdeISO && fecha <= hastaISO) out.push({ persona, hotelId: hid, anios, fecha });
      }
    });
  });
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || porNombre(a.persona, b.persona));
}

/**
 * Cumpleaños entre dos fechas incluidas: [{ persona, anios: null, fecha }] (del nacimiento solo se guarda el día y
 * el mes: cuántos cumple no se sabe, ni se dice aunque alguna fecha aún traiga el año). Solo quien está ahora en
 * algún hotel (o en `hotelId`): quien ya no está no sale. El 29 de febrero, el 28 si el año no es bisiesto.
 */
export const cumpleanos = (desdeISO, hastaISO, hotelId = null) => cadaAnio('nacimiento', desdeISO, hastaISO, hotelId);

/**
 * Aniversarios en la compañía (por su fecha de antigüedad) entre dos fechas incluidas: [{ persona, anios, fecha }].
 * Como los cumpleaños: solo quien está ahora en algún hotel (o en `hotelId`).
 */
export const antiguedades = (desdeISO, hastaISO, hotelId = null) => cadaAnio('antiguedad', desdeISO, hastaISO, hotelId);

/** El mismo día y mes de una fecha de la persona (nacimiento o antigüedad), con al menos un año cumplido. */
function cadaAnio(campo, desdeISO, hastaISO, hotelId) {
  const out = [];
  personasDe(hotelId).forEach((persona) => {
    const n = persona.data[campo];
    if (!n || (!hotelId && !hotelesDe(persona.id).length)) return;
    for (let y = Number(desdeISO.slice(0, 4)); y <= Number(hastaISO.slice(0, 4)); y++) {
      const fecha = mismoDia(n, y);
      // El cumpleaños sale cada año, sin decir cuántos cumple (anios: null).
      const anios = campo === 'nacimiento' || sinAnio(n) ? null : y - Number(n.slice(0, 4));
      if ((anios == null || anios >= 1) && fecha >= desdeISO && fecha <= hastaISO) out.push({ persona, anios, fecha });
    }
  });
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || porNombre(a.persona, b.persona));
}

/** Años cumplidos desde una fecha (la antigüedad) a otra; null sin fecha o si no tiene año. */
export function edad(nacimiento, hoy = hoyISO()) {
  if (!nacimiento || sinAnio(nacimiento)) return null;
  const y = Number(hoy.slice(0, 4)) - Number(nacimiento.slice(0, 4));
  return hoy.slice(5) >= nacimiento.slice(5) ? y : y - 1;
}

/** Días 30, 60 y 90 de su puesto más reciente que caen entre dos fechas: [{ persona, hotelId, hito, fecha }]. */
export function hitosEntre(desdeISO, hastaISO, hotelId = null) {
  const out = [];
  personasDe(hotelId).forEach((persona) => {
    const e = diasEnPuesto(persona.id);
    if (!e) return;
    HITOS_NUEVO.forEach((hito) => {
      const fecha = sumarDias(e.asignacion.data.desde, hito);
      if (fecha >= desdeISO && fecha <= hastaISO) out.push({ persona, hotelId: e.asignacion.data.hotelId, hito, fecha });
    });
  });
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || porNombre(a.persona, b.persona));
}

const ORDEN_EVENTO = { cumple: 0, antig: 1, aniv: 2, hito: 3 };

/**
 * Aniversarios en la compañía (tipo 'antig') y en el hotel (tipo 'aniv'), por fecha. Si entró en la compañía en
 * ese hotel (mismo día y mismos años), solo sale el de la compañía.
 */
export function aniversariosTodos(desdeISO, hastaISO, hotelId = null) {
  const comp = antiguedades(desdeISO, hastaISO, hotelId).map((x) => ({ tipo: 'antig', ...x }));
  const ya = new Set(comp.map((x) => `${x.persona.id}|${x.fecha}|${x.anios}`));
  const hotel = aniversarios(desdeISO, hastaISO, hotelId)
    .filter((x) => !ya.has(`${x.persona.id}|${x.fecha}|${x.anios}`))
    .map((x) => ({ tipo: 'aniv', ...x }));
  return [...comp, ...hotel].sort((a, b) => a.fecha.localeCompare(b.fecha) || ORDEN_EVENTO[a.tipo] - ORDEN_EVENTO[b.tipo] || porNombre(a.persona, b.persona));
}

/**
 * Lo que pasa con las personas entre dos fechas: cumpleaños, aniversarios en la compañía y en el hotel y días
 * 30/60/90, por fecha y en ese orden → [{ tipo: 'cumple' | 'antig' | 'aniv' | 'hito', persona, fecha, anios?,
 * hotelId?, hito? }].
 */
export function eventosPersonas(desdeISO, hastaISO, hotelId = null) {
  return [
    ...cumpleanos(desdeISO, hastaISO, hotelId).map((x) => ({ tipo: 'cumple', ...x })),
    ...aniversariosTodos(desdeISO, hastaISO, hotelId),
    ...hitosEntre(desdeISO, hastaISO, hotelId).map((x) => ({ tipo: 'hito', ...x })),
  ].sort((a, b) => a.fecha.localeCompare(b.fecha) || ORDEN_EVENTO[a.tipo] - ORDEN_EVENTO[b.tipo] || porNombre(a.persona, b.persona));
}

/**
 * Los días que enseña «Hoy»: hoy; el viernes, también el sábado y el domingo; el lunes, también el fin de semana
 * que acaba de pasar (por si no abriste la app). → { desde, hasta, extra: '' | 'finde' | 'finde-pasado' }
 */
export function ventanaHoy(hoy = hoyISO()) {
  const dia = parseISODate(hoy).getDay();
  if (dia === 5) return { desde: hoy, hasta: sumarDias(hoy, 2), extra: 'finde' };
  if (dia === 1) return { desde: sumarDias(hoy, -2), hasta: hoy, extra: 'finde-pasado' };
  return { desde: hoy, hasta: hoy, extra: '' };
}

/** Lunes y domingo de la semana de una fecha. */
export function semanaDe(iso = hoyISO()) {
  const d = parseISODate(iso);
  const lunes = sumarDias(iso, -((d.getDay() + 6) % 7));
  return { lunes, domingo: sumarDias(lunes, 6) };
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
