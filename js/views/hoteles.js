// Pestaña Hoteles.
// Es el inicio de la app: abre siempre aquí.
//  · Con «Todos» elegido: los hoteles (primero los foco; después, los que llevan más días sin visita).
//    Tocar un hotel lo pone en contexto.
//  · Con un hotel en contexto: su ficha (última visita, indicadores, contexto, lo pendiente, personas e interacciones).
// Los hoteles no vienen escritos en el código: los das de alta tú, uno a uno o desde Excel.

import { get, save } from '../core/store.js';
import { CODIGO_HOTEL, hotelId, UMBRAL_VISITA } from '../core/schema.js';
import { personasDe, tareasPendientes, interaccionesDe, resumenTareas, ultimaVisita, hotelesPorVisita, direccionDe, marcasConHoteles, marcaLlamada } from '../core/consultas.js';
import { comprimirFoto, esImagen, pesoDataURL } from '../core/imagenes.js';
import { posicionActual, parseCoords, RADIO_AQUI } from '../core/ubicacion.js';
import { hotelActual, elegirHotel, distanciaA, usarPosicion } from '../contexto.js';
import { esc, icon, dialog, autosaveStatus, bindAutosave, toast, fmtFecha, fmtDistancia, fmtBytes, plural } from '../ui.js';
import { avatar, puestoDe, listaPendientes, clicTarea, hace } from './comun.js';
import { abrirInteraccion, openNuevaInteraccion } from './interacciones.js';
import { importarDesdeArchivo } from './sincronizar.js';
import { openAjustes } from './ajustes.js';
import { openPersona, openNuevaPersona } from './personas.js';
import { fotoHotel, logoMarca } from './identidad.js';
import { guardarLogo } from './marcas.js';
import { barraIndicadores, engancharBarra } from './indicadores.js';

const distTexto = (h) => {
  const d = distanciaA(h);
  return d == null ? '' : d <= RADIO_AQUI ? 'estás aquí' : `a ${fmtDistancia(d)}`;
};

export function renderHoteles(el) {
  const ctx = hotelActual();
  if (ctx) renderFicha(el, ctx);
  else renderRejilla(el);
}

// ── Días sin visita ─────────────────────────────────────────────────────────

const visitaTarde = (dias) => dias == null || dias > UMBRAL_VISITA;
const textoVisita = (dias) => (dias == null ? 'Sin visitas' : hace(dias));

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
        ? `<div class="grid-hotels">${hs.map(tarjeta).join('')}</div>
           <p class="hint">Primero los hoteles foco; después, los que llevan más días sin visita. Toca uno para ver su ficha. Arriba eliges en qué hotel estás: filtra todas las pestañas.</p>`
        : `<section class="empty">
            ${icon('hotel', 32)}
            <p>Todavía no hay hoteles. Da de alta los que sigues, cada uno con su número de código de hotel: ese número lo identifica en todos tus dispositivos y en el Excel.</p>
            <div class="row-btns">
              <button class="btn primary" data-hotel-new>${icon('plus', 18)}Añadir el primero</button>
              <button class="btn ghost" data-carga-excel>${icon('upload', 18)}Cargarlos desde Excel</button>
              <button class="btn ghost" data-importar-datos>${icon('download', 18)}Traer los datos de otro dispositivo</button>
            </div>
          </section>`
    }`;
  el.onclick = (e) => {
    if (e.target.closest('[data-hotel-new]')) return openNuevoHotel();
    if (e.target.closest('[data-importar-datos]')) return importarDesdeArchivo();
    if (e.target.closest('[data-carga-excel]')) return openAjustes({ seccion: 'carga' });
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
    ${fotoHotel(h, 'thumb')}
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
  const logo = logoMarca(h);
  el.innerHTML = `
    <div class="hero">${fotoHotel(h, 'portada')}</div>
    <div class="view-head ficha-head${logo ? ' con-logo' : ''}">
      ${logo}
      <div class="ficha-tit"><h1>${esc(h.data.nombre)}</h1>${h.data.foco ? '<span class="chip foco">Foco</span>' : ''}</div>
      <button class="btn ghost sm" data-hotel-edit>${icon('edit', 16)}Editar</button>
      <span class="sub"><span class="code">${esc(h.data.codigo)}</span>${h.data.marca ? ` · ${esc(h.data.marca)}` : ''}${
        dist ? ` · ${icon('pin', 13)} ${esc(dist)}` : h.data.ubicacion ? '' : ' · sin ubicación'
      } · <span class="visita${visitaTarde(dias) ? ' late' : ''}">${icon('calendar', 13)}${dias == null ? 'sin visitas registradas' : `última visita ${esc(hace(dias))}`}</span></span>
      ${datosHotel(h)}
    </div>
    ${barraIndicadores(h)}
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
    </div>`;
  engancharBarra(el);

  bindAutosave(el.querySelector('#hf-ctx'), el.querySelector('#hf-ctx-st'), (contexto) => save('hotel', h.id, { ...get(h.id).data, contexto }));

  el.onclick = (e) => {
    if (e.target.closest('[data-hotel-edit]')) return openHotel(h.id);
    if (e.target.closest('[data-int-nueva]')) return openNuevaInteraccion({ hotelId: h.id });
    if (e.target.closest('[data-per-nueva]')) return openNuevaPersona({ hotelId: h.id });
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

/** Cómo llegar (si el hotel tiene ubicación) y quién dirige el hotel (sale solo de Personas). */
function datosHotel(h) {
  const u = h.data.ubicacion;
  const dir = direccionDe(h.id);
  const datos = [
    u ? `<a href="https://www.google.com/maps/dir/?api=1&destination=${u.lat},${u.lon}" target="_blank" rel="noopener">${icon('route', 14)}Cómo llegar</a>` : '',
    dir.length
      ? `<span>Dirección: ${dir.map((p) => `<button class="link-in" data-per="${esc(p.id)}">${esc(p.data.nombre)}</button>`).join(', ')}</span>`
      : '',
  ].filter(Boolean);
  return datos.length ? `<div class="hero-datos">${datos.join('')}</div>` : '';
}

// ── Alta y edición ──────────────────────────────────────────────────────────

const campos = (h = {}) => `
  <div class="field">
    <label for="ht-nombre">Nombre</label>
    <input id="ht-nombre" class="input" value="${esc(h.nombre)}" autocomplete="off" required>
  </div>
  <div class="field">
    <label for="ht-marca">Marca <span class="opt">(opcional)</span></label>
    <input id="ht-marca" class="input" value="${esc(h.marca)}" autocomplete="off" list="ht-marcas">
    <datalist id="ht-marcas">${marcasConHoteles().map((m) => `<option value="${esc(m.nombre)}"></option>`).join('')}</datalist>
    <div class="logo-marca" id="ht-logo"></div>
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
      <div class="field">
        <label for="ht-codigo-fijo">Código de hotel</label>
        <input id="ht-codigo-fijo" class="input code-input" value="${esc(h.data.codigo)}" readonly aria-describedby="ht-codigo-hint">
        <small class="hint" id="ht-codigo-hint">No se puede cambiar: identifica al hotel en todos tus dispositivos y en el Excel.</small>
      </div>
      ${campos(h.data)}
      <p class="error" id="ht-err" role="alert"></p>
      <span class="saved" id="ht-st" aria-live="polite"></span>
      <section class="block">
        <h3>Foto</h3>
        <div id="ht-foto"></div>
        <p class="error" id="ht-foto-err" role="alert"></p>
        <small class="hint">Se reduce sola, a unos 200 KB, y viaja al sincronizar. Sale en la ficha, en el inicio y encima de las demás pestañas.</small>
      </section>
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
    if (e.target.id === 'ht-coords' || e.target.type === 'file' || e.target.name === 'ht-encuadre') return;
    const data = leer(d);
    err.textContent = data.nombre ? '' : 'El nombre no puede quedar vacío.';
    if (data.nombre) saver.schedule(data);
    if (e.target.id === 'ht-marca') pintarLogo();
  });
  d.addEventListener('close', () => saver.flush());

  // Logo de la marca: se sube desde aquí o desde Ajustes → Marcas; lo comparten todos sus hoteles.
  const pintarLogo = () => {
    const nombre = $('#ht-marca').value.trim();
    const m = marcaLlamada(nombre);
    const tiene = esImagen(m?.data.logo);
    $('#ht-logo').hidden = !nombre;
    $('#ht-logo').innerHTML = nombre
      ? `${tiene ? `<span class="placa sm"><img src="${esc(m.data.logo)}" alt="Logo de ${esc(nombre)}"></span>` : '<span class="placa sm vacia">sin logo</span>'}
        <label class="btn ghost sm file-btn">${icon('upload', 16)}${tiene ? 'Cambiar logo' : 'Subir logo de la marca'}
          <input type="file" accept="image/*" data-logo hidden>
        </label>
        <small class="hint">Lo comparten todos los hoteles de ${esc(nombre)}.</small>
        <p class="error" id="ht-logo-err" role="alert"></p>`
      : '';
  };
  pintarLogo();
  $('#ht-logo').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      await saver.flush();
      await guardarLogo($('#ht-marca').value, f);
      pintarLogo();
      toast('Logo guardado');
    } catch (x) {
      pintarLogo();
      $('#ht-logo-err').textContent = x.message;
    }
  });

  // Foto: se reduce en el dispositivo y se guarda al momento, con su encuadre.
  const pintarFoto = (ocupado = false) => {
    const hh = get(id);
    const hay = esImagen(hh.data.foto);
    const enc = hh.data.encuadre || 'centro';
    $('#ht-foto').innerHTML = `
      ${fotoHotel(hh, 'previa')}
      <div class="row-btns">
        <label class="btn ghost sm file-btn${ocupado ? ' disabled' : ''}">${icon('upload', 16)}${ocupado ? 'Reduciendo la foto…' : hay ? 'Cambiar foto' : 'Subir foto'}
          <input type="file" accept="image/*" data-foto hidden ${ocupado ? 'disabled' : ''}>
        </label>
        ${hay ? '<button class="btn ghost sm" type="button" data-foto-quitar>Quitar</button>' : ''}
      </div>
      ${
        hay
          ? `<div class="encuadre"><span class="hint">Encuadre</span>
              <div class="seg" role="radiogroup" aria-label="Encuadre de la foto">
                ${[['arriba', 'Arriba'], ['centro', 'Centro'], ['abajo', 'Abajo']]
                  .map(([v, l]) => `<label><input type="radio" name="ht-encuadre" value="${v}" ${enc === v ? 'checked' : ''}><span>${l}</span></label>`)
                  .join('')}
              </div>
            </div>`
          : ''
      }`;
  };
  const guardarFoto = async (cambios) => {
    await saver.flush();
    await save('hotel', id, { ...get(id).data, ...cambios });
    pintarFoto();
  };
  pintarFoto();
  $('#ht-foto').addEventListener('change', async (e) => {
    if (e.target.name === 'ht-encuadre') return guardarFoto({ encuadre: e.target.value });
    const f = e.target.matches('[data-foto]') && e.target.files?.[0];
    if (!f) return;
    $('#ht-foto-err').textContent = '';
    pintarFoto(true);
    try {
      const foto = await comprimirFoto(f);
      await guardarFoto({ foto, encuadre: get(id).data.encuadre || 'centro' });
      toast(`Foto guardada (${fmtBytes(pesoDataURL(foto))})`);
    } catch (x) {
      pintarFoto();
      $('#ht-foto-err').textContent = x.message;
    }
  });
  $('#ht-foto').addEventListener('click', (e) => {
    if (e.target.closest('[data-foto-quitar]')) guardarFoto({ foto: null });
  });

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
