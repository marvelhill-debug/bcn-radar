// Hotel en contexto: el hotel en el que estás. Filtra todas las pestañas.
//
//  · Automático: al abrir la app (y al volver a ella) se mira la ubicación y se elige el hotel
//    en el que estás (a menos de 250 m) o, si no estás en ninguno, el más cercano a menos de 3 km.
//    Más lejos de todos → «Todos los hoteles».
//  · Manual: si eliges otro hotel (o «Todos»), se respeta hasta que llegues a un hotel distinto
//    del que tenías al lado cuando lo elegiste («ancla»).
//
// La elección vive solo en este dispositivo (meta 'contexto'). La posición solo en memoria.

import { getMeta, setMeta, get, notify } from './core/store.js';
import { hoteles } from './core/consultas.js';
import { distancia, permisoUbicacion, posicionActual, RADIO_AQUI, RADIO_CERCA } from './core/ubicacion.js';
import { esc, icon, fmtDistancia, toast } from './ui.js';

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

export const distanciaA = (h) => (pos && h?.data.ubicacion ? distancia(pos, h.data.ubicacion) : null);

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
  let id;
  if (aqui.length) id = aqui.includes(c.hotelId) ? c.hotelId : aqui[0];
  else id = cerca[0].d <= RADIO_CERCA ? cerca[0].h.id : null;
  return id === (c.hotelId || null) && c.modo === 'auto' ? null : { hotelId: id, modo: 'auto', ancla: null };
}

const hayUbicaciones = () => hoteles().some((h) => h.data.ubicacion);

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

// ── Barra de hoteles (todas las pestañas) ───────────────────────────────────

export function renderCtxBar(el) {
  const hs = hoteles();
  if (!hs.length) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.hidden = false;
  const actual = hotelActualId();
  const cerca = cercania();
  const aqui = new Set(cerca.filter((x) => x.d <= RADIO_AQUI).map((x) => x.h.id));
  const masCercano = !aqui.size && cerca[0]?.d <= RADIO_CERCA ? cerca[0].h.id : null;
  const dist = new Map(cerca.map((x) => [x.h.id, x.d]));

  const chip = (h) => {
    const sel = h.id === actual;
    const etiqueta = aqui.has(h.id) ? 'aquí' : h.id === masCercano ? fmtDistancia(dist.get(h.id)) : '';
    return `<button class="ctx-chip${sel ? ' on' : ''}" data-ctx="${esc(h.id)}" aria-pressed="${sel}">
      ${etiqueta ? icon('pin', 15) : ''}<span class="nm">${esc(h.data.nombre)}</span>${etiqueta ? `<small>${esc(etiqueta)}</small>` : ''}
    </button>`;
  };

  const loc = hayUbicaciones()
    ? `<button class="ctx-loc${buscando ? ' busy' : ''}" data-ctx-loc aria-label="${permiso === 'granted' ? 'Buscar el hotel en el que estoy' : 'Usar mi ubicación para elegir el hotel'}" title="Usar mi ubicación">${icon('locate', 20)}</button>`
    : '';

  const antes = el.querySelector('.ctx-row')?.scrollLeft || 0;
  el.innerHTML = `
    <div class="ctx-row">
      <button class="ctx-chip${actual ? '' : ' on'}" data-ctx="" aria-pressed="${!actual}">Todos</button>
      ${hs.map(chip).join('')}
    </div>
    ${loc}`;

  el.onclick = (e) => {
    const b = e.target.closest('[data-ctx]');
    if (b) {
      elegirHotel(b.dataset.ctx || null);
      return;
    }
    if (e.target.closest('[data-ctx-loc]')) localizar({ pedir: true, forzar: true });
  };
  // Conserva el desplazamiento horizontal y asegura que el hotel elegido se ve (sin mover la página).
  const row = el.querySelector('.ctx-row');
  row.scrollLeft = antes;
  const on = row.querySelector('.on');
  if (on && (on.offsetLeft < row.scrollLeft || on.offsetLeft + on.offsetWidth > row.scrollLeft + row.clientWidth)) {
    row.scrollLeft = Math.max(0, on.offsetLeft - 12);
  }
}
