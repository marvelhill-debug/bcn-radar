// Pestaña Hoteles.
// Es el inicio de la app: abre siempre aquí.
//  · Con «Todos» elegido: los hoteles (primero los foco; después, los que llevan más días sin visita) y las
//    personas con las que llevas más tiempo sin contacto. Tocar un hotel lo pone en contexto.
//  · Con un hotel en contexto: su ficha (contexto, lo pendiente, sin contacto reciente, personas e interacciones).
// Los hoteles no vienen escritos en el código: los das de alta tú (o, desde la fase 3, el Excel).

import { get, save } from '../core/store.js';
import { CODIGO_HOTEL, hotelId, UMBRAL_VISITA, UMBRAL_CONTACTO, UMBRAL_CONTACTO_DIRECCION } from '../core/schema.js';
import { personasDe, tareasPendientes, interaccionesDe, resumenTareas, ultimaVisita, hotelesPorVisita, radarPersonas } from '../core/consultas.js';
import { posicionActual, parseCoords, RADIO_AQUI } from '../core/ubicacion.js';
import { hotelActual, elegirHotel, distanciaA, usarPosicion } from '../contexto.js';
import { esc, icon, dialog, autosaveStatus, bindAutosave, toast, fmtFecha, fmtDistancia, plural } from '../ui.js';
import { avatar, puestoDe, listaPendientes, clicTarea, hace, filaRadar } from './comun.js';
import { abrirInteraccion, openNuevaInteraccion } from './interacciones.js';
import { importarDesdeArchivo } from './sincronizar.js';
import { openPersona, openNuevaPersona } from './personas.js';

const distTexto = (h) => {
  const d = distanciaA(h);
  return d == null ? '' : d <= RADIO_AQUI ? 'estás aquí' : `a ${fmtDistancia(d)}`;
};

export function renderHoteles(el) {
  const ctx = hotelActual();
  if (ctx) renderFicha(el, ctx);
  else renderRejilla(el);
}

// ── Radar de visitas y contactos ────────────────────────────────────────────

const visitaTarde = (dias) => dias == null || dias > UMBRAL_VISITA;
const textoVisita = (dias) => (dias == null ? 'Sin visitas' : hace(dias));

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
  renderHoteles(el);
  el.querySelector(`[data-radar="${clave}"]`)?.focus({ preventScroll: true });
}

// ── Inicio con «Todos» ──────────────────────────────────────────────────────

function renderRejilla(el) {
  const hs = hotelesPorVisita();
  const n = hs.length;
  const foco = hs.filter((h) => h.hotel.data.foco).length;
  const tarde = hs.filter((h) => visitaTarde(h.dias)).length;
  el.innerHTML = `
    <div class="view-head">
      <h1>Hoteles</h1>
      ${
        n
          ? `<span class="sub">${plural(n, 'hotel', 'hoteles')}${foco ? ` · ${foco} foco` : ''}${
              tarde ? ` · <span class="visita late">${plural(tarde, 'lleva', 'llevan')} más de ${UMBRAL_VISITA} días sin visita</span>` : ''
            }</span>`
          : ''
      }
      ${n ? `<button class="btn ghost sm head-action" data-hotel-new>${icon('plus', 18)}Añadir hotel</button>` : ''}
    </div>
    ${
      n
        ? `<div class="inicio">
             <div class="grid-hotels">${hs.map(tarjeta).join('')}</div>
             ${seccionRadar(null)}
           </div>
           <p class="hint">Primero los hoteles foco; después, los que llevan más días sin visita. Toca uno para ver su ficha. Arriba eliges en qué hotel estás: filtra todas las pestañas.</p>`
        : `<section class="empty">
            ${icon('hotel', 32)}
            <p>Todavía no hay hoteles. Da de alta los que sigues, cada uno con su número de código de hotel: ese número lo identifica en todos tus dispositivos y en el Excel.</p>
            <div class="row-btns">
              <button class="btn primary" data-hotel-new>${icon('plus', 18)}Añadir el primero</button>
              <button class="btn ghost" data-importar-datos>${icon('download', 18)}Traer los datos de otro dispositivo</button>
            </div>
          </section>`
    }`;
  el.onclick = (e) => {
    if (e.target.closest('[data-hotel-new]')) return openNuevoHotel();
    if (e.target.closest('[data-importar-datos]')) return importarDesdeArchivo();
    const r = e.target.closest('[data-radar]');
    if (r) return alternarRadar(el, r.dataset.radar);
    const p = e.target.closest('[data-per]');
    if (p) return openPersona(p.dataset.per);
    const card = e.target.closest('[data-hotel]');
    if (card) elegirHotel(card.dataset.hotel);
  };
}

function tarjeta({ hotel: h, dias }) {
  const per = personasDe(h.id).length;
  const pen = tareasPendientes(h.id).length;
  const dist = distTexto(h);
  const visita = textoVisita(dias);
  const datos = [
    `<span class="code">${esc(h.data.codigo)}</span>`,
    h.data.marca ? `<span class="hc-marca">${esc(h.data.marca)}</span>` : '',
    per ? `<span>${plural(per, 'persona', 'personas')}</span>` : '',
    pen ? `<span>${plural(pen, 'pendiente', 'pendientes')}</span>` : '',
    dist ? `<span>${esc(dist)}</span>` : '',
  ].join('');
  return `<button class="card hotel-card" data-hotel="${esc(h.id)}" aria-label="${esc(h.data.nombre)}. Última visita: ${esc(visita)}. Ver ficha">
    <span class="hc-top"><span class="name">${esc(h.data.nombre)}</span>${h.data.foco ? '<span class="chip foco">Foco</span>' : ''}</span>
    <span class="visita${visitaTarde(dias) ? ' late' : ''}" title="Última visita">${icon('calendar', 14)}${
      dias == null ? '' : '<span class="vt-pre">Última visita</span>'
    }${esc(visita)}</span>
    <span class="meta hc-meta">${datos}</span>
  </button>`;
}

// ── Ficha del hotel en contexto ─────────────────────────────────────────────

function renderFicha(el, h) {
  const pend = tareasPendientes(h.id);
  const personas = personasDe(h.id);
  const ints = interaccionesDe({ hotelId: h.id });
  const dist = distTexto(h);
  const { dias } = ultimaVisita(h.id);
  el.innerHTML = `
    <div class="view-head ficha-head">
      <div class="ficha-tit"><h1>${esc(h.data.nombre)}</h1>${h.data.foco ? '<span class="chip foco">Foco</span>' : ''}</div>
      <button class="btn ghost sm" data-hotel-edit>${icon('edit', 16)}Editar</button>
      <span class="sub"><span class="code">${esc(h.data.codigo)}</span>${h.data.marca ? ` · ${esc(h.data.marca)}` : ''}${
        dist ? ` · ${icon('pin', 13)} ${esc(dist)}` : h.data.ubicacion ? '' : ' · sin ubicación'
      } · <span class="visita${visitaTarde(dias) ? ' late' : ''}">${icon('calendar', 13)}${dias == null ? 'sin visitas registradas' : `última visita ${esc(hace(dias))}`}</span></span>
    </div>
    <div class="ficha-grid">
      <section class="card sec sec-ctx">
        <div class="sec-head"><h2>Contexto</h2><span class="saved" id="hf-ctx-st" aria-live="polite"></span></div>
        <label class="sr" for="hf-ctx">Contexto del hotel</label>
        <textarea id="hf-ctx" class="input area plain" rows="3" placeholder="Situación del hotel, prioridades, temas abiertos…">${esc(h.data.contexto)}</textarea>
      </section>

      <section class="card sec sec-pend">
        <div class="sec-head"><h2>Lo pendiente</h2><span class="sub">${pend.length ? plural(pend.length, 'abierta', 'abiertas') : 'Nada pendiente'}</span>
          ${pend.length > 6 ? '<a class="link-btn" href="#interacciones" data-ver-pend>Ver todo</a>' : ''}</div>
        ${pend.length ? listaPendientes(pend, { max: 6 }) : '<p class="hint">Las tareas de las interacciones de este hotel aparecen aquí.</p>'}
      </section>

      ${seccionRadar(h.id)}

      <section class="card sec sec-per">
        <div class="sec-head"><h2>Personas</h2><span class="sub">${personas.length || ''}</span>
          <button class="link-btn" data-per-nueva>${icon('plus', 16)}Añadir</button></div>
        ${
          personas.length
            ? `<div class="people">${personas
                .slice(0, 12)
                .map((p) => `<button class="chip person" data-per="${esc(p.id)}">${avatar(p.data.nombre, 'sm')}${esc(p.data.nombre.split(' ')[0])}${puestoDe(p.id) ? ` · ${esc(puestoDe(p.id).split(' · ')[0])}` : ''}</button>`)
                .join('')}${personas.length > 12 ? `<a class="chip" href="#personas">y ${personas.length - 12} más</a>` : ''}</div>`
            : '<p class="hint">Nadie en este hotel todavía.</p>'
        }
      </section>

      <section class="card sec sec-int">
        <div class="sec-head"><h2>Últimas interacciones</h2>
          ${ints.length > 5 ? '<a class="link-btn" href="#interacciones">Ver todas</a>' : ''}
          <button class="link-btn" data-int-nueva>${icon('plus', 16)}Nueva</button></div>
        ${
          ints.length
            ? ints
                .slice(0, 5)
                .map((i) => {
                  const r = resumenTareas(i.id);
                  return `<button class="mini-int" data-int="${esc(i.id)}"><span>${esc(fmtFecha(i.data.fecha))} · ${esc(i.data.tipo || '')}</span><strong>${esc(i.data.titulo || i.data.tipo || 'Interacción')}</strong>${
                    r.abiertas ? `<span class="st open">${plural(r.abiertas, 'abierta', 'abiertas')}</span>` : r.total ? '<span class="st ok">Todo hecho</span>' : ''
                  }</button>`;
                })
                .join('')
            : '<p class="hint">Todavía sin interacciones en este hotel.</p>'
        }
      </section>
    </div>
    <p class="hint">Los indicadores del hotel llegan en la fase 3.</p>`;

  bindAutosave(el.querySelector('#hf-ctx'), el.querySelector('#hf-ctx-st'), (contexto) => save('hotel', h.id, { ...get(h.id).data, contexto }));

  el.onclick = (e) => {
    if (e.target.closest('[data-hotel-edit]')) return openHotel(h.id);
    if (e.target.closest('[data-int-nueva]')) return openNuevaInteraccion({ hotelId: h.id });
    if (e.target.closest('[data-per-nueva]')) return openNuevaPersona({ hotelId: h.id });
    const r = e.target.closest('[data-radar]');
    if (r) return alternarRadar(el, r.dataset.radar);
    if (e.target.closest('[data-ver-pend]')) {
      try {
        localStorage.setItem('bcn-int-modo', 'pendiente');
      } catch {
        /* sin localStorage */
      }
      return;
    }
    const p = e.target.closest('[data-per]');
    if (p) return openPersona(p.dataset.per);
    const i = e.target.closest('[data-int]');
    if (i) return abrirInteraccion(i.dataset.int);
    clicTarea(e, { abrirInteraccion });
  };
}

// ── Alta y edición ──────────────────────────────────────────────────────────

const campos = (h = {}) => `
  <div class="field">
    <label for="ht-nombre">Nombre</label>
    <input id="ht-nombre" class="input" value="${esc(h.nombre)}" autocomplete="off" required>
  </div>
  <div class="field">
    <label for="ht-marca">Marca <span class="opt">(opcional)</span></label>
    <input id="ht-marca" class="input" value="${esc(h.marca)}" autocomplete="off">
  </div>
  <label class="check">
    <input type="checkbox" id="ht-foco" ${h.foco ? 'checked' : ''}>
    <span>Hotel foco <small>sale el primero en las listas</small></span>
  </label>`;

const leer = (d) => ({
  nombre: d.querySelector('#ht-nombre').value.trim(),
  marca: d.querySelector('#ht-marca').value.trim(),
  foco: d.querySelector('#ht-foco').checked,
});

function openNuevoHotel() {
  const d = dialog(
    'dlg-hotel',
    `
    <div class="dlg-head">
      <h2>Nuevo hotel</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <form class="dlg-body" novalidate>
      <div class="field">
        <label for="ht-codigo">Código de hotel</label>
        <input id="ht-codigo" class="input code-input" inputmode="numeric" maxlength="10" autocomplete="off" spellcheck="false" required>
        <small class="hint">El número de código del hotel, solo cifras. Es único y no se puede cambiar después.</small>
      </div>
      ${campos()}
      <p class="error" id="ht-err" role="alert"></p>
      <button class="btn primary" type="submit">Añadir hotel</button>
    </form>`,
  );
  const codigo = d.querySelector('#ht-codigo');
  codigo.addEventListener('input', () => {
    codigo.value = codigo.value.replace(/\s/g, '');
  });
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = d.querySelector('#ht-err');
    const cod = codigo.value.trim();
    const data = { codigo: cod, ...leer(d), contexto: '', ubicacion: null };
    const id = hotelId(cod);
    const problema = !CODIGO_HOTEL.test(cod)
      ? 'El código de hotel tiene que ser un número, solo cifras.'
      : get(id)
        ? `Ya tienes un hotel con el código ${get(id).data.codigo}.`
        : !data.nombre
          ? 'Falta el nombre del hotel.'
          : '';
    err.textContent = problema;
    if (problema) return;
    await save('hotel', id, data);
    d.close();
  });
  codigo.focus();
}

function openHotel(id) {
  const h = get(id);
  if (!h) return;
  const d = dialog(
    'dlg-hotel',
    `
    <div class="dlg-head">
      <h2>${esc(h.data.nombre)}</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <p class="meta-line">Código de hotel <span class="code">${esc(h.data.codigo)}</span></p>
      ${campos(h.data)}
      <p class="error" id="ht-err" role="alert"></p>
      <span class="saved" id="ht-st" aria-live="polite"></span>
      <section class="block">
        <h3>Ubicación</h3>
        <p class="hint">Sirve para que BCN Radar sepa en qué hotel estás. Tu posición no se guarda: solo la del hotel.</p>
        <p class="ubi-estado" id="ht-ubi"></p>
        <div class="row-btns">
          <button class="btn ghost sm" type="button" data-ubi-aqui>${icon('pin', 16)}Estoy aquí: guardar esta ubicación</button>
          <button class="btn ghost sm" type="button" data-ubi-quitar hidden>Quitar</button>
        </div>
        <div class="field">
          <label for="ht-coords">O pega las coordenadas de Google Maps</label>
          <div class="inline">
            <input id="ht-coords" class="input" placeholder="41.40338, 2.17403" autocomplete="off" inputmode="decimal">
            <button class="btn ghost sm" type="button" data-ubi-pegar>Usar</button>
          </div>
          <small class="hint">En Google Maps, mantén pulsado el hotel y copia los números que aparecen.</small>
        </div>
        <p class="error" id="ht-ubi-err" role="alert"></p>
      </section>
    </div>`,
  );
  const $ = (s) => d.querySelector(s);
  const err = $('#ht-err');
  // Se guarda solo, al dejar de escribir; el código no cambia nunca porque de él sale el ID.
  const saver = autosaveStatus($('#ht-st'), (data) => save('hotel', id, { ...get(id).data, ...data }));
  d.addEventListener('input', (e) => {
    if (e.target.id === 'ht-coords') return;
    const data = leer(d);
    err.textContent = data.nombre ? '' : 'El nombre no puede quedar vacío.';
    if (data.nombre) saver.schedule(data);
  });
  d.addEventListener('close', () => saver.flush());

  const pintarUbi = () => {
    const u = get(id)?.data.ubicacion;
    const dist = distTexto(get(id));
    $('#ht-ubi').textContent = u
      ? `Guardada: ${u.lat.toFixed(5)}, ${u.lon.toFixed(5)}${dist ? ` · ${dist}` : ''}${u.precision ? ` · precisión ±${Math.round(u.precision)} m` : ''}`
      : 'Sin ubicación todavía.';
    $('[data-ubi-quitar]').hidden = !u;
  };
  const guardarUbi = async (ubicacion) => {
    await saver.flush();
    await save('hotel', id, { ...get(id).data, ubicacion });
    pintarUbi();
  };
  pintarUbi();

  $('[data-ubi-aqui]').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    $('#ht-ubi-err').textContent = '';
    b.disabled = true;
    b.lastChild.textContent = 'Buscando dónde estás…';
    try {
      const p = await posicionActual({ timeout: 20000, fresca: true });
      await guardarUbi({ lat: Math.round(p.lat * 1e6) / 1e6, lon: Math.round(p.lon * 1e6) / 1e6, precision: Math.round(p.acc) });
      await usarPosicion(p);
      pintarUbi();
      toast(p.acc > 150 ? `Ubicación guardada, pero con poca precisión (±${Math.round(p.acc)} m). Si puedes, repítelo junto a una ventana.` : 'Ubicación guardada', { ms: p.acc > 150 ? 6000 : 2600 });
    } catch (x) {
      $('#ht-ubi-err').textContent = x.message;
    } finally {
      b.disabled = false;
      b.lastChild.textContent = 'Estoy aquí: guardar esta ubicación';
    }
  });
  $('[data-ubi-pegar]').addEventListener('click', async () => {
    const c = parseCoords($('#ht-coords').value);
    $('#ht-ubi-err').textContent = c ? '' : 'No reconozco esas coordenadas. Deben parecerse a 41.40338, 2.17403.';
    if (!c) return;
    await guardarUbi(c);
    $('#ht-coords').value = '';
    usarPosicion();
    toast('Ubicación guardada');
  });
  $('[data-ubi-quitar]').addEventListener('click', async () => {
    await guardarUbi(null);
    usarPosicion();
  });
}
