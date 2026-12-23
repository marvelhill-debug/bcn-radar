// Hotel en contexto: el hotel en el que estás. Filtra todas las pestañas.
//
//  · Automático: al abrir la app (y al volver a ella) se mira la ubicación y se elige el hotel
//    en el que estás (a menos de 250 m). Si no estás en ninguno → «Todos los hoteles».
//  · Manual: si eliges otro hotel (o «Todos»), se respeta hasta que llegues a un hotel distinto
//    del que tenías al lado cuando lo elegiste («ancla»).
//
// La elección vive solo en este dispositivo (meta 'contexto'). La posición solo en memoria.

import { getMeta, setMeta, get, notify } from './core/store.js';
import { hoteles } from './core/consultas.js';
import { esCentro } from './core/schema.js';
import { distancia, permisoUbicacion, posicionActual, RADIO_AQUI } from './core/ubicacion.js';
import { toast } from './ui.js';

let pos = null;
let buscando = false;
let permiso = null;

export const hotelActualId = () => {
  const id = getMeta('contexto')?.hotelId;
  return id && get(id) ? id : null;
};
export const hotelActual = () => {
  const id = hotelActualId();
  return id ? get(id) : null;
};

// Un centro de operaciones no tiene sitio: nunca está «cerca» ni se elige por la ubicación.
const conSitio = (h) => !!h?.data.ubicacion && !esCentro(h);
export const distanciaA = (h) => (pos && conSitio(h) ? distancia(pos, h.data.ubicacion) : null);

/** Hoteles con ubicación, del más cercano al más lejano: [{ h, d }] */
export function cercania() {
  if (!pos) return [];
  return hoteles()
    .map((h) => ({ h, d: distanciaA(h) }))
    .filter((x) => x.d != null)
    .sort((a, b) => a.d - b.d);
}
export const aquiIds = () => cercania().filter((x) => x.d <= RADIO_AQUI).map((x) => x.h.id);

/** Elección manual (hotelId null = todos los hoteles). */
export async function elegirHotel(hotelId) {
  await setMeta('contexto', { hotelId: hotelId || null, modo: 'manual', ancla: aquiIds()[0] ?? null });
}

function decidir() {
  const c = getMeta('contexto') || { hotelId: null, modo: 'auto', ancla: null };
  const cerca = cercania();
  if (!cerca.length) return null;
  const aqui = cerca.filter((x) => x.d <= RADIO_AQUI).map((x) => x.h.id);
  if (c.modo === 'manual') {
    // Sigue mandando tu elección, salvo que hayas llegado a otro hotel.
    if (aqui.length && !aqui.includes(c.ancla) && !aqui.includes(c.hotelId)) {
      return { hotelId: aqui[0], modo: 'auto', ancla: null };
    }
    return null;
  }
  const id = aqui.length ? (aqui.includes(c.hotelId) ? c.hotelId : aqui[0]) : null;
  return id === (c.hotelId || null) && c.modo === 'auto' ? null : { hotelId: id, modo: 'auto', ancla: null };
}

export const hayUbicaciones = () => hoteles().some(conSitio);

/** Para el botón de ubicación: si está buscando y qué permiso hay. */
export const estadoUbicacion = () => ({ buscando, permiso });

/**
 * Mira dónde estás y, si toca, cambia el hotel en contexto.
 * `pedir`: si aún no hay permiso, lo pide (solo cuando lo pulsas tú). `forzar`: vuelve a modo automático.
 * `fresca`: lectura nueva, sin aprovechar la del último minuto (por defecto, al pulsar el botón).
 */
export async function localizar({ pedir = false, forzar = false, fresca = forzar } = {}) {
  if (buscando || !hayUbicaciones()) return;
  permiso = await permisoUbicacion();
  if (permiso === 'unsupported' || permiso === 'denied' || (permiso === 'prompt' && !pedir)) {
    notify({ ctx: true });
    if (pedir && permiso === 'denied') toast('BCN Radar no tiene permiso para usar la ubicación. Puedes darlo en los ajustes del navegador.', { ms: 5000 });
    return;
  }
  buscando = true;
  notify({ ctx: true });
  try {
    pos = await posicionActual({ fresca });
    permiso = 'granted';
    if (forzar) {
      const c = getMeta('contexto') || {};
      await setMeta('contexto', { hotelId: c.hotelId || null, modo: 'auto', ancla: null });
    }
    const next = decidir();
    if (next) await setMeta('contexto', next);
    if (forzar && !aquiIds().length && !next?.hotelId && !hotelActualId()) {
      toast('No estás cerca de ninguno de tus hoteles.');
    }
  } catch (e) {
    if (pedir) toast(e.message, { ms: 5000 });
  } finally {
    buscando = false;
    notify({ ctx: true });
  }
}

/**
 * Posición que acaba de obtener otra parte de la app (por ejemplo, al guardar la ubicación de un hotel)
 * o, sin argumento, vuelve a decidir con la que ya hay (cuando cambian las coordenadas de un hotel).
 */
export async function usarPosicion(p) {
  if (!p && !pos) return localizar(); // aún no sabemos dónde estás: mirar (sin pedir permiso)
  if (p) {
    pos = p;
    permiso = 'granted';
  }
  const next = decidir();
  if (next) await setMeta('contexto', next);
  notify({ ctx: true });
}

export function initContexto() {
  localizar();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (!pos || Date.now() - pos.at > 5 * 60 * 1000)) localizar();
  });
}
