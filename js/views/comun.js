// Piezas compartidas por las vistas: avatares, filas de tareas, responsables y selector de hotel.

import { get, save, getMeta } from '../core/store.js';
import { hoteles, personasDe, nombreResponsable, hotelDeTarea, gruposPendientes, asignacionActual, asignacionesActuales, tituloInteraccion } from '../core/consultas.js';
import { esc, icon, iniciales, fmtFecha, hoyISO, dialog, autosaveStatus, toast } from '../ui.js';
import { botonBorrar, borrarTarea } from './borrar.js';

export const autor = () => getMeta('author') || 'Sin nombre';

export const esEscritorio = () => matchMedia('(min-width: 900px)').matches;

/** Círculo con iniciales; el color sale del nombre para que cada persona tenga siempre el mismo. */
const TONOS = ['t1', 't2', 't3', 't4', 't5'];
export function avatar(nombre, cls = '') {
  let h = 0;
  for (const c of String(nombre)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="av ${TONOS[h % TONOS.length]} ${cls}" aria-hidden="true">${esc(iniciales(nombre))}</span>`;
}

/** «hoy» · «ayer» · «hace 12 días» */
export const hace = (dias) => (dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`);

/** Fila del radar de personas: quién es, su puesto (y sus hoteles) y cuánto hace del último contacto. */
export function filaRadar({ persona: p, dias, fuera }, { conHotel = false } = {}) {
  const linea = conHotel ? lineaPuestos(p.id) : puestoDe(p.id, null, { departamento: false });
  const cuando = dias == null ? 'nunca' : hace(dias);
  return `<button class="rad-row" data-per="${esc(p.id)}" aria-label="${esc(p.data.nombre)}. Último contacto: ${esc(cuando)}">
    ${avatar(p.data.nombre)}
    <span class="rad-main"><span class="nm">${esc(p.data.nombre)}</span>${linea ? `<span class="m">${esc(linea)}</span>` : ''}</span>
    <span class="dias${dias == null || fuera ? ' late' : ''}">${esc(cuando)}</span>
  </button>`;
}

const unicos = (xs) => [...new Map(xs.filter(Boolean).map((x) => [x.toLowerCase(), x])).values()];

/**
 * Un puesto escrito todo en MAYÚSCULAS se ve en minúsculas, con la primera en mayúscula: «HOUSEKEEPING
 * MANAGER» → «Housekeeping manager». Las siglas sin vocales (RRHH, SSTT, HR, F&B) se quedan como están y
 * lo que ya tiene minúsculas no se toca. Solo cambia cómo se ve: el dato guardado sigue igual.
 */
export function fmtPuesto(s) {
  const t = (s || '').trim();
  if (!/\p{Lu}/u.test(t) || /\p{Ll}/u.test(t)) return t;
  const sigla = (w) => (w.match(/\p{L}/gu) || []).length > 1 && !/[AEIOUÁÉÍÓÚÜ]/u.test(w);
  const x = t.split(/(\s+)/).map((w) => (sigla(w) ? w : w.toLocaleLowerCase('es'))).join('');
  return x.charAt(0).toLocaleUpperCase('es') + x.slice(1);
}

/**
 * «Jefa de recepción · Recepción»: su puesto en ese hotel o, sin hotel, el de ahora. Con varios hoteles y
 * puestos distintos, los puestos separados por « / ».
 */
export function puestoDe(personaId, hotelId = null, { departamento = true } = {}) {
  const uno = (a) => [fmtPuesto(a.data.puesto), departamento ? fmtPuesto(a.data.departamento) : ''].filter(Boolean).join(' · ');
  if (hotelId) {
    const a = asignacionActual(personaId, hotelId);
    return a ? uno(a) : '';
  }
  const xs = asignacionesActuales(personaId);
  return xs.length > 1 ? unicos(xs.map((a) => fmtPuesto(a.data.puesto))).join(' / ') : xs[0] ? uno(xs[0]) : '';
}

/**
 * Puesto y hoteles en una línea, para las listas con «Todos»: «Cluster manager · Hotel Alfa, Hotel Beta»;
 * con puestos distintos, «Jefa de RR. HH. · Hotel Alfa / Jefa de formación · Hotel Beta».
 */
export function lineaPuestos(personaId) {
  const xs = asignacionesActuales(personaId);
  if (!xs.length) return 'Sin hotel';
  const hotel = (a) => get(a.data.hotelId)?.data.nombre || 'Hotel eliminado';
  const puestos = unicos(xs.map((a) => fmtPuesto(a.data.puesto)));
  if (puestos.length <= 1) return [puestos[0], xs.map(hotel).join(', ')].filter(Boolean).join(' · ');
  return xs.map((a) => [fmtPuesto(a.data.puesto), hotel(a)].filter(Boolean).join(' · ')).join(' / ');
}

export function opcionesHotel(selId, { vacia = null } = {}) {
  return `${vacia != null ? `<option value="">${esc(vacia)}</option>` : ''}${hoteles()
    .map((h) => `<option value="${esc(h.id)}" ${h.id === selId ? 'selected' : ''}>${esc(h.data.nombre)}</option>`)
    .join('')}`;
}

// ── Responsable de una tarea ────────────────────────────────────────────────
// Se escribe a mano con sugerencias. Si coincide con una persona del directorio se guarda su ID
// (así, si cambia de nombre, la tarea lo refleja); si no, se guarda el texto tal cual.

export function datalistResponsables(id) {
  const nombres = [autor(), ...personasDe(null).map((p) => p.data.nombre)];
  return `<datalist id="${id}">${[...new Set(nombres)].map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`;
}

export function resolverResponsable(texto) {
  const t = String(texto || '').trim();
  if (!t) return { responsable: '', responsableId: null };
  const p = personasDe(null).find((x) => x.data.nombre.localeCompare(t, 'es', { sensitivity: 'base' }) === 0);
  return { responsable: p ? p.data.nombre : t, responsableId: p ? p.id : null };
}

// ── Tareas ──────────────────────────────────────────────────────────────────

/** Fila de tarea: casilla para completarla y texto que abre su edición. */
export function filaTarea(t, { conHotel = false } = {}) {
  const hecha = t.data.estado === 'completada';
  const f = t.data.fechaPrevista;
  const vencida = !hecha && f && f < hoyISO();
  const meta = [`Resp. ${nombreResponsable(t)}`, `registró ${t.data.registradoPor || '—'}`];
  if (conHotel) meta.unshift(hotelDeTarea(t)?.data.nombre || 'Sin hotel');
  const fecha = hecha
    ? `Hecha${t.data.fechaFin ? ` ${fmtFecha(t.data.fechaFin)}` : ''}`
    : f
      ? `${vencida ? 'Venció ' : ''}${fmtFecha(f)}`
      : '';
  return `<div class="tarea${hecha ? ' done' : ''}">
    <button class="tick" data-tick="${esc(t.id)}" aria-pressed="${hecha}" aria-label="${hecha ? 'Marcar como pendiente' : 'Marcar como hecha'}: ${esc(t.data.descripcion)}">${hecha ? icon('check', 14) : ''}</button>
    <button class="tarea-txt" data-tarea="${esc(t.id)}">
      <span class="t">${esc(t.data.descripcion)}</span>
      <span class="m">${meta.map(esc).join(' · ')}</span>
    </button>
    ${fecha ? `<span class="due${vencida ? ' late' : ''}">${esc(fecha)}</span>` : ''}
  </div>`;
}

/** Lista agrupada: vencidas, esta semana, más adelante, sin fecha. */
export function listaPendientes(tareas, { conHotel = false, max = Infinity } = {}) {
  let quedan = max;
  return gruposPendientes(tareas)
    .map((g) => {
      const items = g.items.slice(0, Math.max(0, quedan));
      quedan -= items.length;
      if (!items.length) return '';
      return `<div class="grupo ${g.key}"><h4>${esc(g.label)} · ${g.items.length}</h4>${items.map((t) => filaTarea(t, { conHotel })).join('')}</div>`;
    })
    .join('');
}

export async function alternarTarea(id) {
  const t = get(id);
  if (!t) return;
  const hecha = t.data.estado === 'completada';
  await save('tarea', id, { ...t.data, estado: hecha ? 'pendiente' : 'completada', fechaFin: hecha ? '' : hoyISO() });
  toast(hecha ? 'Tarea pendiente otra vez' : 'Tarea hecha');
}

/** Gestiona los clics en filas de tarea dentro de un contenedor. Devuelve true si el clic era suyo. */
export function clicTarea(e, { abrirInteraccion } = {}) {
  const tick = e.target.closest('[data-tick]');
  if (tick) {
    alternarTarea(tick.dataset.tick);
    return true;
  }
  const t = e.target.closest('[data-tarea]');
  if (t) {
    openTarea(t.dataset.tarea, { abrirInteraccion });
    return true;
  }
  return false;
}

/** Edición de una tarea, con guardado automático. */
export function openTarea(id, { abrirInteraccion } = {}) {
  const t = get(id);
  if (!t) return;
  const int = get(t.data.interaccionId);
  const hecha = t.data.estado === 'completada';
  const d = dialog(
    'dlg-tarea',
    `
    <div class="dlg-head">
      <h2>Tarea</h2>
      ${botonBorrar('Borrar esta tarea')}
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <div class="field">
        <label for="tr-desc">Descripción</label>
        <textarea id="tr-desc" class="input area" rows="2">${esc(t.data.descripcion)}</textarea>
      </div>
      <div class="two">
        <div class="field">
          <label for="tr-resp">Responsable</label>
          <input id="tr-resp" class="input" list="tr-resp-dl" value="${esc(nombreResponsable(t) === 'Sin responsable' ? '' : nombreResponsable(t))}" autocomplete="off">
          ${datalistResponsables('tr-resp-dl')}
        </div>
        <div class="field">
          <label for="tr-fecha">Fecha prevista</label>
          <input id="tr-fecha" class="input" type="date" value="${esc(t.data.fechaPrevista || '')}">
        </div>
      </div>
      <div class="two">
        <label class="check"><input type="checkbox" id="tr-hecha" ${hecha ? 'checked' : ''}><span>Hecha</span></label>
        <div class="field" id="tr-fin-f" ${hecha ? '' : 'hidden'}>
          <label for="tr-fin">Fecha real de fin</label>
          <input id="tr-fin" class="input" type="date" value="${esc(t.data.fechaFin || '')}">
        </div>
      </div>
      <p class="meta-line">Registrada por ${esc(t.data.registradoPor || '—')} · ${esc(fmtFecha(t.createdAt.slice(0, 10)))}${int ? ` · de «${esc(tituloInteraccion(int))}» (${esc(fmtFecha(int.data.fecha))})` : ''}</p>
      <p class="error" id="tr-err" role="alert"></p>
      <div class="row-btns">
        <span class="saved" id="tr-st" aria-live="polite"></span>
        ${int && abrirInteraccion ? '<button class="btn ghost sm" data-ver-int>Ver la interacción</button>' : ''}
      </div>
    </div>`,
  );
  const $ = (s) => d.querySelector(s);
  const saver = autosaveStatus($('#tr-st'), (data) => save('tarea', id, { ...get(id).data, ...data }));
  d.addEventListener('input', () => {
    const desc = $('#tr-desc').value.trim();
    const done = $('#tr-hecha').checked;
    $('#tr-fin-f').hidden = !done;
    if (done && !$('#tr-fin').value) $('#tr-fin').value = hoyISO();
    $('#tr-err').textContent = desc ? '' : 'La descripción no puede quedar vacía.';
    if (!desc) return;
    saver.schedule({
      descripcion: desc,
      ...resolverResponsable($('#tr-resp').value),
      fechaPrevista: $('#tr-fecha').value,
      estado: done ? 'completada' : 'pendiente',
      fechaFin: done ? $('#tr-fin').value : '',
    });
  });
  d.addEventListener('close', () => saver.flush());
  d.querySelector('[data-ver-int]')?.addEventListener('click', () => {
    d.close();
    abrirInteraccion(int.id);
  });
  d.querySelector('[data-borrar]').addEventListener('click', async () => {
    await saver.flush();
    if (await borrarTarea(id)) d.close();
  });
}
