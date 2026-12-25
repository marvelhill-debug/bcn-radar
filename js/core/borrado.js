// Qué se lleva cada borrado. Nada se borra a medias: cada plan se aplica de una vez con cambiarVarios()
// y se puede deshacer. Los borrados viajan al sincronizar como cualquier otro cambio.
//
//  · Hotel: sus interacciones (con sus notas y tareas), sus datos de indicadores y los puestos de la gente en él.
//    Las personas se quedan (sin ese hotel), salvo que pidas borrar también a las que están ahora solo en él:
//    quien está además en otro hotel (un cluster, por ejemplo) se queda siempre, con sus otros hoteles.
//  · Persona: con su histórico de puestos. Sale de las interacciones con más gente (que se quedan) y, si era
//    responsable de alguna tarea antigua (de antes de la 0.10), su nombre se queda escrito en la tarea. Con
//    `conSolas`, también sus interacciones a solas (con sus notas y tareas): es lo que hablasteis de ella.
//  · Interacción: con sus notas y tareas.  · Tarea y nota: solo ellas.

import { get, list } from './store.js';
import { notasDe, tareasDe, asignacionesDe, personasDe, hotelesDe } from './consultas.js';
import { BCN } from './schema.js';

const ids = (xs) => xs.map((x) => x.id);

/** Una interacción con todo lo suyo. */
export function planInteraccion(id) {
  return { borrar: [id, ...ids(notasDe(id)), ...ids(tareasDe(id))], guardar: [] };
}

/**
 * Lo que cambia fuera de las personas al borrarlas (`personas`: id → nombre): salen de las interacciones
 * en las que estaban y, en las tareas a su cargo, su nombre se queda escrito. Un solo cambio por registro,
 * aunque estén varias en la misma interacción. `fuera`: lo que ya se borra, que no se toca.
 */
function huella(personas, fuera = new Set()) {
  const guardar = [];
  for (const i of list('interaccion')) {
    const ps = i.data.personaIds || [];
    if (fuera.has(i.id) || !ps.some((x) => personas.has(x))) continue;
    guardar.push({ type: 'interaccion', id: i.id, data: { ...i.data, personaIds: ps.filter((x) => !personas.has(x)) } });
  }
  for (const t of list('tarea')) {
    if (fuera.has(t.id) || !personas.has(t.data.responsableId)) continue;
    guardar.push({ type: 'tarea', id: t.id, data: { ...t.data, responsable: personas.get(t.data.responsableId) || t.data.responsable || '', responsableId: null } });
  }
  return guardar;
}

export function planPersona(pid, { conSolas = false } = {}) {
  const p = get(pid);
  const suyas = list('interaccion').filter((i) => (i.data.personaIds || []).includes(pid));
  const solas = suyas.filter((i) => i.data.personaIds.length === 1);
  const borrar = [pid, ...ids(asignacionesDe(pid)), ...(conSolas ? solas.flatMap((i) => planInteraccion(i.id).borrar) : [])];
  return {
    borrar,
    guardar: huella(new Map([[pid, p?.data.nombre || '']]), new Set(borrar)),
    n: { interacciones: suyas.length, solas: solas.length, conMas: suyas.length - solas.length },
  };
}

/**
 * Olvidar lo personal de alguien que ya no está (limpieza de Ajustes → Privacidad): su «Para recordar» y, de sus
 * interacciones a solas, las notas y la marca de «¿Qué necesita?». La persona y sus puestos se quedan.
 */
export function planOlvidar(pid) {
  const p = get(pid);
  const solas = list('interaccion').filter((i) => (i.data.personaIds || []).length === 1 && i.data.personaIds[0] === pid);
  const borrar = solas.flatMap((i) => ids(notasDe(i.id)));
  const guardar = solas.filter((i) => i.data.termometro).map((i) => ({ type: 'interaccion', id: i.id, data: { ...i.data, termometro: '' } }));
  if (p?.data.contexto) guardar.push({ type: 'persona', id: pid, data: { ...p.data, contexto: '' } });
  return { borrar, guardar, n: { notas: borrar.length, marcas: solas.filter((i) => i.data.termometro).length, recordar: !!p?.data.contexto } };
}

/**
 * Un hotel con todo lo suyo. `conPersonas`: borra también a las personas que están ahora solo en él
 * (con todo su histórico). Las que están además en otro hotel (`siguen`) nunca se borran: pierden este.
 */
export function planHotel(hid, { conPersonas = false } = {}) {
  const ints = list('interaccion').filter((i) => i.data.hotelId === hid);
  const inds = list('indicador').filter((r) => r.data.hotelId === hid && hid !== BCN);
  const asgs = list('asignacion').filter((a) => a.data.hotelId === hid);
  const gente = personasDe(hid);
  const siguen = gente.filter((p) => hotelesDe(p.id).some((h) => h !== hid));
  const solo = gente.filter((p) => !siguen.includes(p));
  const borrar = [hid, ...ints.flatMap((i) => planInteraccion(i.id).borrar), ...ids(inds), ...ids(asgs)];
  if (conPersonas) solo.forEach((p) => borrar.push(p.id, ...ids(asignacionesDe(p.id))));
  const fuera = new Set(borrar);
  const guardar = conPersonas ? huella(new Map(solo.map((p) => [p.id, p.data.nombre])), fuera) : [];
  const n = {
    interacciones: ints.length,
    notas: ints.reduce((s, i) => s + notasDe(i.id).length, 0),
    tareas: ints.reduce((s, i) => s + tareasDe(i.id).length, 0),
    indicadores: inds.length,
    personas: solo.length,
    siguen: siguen.map((p) => ({ nombre: p.data.nombre, hoteles: hotelesDe(p.id).filter((h) => h !== hid).map((h) => get(h)?.data.nombre).filter(Boolean) })),
  };
  return { borrar: [...fuera], guardar, n };
}
