// Piezas compartidas por las vistas: avatares, filas de tareas y selector de hotel.

import { get, save, getMeta } from '../core/store.js';
import { hoteles, hotelDeTarea, gruposPendientes, asignacionActual, asignacionesActuales, tituloInteraccion, nombrePersona, termometroDe } from '../core/consultas.js';
import { icsEvento, enlaceOutlook, nombreIcs, HORA_EVENTO } from '../core/calendario.js';
import { esc, icon, iniciales, fmtFecha, hoyISO, dialog, autosaveStatus, toast } from '../ui.js';
import { nombreTermometro, fmtPuesto } from '../core/schema.js';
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

/**
 * El avatar de una persona con la bolita del semáforo en la esquina: lo último marcado en «¿Qué necesita?»
 * (verde todo en orden, ámbar seguir de cerca, rojo necesita apoyo), si no ha caducado. Sin nada, el avatar solo.
 */
export function avatarPersona(p, cls = '') {
  const av = avatar(p.data.nombre, cls);
  const t = termometroDe(p.id);
  if (!t) return av;
  const txt = `${nombreTermometro(t.valor)}, ${hace(t.dias)}`;
  return `<span class="av-sem ${esc(cls)}">${av}<span class="bolita t-${esc(t.valor)}" role="img" aria-label="¿Qué necesita?: ${esc(txt)}" title="${esc(txt)}"><i></i></span></span>`;
}

// ── Nombres cortos ──────────────────────────────────────────────────────────

const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'i', 'da', 'do', 'dos', 'van', 'von']);
const palabras = (nombre) => String(nombre || '').trim().split(/\s+/).filter(Boolean);
/** El nombre de pila: «Marta Soler» → «Marta». */
export const nombrePila = (nombre) => palabras(nombre)[0] || '';
/**
 * Inicial del primer apellido: «Marta Soler» y «Marta Soler Gil» → «S.»; con cuatro palabras o más (nombre
 * compuesto), la penúltima: «Ana María López Gil» → «L.». Sin «de», «la»…
 */
function inicialApellido(nombre) {
  const ws = palabras(nombre).filter((w) => !PARTICULAS.has(w.toLowerCase()));
  if (ws.length < 2) return '';
  const w = ws.length >= 4 ? ws[ws.length - 2] : ws[1];
  return `${w[0].toLocaleUpperCase('es')}.`;
}
/** «Marta S.»: el nombre de pila y la inicial del primer apellido. */
export const nombreCorto = (nombre) => [nombrePila(nombre), inicialApellido(nombre)].filter(Boolean).join(' ');
/** El nombre de pila de cada persona; si se repite entre ellas, con la inicial del apellido → Map(id → texto). */
export function nombresDistintos(personas) {
  const cuenta = new Map();
  personas.forEach((p) => {
    const k = nombrePila(p.data.nombre).toLocaleLowerCase('es');
    cuenta.set(k, (cuenta.get(k) || 0) + 1);
  });
  return new Map(personas.map((p) => [p.id, cuenta.get(nombrePila(p.data.nombre).toLocaleLowerCase('es')) > 1 ? nombreCorto(p.data.nombre) : nombrePila(p.data.nombre)]));
}

/** «hoy» · «ayer» · «hace 12 días» */
export const hace = (dias) => (dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`);

/** ★ junto al nombre de una persona clave. */
export const estrella = (p) => (p?.data.clave ? `<span class="estrella" role="img" aria-label="Persona clave" title="Persona clave">${icon('star', 14)}</span>` : '');

/** «¿Qué necesita?» con su punto de color: «Necesita apoyo» (y, si se da, «· hace 3 días»). */
export const termo = (valor, extra = '', cls = '') =>
  valor ? `<span class="termo t-${esc(valor)} ${cls}"><i aria-hidden="true"></i>${esc(nombreTermometro(valor))}${extra ? ` · ${esc(extra)}` : ''}</span>` : '';

/** Etiqueta del radar: «Día 30» en los primeros 90 días; si no, «nunca» o «hace 12 días». */
export const etiquetaRadar = ({ dias, hito }, corta = false) => (hito ? `Día ${hito}` : dias == null ? 'nunca' : corta ? `${dias} días` : hace(dias));

/** Fila del radar de personas: quién es, su puesto (y sus hoteles) y cuánto hace del último contacto. */
export function filaRadar({ persona: p, dias, fuera, hito }, { conHotel = false } = {}) {
  const linea = conHotel ? lineaPuestos(p.id) : puestoDe(p.id, null, { departamento: false });
  const cuando = etiquetaRadar({ dias, hito });
  const motivo = hito ? `Primeros 90 días: día ${hito}` : `Último contacto: ${cuando}`;
  return `<button class="rad-row" data-per="${esc(p.id)}" aria-label="${esc(p.data.nombre)}. ${esc(motivo)}">
    ${avatarPersona(p)}
    <span class="rad-main"><span class="nm">${esc(p.data.nombre)}${estrella(p)}</span>${linea ? `<span class="m">${esc(linea)}</span>` : ''}</span>
    <span class="dias${dias == null || fuera ? ' late' : ''}">${esc(cuando)}</span>
  </button>`;
}

const unicos = (xs) => [...new Map(xs.filter(Boolean).map((x) => [x.toLowerCase(), x])).values()];

export { fmtPuesto }; // vive en schema.js (también lo usan los reportes)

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

// ── Tareas ──────────────────────────────────────────────────────────────────

/** Fila de tarea: casilla para completarla y texto que abre su edición. */
export function filaTarea(t, { conHotel = false } = {}) {
  const hecha = t.data.estado === 'completada';
  const f = t.data.fechaPrevista;
  const vencida = !hecha && f && f < hoyISO();
  const meta = [`registró ${t.data.registradoPor || '—'}`];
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
      <div class="field">
        <label for="tr-fecha">Fecha prevista</label>
        <input id="tr-fecha" class="input" type="date" value="${esc(t.data.fechaPrevista || '')}">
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
        <button class="btn ghost sm" type="button" data-outlook>${icon('calendar', 16)}Añadir a Outlook</button>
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
  d.querySelector('[data-outlook]').addEventListener('click', async () => {
    if (!$('#tr-fecha').value) {
      $('#tr-err').textContent = 'Pon una fecha prevista para añadirla a Outlook.';
      $('#tr-fecha').focus();
      return;
    }
    await saver.flush();
    anadirAOutlook(id);
  });
}

// ── Añadir a Outlook ────────────────────────────────────────────────────────

/** El evento de una tarea: título = la tarea; descripción = hotel, con quién y de qué interacción viene. */
export function eventoTarea(t) {
  const int = get(t.data.interaccionId);
  const hotel = hotelDeTarea(t);
  const con = (int?.data.personaIds || []).map((pid) => {
    const pu = hotel ? puestoDe(pid, hotel.id, { departamento: false }) : '';
    return `${nombrePersona(pid)}${pu ? ` (${pu})` : ''}`;
  });
  const lineas = [
    hotel ? `Hotel: ${hotel.data.nombre}` : '',
    con.length ? `Con: ${con.join(', ')}` : '',
    int ? `De: ${tituloInteraccion(int)} (${fmtFecha(int.data.fecha)})` : '',
  ].filter(Boolean);
  const descripcion = [...lineas, ...(lineas.length ? [''] : []), 'Tarea de BCN Radar'].join('\n');
  return { uid: t.id, titulo: t.data.descripcion, descripcion, fecha: t.data.fechaPrevista };
}

function descargarIcs(ev) {
  const url = URL.createObjectURL(new Blob([icsEvento(ev)], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreIcs(ev.titulo);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * En el ordenador, descarga el .ics (al abrirlo, Outlook guarda el evento). En el móvil depende de la app
 * que lo abra, así que se ofrecen las dos vías: el .ics o Outlook en la web con el evento relleno.
 */
export function anadirAOutlook(tareaId) {
  const t = get(tareaId);
  if (!t?.data.fechaPrevista) return;
  const ev = eventoTarea(t);
  const cuando = `${fmtFecha(ev.fecha)} a las ${HORA_EVENTO}, 15 minutos, con aviso`;
  if (esEscritorio()) {
    descargarIcs(ev);
    toast(`Evento descargado: ábrelo para guardarlo en Outlook (${cuando}).`);
    return;
  }
  const d = dialog(
    'dlg-outlook',
    `
    <div class="dlg-head">
      <h2>Añadir a Outlook</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <p class="hint">«${esc(ev.titulo)}» · ${esc(cuando)}.</p>
      <div class="outlook-opc">
        <button class="btn primary" type="button" data-ics>${icon('calendar', 18)}Descargar el evento (.ics)</button>
        <p class="hint">Ábrelo con Outlook o con el calendario del móvil.</p>
        <a class="btn ghost" data-web href="${esc(enlaceOutlook(ev))}" target="_blank" rel="noopener">${icon('external', 18)}Abrir en Outlook web</a>
        <p class="hint">Se abre Outlook en el navegador con el evento ya relleno: solo falta guardarlo.</p>
      </div>
    </div>`,
  );
  d.querySelector('[data-ics]').addEventListener('click', () => {
    descargarIcs(ev);
    d.close();
  });
  d.querySelector('[data-web]').addEventListener('click', () => setTimeout(() => d.close(), 300));
}
