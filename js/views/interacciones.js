// Pestaña Interacciones: lo importante (notas) y lo pendiente (tareas) de cada reunión, visita o llamada.
//
// Escritorio: lista | detalle | carril con lo pendiente (si cabe).  Móvil: lista y detalle en pantalla completa.
// Todo se filtra por el hotel en contexto.

import { get, save, subscribe, notify, cambiarVarios } from '../core/store.js';
import { newId } from '../core/ids.js';
import { interaccionesDe, notasDe, tareasDe, resumenTareas, tareasPendientes, personasDe, nombrePersona, asignacionActual, hotelesDe, tituloInteraccion, intsDelDia, visitaDelDia, semanaDe, sumarDias } from '../core/consultas.js';
import { TYPES, TIPOS_INTERACCION, TIPO_POR_DEFECTO, TIPO_VISITA, TERMOMETRO, tipoInteraccion, esCentro } from '../core/schema.js';
import { hotelActual, hotelActualId } from '../contexto.js';
import {
  esc, icon, dialog, autosaveStatus, toast, vivo,
  fmtFecha, fmtFechaLarga, fmtDateTime, hoyISO, ahoraHM, plural, diasDesdeHoy, parseISODate, toISODate,
} from '../ui.js';
import {
  autor, avatar, avatarPersona, puestoDe, opcionesHotel, esEscritorio, filaTarea, listaPendientes, clicTarea, termo,
} from './comun.js';
import { botonBorrar, borrarInteraccion, borrarNota } from './borrar.js';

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
let busq = ''; // lo que se busca: se conserva al repintar
let busqTodos = null; // hotel en el que se pulsó «Buscar en todos los hoteles» (deja de valer al cambiar de hotel)

/** Borradores de los formularios rápidos (nota y tarea) por interacción: sobreviven a los repintados. */
const borr = new Map();
const borrador = (intId) => {
  if (!borr.has(intId)) borr.set(intId, { nota: null, tarea: null });
  return borr.get(intId);
};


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
      <span class="sub">${ints.length ? plural(ints.length, 'interacción', 'interacciones') : ''}</span>
      <div class="seg seg-sm int-modo" role="radiogroup" aria-label="Ver">
        <label><input type="radio" name="int-modo" value="lista" ${modo === 'lista' ? 'checked' : ''}><span>Interacciones</span></label>
        <label><input type="radio" name="int-modo" value="pendiente" ${modo === 'pendiente' ? 'checked' : ''}><span>Lo pendiente${pend.length ? ` · ${pend.length}` : ''}</span></label>
      </div>
      <button class="btn olive sm head-action only-desk" data-nueva>${icon('plus', 18)}Nueva interacción</button>
    </div>`;

  const vacio = `<section class="empty">${icon('chat', 32)}<p>Aún no hay interacciones${ctx ? ` en ${esc(ctx.data.nombre)}` : ''}. ${desk ? 'Pulsa «Nueva interacción»' : 'Pulsa ＋ Interacción'} para registrar la primera.</p></section>`;

  const lista = ints.length || (ctx && busq)
    ? `<div class="int-list" data-scroll="lista">
        <label class="buscador">${icon('search', 18)}<span class="sr">Buscar interacciones</span>
          <input type="search" id="int-q" class="input" placeholder="Asunto, nota, tarea o persona" value="${esc(busq)}" autocomplete="off" enterkeyhint="search">
        </label>
        <div class="int-res" id="int-res">${resultados(ctx, desk)}</div>
      </div>`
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
    const bt = e.target.closest('[data-busq-todos]');
    if (bt) {
      busqTodos = bt.dataset.busqTodos === '1' ? ctx?.id || null : null;
      el.querySelector('#int-res').innerHTML = resultados(ctx, desk);
      return;
    }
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
  el.oninput = (e) => {
    if (e.target.id !== 'int-q') return detalleInput(e);
    busq = e.target.value;
    el.querySelector('#int-res').innerHTML = resultados(ctx, desk);
  };
}

// ── Buscador ────────────────────────────────────────────────────────────────

const normal = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palabrasDe = (q) => normal(q).split(/\s+/).filter(Boolean);

/** Todo lo que se puede buscar de una interacción, por partes (para enseñar dónde está lo encontrado). */
function partes(i) {
  const hid = i.data.hotelId;
  return {
    personas: (i.data.personaIds || []).map((pid) => {
      const pu = get(pid) ? puestoDe(pid, hid && asignacionActual(pid, hid) ? hid : null) : '';
      return `${nombrePersona(pid)}${pu ? ` · ${pu}` : ''}`;
    }),
    notas: notasDe(i.id).map((n) => n.data.texto || ''),
    tareas: tareasDe(i.id).map((t) => t.data.descripcion || ''),
  };
}
function coincide(i, palabras) {
  const p = partes(i);
  const todo = normal([tituloInteraccion(i), tipoInteraccion(i.data.tipo), get(i.data.hotelId)?.data.nombre, ...p.personas, ...p.notas, ...p.tareas].join('\n'));
  return palabras.every((w) => todo.includes(w));
}

/** El texto escapado, con lo buscado entre <mark> (sin distinguir tildes ni mayúsculas). */
export function marcar(texto, palabras) {
  texto = String(texto || '');
  if (!palabras?.length || !texto) return esc(texto);
  let n = '';
  const pos = []; // posición en el texto original de cada carácter del texto normalizado
  for (let k = 0; k < texto.length; k++) {
    const c = normal(texto[k]);
    for (let j = 0; j < c.length; j++) pos.push(k);
    n += c;
  }
  const rangos = [];
  palabras.forEach((w) => {
    for (let at = n.indexOf(w); at >= 0; at = n.indexOf(w, at + w.length)) rangos.push([pos[at], pos[at + w.length - 1] + 1]);
  });
  if (!rangos.length) return esc(texto);
  rangos.sort((a, b) => a[0] - b[0]);
  let out = '';
  let hasta = 0;
  rangos.forEach(([a, b]) => {
    if (b <= hasta) return;
    a = Math.max(a, hasta);
    out += `${esc(texto.slice(hasta, a))}<mark>${esc(texto.slice(a, b))}</mark>`;
    hasta = b;
  });
  return out + esc(texto.slice(hasta));
}

/** Trozo de un texto largo alrededor de lo encontrado: «…lo que se habló de <mark>turnos</mark> en verano…». */
function fragmento(texto, palabras, ancho = 110) {
  const n = normal(texto);
  const at = Math.min(...palabras.map((w) => n.indexOf(w)).filter((x) => x >= 0));
  if (!Number.isFinite(at) || texto.length <= ancho) return marcar(texto, palabras);
  let ini = Math.max(0, at - 35);
  if (ini > 0) ini = texto.indexOf(' ', ini) + 1 || ini;
  const fin = Math.min(texto.length, ini + ancho);
  return `${ini > 0 ? '…' : ''}${marcar(texto.slice(ini, fin).trim(), palabras)}${fin < texto.length ? '…' : ''}`;
}

/** Dónde está lo buscado que no se ve en la fila (una nota, una tarea, la quinta persona…). */
function lineaEncontrada(i, palabras, visible) {
  const v = normal(visible);
  const faltan = palabras.filter((w) => !v.includes(w));
  if (!faltan.length) return '';
  const p = partes(i);
  const donde = [
    ...p.notas.map((t) => ['Nota', t]),
    ...p.tareas.map((t) => ['Tarea', t]),
    ...p.personas.map((t) => ['Con', t]),
  ].find(([, t]) => faltan.some((w) => normal(t).includes(w)));
  return donde ? `<span class="l4"><b>${donde[0]}:</b> ${fragmento(donde[1], palabras)}</span>` : '';
}

/** La lista, filtrada por lo buscado: en el hotel elegido o, si se pide, en todos. */
function resultados(ctx, desk) {
  const palabras = palabrasDe(busq);
  const todos = !!(palabras.length && ctx && busqTodos === ctx.id);
  const base = interaccionesDe({ hotelId: todos ? null : ctx?.id });
  const ints = palabras.length ? base.filter((i) => coincide(i, palabras)) : base;
  const donde = todos ? 'en todos los hoteles' : ctx ? `en ${ctx.data.nombre}` : '';
  const otro = !ctx
    ? ''
    : todos
      ? `<button class="link-in" type="button" data-busq-todos="0">Solo en ${esc(ctx.data.nombre)}</button>`
      : '<button class="link-in" type="button" data-busq-todos="1">Buscar en todos los hoteles</button>';
  const info = palabras.length
    ? `<p class="int-busq" role="status">${ints.length ? esc(`${plural(ints.length, 'resultado', 'resultados')} ${donde}`.trim()) : esc(`Nada coincide con «${busq.trim()}» ${donde}`.trim())}${otro ? ` · ${otro}` : ''}</p>`
    : '';
  // Por fechas, con separadores («Esta semana», «La semana pasada», «Noviembre»…); en cada una, el día.
  const hoy = hoyISO();
  let antes = '';
  return (
    info +
    ints
      .map((i) => {
        const g = grupoFecha(i.data.fecha, hoy);
        const sep = g.txt !== antes ? `<h3 class="int-sep">${esc(g.txt)}</h3>` : '';
        antes = g.txt;
        return sep + itemInteraccion(i, { ctx: todos ? null : ctx, on: desk && i.id === sel, palabras, enGrupo: g });
      })
      .join('')
  );
}

const MAYUS = (s) => s.charAt(0).toLocaleUpperCase('es') + s.slice(1);
/**
 * El separador de una fecha: «Más adelante», «Esta semana», «La semana pasada» o el mes («Noviembre»; de otro año,
 * «Noviembre de 2025»). `dia`: cómo se dice el día dentro de él («jue 24»; más adelante, con el mes).
 */
function grupoFecha(f, hoy) {
  if (!f) return { txt: 'Sin fecha', dia: () => 'Sin fecha' };
  const corto = (x) => parseISODate(x).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }).replace('.', '').replace(',', '');
  if (f > hoy) return { txt: 'Más adelante', dia: (x) => fmtFecha(x) };
  const { lunes } = semanaDe(hoy);
  if (f >= lunes) return { txt: 'Esta semana', dia: corto };
  if (f >= sumarDias(lunes, -7)) return { txt: 'La semana pasada', dia: corto };
  const d = parseISODate(f);
  const mes = MAYUS(d.toLocaleDateString('es-ES', { month: 'long' }));
  return { txt: d.getFullYear() === parseISODate(hoy).getFullYear() ? mes : `${mes} de ${d.getFullYear()}`, dia: corto };
}

/**
 * Con quién, con su puesto en el hotel de la interacción: «Lola Gil · Jefa de cocina» o, con varias,
 * «Lola Gil (Jefa de cocina), Jordi Puig (Jefe de recepción)»; a partir de la cuarta, «y N más».
 */
function personasConPuesto(i) {
  const ids = i.data.personaIds || [];
  const hid = i.data.hotelId;
  const una = (pid, sola) => {
    const n = nombrePersona(pid);
    const pu = get(pid) && hid && asignacionActual(pid, hid) ? puestoDe(pid, hid, { departamento: false }) : '';
    return !pu ? n : sola ? `${n} · ${pu}` : `${n} (${pu})`;
  };
  if (ids.length === 1) return una(ids[0], true);
  const xs = ids.slice(0, 3).map((pid) => una(pid, false));
  return ids.length > 3 ? `${xs.join(', ')} y ${ids.length - 3} más` : xs.join(', ');
}

/**
 * Una interacción en una lista. Las visitas dicen cuántas interacciones hubo ese día en el hotel. `dia`: dentro
 * del detalle de una visita (todo es del mismo día: la hora en vez de la fecha).
 */
function itemInteraccion(i, { ctx, on, palabras = [], dia = false, enGrupo = null }) {
  const r = resumenTareas(i.id);
  const st = r.abiertas ? `<span class="st open">${plural(r.abiertas, 'abierta', 'abiertas')}</span>` : r.total ? '<span class="st ok">Todo hecho</span>' : '';
  const l3 = [!ctx ? get(i.data.hotelId)?.data.nombre : null, personasConPuesto(i)].filter(Boolean).join(' · ');
  const tipo = tipoInteraccion(i.data.tipo);
  // Con un hotel elegido, sin asunto ni personas, el título no repite el hotel: «Visita», no «Visita a Hotel Alfa».
  const soloTipo = !!ctx && !i.data.titulo && !(i.data.personaIds || []).length;
  const titulo = soloTipo ? tipo : tituloInteraccion(i);
  const nDia = !dia && i.data.tipo === TIPO_VISITA ? intsDelDia(i.data.hotelId, i.data.fecha, i.id).length : 0;
  const cuando = dia ? i.data.hora || 'Sin hora' : enGrupo ? enGrupo.dia(i.data.fecha) : fmtFecha(i.data.fecha);
  return `<button class="int-item${on ? ' on' : ''}" data-int="${esc(i.id)}" ${on ? 'aria-current="true"' : ''}>
    <span class="l1"><span>${esc(cuando)}${soloTipo ? '' : ` · ${marcar(tipo, palabras)}`}${i.data.termometro ? ` · ${termo(i.data.termometro, '', 'tx')}` : ''}</span>${st}</span>
    <span class="l2">${marcar(titulo, palabras)}${nDia ? ` <span class="dia-n">· ${plural(nDia, 'interacción', 'interacciones')} ese día</span>` : ''}</span>
    ${l3 ? `<span class="l3">${marcar(l3, palabras)}</span>` : ''}
    ${palabras.length ? lineaEncontrada(i, palabras, [tipo, titulo, l3].join(' ')) : ''}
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
  const meta = [fmtFechaLarga(i.data.fecha), i.data.hora, tipoInteraccion(i.data.tipo)].filter(Boolean).join(' · ');
  const dia = i.data.tipo === TIPO_VISITA && hotel ? intsDelDia(hotel.id, i.data.fecha, id) : null;

  el.innerHTML = `
    <div class="det-meta">${esc(meta)} · registrado por <strong>${esc(i.data.registradoPor || '—')}</strong></div>
    <div class="det-title">
      <h2>${esc(tituloInteraccion(i))}</h2>
      <button class="icon-btn" data-int-edit aria-label="Editar la interacción">${icon('edit')}</button>
      ${botonBorrar('Borrar la interacción', 'data-int-borrar')}
    </div>
    <div class="det-tags">
      ${hotel ? `<span class="chip">${icon('hotel', 14)}${esc(hotel.data.nombre)}</span>` : ''}
      ${(i.data.personaIds || [])
        .map((pid) => {
          const n = nombrePersona(pid);
          const pu = get(pid) ? puestoDe(pid, hotel && asignacionActual(pid, hotel.id) ? hotel.id : null) : '';
          return `<span class="chip person">${avatar(n, 'sm')}${esc(n)}${pu ? ` · ${esc(pu)}` : ''}</span>`;
        })
        .join('')}
      ${i.data.termometro ? termo(i.data.termometro, '', 'chip') : ''}
    </div>
    ${dia ? seccionDia(dia, hotel) : ''}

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
              <div class="field">
                <label for="qt-f-${esc(id)}">Fecha prevista</label>
                <input id="qt-f-${esc(id)}" class="input" type="date" data-borr="tarea.fechaPrevista" value="${esc(b.tarea.fechaPrevista)}">
              </div>
              <p class="error" data-err="tarea" role="alert"></p>
              <div class="row-btns"><button class="btn primary sm" type="submit">Añadir tarea</button><button class="btn ghost sm" type="button" data-cancelar="tarea">Cancelar</button></div>
            </form>`
          : ''
      }
    </section>`;
}

/** Visita: lo que pasó ese día en el hotel (de la primera a la última hora) y a quién viste. */
function seccionDia(xs, hotel) {
  const gente = [...new Set(xs.flatMap((x) => x.data.personaIds || []))].map((pid) => get(pid)).filter(Boolean);
  const MAX = 10;
  return `<section class="det-sec det-dia">
      <div class="sec-head">
        <h3>Ese día en el hotel</h3>
        <span class="sub">${xs.length ? plural(xs.length, 'interacción', 'interacciones') : 'Nada más'}</span>
      </div>
      ${
        gente.length
          ? `<div class="dia-gente">
              <span class="dia-avs">${gente.slice(0, MAX).map((p) => `<span title="${esc(p.data.nombre)}">${avatarPersona(p, 'sm')}</span>`).join('')}${gente.length > MAX ? `<span class="av sm dia-mas">+${gente.length - MAX}</span>` : ''}</span>
              <span>Viste a ${plural(gente.length, 'persona', 'personas')}</span>
            </div>`
          : ''
      }
      ${
        xs.length
          ? `<div class="dia-ints">${xs.map((x) => itemInteraccion(x, { ctx: hotel, dia: true })).join('')}</div>`
          : `<p class="hint">Ese día no hay nada más registrado en ${esc(hotel.data.nombre)}.</p>`
      }
    </section>`;
}

/** Clics dentro de un detalle (en la pestaña o en el diálogo del móvil). */
function detalleClic(e, det) {
  if (!det || !det.contains(e.target)) return;
  const id = det.dataset.det;
  const b = borrador(id);
  if (e.target.closest('[data-int-edit]')) return openEditarInteraccion(id);
  if (e.target.closest('[data-int-borrar]')) return borrarInteraccion(id);
  if (e.target.closest('[data-nota-nueva]')) {
    b.nota = '';
    renderDetalle(det, id);
    det.querySelector('[data-borr="nota"]')?.focus();
    return;
  }
  if (e.target.closest('[data-tarea-nueva]')) {
    b.tarea = { descripcion: '', fechaPrevista: '' };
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
/** Móvil: el detalle en pantalla completa. `encima`: una de las del día de una visita, sobre la visita. */
function openDetalleDialogo(id, { encima = false } = {}) {
  const d = dialog(
    encima ? 'dlg-int-dia' : 'dlg-int',
    `<div class="dlg-head">
      <button class="icon-btn" data-close aria-label="Volver">${icon('back')}</button>
      <h2 class="dlg-title-sm">Interacción</h2>
    </div>
    <div class="dlg-body det"></div>`,
  );
  d.classList.add('full');
  const det = d.querySelector('.det');
  const pintar = () => (get(id) ? renderDetalle(det, id) : d.close());
  pintar();
  const stop = vivo(det, pintar, subscribe);
  d.addEventListener('close', stop);
  d.addEventListener('click', (e) => {
    if (clicTarea(e, { abrirInteraccion })) return;
    const it = e.target.closest('[data-int]');
    if (it) return openDetalleDialogo(it.dataset.int, { encima: true });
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
      ${botonBorrar('Borrar esta nota')}
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <div class="field">
        <label for="nt-txt">Texto</label>
        <textarea id="nt-txt" class="input area" rows="6">${esc(n.data.texto)}</textarea>
      </div>
      <p class="meta-line">Registrada por ${esc(n.data.registradoPor || '—')} · ${esc(fmtDateTime(n.createdAt))}</p>
      <p class="error" id="nt-err" role="alert"></p>
      <span class="saved" id="nt-st" aria-live="polite"></span>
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
    await saver.flush();
    if (await borrarNota(id)) d.close();
  });
}

// ── Alta y edición ──────────────────────────────────────────────────────────
// Alta en una sola pantalla, pensada para apuntarla en plena conversación: hotel, fecha y hora en una línea
// (se cambian solo si hace falta), el tipo en una fila, con quién (las elegidas arriba, como chips), la nota y
// «Guardar» siempre a la vista. Sin asunto: se pone solo. Las tareas, en la misma pantalla, plegadas tras
// «+ Añadir tarea»: qué y para cuándo (de serie, sin fecha); se guardan con todo lo demás.

const sinTildes = (s) => (s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');

function camposTipo(tipo, { conTitulo = false } = {}) {
  return `<div class="field">
      ${conTitulo ? '<span class="lbl" id="ni-tipo-l">Tipo</span>' : ''}
      <div class="seg ni-tipos" role="radiogroup" ${conTitulo ? 'aria-labelledby="ni-tipo-l"' : 'aria-label="Tipo"'}>
        ${TIPOS_INTERACCION.map((t) => `<label><input type="radio" name="ni-tipo" value="${esc(t)}" ${tipo === t ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}
      </div>
    </div>`;
}

/**
 * Un centro de operaciones no se visita: con él elegido no se ofrece «Visita» (y si estaba marcada, pasa a
 * «Individual»). `guardar`: al editar una visita que ya era de un centro, se deja tal cual.
 */
function ajustarTipos(d, hotelId, { guardar = false } = {}) {
  const v = d.querySelector(`.ni-tipos input[value="${TIPO_VISITA}"]`);
  if (!v) return;
  const fuera = esCentro(get(hotelId)) && !(guardar && v.checked);
  v.closest('label').hidden = fuera;
  v.closest('.ni-tipos').classList.toggle('sin-visita', fuera);
  if (fuera && v.checked) d.querySelector(`.ni-tipos input[value="${TIPO_POR_DEFECTO}"]`).checked = true;
}

function camposCuando(v) {
  return `<div class="two">
      <div class="field"><label for="ni-fecha">Fecha</label><input id="ni-fecha" class="input" type="date" value="${esc(v.fecha)}" required></div>
      <div class="field"><label for="ni-hora">Hora</label><input id="ni-hora" class="input" type="time" value="${esc(v.hora)}"></div>
    </div>
    <div class="field">
      <label for="ni-hotel">Hotel</label>
      <select id="ni-hotel" class="input" required>${opcionesHotel(v.hotelId, { vacia: 'Elige el hotel' })}</select>
    </div>`;
}

/**
 * «¿Cómo lo ves?»: termómetro opcional, con una o varias personas (con varias, vale para todas). Se desmarca
 * tocando otra vez lo marcado.
 */
function camposTermometro(valor = '') {
  return `<div class="field ni-termo" id="ni-termo" hidden>
      <span class="lbl" id="ni-termo-l">¿Cómo lo ves? <span class="opt" id="ni-termo-opt">(opcional)</span></span>
      <div class="seg ni-termos" role="radiogroup" aria-labelledby="ni-termo-l">
        ${TERMOMETRO.map(([v, l]) => `<label class="t-${v}"><input type="radio" name="ni-termo" value="${v}" ${valor === v ? 'checked' : ''}><span><i aria-hidden="true"></i>${l}</span></label>`).join('')}
      </div>
    </div>`;
}
/** Asunto opcional: vacío, se pone solo («Individual con Marta Soler»), y eso es lo que sugiere. */
const campoAsunto = (valor = '') => `<div class="field">
        <label for="ni-titulo">Asunto <span class="opt">(opcional)</span></label>
        <input id="ni-titulo" class="input" value="${esc(valor)}" autocomplete="off" enterkeyhint="next">
      </div>`;

const esVisitaSel = (d) => d.querySelector('input[name="ni-tipo"]:checked')?.value === TIPO_VISITA;

/** Aviso de que ese hotel ya tiene visita ese día (solo hay una por hotel y día). */
const avisoVisitaYa = () =>
  `<p class="ni-ya" id="ni-ya" role="status" hidden><span id="ni-ya-tx"></span> <button type="button" class="link-btn" data-ni-ver>Ver</button></p>`;

/**
 * Lo que se ve según el tipo y las personas. Una visita es estar en el hotel: sin «Con quién» ni «¿Cómo lo
 * ves?» (salvo las antiguas que ya traen personas: `legado`). Con varias personas, el termómetro vale para
 * todas. Devuelve la visita que ese hotel ya tiene ese día, si la hay (y lo avisa).
 */
function ajustarCampos(d, elegidas, { legado = false, excepto = null } = {}) {
  const vis = esVisitaSel(d);
  const sinGente = vis && !legado;
  d.querySelector('.ni-quien').hidden = sinGente;
  d.querySelector('#ni-termo').hidden = sinGente || elegidas.size === 0;
  d.querySelector('#ni-termo-opt').textContent = elegidas.size > 1 ? `(opcional · para las ${elegidas.size} personas)` : '(opcional)';
  const nota = d.querySelector('#ni-nota');
  if (nota) nota.placeholder = sinGente ? 'Lo que has visto en el hotel…' : 'Lo que habéis hablado…';
  d.querySelector('#ni-titulo').placeholder = tituloInteraccion({ data: { ...leerInteraccion(d, elegidas, { legado }), titulo: '' } });
  const hid = d.querySelector('#ni-hotel').value;
  const fecha = d.querySelector('#ni-fecha').value;
  const ya = vis ? visitaDelDia(hid, fecha, excepto) : null;
  const p = d.querySelector('#ni-ya');
  p.hidden = !ya;
  if (ya) {
    p.dataset.id = ya.id;
    d.querySelector('#ni-ya-tx').textContent = `${get(hid).data.nombre} ya tiene visita ${fecha === hoyISO() ? 'hoy' : `el ${fmtFecha(fecha)}`}.`;
  }
  return ya;
}
/** Radios que se desmarcan al tocar otra vez el marcado (el termómetro es opcional). */
function desmarcable(cont) {
  let antes = null;
  cont.addEventListener('pointerdown', (e) => {
    const i = e.target.closest('label')?.querySelector('input');
    antes = i?.checked ? i : null;
  });
  cont.addEventListener('click', (e) => {
    const i = e.target.closest('label')?.querySelector('input');
    if (!i || e.target !== i || antes !== i) return;
    antes = null;
    i.checked = false;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function camposPersonas() {
  return `<div class="field ni-quien">
      <span class="lbl" id="ni-quien-l">Con quién</span>
      <div class="ni-chips" id="ni-chips" hidden></div>
      <button type="button" class="link-btn ni-otra" data-ni-otra hidden>${icon('plus', 16)}Añadir a alguien más</button>
      <div class="ni-buscador" id="ni-buscador">
        <input id="ni-buscar" class="input" type="search" placeholder="Buscar a alguien" autocomplete="off" aria-label="Buscar a alguien">
        <div class="pick" id="ni-personas" data-scroll="pick" role="group" aria-labelledby="ni-quien-l"></div>
      </div>
    </div>`;
}

/**
 * Elegir personas: las elegidas arriba, como chips con ✕; debajo, el buscador y la lista (las del hotel; al
 * buscar, todas; sin hotel, todas). `plegado`: con alguien ya elegido, la lista espera tras «Añadir a alguien más».
 */
function selectorPersonas(d, { elegidas, hotelId, alCambiar = () => {}, plegado = false }) {
  const chips = d.querySelector('#ni-chips');
  const otra = d.querySelector('[data-ni-otra]');
  const buscador = d.querySelector('#ni-buscador');
  const q = d.querySelector('#ni-buscar');
  const lista = d.querySelector('#ni-personas');
  let abierto = !plegado || !elegidas.size;
  const pintar = () => {
    const hid = hotelId();
    chips.hidden = !elegidas.size;
    chips.innerHTML = [...elegidas]
      .map((pid) => {
        const n = nombrePersona(pid);
        return `<span class="chip person ni-chip">${avatar(n, 'sm')}<span>${esc(n)}</span><button type="button" class="ni-quitar" data-ni-quitar="${esc(pid)}" aria-label="Quitar a ${esc(n)}">${icon('close', 14)}</button></span>`;
      })
      .join('');
    otra.hidden = abierto;
    buscador.hidden = !abierto;
    const txt = sinTildes(q.value.trim());
    const base = txt ? personasDe(null).filter((p) => sinTildes(`${p.data.nombre} ${puestoDe(p.id)}`).includes(txt)) : personasDe(hid || null);
    const xs = base.filter((p) => !elegidas.has(p.id));
    lista.innerHTML = xs.length
      ? xs
          .map((p) => {
            const pu = puestoDe(p.id, hid && asignacionActual(p.id, hid) ? hid : null, { departamento: false });
            return `<label class="pick-row"><input type="checkbox" value="${esc(p.id)}">${avatar(p.data.nombre, 'sm')}<span class="pk"><b>${esc(p.data.nombre)}</b>${pu ? `<small>${esc(pu)}</small>` : ''}</span></label>`;
          })
          .join('')
      : `<p class="hint">${
          txt ? 'Nadie con ese nombre.'
          : base.length ? 'Ya están todas. Busca arriba a alguien de otro hotel.'
          : hid ? 'Nadie de este hotel en Personas todavía. Busca arriba o añádelas en Personas.'
          : 'Todavía no hay nadie en Personas.'
        }</p>`;
  };
  lista.addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox' || !e.target.checked) return;
    elegidas.add(e.target.value);
    q.value = '';
    alCambiar(e.target.value);
    pintar();
  });
  q.addEventListener('input', pintar);
  d.addEventListener('click', (e) => {
    const x = e.target.closest('[data-ni-quitar]');
    if (x) {
      elegidas.delete(x.dataset.niQuitar);
      if (!elegidas.size) abierto = true;
      alCambiar(null);
      pintar();
    } else if (e.target.closest('[data-ni-otra]')) {
      abierto = true;
      pintar();
      q.focus();
    }
  });
  pintar();
  return { pintar };
}

/** Lo del formulario. Una visita se guarda sin personas ni termómetro (salvo las antiguas: `legado`). */
function leerInteraccion(d, elegidas, { legado = false } = {}) {
  const tipo = d.querySelector('input[name="ni-tipo"]:checked')?.value || 'Grupal';
  const gente = tipo !== TIPO_VISITA || legado;
  return {
    tipo,
    fecha: d.querySelector('#ni-fecha').value,
    hora: d.querySelector('#ni-hora').value,
    hotelId: d.querySelector('#ni-hotel').value,
    personaIds: gente ? [...elegidas] : [],
    termometro: gente && elegidas.size ? d.querySelector('input[name="ni-termo"]:checked')?.value || '' : '',
  };
}

/** «Ver» del aviso de visita repetida: cierra el formulario y abre la que ya hay. */
function verVisitaYa(d) {
  d.querySelector('[data-ni-ver]').addEventListener('click', () => {
    const id = d.querySelector('#ni-ya').dataset.id;
    d.close();
    if (get(id)) abrirInteraccion(id);
  });
}

/** «hoy, 20:56», «ayer, 9:30», «3 dic, 10:00» */
function cuando(fecha, hora) {
  const dia = !fecha ? 'sin fecha' : fecha === hoyISO() ? 'hoy' : diasDesdeHoy(fecha) === -1 ? 'ayer' : fmtFecha(fecha);
  return hora ? `${dia}, ${hora}` : dia;
}

// ── Tareas al crear la interacción ──────────────────────────────────────────
// Cada tarea abierta es un bloque (qué y para cuándo); al añadir otra, las anteriores se quedan en una
// línea (tocándola se vuelve a abrir). Las que no tienen texto no se guardan.

const PLAZOS = [
  ['sin', 'Sin fecha'],
  ['manana', 'Mañana'],
  ['semana', '1 semana'],
  ['mes', '1 mes'],
  ['otra', 'Otra'],
];

/** Fecha prevista de una tarea según el atajo elegido, contando desde hoy. */
function fechaPlazo(t) {
  const d = parseISODate(hoyISO());
  if (t.fecha === 'manana') d.setDate(d.getDate() + 1);
  else if (t.fecha === 'semana') d.setDate(d.getDate() + 7);
  else if (t.fecha === 'mes') d.setMonth(d.getMonth() + 1);
  else return t.fecha === 'otra' ? t.fechaOtra || '' : '';
  return toISODate(d);
}

function selectorTareas(d) {
  const caja = d.querySelector('#ni-tareas');
  const tareas = [];
  const nueva = () => ({ desc: '', fecha: 'sin', fechaOtra: '', abierta: true });
  const opcion = (i, grupo, valor, texto, on) =>
    `<label class="ni-op"><input type="radio" name="ni-${grupo}-${i}" value="${esc(valor)}" data-ni-${grupo}="${i}" ${on ? 'checked' : ''}><span>${esc(texto)}</span></label>`;
  const editor = (t, i) =>
    `<div class="ni-tarea" data-ni-tarea="${i}">
        <div class="ni-tarea-top">
          <input class="input" data-ni-t="desc" data-i="${i}" value="${esc(t.desc)}" placeholder="Qué hay que hacer" aria-label="Qué hay que hacer" autocomplete="off">
          <button type="button" class="ni-quitar" data-ni-tar-quitar="${i}" aria-label="Quitar esta tarea">${icon('close', 16)}</button>
        </div>
        <div class="ni-opc" role="radiogroup" aria-label="Fecha prevista">
          <span class="ni-opc-l" aria-hidden="true">Para</span>
          ${PLAZOS.map(([v, txt]) => opcion(i, 'fecha', v, txt, t.fecha === v)).join('')}
        </div>
        ${t.fecha === 'otra' ? `<input class="input" type="date" data-ni-t="fechaOtra" data-i="${i}" value="${esc(t.fechaOtra)}" aria-label="Fecha prevista">` : ''}
      </div>`;
  const linea = (t, i) => {
    const f = fechaPlazo(t);
    return `<div class="ni-tarea-linea">
        <button type="button" class="ni-tl" data-ni-tar-abrir="${i}"><b>${esc(t.desc.trim())}</b><small>${esc(f ? `Para el ${fmtFecha(f)}` : 'Sin fecha')}</small></button>
        <button type="button" class="ni-quitar" data-ni-tar-quitar="${i}" aria-label="Quitar esta tarea">${icon('close', 16)}</button>
      </div>`;
  };
  const pintar = () => {
    caja.innerHTML = `${tareas.length ? '<span class="lbl">Tareas</span>' : ''}
      ${tareas.map((t, i) => (t.abierta ? editor(t, i) : linea(t, i))).join('')}
      <button type="button" class="link-btn" data-ni-tarea-nueva>${icon('plus', 16)}${tareas.length ? 'Otra tarea' : 'Añadir tarea'}</button>`;
  };
  /** Cierra en una línea las que tienen texto y quita las vacías (menos la que se va a abrir). */
  const recoger = (salvo = -1) => {
    for (let i = tareas.length - 1; i >= 0; i--) {
      if (i === salvo) continue;
      if (tareas[i].desc.trim()) tareas[i].abierta = false;
      else tareas.splice(i, 1);
    }
  };
  const enfocarDesc = (i) => caja.querySelector(`[data-ni-t="desc"][data-i="${i}"]`)?.focus();
  // Intro en una tarea no guarda la interacción entera: solo deja de escribir.
  caja.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset.niT) {
      e.preventDefault();
      e.target.blur();
    }
  });
  caja.addEventListener('input', (e) => {
    const k = e.target.dataset.niT;
    if (k) tareas[+e.target.dataset.i][k] = e.target.value;
  });
  caja.addEventListener('change', (e) => {
    const r = e.target.dataset.niFecha;
    if (r == null) return;
    tareas[+r].fecha = e.target.value;
    pintar();
    const otra = e.target.value === 'otra' && caja.querySelector(`[data-i="${r}"][data-ni-t="fechaOtra"]`);
    (otra || caja.querySelector(`input[name="${e.target.name}"]:checked`))?.focus();
  });
  caja.addEventListener('click', (e) => {
    const quitar = e.target.closest('[data-ni-tar-quitar]');
    if (quitar) {
      tareas.splice(+quitar.dataset.niTarQuitar, 1);
      pintar();
      caja.querySelector('[data-ni-tarea-nueva]').focus();
      return;
    }
    const abrir = e.target.closest('[data-ni-tar-abrir]');
    if (abrir) {
      const t = tareas[+abrir.dataset.niTarAbrir];
      recoger(tareas.indexOf(t));
      t.abierta = true;
      pintar();
      enfocarDesc(tareas.indexOf(t));
      return;
    }
    if (e.target.closest('[data-ni-tarea-nueva]')) {
      recoger();
      tareas.push(nueva());
      pintar();
      enfocarDesc(tareas.length - 1);
    }
  });
  pintar();
  return {
    pintar,
    /** Las tareas con texto, listas para guardar en la interacción `intId`. */
    datos: (intId) =>
      tareas
        .filter((t) => t.desc.trim())
        .map((t) => ({
          interaccionId: intId,
          descripcion: t.desc.trim(),
          fechaPrevista: fechaPlazo(t),
          estado: 'pendiente',
          fechaFin: '',
          registradoPor: autor(),
        })),
  };
}

export function openNuevaInteraccion({ hotelId = hotelActualId(), personaId = null } = {}) {
  const elegidas = new Set(personaId && get(personaId) ? [personaId] : []);
  if (!hotelId && personaId) hotelId = hotelesDe(personaId)[0] || null;
  const v = { tipo: TIPO_POR_DEFECTO, fecha: hoyISO(), hora: ahoraHM(), hotelId };
  const d = dialog(
    'dlg-nueva-int',
    `<div class="dlg-head">
      <h2>Nueva interacción</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <form class="dlg-body ni" novalidate>
      <div class="ni-ctx">
        <span class="ni-ctx-txt" id="ni-ctx"></span>
        <button type="button" class="link-btn" data-ni-cambiar aria-expanded="false" aria-controls="ni-mas">Cambiar</button>
      </div>
      <div class="ni-mas" id="ni-mas" hidden>${camposCuando(v)}</div>
      ${camposTipo(v.tipo)}
      ${avisoVisitaYa()}
      ${camposTermometro()}
      ${camposPersonas()}
      ${campoAsunto()}
      <div class="field">
        <label for="ni-nota">Nota <span class="opt">(opcional)</span></label>
        <textarea id="ni-nota" class="input area ni-nota" rows="3" placeholder="Lo que habéis hablado…"></textarea>
      </div>
      <div class="field ni-tareas" id="ni-tareas"></div>
      <p class="error" id="ni-err" role="alert"></p>
      <div class="ni-pie"><button class="btn primary" type="submit">Guardar</button></div>
    </form>`,
  );
  d.classList.add('dlg-ni');
  const tareasNi = selectorTareas(d);
  const sel = d.querySelector('#ni-hotel');
  const mas = d.querySelector('#ni-mas');
  const cambiar = d.querySelector('[data-ni-cambiar]');
  const pintarCtx = () => {
    const h = get(sel.value);
    d.querySelector('#ni-ctx').textContent = `${h ? h.data.nombre : 'Sin hotel'} · ${cuando(d.querySelector('#ni-fecha').value, d.querySelector('#ni-hora').value)}`;
  };
  const abrirMas = () => {
    mas.hidden = false;
    cambiar.hidden = true;
    cambiar.setAttribute('aria-expanded', 'true');
  };
  const quien = selectorPersonas(d, {
    elegidas,
    hotelId: () => sel.value,
    plegado: true,
    // Sin hotel elegido (con «Todos»), el de la primera persona que marques.
    alCambiar: (pid) => {
      if (pid && !sel.value && hotelesDe(pid)[0]) {
        sel.value = hotelesDe(pid)[0];
        pintarCtx();
      }
      ajustar();
    },
  });
  const ajustar = () => ajustarCampos(d, elegidas);
  desmarcable(d.querySelector('.ni-termos'));
  pintarCtx();
  ajustarTipos(d, sel.value);
  ajustar();
  sel.addEventListener('change', () => {
    ajustarTipos(d, sel.value);
    ajustar();
  });
  // Visita sin hotel (con «Todos»): lo primero es elegirlo
  d.querySelector('.ni-tipos').addEventListener('change', () => {
    ajustar();
    if (esVisitaSel(d) && !sel.value) {
      abrirMas();
      sel.focus();
    }
  });
  verVisitaYa(d);
  cambiar.addEventListener('click', () => {
    abrirMas();
    d.querySelector('#ni-fecha').focus();
  });
  mas.addEventListener('input', () => {
    pintarCtx();
    ajustar();
  });
  sel.addEventListener('change', () => {
    pintarCtx();
    quien.pintar();
  });
  const form = d.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const x = leerInteraccion(d, elegidas);
    const err = !x.fecha ? 'Falta la fecha.' : !x.hotelId ? 'Elige el hotel.' : ajustar() ? 'Ya hay una visita ese día: ábrela con «Ver».' : '';
    d.querySelector('#ni-err').textContent = err;
    if (err) {
      abrirMas();
      return;
    }
    const btn = form.querySelector('[type=submit]');
    if (btn.disabled) return;
    btn.disabled = true;
    const id = newId(TYPES.interaccion.prefix);
    const texto = d.querySelector('#ni-nota').value.trim();
    const guardar = [{ type: 'interaccion', id, data: { ...x, titulo: d.querySelector('#ni-titulo').value.trim(), registradoPor: autor() } }];
    if (texto) guardar.push({ type: 'nota', id: newId(TYPES.nota.prefix), data: { interaccionId: id, texto, registradoPor: autor() } });
    const tareas = tareasNi.datos(id);
    tareas.forEach((data) => guardar.push({ type: 'tarea', id: newId(TYPES.tarea.prefix), data }));
    try {
      await cambiarVarios({ guardar });
    } catch (x2) {
      console.error(x2);
      btn.disabled = false;
      toast('No se ha podido guardar', { kind: 'error', ms: 4000 });
      return;
    }
    d.close();
    toast(`Interacción guardada${tareas.length ? ` · ${plural(tareas.length, 'tarea', 'tareas')}` : ''}`, {
      ms: 6000,
      accion: { texto: 'Ver', fn: () => get(id) && abrirInteraccion(id) },
    });
  });
  if (elegidas.size) d.querySelector('#ni-nota').focus();
}

function openEditarInteraccion(id) {
  const i = get(id);
  if (!i) return;
  const elegidas = new Set(i.data.personaIds || []);
  // Visitas de antes que ya traen personas: se quedan con ellas
  const legado = i.data.tipo === TIPO_VISITA && elegidas.size > 0;
  const d = dialog(
    'dlg-editar-int',
    `<div class="dlg-head">
      <h2>Editar interacción</h2>
      ${botonBorrar('Borrar la interacción')}
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      ${camposTipo(tipoInteraccion(i.data.tipo), { conTitulo: true })}
      ${avisoVisitaYa()}
      ${camposCuando(i.data)}
      ${campoAsunto(i.data.titulo)}
      ${camposTermometro(i.data.termometro)}
      ${camposPersonas()}
      <p class="error" id="ni-err" role="alert"></p>
      <span class="saved" id="ni-st" aria-live="polite"></span>
    </div>`,
  );
  const saver = autosaveStatus(d.querySelector('#ni-st'), (v) => save('interaccion', id, { ...get(id).data, ...v }));
  const ajustar = () => ajustarCampos(d, elegidas, { legado, excepto: id });
  const cambio = () => {
    const v = { ...leerInteraccion(d, elegidas, { legado }), titulo: d.querySelector('#ni-titulo').value.trim() };
    const err = !v.fecha ? 'Falta la fecha.' : !v.hotelId ? 'Elige el hotel.' : ajustar() ? 'Ya hay una visita ese día: no se guarda.' : '';
    d.querySelector('#ni-err').textContent = err;
    if (!err) saver.schedule(v);
  };
  const quien = selectorPersonas(d, {
    elegidas,
    hotelId: () => d.querySelector('#ni-hotel').value,
    alCambiar: () => cambio(),
  });
  desmarcable(d.querySelector('.ni-termos'));
  ajustarTipos(d, i.data.hotelId, { guardar: true });
  ajustar();
  verVisitaYa(d);
  d.querySelector('#ni-hotel').addEventListener('change', () => {
    quien.pintar();
    ajustarTipos(d, d.querySelector('#ni-hotel').value);
    cambio(); // por si «Visita» ha pasado a «Individual»
  });
  d.addEventListener('input', (e) => {
    if (e.target.id !== 'ni-buscar' && e.target.type !== 'checkbox') cambio();
  });
  d.addEventListener('close', () => saver.flush());
  d.querySelector('[data-borrar]').addEventListener('click', async () => {
    await saver.flush();
    if (!(await borrarInteraccion(id))) return;
    d.close();
    document.querySelector(`dialog .det[data-det="${CSS.escape(id)}"]`)?.closest('dialog').close();
  });
}
