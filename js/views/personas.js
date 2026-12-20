// Pestaña Personas.
//  · Con «Todos»: buscador, «Sin contacto reciente» (a quién llevas más tiempo sin ver) y el directorio.
//  · Con un hotel elegido: «A quién te toca ver», la dirección del hotel destacada, los jefes de departamento
//    y, plegado, quién estuvo antes en el hotel.
// El hotel de cada persona vive en sus asignaciones (desde/hasta): cambiar de hotel cierra la
// asignación actual y abre otra, así nunca se pierde por dónde ha pasado.

import { get, save, remove, subscribe } from '../core/store.js';
import { personasDe, asignacionActual, asignacionesDe, interaccionesDe, tareasDeResponsable, radarPersonas, ultimoContacto, umbralContacto, direccionDe, antesEn } from '../core/consultas.js';
import { UMBRAL_CONTACTO, UMBRAL_CONTACTO_DIRECCION } from '../core/schema.js';
import { hotelActual, hotelActualId } from '../contexto.js';
import { esc, icon, dialog, bindAutosave, confirmar, toast, vivo, fmtFecha, hoyISO, plural } from '../ui.js';
import { avatar, puestoDe, opcionesHotel, filaTarea, clicTarea, filaRadar, hace } from './comun.js';
import { abrirInteraccion, openNuevaInteraccion } from './interacciones.js';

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
      <div class="per-list">${personas.map((p) => filaPersona(p, { conHotel: true })).join('')}</div>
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
  const { conContacto, nunca, fuera } = radarPersonas(ctx.id);
  const toca = [...conContacto.filter((x) => x.fuera), ...nunca];
  el.innerHTML = `${cabecera(personas.length)}
    <section class="card sec toca" aria-label="A quién te toca ver">
      <div class="sec-head"><h2>A quién te toca ver</h2><span class="sub">${
        toca.length
          ? [fuera ? `${plural(fuera, 'pasa', 'pasan')} del umbral` : '', nunca.length ? `${nunca.length} sin ninguna interacción` : ''].filter(Boolean).join(' · ')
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
    ${dir.map(filaDireccion).join('')}
    <div class="per-list">${jefes.map((p) => filaPersona(p, { conHotel: false, contacto: true })).join('')}</div>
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

function filaDireccion(p) {
  const pend = tareasDeResponsable(p.id).length;
  return `<div class="per-row destacada">
    <button class="per-open" data-per="${esc(p.id)}">
      ${avatar(p.data.nombre, 'lg')}
      <span class="per-main"><span class="etq">Dirección del hotel</span><span class="nm">${esc(p.data.nombre)}</span><span class="m">${esc(puestoDe(p.id))}</span></span>
      <span class="per-side">${contactoDe(p)}${pend ? `<span class="st open">${plural(pend, 'pendiente', 'pendientes')}</span>` : ''}</span>
    </button>
    <button class="btn olive sm" data-int-con="${esc(p.id)}">${icon('plus', 16)}Interacción</button>
  </div>`;
}

function filaAntes({ persona: p, asg }) {
  const ahora = get(asignacionActual(p.id)?.data.hotelId);
  const linea = [asg.data.puesto, `hasta ${fmtFecha(asg.data.hasta)}`, ahora ? `ahora en ${ahora.data.nombre}` : 'ya no está en ningún hotel'];
  return `<button class="per-row" data-per="${esc(p.id)}">
    ${avatar(p.data.nombre)}
    <span class="per-main"><span class="nm">${esc(p.data.nombre)}</span><span class="m">${esc(linea.filter(Boolean).join(' · '))}</span></span>
  </button>`;
}

// ── Sin contacto reciente ───────────────────────────────────────────────────

// Listas de «Sin contacto reciente» desplegadas («*» = con «Todos»). Se mantienen al repintar.
const MAX_RADAR = 5;
const desplegados = new Set();

function seccionRadar(hotelId) {
  const { conContacto, nunca, fuera } = radarPersonas(hotelId);
  const total = conContacto.length + nunca.length;
  if (!total) return '';
  const abierto = desplegados.has(hotelId || '*');
  const conHotel = !hotelId;
  const filas = (xs) => xs.map((x) => filaRadar(x, { conHotel })).join('');
  const grupo = (titulo, xs) => (xs.length ? `<h4>${esc(titulo)} · ${xs.length}</h4>${filas(xs)}` : '');
  const ocultas = abierto ? 0 : total - Math.min(MAX_RADAR, conContacto.length);
  const resumen = [fuera ? `${plural(fuera, 'pasa', 'pasan')} del umbral` : '', nunca.length ? `${nunca.length} sin ninguna interacción` : '']
    .filter(Boolean)
    .join(' · ');
  return `<section class="card sec sec-radar" aria-label="Sin contacto reciente">
    <div class="sec-head"><h2>Sin contacto reciente</h2><span class="sub">${esc(resumen || 'Todo el mundo al día')}</span></div>
    ${
      abierto
        ? grupo('Pasan del umbral', conContacto.filter((x) => x.fuera)) +
          grupo('Dentro del umbral', conContacto.filter((x) => !x.fuera)) +
          grupo('Sin ninguna interacción', nunca)
        : filas(conContacto.slice(0, MAX_RADAR)) ||
          `<p class="hint">Todavía no hay interacciones con nadie${hotelId ? ' de este hotel' : ''}.</p>`
    }
    ${
      ocultas > 0 || abierto
        ? `<button class="link-btn rad-mas" data-radar="${esc(hotelId || '*')}" aria-expanded="${abierto}">${abierto ? 'Ver menos' : `Ver todos (${total})`}${icon('chevron', 16)}</button>`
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

function filaPersona(p, { conHotel, contacto = false }) {
  const a = asignacionActual(p.id);
  const ultima = interaccionesDe({ personaId: p.id })[0];
  const pend = tareasDeResponsable(p.id).length;
  const hotel = get(a?.data.hotelId)?.data.nombre || 'Sin hotel';
  const linea = [puestoDe(p.id), conHotel ? hotel : null].filter(Boolean).join(' · ');
  return `<button class="per-row" data-per="${esc(p.id)}" data-q="${esc(normal(`${p.data.nombre} ${puestoDe(p.id)} ${hotel}`))}">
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
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <div class="field"><label for="pf-nombre">Nombre y apellidos</label><input id="pf-nombre" class="input" value="${esc(p.data.nombre)}" autocomplete="off"><span class="saved" id="pf-nombre-st" aria-live="polite"></span></div>
      <div class="field"><label for="pf-contacto">Contacto</label><input id="pf-contacto" class="input" value="${esc(p.data.contacto)}" autocomplete="off" placeholder="Teléfono o correo"><span class="saved" id="pf-contacto-st" aria-live="polite"></span></div>
      <div class="field"><label for="pf-contexto">Contexto</label><textarea id="pf-contexto" class="input area" rows="3" placeholder="Lo que conviene recordar de esta persona">${esc(p.data.contexto)}</textarea><span class="saved" id="pf-contexto-st" aria-live="polite"></span></div>
      <div id="pf-vivo"></div>
      <div class="row-btns"><button class="btn ghost sm danger-txt" data-borrar>${icon('trash', 16)}Borrar persona</button></div>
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
    if (e.target.closest('[data-cambiar]')) return openCambioHotel(id);
    if (e.target.closest('[data-nueva-int]')) {
      d.close();
      openNuevaInteraccion({ hotelId: asignacionActual(id)?.data.hotelId || hotelActualId(), personaId: id });
      return;
    }
    if (e.target.closest('[data-salida]')) {
      const a = asignacionActual(id);
      if (a && (await confirmar({ titulo: `¿${get(id).data.nombre} ya no está en ${get(a.data.hotelId)?.data.nombre || 'el hotel'}?`, texto: 'Se cierra su puesto actual con fecha de hoy. El histórico se conserva.', si: 'Sí, ya no está' }))) {
        await save('asignacion', a.id, { ...a.data, hasta: hoyISO() });
        toast('Puesto cerrado');
      }
      return;
    }
    if (e.target.closest('[data-borrar]')) {
      const n = interaccionesDe({ personaId: id }).length;
      const ok = await confirmar({
        titulo: `¿Borrar a ${get(id).data.nombre}?`,
        texto: `Se borra de Personas con su histórico de puestos.${n ? ` Sus ${n} interacciones se conservan, pero aparecerá como «Persona eliminada».` : ''}`,
        si: 'Borrar',
        peligro: true,
      });
      if (!ok) return;
      for (const a of asignacionesDe(id)) await remove(a.id);
      await remove(id);
      d.close();
      toast('Persona borrada');
    }
  });
}

function pintarFichaViva(el, id) {
  if (!get(id)) return;
  const actual = asignacionActual(id);
  const historial = asignacionesDe(id).filter((a) => a.id !== actual?.id);
  const ints = interaccionesDe({ personaId: id });
  const tareas = tareasDeResponsable(id);
  const periodo = (a) => `${a.data.desde ? `desde ${fmtFecha(a.data.desde)}` : ''}${a.data.hasta ? ` hasta ${fmtFecha(a.data.hasta)}` : ''}`.trim();
  el.innerHTML = `
    <section class="block">
      <h3>Hotel y puesto</h3>
      ${
        actual
          ? `<div class="puesto"><strong>${esc(get(actual.data.hotelId)?.data.nombre || 'Hotel eliminado')}</strong>
               <span>${esc([actual.data.puesto, actual.data.departamento].filter(Boolean).join(' · ') || 'Sin puesto')}</span>
               <span class="m">${esc(periodo(actual))}</span></div>`
          : '<p class="hint">Ahora mismo no está en ningún hotel.</p>'
      }
      <div class="row-btns">
        <button class="btn ghost sm" data-cambiar>${icon('swap', 16)}${actual ? 'Cambiar de hotel o puesto' : 'Asignar a un hotel'}</button>
        ${actual ? '<button class="btn ghost sm" data-salida>Ya no está</button>' : ''}
      </div>
      ${
        historial.length
          ? `<div class="historial"><h4>Antes</h4>${historial
              .map((a) => `<div class="hist-row"><span>${esc(get(a.data.hotelId)?.data.nombre || 'Hotel eliminado')} · ${esc([a.data.puesto, a.data.departamento].filter(Boolean).join(' · ') || 'Sin puesto')}</span><span class="m">${esc(periodo(a))}</span></div>`)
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
              .map((i) => `<button class="mini-int" data-int="${esc(i.id)}"><span>${esc(fmtFecha(i.data.fecha))} · ${esc(i.data.tipo || '')}</span><strong>${esc(i.data.titulo || get(i.data.hotelId)?.data.nombre || '')}</strong></button>`)
              .join('')
          : '<p class="hint">Todavía sin interacciones.</p>'
      }
    </section>`;
}

/** Cambio de hotel o de puesto: cierra la asignación actual y abre otra. */
function openCambioHotel(personaId) {
  const actual = asignacionActual(personaId);
  const d = dialog(
    'dlg-cambio',
    `<div class="dlg-head">
      <h2>${actual ? 'Cambio de hotel o puesto' : 'Asignar a un hotel'}</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <form class="dlg-body" novalidate>
      <div class="field"><label for="pp-hotel">Hotel</label><select id="pp-hotel" class="input">${opcionesHotel(actual?.data.hotelId || hotelActualId(), { vacia: 'Elige el hotel' })}</select></div>
      ${camposPuesto(actual?.data)}
      <div class="field"><label for="pp-desde">Desde</label><input id="pp-desde" class="input" type="date" value="${hoyISO()}"></div>
      ${actual ? `<p class="hint">El puesto anterior se cierra con esta fecha y queda en el histórico.</p>` : ''}
      <p class="error" id="pp-err" role="alert"></p>
      <button class="btn primary" type="submit">Guardar cambio</button>
    </form>`,
  );
  const $ = (s) => d.querySelector(s);
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const hotelId = $('#pp-hotel').value;
    const desde = $('#pp-desde').value || hoyISO();
    const err = !hotelId ? 'Elige el hotel.' : actual?.data.desde && desde < actual.data.desde ? `La fecha no puede ser anterior al inicio del puesto actual (${fmtFecha(actual.data.desde)}).` : '';
    $('#pp-err').textContent = err;
    if (err) return;
    if (actual) await save('asignacion', actual.id, { ...actual.data, hasta: desde });
    await save('asignacion', null, { personaId, hotelId, puesto: $('#pp-puesto').value.trim(), departamento: $('#pp-dep').value.trim(), desde, hasta: '' });
    d.close();
    toast('Cambio guardado');
  });
}
