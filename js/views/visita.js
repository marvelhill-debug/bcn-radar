// Registrar la visita a un hotel con un toque. La visita es una interacción de tipo «Visita» de ese hotel,
// con la fecha y la hora de ahora y sin personas (luego se le pueden añadir notas, personas o tareas).
// Las demás interacciones (individuales, briefings…) cuentan como contacto con las personas, no como visita.
//  · Aviso: si la app ve que estás en un hotel (a menos de 250 m, al abrirla o al volver a ella) y hoy no
//    tiene visita, pregunta «¿Registrar la visita de hoy?». Una vez por hotel y día: «Ahora no» (o
//    «Deshacer» después de registrarla) no vuelve a preguntar hoy por ese hotel.
//  · Botón «Registrar visita»: con un hotel elegido y sin visita hoy. En el móvil, encima de «+ Interacción»;
//    en el ordenador, en el selector de hotel. Desaparece en cuanto la registras.
// Una web no puede vigilar la ubicación con la app cerrada: el aviso sale cuando la abres estando allí.
// Un centro de operaciones no se visita: ni aviso ni botón.

import { TYPES, TIPO_VISITA, esCentro } from '../core/schema.js';
import { ultimaVisita } from '../core/consultas.js';
import { cambiarVarios, deshacer, get, getMeta, setMeta } from '../core/store.js';
import { newId } from '../core/ids.js';
import { aquiIds } from '../contexto.js';
import { dialog, esc, icon, toast, hoyISO, ahoraHM, escribiendoEn } from '../ui.js';
import { autor, hace } from './comun.js';

/** ¿Ya hay una visita hoy en este hotel? */
export const visitadoHoy = (hotelId) => !!hotelId && ultimaVisita(hotelId).dias === 0;

/** ¿Toca ofrecer «Registrar visita»? Con un hotel (no un centro de operaciones) que hoy aún no la tiene. */
export const puedeVisitar = (hotelId) => !!get(hotelId) && !esCentro(get(hotelId)) && !visitadoHoy(hotelId);

// Hoteles por los que ya no hay que preguntar hoy (solo en este dispositivo).
const META_NO = 'visitaNoPreguntar';
const noPreguntar = () => {
  const m = getMeta(META_NO);
  return m?.fecha === hoyISO() ? m.ids || [] : [];
};
const dejarDePreguntar = (hotelId) => setMeta(META_NO, { fecha: hoyISO(), ids: [...new Set([...noPreguntar(), hotelId])] });

/** Registra la visita de hoy (si aún no la hay) y ofrece deshacerla. */
export async function registrarVisita(hotelId) {
  if (!puedeVisitar(hotelId)) return;
  const h = get(hotelId);
  const data = { tipo: TIPO_VISITA, fecha: hoyISO(), hora: ahoraHM(), hotelId, titulo: '', personaIds: [], registradoPor: autor() };
  const hecho = await cambiarVarios({ guardar: [{ type: 'interaccion', id: newId(TYPES.interaccion.prefix), data }] });
  if (!hecho) return;
  toast(`Visita a ${h.data.nombre} registrada`, {
    ms: 6000,
    accion: {
      texto: 'Deshacer',
      fn: async () => {
        await dejarDePreguntar(hotelId);
        await deshacer(hecho);
      },
    },
  });
}

let preguntando = false;

/**
 * Si estás en un hotel sin visita hoy, pregunta si la registras. Se llama cada vez que cambia lo que la app
 * sabe de dónde estás; no pregunta si ya hay otra ventana abierta o estás escribiendo.
 */
export function avisoVisita() {
  if (preguntando || !getMeta('author') || document.querySelector('dialog[open]') || escribiendoEn(document.body)) return;
  const id = aquiIds()[0];
  if (!id || !puedeVisitar(id) || noPreguntar().includes(id)) return;
  const h = get(id);
  if (!h) return;
  preguntando = true;
  const { dias } = ultimaVisita(id);
  const d = dialog(
    'dlg-visita',
    `<div class="dlg-body confirm visita-aviso" tabindex="-1" autofocus>
      <span class="visita-ico" aria-hidden="true">${icon('pin', 22)}</span>
      <h2>Estás en ${esc(h.data.nombre)}</h2>
      <p>¿Registrar la visita de hoy? ${dias == null ? 'Todavía no tiene ninguna.' : `La última fue ${hace(dias)}.`}</p>
      <div class="row-btns">
        <button class="btn primary" data-si>${icon('check', 18)}Registrar visita</button>
        <button class="btn ghost" data-close>Ahora no</button>
      </div>
    </div>`,
  );
  let si = false;
  d.querySelector('[data-si]').addEventListener('click', () => {
    si = true;
    d.close();
  });
  d.addEventListener('close', async () => {
    preguntando = false;
    if (si) await registrarVisita(id);
    else await dejarDePreguntar(id);
  });
}
