// Pestaña Interacciones: lo importante (notas) y lo pendiente (tareas) de cada reunión, visita o llamada.
//
// Escritorio: lista | detalle | carril con lo pendiente (si cabe).  Móvil: lista y detalle en pantalla completa.
// Todo se filtra por el hotel en contexto.

import { get, save, remove, subscribe, notify } from '../core/store.js';
import { interaccionesDe, notasDe, tareasDe, resumenTareas, tareasPendientes, personasDe, nombrePersona } from '../core/consultas.js';
import { TIPOS_INTERACCION } from '../core/schema.js';
import { hotelActual, hotelActualId } from '../contexto.js';
import {
  esc, icon, dialog, autosaveStatus, confirmar, toast, vivo,
  fmtFecha, fmtFechaLarga, fmtDateTime, hoyISO, ahoraHM, plural,
} from '../ui.js';
import {
  autor, avatar, puestoDe, opcionesHotel, esEscritorio, filaTarea, listaPendientes, clicTarea,
  datalistResponsables, resolverResponsable,
} from './comun.js';

const LS_SEL = 'bcn-int-sel';
const LS_MODO = 'bcn-int-modo';
const ls = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* sin localStorage */
    }
  },
};

let sel = ls.get(LS_SEL);
let modo = ls.get(LS_MODO) === 'pendiente' ? 'pendiente' : 'lista';

/** Borradores de los formularios rápidos (nota y tarea) por interacción: sobreviven a los repintados. */
const borr = new Map();
const borrador = (intId) => {
  if (!borr.has(intId)) borr.set(intId, { nota: null, tarea: null });
  return borr.get(intId);
};

const tituloDe = (i) => i.data.titulo || `${i.data.tipo || 'Interacción'} en ${get(i.data.hotelId)?.data.nombre || 'hotel'}`;

/** Abre una interacción: en escritorio la selecciona en la pestaña; en móvil, en pantalla completa. */
export function abrirInteraccion(id) {
  sel = id;
  ls.set(LS_SEL, id);
  if (esEscritorio()) {
    modo = 'lista';
    ls.set(LS_MODO, modo);
    if (location.hash !== '#interacciones') location.hash = '#interacciones';
    else notify({ sel: true });
  } else {
    openDetalleDialogo(id);
  }
}

// ── Pestaña ─────────────────────────────────────────────────────────────────

export function renderInteracciones(el) {
  const ctx = hotelActual();
  const ints = interaccionesDe({ hotelId: ctx?.id });
  const pend = tareasPendientes(ctx?.id);
  const desk = esEscritorio();
  // Con el carril de pendientes a la vista (pantallas anchas) no hace falta el modo «Lo pendiente».
  const conRail = desk && matchMedia('(min-width: 1280px)').matches;
  const m = conRail ? 'lista' : modo;
  if (!ints.some((i) => i.id === sel)) sel = desk ? ints[0]?.id || null : sel;

  const head = `
    <div class="view-head">
      <h1>Interacciones</h1>
      <span class="sub">${ints.length ? plural(ints.length, 'interacción', 'interacciones') : ''}${ctx ? ` · ${esc(ctx.data.nombre)}` : ''}</span>
      <div class="seg seg-sm int-modo" role="radiogroup" aria-label="Ver">
        <label><input type="radio" name="int-modo" value="lista" ${modo === 'lista' ? 'checked' : ''}><span>Interacciones</span></label>
        <label><input type="radio" name="int-modo" value="pendiente" ${modo === 'pendiente' ? 'checked' : ''}><span>Lo pendiente${pend.length ? ` · ${pend.length}` : ''}</span></label>
      </div>
      <button class="btn olive sm head-action only-desk" data-nueva>${icon('plus', 18)}Nueva interacción</button>
    </div>`;

  const vacio = `<section class="empty">${icon('chat', 32)}<p>Aún no hay interacciones${ctx ? ` en ${esc(ctx.data.nombre)}` : ''}. ${desk ? 'Pulsa «Nueva interacción»' : 'Pulsa ＋ Interacción'} para registrar la primera.</p></section>`;

  const lista = ints.length
    ? `<div class="int-list" data-scroll="lista">${ints.map((i) => itemInteraccion(i, { ctx, on: desk && i.id === sel })).join('')}</div>`
    : vacio;

  const pendiente = pend.length
    ? `<div class="pend-list">${listaPendientes(pend, { conHotel: !ctx })}</div>`
    : `<section class="empty">${icon('task', 32)}<p>No hay nada pendiente${ctx ? ` en ${esc(ctx.data.nombre)}` : ''}.</p></section>`;

  const rail = `<aside class="rail" data-scroll="rail">
      <h2>Pendiente ${ctx ? `en ${esc(ctx.data.nombre)}` : 'en tus hoteles'}</h2>
      <div class="sub">${pend.length ? plural(pend.length, 'tarea abierta', 'tareas abiertas') : 'Nada pendiente'}</div>
      ${listaPendientes(pend, { conHotel: !ctx })}
    </aside>`;

  if (desk) {
    el.innerHTML = `${head}
      <div class="int-layout modo-${m}${conRail ? ' con-rail' : ''}">
        ${m === 'pendiente' ? `<div class="int-main">${pendiente}</div>` : `${lista}<div class="int-det card" id="int-det"></div>`}
        ${conRail ? rail : ''}
      </div>`;
    const det = el.querySelector('#int-det');
    if (det) {
      if (sel && get(sel)) renderDetalle(det, sel);
      else det.innerHTML = `<p class="hint pad">${ints.length ? 'Elige una interacción.' : 'Aquí verás lo importante y lo pendiente de cada interacción.'}</p>`;
    }
  } else {
    el.innerHTML = `${head}${m === 'pendiente' ? pendiente : lista}`;
  }

  el.onchange = (e) => {
    if (e.target.name === 'int-modo') {
      modo = e.target.value;
      ls.set(LS_MODO, modo);
      renderInteracciones(el);
    }
  };
  el.onclick = (e) => {
    if (e.target.closest('[data-nueva]')) return openNuevaInteraccion();
    const it = e.target.closest('[data-int]');
    if (it) {
      if (desk) {
        sel = it.dataset.int;
        ls.set(LS_SEL, sel);
        renderInteracciones(el);
      } else openDetalleDialogo(it.dataset.int);
      return;
    }
    if (clicTarea(e, { abrirInteraccion })) return;
    detalleClic(e, el.querySelector('#int-det'));
  };
  el.onsubmit = (e) => detalleSubmit(e);
  el.oninput = (e) => detalleInput(e);
}

function itemInteraccion(i, { ctx, on }) {
  const r = resumenTareas(i.id);
  const st = r.abiertas ? `<span class="st open">${plural(r.abiertas, 'abierta', 'abiertas')}</span>` : r.total ? '<span class="st ok">Todo hecho</span>' : '';
  const personas = (i.data.personaIds || []).map(nombrePersona);
  const l3 = [!ctx && i.data.titulo ? get(i.data.hotelId)?.data.nombre : null, personas.length > 2 ? `${personas.slice(0, 2).join(', ')} y ${personas.length - 2} más` : personas.join(', ')]
    .filter(Boolean)
    .join(' · ');
  return `<button class="int-item${on ? ' on' : ''}" data-int="${esc(i.id)}" ${on ? 'aria-current="true"' : ''}>
    <span class="l1"><span>${esc(fmtFecha(i.data.fecha))} · ${esc(i.data.tipo || '')}</span>${st}</span>
    <span class="l2">${esc(i.data.titulo || get(i.data.hotelId)?.data.nombre || 'Interacción')}</span>
    ${l3 ? `<span class="l3">${esc(l3)}</span>` : ''}
  </button>`;
}

// ── Detalle ─────────────────────────────────────────────────────────────────

export function renderDetalle(el, id) {
  const i = get(id);
  if (!i) {
    el.innerHTML = '<p class="hint pad">Esta interacción ya no existe.</p>';
    return;
  }
  el.dataset.det = id;
  const hotel = get(i.data.hotelId);
  const notas = notasDe(id);
  const tareas = tareasDe(id);
  const r = resumenTareas(id);
  const b = borrador(id);
  const meta = [fmtFechaLarga(i.data.fecha), i.data.hora, i.data.tipo].filter(Boolean).join(' · ');

  el.innerHTML = `
    <div class="det-meta">${esc(meta)} · registrado por <strong>${esc(i.data.registradoPor || '—')}</strong></div>
    <div class="det-title">
      <h2>${esc(tituloDe(i))}</h2>
      <button class="icon-btn" data-int-edit aria-label="Editar la interacción">${icon('edit')}</button>
    </div>
    <div class="det-tags">
      ${hotel ? `<span class="chip">${icon('hotel', 14)}${esc(hotel.data.nombre)}</span>` : ''}
      ${(i.data.personaIds || [])
        .map((pid) => {
          const n = nombrePersona(pid);
          const pu = get(pid) ? puestoDe(pid) : '';
          return `<span class="chip person">${avatar(n, 'sm')}${esc(n)}${pu ? ` · ${esc(pu)}` : ''}</span>`;
        })
        .join('')}
    </div>

    <section class="det-sec imp">
      <div class="sec-head">
        <h3>Lo importante</h3>
        <span class="sub">${notas.length ? plural(notas.length, 'nota', 'notas') : 'Sin notas'}</span>
        ${b.nota == null ? `<button class="link-btn" data-nota-nueva>${icon('plus', 16)}Nota</button>` : ''}
      </div>
      ${notas
        .map(
          (n) => `<button class="nota" data-nota="${esc(n.id)}">
            <span class="txt">${esc(n.data.texto)}</span>
            <span class="by">${esc(n.data.registradoPor || '—')} · ${esc(fmtDateTime(n.createdAt))}</span>
          </button>`,
        )
        .join('')}
      ${
        b.nota != null
          ? `<form class="quick" data-form="nota">
              <label class="sr" for="qn-${esc(id)}">Nueva nota</label>
              <textarea id="qn-${esc(id)}" class="input area" rows="3" data-borr="nota" placeholder="Lo importante de esta interacción…">${esc(b.nota)}</textarea>
              <div class="row-btns"><button class="btn primary sm" type="submit">Añadir nota</button><button class="btn ghost sm" type="button" data-cancelar="nota">Cancelar</button></div>
            </form>`
          : ''
      }
    </section>

    <section class="det-sec pend">
      <div class="sec-head">
        <h3>Lo pendiente</h3>
        <span class="sub">${r.total ? `${plural(r.abiertas, 'abierta', 'abiertas')} · ${plural(r.hechas, 'hecha', 'hechas')}` : 'Sin tareas'}</span>
        ${b.tarea == null ? `<button class="link-btn" data-tarea-nueva>${icon('plus', 16)}Tarea</button>` : ''}
      </div>
      ${tareas.map((t) => filaTarea(t)).join('')}
      ${
        b.tarea != null
          ? `<form class="quick" data-form="tarea">
              <div class="field">
                <label for="qt-d-${esc(id)}">Nueva tarea</label>
                <input id="qt-d-${esc(id)}" class="input" data-borr="tarea.descripcion" value="${esc(b.tarea.descripcion)}" placeholder="Qué hay que hacer" autocomplete="off">
              </div>
              <div class="two">
                <div class="field">
                  <label for="qt-r-${esc(id)}">Responsable</label>
                  <input id="qt-r-${esc(id)}" class="input" list="qt-dl-${esc(id)}" data-borr="tarea.responsable" value="${esc(b.tarea.responsable)}" autocomplete="off">
                  ${datalistResponsables(`qt-dl-${id}`)}
                </div>
                <div class="field">
                  <label for="qt-f-${esc(id)}">Fecha prevista</label>
                  <input id="qt-f-${esc(id)}" class="input" type="date" data-borr="tarea.fechaPrevista" value="${esc(b.tarea.fechaPrevista)}">
                </div>
              </div>
              <p class="error" data-err="tarea" role="alert"></p>
              <div class="row-btns"><button class="btn primary sm" type="submit">Añadir tarea</button><button class="btn ghost sm" type="button" data-cancelar="tarea">Cancelar</button></div>
            </form>`
          : ''
      }
    </section>`;
}

/** Clics dentro de un detalle (en la pestaña o en el diálogo del móvil). */
function detalleClic(e, det) {
  if (!det || !det.contains(e.target)) return;
  const id = det.dataset.det;
  const b = borrador(id);
  if (e.target.closest('[data-int-edit]')) return openEditarInteraccion(id);
  if (e.target.closest('[data-nota-nueva]')) {
    b.nota = '';
    renderDetalle(det, id);
    det.querySelector('[data-borr="nota"]')?.focus();
    return;
  }
  if (e.target.closest('[data-tarea-nueva]')) {
    b.tarea = { descripcion: '', responsable: '', fechaPrevista: '' };
    renderDetalle(det, id);
    det.querySelector('[data-borr="tarea.descripcion"]')?.focus();
    return;
  }
  const c = e.target.closest('[data-cancelar]');
  if (c) {
    b[c.dataset.cancelar] = null;
    renderDetalle(det, id);
    return;
  }
  const n = e.target.closest('[data-nota]');
  if (n) openNota(n.dataset.nota);
}

function detalleInput(e) {
  const f = e.target.closest('[data-borr]');
  const det = e.target.closest('[data-det]');
  if (!f || !det) return;
  const b = borrador(det.dataset.det);
  const [k, sub] = f.dataset.borr.split('.');
  if (sub) b[k] = { ...(b[k] || {}), [sub]: f.value };
  else b[k] = f.value;
}

async function detalleSubmit(e) {
  const form = e.target.closest('form[data-form]');
  const det = e.target.closest('[data-det]');
  if (!form || !det) return;
  e.preventDefault();
  const id = det.dataset.det;
  const b = borrador(id);
  // El borrador se vacía antes de guardar: el guardado repinta la pantalla al instante
  // y el formulario no debe reaparecer con el texto ya guardado. Si falla, se recupera.
  const k = form.dataset.form;
  const antes = b[k];
  try {
    if (k === 'nota') {
      const texto = (b.nota || '').trim();
      if (!texto) return;
      b.nota = null;
      await save('nota', null, { interaccionId: id, texto, registradoPor: autor() });
      toast('Nota añadida');
    } else {
      const t = b.tarea || {};
      const descripcion = (t.descripcion || '').trim();
      if (!descripcion) {
        form.querySelector('[data-err="tarea"]').textContent = 'Escribe qué hay que hacer.';
        return;
      }
      b.tarea = null;
      await save('tarea', null, {
        interaccionId: id,
        descripcion,
        ...resolverResponsable(t.responsable),
        fechaPrevista: t.fechaPrevista || '',
        estado: 'pendiente',
        fechaFin: '',
        registradoPor: autor(),
      });
      toast('Tarea añadida');
    }
  } catch (err) {
    console.error(err);
    b[k] = antes;
    toast('No se ha podido guardar', { kind: 'error', ms: 4000 });
  }
  const vivoDet = det.isConnected ? det : document.querySelector(`[data-det="${CSS.escape(id)}"]`);
  if (vivoDet) renderDetalle(vivoDet, id);
}

/** Detalle a pantalla completa (móvil). */
function openDetalleDialogo(id) {
  const d = dialog(
    'dlg-int',
    `<div class="dlg-head">
      <button class="icon-btn" data-close aria-label="Volver">${icon('back')}</button>
      <h2 class="dlg-title-sm">Interacción</h2>
    </div>
    <div class="dlg-body det" id="int-det-dlg"></div>`,
  );
  d.classList.add('full');
  const det = d.querySelector('#int-det-dlg');
  const pintar = () => (get(id) ? renderDetalle(det, id) : d.close());
  pintar();
  const stop = vivo(det, pintar, subscribe);
  d.addEventListener('close', stop);
  d.addEventListener('click', (e) => {
    if (clicTarea(e, { abrirInteraccion })) return;
    detalleClic(e, det);
  });
  d.addEventListener('submit', detalleSubmit);
  d.addEventListener('input', detalleInput);
}

// ── Notas ───────────────────────────────────────────────────────────────────

function openNota(id) {
  const n = get(id);
  if (!n) return;
  const d = dialog(
    'dlg-nota',
    `<div class="dlg-head">
      <h2>Nota</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <div class="field">
        <label for="nt-txt">Texto</label>
        <textarea id="nt-txt" class="input area" rows="6">${esc(n.data.texto)}</textarea>
      </div>
      <p class="meta-line">Registrada por ${esc(n.data.registradoPor || '—')} · ${esc(fmtDateTime(n.createdAt))}</p>
      <p class="error" id="nt-err" role="alert"></p>
      <div class="row-btns">
        <span class="saved" id="nt-st" aria-live="polite"></span>
        <button class="btn ghost sm danger-txt" data-borrar>${icon('trash', 16)}Borrar</button>
      </div>
    </div>`,
  );
  const saver = autosaveStatus(d.querySelector('#nt-st'), (texto) => save('nota', id, { ...get(id).data, texto }));
  const txt = d.querySelector('#nt-txt');
  txt.addEventListener('input', () => {
    const v = txt.value.trim();
    d.querySelector('#nt-err').textContent = v ? '' : 'La nota no puede quedar vacía (si sobra, bórrala).';
    if (v) saver.schedule(v);
  });
  d.addEventListener('close', () => saver.flush());
  d.querySelector('[data-borrar]').addEventListener('click', async () => {
    if (await confirmar({ titulo: '¿Borrar esta nota?', si: 'Borrar', peligro: true })) {
      await saver.flush();
      await remove(id);
      d.close();
      toast('Nota borrada');
    }
  });
}

// ── Alta y edición ──────────────────────────────────────────────────────────

function camposInteraccion(v) {
  return `
    <div class="field">
      <span class="lbl" id="ni-tipo-l">Tipo</span>
      <div class="seg seg-wrap" role="radiogroup" aria-labelledby="ni-tipo-l">
        ${TIPOS_INTERACCION.map((t) => `<label><input type="radio" name="ni-tipo" value="${esc(t)}" ${v.tipo === t ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}
      </div>
    </div>
    <div class="two">
      <div class="field"><label for="ni-fecha">Fecha</label><input id="ni-fecha" class="input" type="date" value="${esc(v.fecha)}" required></div>
      <div class="field"><label for="ni-hora">Hora</label><input id="ni-hora" class="input" type="time" value="${esc(v.hora)}"></div>
    </div>
    <div class="field">
      <label for="ni-hotel">Hotel</label>
      <select id="ni-hotel" class="input" required>${opcionesHotel(v.hotelId, { vacia: 'Elige el hotel' })}</select>
    </div>
    <div class="field">
      <label for="ni-titulo">Asunto <span class="opt">(opcional)</span></label>
      <input id="ni-titulo" class="input" value="${esc(v.titulo)}" placeholder="Por ejemplo: One-to-one con dirección" autocomplete="off">
    </div>
    <div class="field">
      <span class="lbl">Personas</span>
      <input id="ni-buscar" class="input" type="search" placeholder="Buscar en todas las personas" autocomplete="off" aria-label="Buscar personas">
      <div class="pick" id="ni-personas" data-scroll="pick"></div>
    </div>`;
}

/** Lista de personas para marcar: las del hotel elegido (y las ya marcadas); al buscar, todas. */
function pintarPersonas(d, elegidas) {
  const hotelId = d.querySelector('#ni-hotel').value;
  const q = d.querySelector('#ni-buscar').value.trim().toLocaleLowerCase('es');
  const todas = personasDe(null);
  const lista = q
    ? todas.filter((p) => p.data.nombre.toLocaleLowerCase('es').includes(q))
    : todas.filter((p) => elegidas.has(p.id) || (hotelId && personasDe(hotelId).some((x) => x.id === p.id)));
  d.querySelector('#ni-personas').innerHTML = lista.length
    ? lista
        .map(
          (p) => `<label class="check pick-row"><input type="checkbox" value="${esc(p.id)}" ${elegidas.has(p.id) ? 'checked' : ''}>${avatar(p.data.nombre, 'sm')}<span>${esc(p.data.nombre)}${puestoDe(p.id) ? ` <small>${esc(puestoDe(p.id))}</small>` : ''}</span></label>`,
        )
        .join('')
    : `<p class="hint">${q ? 'Nadie con ese nombre.' : hotelId ? 'Nadie de este hotel en Personas todavía. Busca arriba o añádelas en Personas.' : 'Elige antes el hotel.'}</p>`;
}

function leerInteraccion(d, elegidas) {
  return {
    tipo: d.querySelector('input[name="ni-tipo"]:checked')?.value || 'Otro',
    fecha: d.querySelector('#ni-fecha').value,
    hora: d.querySelector('#ni-hora').value,
    hotelId: d.querySelector('#ni-hotel').value,
    titulo: d.querySelector('#ni-titulo').value.trim(),
    personaIds: [...elegidas],
  };
}

function enlazarPersonas(d, elegidas, alCambiar = () => {}) {
  pintarPersonas(d, elegidas);
  d.querySelector('#ni-hotel').addEventListener('change', () => pintarPersonas(d, elegidas));
  d.querySelector('#ni-buscar').addEventListener('input', () => pintarPersonas(d, elegidas));
  d.querySelector('#ni-personas').addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    if (e.target.checked) elegidas.add(e.target.value);
    else elegidas.delete(e.target.value);
    alCambiar();
  });
}

/** Pone el foco en un campo en cuanto aparezca (tras el cambio de pestaña o el repintado). */
function enfocar(selector, intentos = 20) {
  const el = document.querySelector(selector);
  if (el) el.focus();
  else if (intentos > 0) requestAnimationFrame(() => enfocar(selector, intentos - 1));
}

export function openNuevaInteraccion({ hotelId = hotelActualId(), personaId = null } = {}) {
  const elegidas = new Set(personaId ? [personaId] : []);
  const d = dialog(
    'dlg-nueva-int',
    `<div class="dlg-head">
      <h2>Nueva interacción</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <form class="dlg-body" novalidate>
      ${camposInteraccion({ tipo: 'Visita', fecha: hoyISO(), hora: ahoraHM(), hotelId, titulo: '' })}
      <p class="error" id="ni-err" role="alert"></p>
      <button class="btn primary" type="submit">Crear y apuntar notas</button>
    </form>`,
  );
  enlazarPersonas(d, elegidas);
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = leerInteraccion(d, elegidas);
    const err = !v.fecha ? 'Falta la fecha.' : !v.hotelId ? 'Elige el hotel.' : '';
    d.querySelector('#ni-err').textContent = err;
    if (err) return;
    const rec = await save('interaccion', null, { ...v, registradoPor: autor() });
    borrador(rec.id).nota = '';
    d.close();
    toast('Interacción creada');
    abrirInteraccion(rec.id);
    enfocar(`[data-det="${CSS.escape(rec.id)}"] [data-borr="nota"]`);
  });
}

function openEditarInteraccion(id) {
  const i = get(id);
  if (!i) return;
  const elegidas = new Set(i.data.personaIds || []);
  const d = dialog(
    'dlg-editar-int',
    `<div class="dlg-head">
      <h2>Editar interacción</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      ${camposInteraccion(i.data)}
      <p class="error" id="ni-err" role="alert"></p>
      <div class="row-btns">
        <span class="saved" id="ni-st" aria-live="polite"></span>
        <button class="btn ghost sm danger-txt" data-borrar>${icon('trash', 16)}Borrar interacción</button>
      </div>
    </div>`,
  );
  const saver = autosaveStatus(d.querySelector('#ni-st'), (v) => save('interaccion', id, { ...get(id).data, ...v }));
  const cambio = () => {
    const v = leerInteraccion(d, elegidas);
    const err = !v.fecha ? 'Falta la fecha.' : !v.hotelId ? 'Elige el hotel.' : '';
    d.querySelector('#ni-err').textContent = err;
    if (!err) saver.schedule(v);
  };
  enlazarPersonas(d, elegidas, cambio);
  d.addEventListener('input', (e) => {
    if (e.target.id !== 'ni-buscar' && e.target.type !== 'checkbox') cambio();
  });
  d.addEventListener('close', () => saver.flush());
  d.querySelector('[data-borrar]').addEventListener('click', async () => {
    const n = notasDe(id).length;
    const t = tareasDe(id).length;
    const ok = await confirmar({
      titulo: '¿Borrar esta interacción?',
      texto: n || t ? `También se borrarán ${[n ? plural(n, 'nota', 'notas') : '', t ? plural(t, 'tarea', 'tareas') : ''].filter(Boolean).join(' y ')}.` : '',
      si: 'Borrar',
      peligro: true,
    });
    if (!ok) return;
    await saver.flush();
    for (const x of [...notasDe(id), ...tareasDe(id)]) await remove(x.id);
    await remove(id);
    d.close();
    document.getElementById('dlg-int')?.close();
    toast('Interacción borrada');
  });
}
