// Pestaña Personas.
//  · Con «Todos»: buscador, «Sin contacto reciente» (a quién llevas más tiempo sin ver) y el directorio.
//  · Con un hotel elegido: «A quién te toca ver», la dirección del hotel destacada, los jefes de departamento
//    y, plegado, quién estuvo antes en el hotel.
// El hotel de cada persona vive en sus asignaciones (desde/hasta): cambiar de hotel cierra la
// asignación actual y abre otra, así nunca se pierde por dónde ha pasado.

import { get, save, subscribe } from '../core/store.js';
import { personasDe, asignacionActual, asignacionesActuales, asignacionesDe, abiertasEn, hotelesDe, interaccionesDe, tareasDeResponsable, radarPersonas, ultimoContacto, umbralContacto, direccionDe, antesEn, tituloInteraccion } from '../core/consultas.js';
import { UMBRAL_CONTACTO, UMBRAL_CONTACTO_DIRECCION, tipoInteraccion } from '../core/schema.js';
import { hotelActual, hotelActualId } from '../contexto.js';
import { esc, icon, dialog, bindAutosave, confirmar, toast, vivo, fmtFecha, hoyISO, plural } from '../ui.js';
import { avatar, puestoDe, lineaPuestos, opcionesHotel, filaTarea, clicTarea, filaRadar, hace, fmtPuesto } from './comun.js';
import { abrirInteraccion, openNuevaInteraccion } from './interacciones.js';
import { botonBorrar, borrarPersona } from './borrar.js';

export function renderPersonas(el) {
  const ctx = hotelActual();
  if (ctx) renderHotel(el, ctx);
  else renderTodos(el);
  el.onclick = (e) => {
    if (e.target.closest('[data-per-nueva]')) return openNuevaPersona();
    const t = e.target.closest('[data-radar]');
    if (t) return alternarRadar(el, t.dataset.radar);
    const n = e.target.closest('[data-int-con]');
    if (n) return openNuevaInteraccion({ hotelId: hotelActualId(), personaId: n.dataset.intCon });
    const r = e.target.closest('[data-per]');
    if (r) openPersona(r.dataset.per);
  };
}

const cabecera = (n, extra = '') => `
  <div class="view-head">
    <h1>Personas</h1>
    <span class="sub">${n ? plural(n, 'persona', 'personas') : ''}${extra}</span>
    <button class="btn ghost sm head-action" data-per-nueva>${icon('plus', 18)}Añadir persona</button>
  </div>`;

const vacio = (ctx) => `<section class="empty">${icon('people', 32)}<p>${ctx ? `Nadie en ${esc(ctx.data.nombre)} todavía.` : 'Aún no hay personas.'} Añade a las personas con las que trabajas: su puesto, su hotel y, si cambian de hotel, el histórico.</p>
  <button class="btn primary" data-per-nueva>${icon('plus', 18)}Añadir persona</button></section>`;

// ── Con «Todos»: buscador, sin contacto reciente y directorio ────────────────

const normal = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let consulta = ''; // se conserva al repintar

function renderTodos(el) {
  const personas = personasDe(null);
  if (!personas.length) {
    el.innerHTML = cabecera(0) + vacio(null);
    return;
  }
  el.innerHTML = `${cabecera(personas.length)}
    <div class="per-layout${consulta ? ' buscando' : ''}">
      <label class="buscador">${icon('search', 18)}<span class="sr">Buscar personas</span>
        <input type="search" id="per-q" class="input" placeholder="Buscar por nombre, puesto u hotel" value="${esc(consulta)}" autocomplete="off" enterkeyhint="search">
      </label>
      ${seccionRadar(null)}
      <div class="per-list">${personas.map((p) => filaPersona(p, {})).join('')}</div>
      <p class="hint per-nada" hidden></p>
    </div>`;
  const q = el.querySelector('#per-q');
  const filtrar = () => {
    consulta = q.value.trim();
    const t = normal(consulta);
    let n = 0;
    el.querySelectorAll('.per-list .per-row').forEach((r) => {
      const si = !t || r.dataset.q.includes(t);
      r.hidden = !si;
      n += si;
    });
    el.querySelector('.per-layout').classList.toggle('buscando', !!t);
    const nada = el.querySelector('.per-nada');
    nada.hidden = n > 0;
    nada.textContent = n ? '' : `Nadie coincide con «${consulta}».`;
  };
  q.oninput = filtrar;
  if (consulta) filtrar();
}

// ── Con un hotel elegido ────────────────────────────────────────────────────

function renderHotel(el, ctx) {
  const personas = personasDe(ctx.id);
  const antes = antesEn(ctx.id);
  if (!personas.length && !antes.length) {
    el.innerHTML = cabecera(0) + vacio(ctx);
    return;
  }
  const dir = direccionDe(ctx.id);
  const jefes = personas.filter((p) => !dir.includes(p));
  const { toca, nunca, fuera } = radarPersonas(ctx.id);
  el.innerHTML = `${cabecera(personas.length)}
    <section class="card sec toca" aria-label="A quién te toca ver">
      <div class="sec-head"><h2>A quién te toca ver</h2><span class="sub">${
        toca.length
          ? resumenRadar(fuera, nunca)
          : 'Todo el mundo al día'
      }</span></div>
      ${
        toca.length
          ? `<div class="toca-row">${toca
              .map(
                ({ persona: p, dias }) => `<button class="toca-chip" data-per="${esc(p.id)}">${avatar(p.data.nombre)}<span class="nm">${esc(p.data.nombre.split(' ')[0])}</span><span class="dias late">${
                  dias == null ? 'nunca' : `${dias} días`
                }</span></button>`,
              )
              .join('')}</div>`
          : ''
      }
    </section>
    ${dir.map((p) => filaDireccion(p, ctx.id)).join('')}
    <div class="per-list">${jefes.map((p) => filaPersona(p, { hotelId: ctx.id, contacto: true })).join('')}</div>
    ${
      antes.length
        ? `<details class="antes"><summary>${icon('chevron', 16)}Antes en este hotel · ${antes.length}</summary>
            <div class="per-list">${antes.map(filaAntes).join('')}</div></details>`
        : ''
    }`;
}

/** Último contacto: «hace 12 días» en terracota si pasa de su umbral; «sin contacto» si nunca. */
function contactoDe(p) {
  const { dias } = ultimoContacto(p.id);
  const tarde = dias == null || dias > umbralContacto(p.id);
  return `<span class="dias${tarde ? ' late' : ''}">${dias == null ? 'sin contacto' : esc(hace(dias))}</span>`;
}

/** «· también en Hotel Beta»: los otros hoteles de alguien que está en varios. */
function tambienEn(p, hotelId) {
  const otros = hotelesDe(p.id).filter((h) => h !== hotelId).map((h) => get(h)?.data.nombre).filter(Boolean);
  return otros.length ? `también en ${otros.join(', ')}` : '';
}

function filaDireccion(p, hotelId) {
  const pend = tareasDeResponsable(p.id).length;
  const linea = [puestoDe(p.id, hotelId), tambienEn(p, hotelId)].filter(Boolean).join(' · ');
  return `<div class="per-row destacada">
    <button class="per-open" data-per="${esc(p.id)}">
      ${avatar(p.data.nombre, 'lg')}
      <span class="per-main"><span class="etq">Dirección del hotel</span><span class="nm">${esc(p.data.nombre)}</span><span class="m">${esc(linea)}</span></span>
      <span class="per-side">${contactoDe(p)}${pend ? `<span class="st open">${plural(pend, 'pendiente', 'pendientes')}</span>` : ''}</span>
    </button>
    <button class="btn olive sm" data-int-con="${esc(p.id)}">${icon('plus', 16)}Interacción</button>
  </div>`;
}

function filaAntes({ persona: p, asg }) {
  const ahora = hotelesDe(p.id).map((h) => get(h)?.data.nombre).filter(Boolean);
  const linea = [fmtPuesto(asg.data.puesto), `hasta ${fmtFecha(asg.data.hasta)}`, ahora.length ? `ahora en ${ahora.join(', ')}` : 'ya no está en ningún hotel'];
  return `<button class="per-row" data-per="${esc(p.id)}">
    ${avatar(p.data.nombre)}
    <span class="per-main"><span class="nm">${esc(p.data.nombre)}</span><span class="m">${esc(linea.filter(Boolean).join(' · '))}</span></span>
  </button>`;
}

// ── Sin contacto reciente ───────────────────────────────────────────────────

// Listas de «Sin contacto reciente» desplegadas («*» = con «Todos»). Se mantienen al repintar.
const MAX_RADAR = 5;
const desplegados = new Set();

const resumenRadar = (fuera, nunca) =>
  [fuera ? `${plural(fuera, 'pasa', 'pasan')} del umbral` : '', nunca ? `${nunca} sin ninguna interacción` : ''].filter(Boolean).join(' · ');

/** Solo quien pasa de su umbral o no tiene ninguna interacción: la dirección primero (ver radarPersonas). */
function seccionRadar(hotelId) {
  const { toca, fuera, nunca } = radarPersonas(hotelId);
  if (!personasDe(hotelId).length) return '';
  const abierto = desplegados.has(hotelId || '*');
  const visibles = abierto ? toca : toca.slice(0, MAX_RADAR);
  return `<section class="card sec sec-radar" aria-label="Sin contacto reciente">
    <div class="sec-head"><h2>Sin contacto reciente</h2><span class="sub">${esc(resumenRadar(fuera, nunca) || 'Todo el mundo al día')}</span></div>
    ${visibles.map((x) => filaRadar(x, { conHotel: !hotelId })).join('')}
    ${
      toca.length > MAX_RADAR
        ? `<button class="link-btn rad-mas" data-radar="${esc(hotelId || '*')}" aria-expanded="${abierto}">${abierto ? 'Ver menos' : `Ver todos (${toca.length})`}${icon('chevron', 16)}</button>`
        : ''
    }
    <p class="hint">Umbral: ${UMBRAL_CONTACTO} días sin contacto; ${UMBRAL_CONTACTO_DIRECCION} con la dirección del hotel.</p>
  </section>`;
}

/** Despliega o recoge «Sin contacto reciente» y vuelve a pintar la vista. */
function alternarRadar(el, clave) {
  if (desplegados.has(clave)) desplegados.delete(clave);
  else desplegados.add(clave);
  renderPersonas(el);
  el.querySelector(`[data-radar="${clave}"]`)?.focus({ preventScroll: true });
}

/** Fila del directorio. Con un hotel (`hotelId`): su puesto en ese hotel y, si está en más, dónde más. */
function filaPersona(p, { hotelId = null, contacto = false }) {
  const ultima = interaccionesDe({ personaId: p.id })[0];
  const pend = tareasDeResponsable(p.id).length;
  const linea = hotelId ? [puestoDe(p.id, hotelId), tambienEn(p, hotelId)].filter(Boolean).join(' · ') : lineaPuestos(p.id);
  const buscar = [p.data.nombre, lineaPuestos(p.id), ...asignacionesActuales(p.id).map((a) => a.data.departamento)].join(' ');
  return `<button class="per-row" data-per="${esc(p.id)}" data-q="${esc(normal(buscar))}">
    ${avatar(p.data.nombre)}
    <span class="per-main"><span class="nm">${esc(p.data.nombre)}</span>${linea ? `<span class="m">${esc(linea)}</span>` : ''}</span>
    <span class="per-side">
      ${contacto ? contactoDe(p) : ultima ? `<span class="m">${esc(fmtFecha(ultima.data.fecha))}</span>` : ''}
      ${pend ? `<span class="st open">${plural(pend, 'pendiente', 'pendientes')}</span>` : ''}
    </span>
  </button>`;
}

// ── Alta ────────────────────────────────────────────────────────────────────

const camposPuesto = (v = {}) => `
  <div class="two">
    <div class="field"><label for="pp-puesto">Puesto</label><input id="pp-puesto" class="input" value="${esc(v.puesto)}" autocomplete="off" placeholder="Jefa de recepción"></div>
    <div class="field"><label for="pp-dep">Departamento</label><input id="pp-dep" class="input" value="${esc(v.departamento)}" autocomplete="off" placeholder="Recepción"></div>
  </div>`;

export function openNuevaPersona({ hotelId = hotelActualId() } = {}) {
  const d = dialog(
    'dlg-nueva-per',
    `<div class="dlg-head">
      <h2>Nueva persona</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <form class="dlg-body" novalidate>
      <div class="field"><label for="pp-nombre">Nombre y apellidos</label><input id="pp-nombre" class="input" autocomplete="off" required></div>
      <div class="field"><label for="pp-hotel">Hotel</label><select id="pp-hotel" class="input">${opcionesHotel(hotelId, { vacia: 'Sin hotel' })}</select></div>
      ${camposPuesto()}
      <div class="field"><label for="pp-desde">En este hotel y puesto desde</label><input id="pp-desde" class="input" type="date" value="${hoyISO()}"></div>
      <div class="field"><label for="pp-contacto">Contacto <span class="opt">(opcional)</span></label><input id="pp-contacto" class="input" autocomplete="off" placeholder="Teléfono o correo"></div>
      <p class="error" id="pp-err" role="alert"></p>
      <button class="btn primary" type="submit">Añadir persona</button>
    </form>`,
  );
  const $ = (s) => d.querySelector(s);
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = $('#pp-nombre').value.trim().replace(/\s+/g, ' ');
    if (!nombre) {
      $('#pp-err').textContent = 'Falta el nombre.';
      return;
    }
    const repetida = personasDe(null).find((p) => p.data.nombre.localeCompare(nombre, 'es', { sensitivity: 'base' }) === 0);
    if (repetida && !$('#pp-err').dataset.avisado) {
      $('#pp-err').textContent = `Ya tienes a ${repetida.data.nombre}. Si es otra persona con el mismo nombre, pulsa otra vez «Añadir persona».`;
      $('#pp-err').dataset.avisado = '1';
      return;
    }
    const p = await save('persona', null, { nombre, contacto: $('#pp-contacto').value.trim(), contexto: '' });
    if ($('#pp-hotel').value) {
      await save('asignacion', null, {
        personaId: p.id,
        hotelId: $('#pp-hotel').value,
        puesto: $('#pp-puesto').value.trim(),
        departamento: $('#pp-dep').value.trim(),
        desde: $('#pp-desde').value || hoyISO(),
        hasta: '',
      });
    }
    d.close();
    toast("Persona añadida");
  });
  $('#pp-nombre').focus();
}

// ── Ficha ───────────────────────────────────────────────────────────────────

export function openPersona(id) {
  const p = get(id);
  if (!p) return;
  const d = dialog(
    'dlg-per',
    `<div class="dlg-head">
      ${avatar(p.data.nombre)}
      <h2 id="per-titulo">${esc(p.data.nombre)}</h2>
      ${botonBorrar('Borrar a esta persona')}
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <div class="field"><label for="pf-nombre">Nombre y apellidos</label><input id="pf-nombre" class="input" value="${esc(p.data.nombre)}" autocomplete="off"><span class="saved" id="pf-nombre-st" aria-live="polite"></span></div>
      <div class="field"><label for="pf-contacto">Contacto</label><input id="pf-contacto" class="input" value="${esc(p.data.contacto)}" autocomplete="off" placeholder="Teléfono o correo"><span class="saved" id="pf-contacto-st" aria-live="polite"></span></div>
      <div class="field"><label for="pf-contexto">Contexto</label><textarea id="pf-contexto" class="input area" rows="3" placeholder="Lo que conviene recordar de esta persona">${esc(p.data.contexto)}</textarea><span class="saved" id="pf-contexto-st" aria-live="polite"></span></div>
      <div id="pf-vivo"></div>
    </div>`,
  );
  const $ = (s) => d.querySelector(s);
  const campo = (k) =>
    bindAutosave($(`#pf-${k}`), $(`#pf-${k}-st`), async (v) => {
      if (k === 'nombre' && !v) return;
      await save('persona', id, { ...get(id).data, [k]: v });
      if (k === 'nombre') $('#per-titulo').textContent = v;
    });
  ['nombre', 'contacto', 'contexto'].forEach(campo);

  const vivoEl = $('#pf-vivo');
  const pintar = () => pintarFichaViva(vivoEl, id);
  pintar();
  const stop = vivo(vivoEl, pintar, subscribe);
  d.addEventListener('close', stop);
  d.addEventListener('click', async (e) => {
    if (clicTarea(e, { abrirInteraccion: (x) => (d.close(), abrirInteraccion(x)) })) return;
    const it = e.target.closest('[data-int]');
    if (it) {
      d.close();
      abrirInteraccion(it.dataset.int);
      return;
    }
    const cambiar = e.target.closest('[data-cambiar]');
    if (cambiar) return openCambioHotel(id, cambiar.dataset.cambiar || null);
    if (e.target.closest('[data-otro-hotel]')) return openCambioHotel(id, null);
    if (e.target.closest('[data-nueva-int]')) {
      d.close();
      // El hotel elegido arriba si es uno de los suyos; si no, el de su puesto más reciente.
      const suyos = hotelesDe(id);
      openNuevaInteraccion({ hotelId: suyos.includes(hotelActualId()) ? hotelActualId() : suyos[0] || hotelActualId(), personaId: id });
      return;
    }
    const salida = e.target.closest('[data-salida]');
    if (salida) {
      const hid = salida.dataset.salida;
      const nombreHotel = get(hid)?.data.nombre || 'el hotel';
      const otros = hotelesDe(id).filter((h) => h !== hid).map((h) => get(h)?.data.nombre).filter(Boolean);
      const texto = `Se cierra su puesto en ${nombreHotel} con fecha de hoy. El histórico se conserva.${otros.length ? ` Sigue en ${otros.join(', ')}.` : ''}`;
      if (await confirmar({ titulo: `¿${get(id).data.nombre} ya no está en ${nombreHotel}?`, texto, si: 'Sí, ya no está' })) {
        for (const a of abiertasEn(id, hid)) await save('asignacion', a.id, { ...a.data, hasta: hoyISO() });
        toast('Puesto cerrado');
      }
      return;
    }
    if (e.target.closest('[data-borrar]') && (await borrarPersona(id))) d.close();
  });
}

function pintarFichaViva(el, id) {
  if (!get(id)) return;
  const actuales = asignacionesActuales(id);
  const historial = asignacionesDe(id).filter((a) => a.data.hasta);
  const ints = interaccionesDe({ personaId: id });
  const tareas = tareasDeResponsable(id);
  const periodo = (a) => `${a.data.desde ? `desde ${fmtFecha(a.data.desde)}` : ''}${a.data.hasta ? ` hasta ${fmtFecha(a.data.hasta)}` : ''}`.trim();
  const varios = actuales.length > 1;
  el.innerHTML = `
    <section class="block">
      <h3>${varios ? `Hoteles y puestos · ${actuales.length}` : 'Hotel y puesto'}</h3>
      ${
        actuales.length
          ? actuales
              .map(
                (a) => `<div class="puesto">
                  <strong>${esc(get(a.data.hotelId)?.data.nombre || 'Hotel eliminado')}</strong>
                  <span>${esc([fmtPuesto(a.data.puesto), fmtPuesto(a.data.departamento)].filter(Boolean).join(' · ') || 'Sin puesto')}</span>
                  <span class="m">${esc(periodo(a))}</span>
                  <span class="row-btns">
                    <button class="btn ghost sm" data-cambiar="${esc(a.id)}">${icon('swap', 16)}${varios ? 'Cambiar' : 'Cambiar de hotel o puesto'}</button>
                    <button class="btn ghost sm" data-salida="${esc(a.data.hotelId)}">${varios ? 'Ya no está aquí' : 'Ya no está'}</button>
                  </span>
                </div>`,
              )
              .join('')
          : '<p class="hint">Ahora mismo no está en ningún hotel.</p>'
      }
      <div class="row-btns">
        <button class="btn ghost sm" data-otro-hotel>${icon('plus', 16)}${actuales.length ? 'Añadir otro hotel' : 'Asignar a un hotel'}</button>
      </div>
      ${actuales.length === 1 ? '<p class="hint">¿Lleva también otro hotel (cluster) o un departamento en otro hotel? «Añadir otro hotel» lo suma sin cerrar este.</p>' : ''}
      ${
        historial.length
          ? `<div class="historial"><h4>Antes</h4>${historial
              .map((a) => `<div class="hist-row"><span>${esc(get(a.data.hotelId)?.data.nombre || 'Hotel eliminado')} · ${esc([fmtPuesto(a.data.puesto), fmtPuesto(a.data.departamento)].filter(Boolean).join(' · ') || 'Sin puesto')}</span><span class="m">${esc(periodo(a))}</span></div>`)
              .join('')}</div>`
          : ''
      }
    </section>
    ${tareas.length ? `<section class="block"><h3>Pendiente a su cargo · ${tareas.length}</h3>${tareas.map((t) => filaTarea(t, { conHotel: true })).join('')}</section>` : ''}
    <section class="block">
      <div class="sec-head"><h3>Interacciones${ints.length ? ` · ${ints.length}` : ''}</h3><button class="link-btn" data-nueva-int>${icon('plus', 16)}Nueva</button></div>
      ${
        ints.length
          ? ints
              .slice(0, 8)
              .map((i) => `<button class="mini-int" data-int="${esc(i.id)}"><span>${esc(fmtFecha(i.data.fecha))} · ${esc(tipoInteraccion(i.data.tipo))}</span><strong>${esc(tituloInteraccion(i))}</strong></button>`)
              .join('')
          : '<p class="hint">Todavía sin interacciones.</p>'
      }
    </section>`;
}

/**
 * Cambio de hotel o de puesto (`asgId`: el puesto que cambia, que se cierra y deja paso al nuevo) o, sin
 * `asgId`, otro hotel más: se suma a los que ya tiene sin cerrar ninguno (cluster, o un departamento en otro hotel).
 */
function openCambioHotel(personaId, asgId = null) {
  const actual = asgId ? get(asgId) : null;
  const suyos = hotelesDe(personaId);
  const otros = suyos.filter((h) => h !== actual?.data.hotelId);
  const nombres = (hs) => hs.map((h) => get(h)?.data.nombre).filter(Boolean).join(', ');
  const titulo = actual ? 'Cambio de hotel o puesto' : suyos.length ? 'Añadir otro hotel' : 'Asignar a un hotel';
  const porDefecto = actual?.data.hotelId || (!suyos.includes(hotelActualId()) ? hotelActualId() : null);
  const d = dialog(
    'dlg-cambio',
    `<div class="dlg-head">
      <h2>${titulo}</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <form class="dlg-body" novalidate>
      <div class="field"><label for="pp-hotel">Hotel</label><select id="pp-hotel" class="input">${opcionesHotel(porDefecto, { vacia: 'Elige el hotel' })}</select></div>
      ${camposPuesto(actual?.data || (suyos.length ? { puesto: asignacionActual(personaId)?.data.puesto } : {}))}
      <div class="field"><label for="pp-desde">Desde</label><input id="pp-desde" class="input" type="date" value="${hoyISO()}"></div>
      ${
        actual
          ? `<p class="hint">Su puesto en ${esc(get(actual.data.hotelId)?.data.nombre || 'el hotel')} se cierra con esta fecha y queda en el histórico.${otros.length ? ` Sigue también en ${esc(nombres(otros))}.` : ''}</p>`
          : suyos.length
            ? `<p class="hint">Se suma a lo que ya lleva: sigue en ${esc(nombres(suyos))}.</p>`
            : ''
      }
      <p class="error" id="pp-err" role="alert"></p>
      <button class="btn primary" type="submit">${actual ? 'Guardar cambio' : suyos.length ? 'Añadir hotel' : 'Guardar'}</button>
    </form>`,
  );
  const $ = (s) => d.querySelector(s);
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const hotelId = $('#pp-hotel').value;
    const desde = $('#pp-desde').value || hoyISO();
    const err = !hotelId
      ? 'Elige el hotel.'
      : otros.includes(hotelId)
        ? `Ya está en ${get(hotelId)?.data.nombre}: cambia ese puesto desde su ficha.`
        : actual?.data.desde && desde < actual.data.desde
          ? `La fecha no puede ser anterior al inicio del puesto actual (${fmtFecha(actual.data.desde)}).`
          : '';
    $('#pp-err').textContent = err;
    if (err) return;
    if (actual) for (const a of abiertasEn(personaId, actual.data.hotelId)) await save('asignacion', a.id, { ...a.data, hasta: desde });
    await save('asignacion', null, { personaId, hotelId, puesto: $('#pp-puesto').value.trim(), departamento: $('#pp-dep').value.trim(), desde, hasta: '' });
    d.close();
    toast(actual ? 'Cambio guardado' : suyos.length ? `Ahora también en ${get(hotelId)?.data.nombre}` : 'Hotel asignado');
  });
}
