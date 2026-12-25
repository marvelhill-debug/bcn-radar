// Selector de hotel: la segunda fila de la barra, encima de las pestañas. Es lo primero que se elige
// (un hotel o «Todos») y filtra Personas, Interacciones e Indicadores.
//  · El botón grande dice dónde estás: la foto y el nombre del hotel, la última visita y quién lo dirige
//    (con «Todos», cuántos hoteles llevan más de 15 días sin visita). Al tocarlo se abre la lista.
//  · La lista: «Todos» y los hoteles (primero los centros de operaciones, luego los foco y después los que más
//    días llevan sin visita), con su foto, a cuánto está cada uno y sus días sin visita; desde cada uno se abre
//    su ficha (lápiz). Un centro de operaciones no se visita ni tiene sitio: dice «Centro de operaciones» en
//    vez de la distancia y los días, no cuenta en «más de 15 días» y no tiene «Registrar visita» ni «Cómo
//    llegar». En el móvil
//    sube desde abajo; en el ordenador se despliega debajo del botón. Al abrirla se actualiza la distancia
//    (sin pedir permiso); si no se sabe dónde estás, ofrece mirarlo.
//  · A la derecha: «Registrar visita» (en el ordenador, si hoy aún no la tiene; en el móvil está encima de
//    «+ Interacción») y «Cómo llegar» con un hotel que tiene ubicación; con «Todos», la ubicación (elegir el
//    hotel en el que estás).
//  · Selector y pestañas se quedan fijos al bajar.
//  · Sin ningún hotel todavía: el selector invita a añadir el primero y, encima de la pestaña, una tarjeta
//    ofrece también cargarlos desde Excel o traer los datos de otro dispositivo.

import { UMBRAL_VISITA, NOMBRE_CENTRO, esCentro } from '../core/schema.js';
import { hotelesPorVisita, ultimaVisita, direccionDe, hoteles } from '../core/consultas.js';
import { RADIO_AQUI } from '../core/ubicacion.js';
import { subscribe } from '../core/store.js';
import { hotelActual, elegirHotel, localizar, cercania, distanciaA, hayUbicaciones, estadoUbicacion } from '../contexto.js';
import { esc, icon, dialog, plural, vivo, fmtDistancia } from '../ui.js';
import { hace, nombreCorto } from './comun.js';
import { fotoHotel } from './identidad.js';
import { openNuevoHotel, openFichaHotel } from './hoteles.js';
import { openAjustes } from './ajustes.js';
import { registrarVisita, puedeVisitar } from './visita.js';
import { importarDesdeArchivo } from './sincronizar.js';

const tarde = (dias) => dias == null || dias > UMBRAL_VISITA;
/** Hoteles que llevan más de 15 días sin visita (los centros de operaciones no se visitan: no cuentan). */
const contarTarde = (hs) => hs.filter((x) => !esCentro(x.hotel) && tarde(x.dias)).length;
const textoVisita = (dias) => (dias == null ? 'Sin visitas' : hace(dias));
const aqui = () => new Set(cercania().filter((x) => x.d <= RADIO_AQUI).map((x) => x.h.id));
const aviso = '<i class="sel-aviso" aria-hidden="true"></i>';

/** Botón de ubicación: vuelve al modo automático (elige el hotel en el que estás). */
function botonUbicacion(attr = 'data-zona-loc', cls = 'sel-acc') {
  if (!hayUbicaciones()) return '';
  const { buscando, permiso } = estadoUbicacion();
  const txt = permiso === 'granted' ? 'Buscar el hotel en el que estoy' : 'Usar mi ubicación para elegir el hotel';
  return `<button class="${cls}${buscando ? ' busy' : ''}" ${attr} aria-label="${txt}" title="Elegir el hotel en el que estoy">${icon('locate', 20)}</button>`;
}

export function renderZona(el) {
  const h = hotelActual();
  const hs = hoteles();
  el.dataset.modo = h ? 'hotel' : hs.length ? 'todos' : 'vacia';
  el.innerHTML = `<div class="selector-in">${h ? conHotel(h) : hs.length ? conTodos() : sinHoteles()}</div>`;
}

function conHotel(h) {
  const centro = esCentro(h);
  const { dias } = ultimaVisita(h.id);
  const dir = direccionDe(h.id);
  const u = centro ? null : h.data.ubicacion;
  // Lo que se lee, corto para que quepa entero («Visita hace 4 días · Irene E.»); lo que se oye, completo.
  const meta = [
    aqui().has(h.id) ? 'Estás aquí' : '',
    centro ? NOMBRE_CENTRO : dias == null ? 'Sin visitas' : `Visita ${hace(dias)}`,
    dir.map((p) => nombreCorto(p.data.nombre)).join(', '),
  ].filter(Boolean);
  const oido = [
    aqui().has(h.id) ? 'Estás aquí' : '',
    centro ? NOMBRE_CENTRO : dias == null ? 'Sin visitas' : `Última visita ${hace(dias)}`,
    dir.length ? `Dirige ${dir.map((p) => p.data.nombre).join(', ')}` : '',
  ].filter(Boolean);
  return `<button class="sel-btn" data-elegir aria-haspopup="dialog" aria-label="${esc(h.data.nombre)}. ${esc(oido.join('. '))}. Cambiar de hotel" title="${esc(oido.join(' · '))}">
      ${fotoHotel(h, 'sel-foto')}
      <span class="sel-txt">
        <span class="sel-nm"><span>${esc(h.data.nombre)}</span>${icon('chevron', 18)}</span>
        <span class="sel-meta">${!centro && tarde(dias) ? aviso : ''}${esc(meta.join(' · '))}</span>
      </span>
    </button>
    ${!puedeVisitar(h.id) ? '' : `<button class="sel-acc sel-visita only-desk" data-visita>${icon('pin', 20)}<span>Registrar visita</span></button>`}
    ${
      u
        ? `<a class="sel-acc" href="https://www.google.com/maps/dir/?api=1&destination=${u.lat},${u.lon}" target="_blank" rel="noopener" aria-label="Cómo llegar a ${esc(h.data.nombre)}" title="Cómo llegar">${icon('route', 20)}<span class="only-desk">Cómo llegar</span></a>`
        : ''
    }`;
}

function conTodos() {
  const hs = hotelesPorVisita();
  const nTarde = contarTarde(hs);
  const nHoteles = hs.filter((x) => !esCentro(x.hotel)).length;
  // Corto para que quepa entero; el detalle, al pasar por encima y para el lector de pantalla.
  const meta = nTarde
    ? `${aviso}${plural(nTarde, 'hotel', 'hoteles')} sin visita en ${UMBRAL_VISITA} días`
    : nHoteles
      ? `${plural(nHoteles, 'hotel', 'hoteles')} · todos visitados`
      : esc(hs.length === 1 ? NOMBRE_CENTRO : `${hs.length} centros de operaciones`);
  const oido = nTarde
    ? `${plural(nTarde, 'hotel lleva', 'hoteles llevan')} más de ${UMBRAL_VISITA} días sin visita`
    : nHoteles
      ? `${plural(nHoteles, 'hotel', 'hoteles')}, todos visitados en los últimos ${UMBRAL_VISITA} días`
      : '';
  return `<button class="sel-btn" data-elegir aria-haspopup="dialog"${oido ? ` aria-label="Todos los hoteles. ${esc(oido)}. Cambiar de hotel" title="${esc(oido)}"` : ''}>
      <span class="sel-ico">${icon('grid', 22)}</span>
      <span class="sel-txt">
        <span class="sel-nm"><span>Todos los hoteles</span>${icon('chevron', 18)}</span>
        <span class="sel-meta">${meta}</span>
      </span>
    </button>
    ${botonUbicacion()}`;
}

function sinHoteles() {
  return `<button class="sel-btn" data-hotel-nuevo>
      <span class="sel-ico">${icon('plus', 22)}</span>
      <span class="sel-txt">
        <span class="sel-nm"><span>Añade tu primer hotel</span></span>
        <span class="sel-meta">Con su número de código de hotel</span>
      </span>
    </button>`;
}

/** Tarjeta de bienvenida encima de la pestaña mientras no haya ningún hotel. */
export function renderVacia(el) {
  el.innerHTML = hoteles().length
    ? ''
    : `<section class="empty zona-vacia">
        ${icon('hotel', 32)}
        <p>Todavía no hay hoteles. Da de alta los que sigues, cada uno con su número de código de hotel: ese número lo identifica en todos tus dispositivos y en el Excel.</p>
        <div class="row-btns">
          <button class="btn primary" data-hotel-nuevo>${icon('plus', 18)}Añadir el primero</button>
          <button class="btn ghost" data-carga-excel>${icon('upload', 18)}Cargarlos desde Excel</button>
          <button class="btn ghost" data-importar-datos>${icon('download', 18)}Traer los datos de otro dispositivo</button>
        </div>
      </section>`;
}

// ── Lista para elegir hotel ─────────────────────────────────────────────────

/** A cuánto está el hotel: «Estás aquí», «a 850 m», «a 3,4 km» o, si el hotel no tiene ubicación, «Sin ubicación». */
function distancia(h, conPos, estoy) {
  if (!conPos) return '';
  const d = distanciaA(h);
  if (d == null) return '<span class="eh-dist nada">Sin ubicación</span>';
  return estoy.has(h.id)
    ? `<span class="eh-dist aqui">${icon('pin', 13)}Estás aquí</span>`
    : `<span class="eh-dist">${icon('pin', 13)}a ${esc(fmtDistancia(d))}</span>`;
}

/** Sin saber dónde estás (y con algún hotel con ubicación): ofrece mirarlo para ver las distancias. */
function avisoDistancias(conPos) {
  if (conPos || !hayUbicaciones()) return '';
  const { buscando, permiso } = estadoUbicacion();
  if (buscando) return `<p class="eh-aviso">${icon('locate', 16)}Buscando dónde estás…</p>`;
  if (permiso === 'unsupported') return '';
  return `<button class="eh-aviso" data-eh-dist>${icon('locate', 16)}Ver a cuánto está cada hotel</button>`;
}

function pintarLista(el) {
  const actual = hotelActual()?.id || '';
  const estoy = aqui();
  const conPos = cercania().length > 0;
  const hs = hotelesPorVisita();
  const nTarde = contarTarde(hs);
  const fila = ({ hotel: h, dias }) => {
    const centro = esCentro(h);
    return `<div class="eh-fila${h.id === actual ? ' on' : ''}${centro ? ' centro' : ''}">
      <button class="eh-row" data-ctx="${esc(h.id)}" aria-pressed="${h.id === actual}">
        ${fotoHotel(h, 'eh-foto')}
        <span class="eh-main">
          <span class="eh-l1"><span class="nm">${esc(h.data.nombre)}</span>${!centro && h.data.foco ? '<span class="chip foco">Foco</span>' : ''}</span>
          ${centro ? `<span class="eh-tipo">${NOMBRE_CENTRO}</span>` : distancia(h, conPos, estoy)}
        </span>
        ${centro ? '' : `<span class="visita${tarde(dias) ? ' late' : ''}">${esc(textoVisita(dias))}</span>`}
      </button>
      <button class="icon-btn eh-ficha" data-ficha="${esc(h.id)}" aria-label="Ficha de ${esc(h.data.nombre)}" title="Ficha">${icon('edit', 18)}</button>
    </div>`;
  };
  el.innerHTML = `${avisoDistancias(conPos)}
      <div class="eh-fila${actual ? '' : ' on'}">
        <button class="eh-row todos" data-ctx="" aria-pressed="${!actual}">
          <span class="eh-ico">${icon('grid', 20)}</span>
          <span class="eh-main"><span class="eh-l1"><span class="nm">Todos los hoteles</span></span></span>
          ${nTarde ? `<span class="visita late">${nTarde} con más de ${UMBRAL_VISITA} días</span>` : ''}
        </button>
      </div>
      ${hs.map(fila).join('')}
      <button class="btn ghost sm" data-hotel-nuevo>${icon('plus', 16)}Añadir hotel</button>`;
}

export function openElegirHotel() {
  const d = dialog(
    'dlg-elegir',
    `<div class="dlg-head">
      <h2>Elegir hotel</h2>
      ${botonUbicacion('data-eh-loc', 'icon-btn zona-loc')}
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body eh-lista"></div>`,
  );
  d.classList.add('elegir');
  const lista = d.querySelector('.eh-lista');
  pintarLista(lista);
  const parar = vivo(lista, pintarLista, subscribe);
  d.addEventListener('close', parar);
  colocar(d);
  // Distancias al día: con permiso ya dado, mira dónde estás sin preguntar (aprovecha la del último minuto).
  if (estadoUbicacion().permiso === 'granted') localizar();
  d.addEventListener('click', (e) => {
    const t = e.target;
    const c = t.closest('[data-ctx]');
    const f = t.closest('[data-ficha]');
    if (c) {
      d.close();
      elegirHotel(c.dataset.ctx || null);
    } else if (f) {
      d.close();
      openFichaHotel(f.dataset.ficha);
    } else if (t.closest('[data-hotel-nuevo]')) {
      d.close();
      openNuevoHotel();
    } else if (t.closest('[data-eh-loc]')) {
      d.close();
      localizar({ pedir: true, forzar: true });
    } else if (t.closest('[data-eh-dist]')) {
      localizar({ pedir: true }); // la lista sigue abierta y se repinta con las distancias
    }
  });
}

/** En el ordenador, la lista se despliega justo debajo del botón (en el móvil sube desde abajo). */
function colocar(d) {
  const b = document.querySelector('#zona .sel-btn')?.getBoundingClientRect();
  if (!b || !matchMedia('(min-width: 900px)').matches) return;
  d.style.setProperty('--el-top', `${Math.round(b.bottom + 6)}px`);
  d.style.setProperty('--el-left', `${Math.round(b.left)}px`);
  d.style.setProperty('--el-ancho', `${Math.round(Math.max(b.width, 440))}px`);
}

// ── Clics (selector y tarjeta de bienvenida) ────────────────────────────────

export function clicZona(e) {
  const t = e.target;
  if (t.closest('[data-elegir]')) return openElegirHotel();
  if (t.closest('[data-zona-loc]')) return localizar({ pedir: true, forzar: true });
  if (t.closest('[data-visita]')) return registrarVisita(hotelActual()?.id);
  if (t.closest('[data-hotel-nuevo]')) return openNuevoHotel();
  if (t.closest('[data-carga-excel]')) return openAjustes({ seccion: 'carga' });
  if (t.closest('[data-importar-datos]')) return importarDesdeArchivo();
}
