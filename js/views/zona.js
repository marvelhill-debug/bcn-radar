// Zona de hotel: lo primero debajo de la cabecera, encima de las pestañas. Elige y enseña el hotel en
// el que estás, que filtra Personas, Interacciones e Indicadores.
//  · Con «Todos»: una tira de tarjetas (foto, nombre y días sin visita; primero los foco y después los
//    que llevan más días sin visita). Tocar una elige ese hotel.
//  · Con un hotel: su banner (foto, logo, nombre, última visita, quién lo dirige) con Cómo llegar,
//    Ficha y Todos. Tocar el nombre abre la lista de hoteles para saltar a otro.
//  · Al bajar, la zona sale de la pantalla y queda una barra fina fija con el hotel y las pestañas.

import { UMBRAL_VISITA } from '../core/schema.js';
import { hotelesPorVisita, ultimaVisita, direccionDe, hoteles } from '../core/consultas.js';
import { RADIO_AQUI } from '../core/ubicacion.js';
import { esImagen } from '../core/imagenes.js';
import { hotelActual, elegirHotel, localizar, cercania, hayUbicaciones, estadoUbicacion } from '../contexto.js';
import { esc, icon, dialog, plural } from '../ui.js';
import { hace } from './comun.js';
import { fotoHotel, logoMarca } from './identidad.js';
import { openNuevoHotel, openFichaHotel, distTexto } from './hoteles.js';
import { openPersona } from './personas.js';
import { openAjustes } from './ajustes.js';
import { importarDesdeArchivo } from './sincronizar.js';

const tarde = (dias) => dias == null || dias > UMBRAL_VISITA;
const textoVisita = (dias) => (dias == null ? 'Sin visitas' : hace(dias));
const aqui = () => new Set(cercania().filter((x) => x.d <= RADIO_AQUI).map((x) => x.h.id));

/** Botón de ubicación: vuelve al modo automático (elige el hotel en el que estás). */
function botonUbicacion() {
  if (!hayUbicaciones()) return '';
  const { buscando, permiso } = estadoUbicacion();
  return `<button class="icon-btn zona-loc${buscando ? ' busy' : ''}" data-zona-loc aria-label="${
    permiso === 'granted' ? 'Buscar el hotel en el que estoy' : 'Usar mi ubicación para elegir el hotel'
  }" title="Elegir el hotel en el que estoy">${icon('locate', 20)}</button>`;
}

export function renderZona(el) {
  const h = hotelActual();
  const hs = hoteles();
  const antes = el.querySelector('.tira')?.scrollLeft || 0; // la tira no vuelve al principio al repintar
  el.dataset.modo = h ? 'hotel' : hs.length ? 'todos' : 'vacia';
  el.innerHTML = h ? banner(h) : hs.length ? tira() : vacia();
  const t = el.querySelector('.tira');
  if (t) t.scrollLeft = antes;
}

// ── Con «Todos» ─────────────────────────────────────────────────────────────

function tira() {
  const hs = hotelesPorVisita();
  const foco = hs.filter((x) => x.hotel.data.foco).length;
  const nTarde = hs.filter((x) => tarde(x.dias)).length;
  const estoy = aqui();
  return `<div class="zona-head">
      <h2>Todos los hoteles</h2>
      <span class="sub">${plural(hs.length, 'hotel', 'hoteles')}${foco ? ` · ${foco} foco` : ''}${
        nTarde ? `<span class="zh-tarde"><span class="sep"> · </span><span class="visita late">${plural(nTarde, 'lleva', 'llevan')} más de ${UMBRAL_VISITA} días sin visita</span></span>` : ''
      }</span>
      <span class="zona-acc">${botonUbicacion()}<button class="btn ghost sm" data-hotel-nuevo>${icon('plus', 16)}Hotel</button></span>
    </div>
    <div class="tira" role="list">${hs.map((x) => tarjeta(x, estoy)).join('')}</div>`;
}

function tarjeta({ hotel: h, dias }, estoy) {
  const visita = textoVisita(dias);
  return `<button class="hcard" role="listitem" data-ctx="${esc(h.id)}" aria-label="${esc(h.data.nombre)}. Última visita: ${esc(visita)}${estoy.has(h.id) ? '. Estás aquí' : ''}. Elegir">
    ${fotoHotel(h, 'hc-foto')}
    ${h.data.foco ? '<span class="chip foco">Foco</span>' : ''}
    <span class="hc-nm">${esc(h.data.nombre)}</span>
    <span class="visita${tarde(dias) ? ' late' : ''}">${icon(estoy.has(h.id) ? 'pin' : 'calendar', 13)}${esc(estoy.has(h.id) ? `Aquí · ${visita}` : visita)}</span>
  </button>`;
}

function vacia() {
  return `<section class="empty zona-vacia">
    ${icon('hotel', 32)}
    <p>Todavía no hay hoteles. Da de alta los que sigues, cada uno con su número de código de hotel: ese número lo identifica en todos tus dispositivos y en el Excel.</p>
    <div class="row-btns">
      <button class="btn primary" data-hotel-nuevo>${icon('plus', 18)}Añadir el primero</button>
      <button class="btn ghost" data-carga-excel>${icon('upload', 18)}Cargarlos desde Excel</button>
      <button class="btn ghost" data-importar-datos>${icon('download', 18)}Traer los datos de otro dispositivo</button>
    </div>
  </section>`;
}

// ── Con un hotel ────────────────────────────────────────────────────────────

function banner(h) {
  const { dias } = ultimaVisita(h.id);
  const dist = distTexto(h);
  const dir = direccionDe(h.id);
  const u = h.data.ubicacion;
  return `<div class="bh${esImagen(h.data.foto) ? '' : ' sin-foto'}">
    ${fotoHotel(h, 'bh-foto')}
    <div class="bh-info">
      <div class="bh-tit">
        ${logoMarca(h, 'sm')}
        <button class="bh-nombre" data-elegir aria-label="${esc(h.data.nombre)}. Cambiar de hotel" aria-haspopup="dialog"><h2>${esc(h.data.nombre)}</h2>${icon('chevron', 18)}</button>
        ${h.data.foco ? '<span class="chip foco">Foco</span>' : ''}
        <span class="zona-acc">${botonUbicacion()}</span>
      </div>
      <p class="bh-meta">
        <span class="code">${esc(h.data.codigo)}</span>${h.data.marca ? ` · ${esc(h.data.marca)}` : ''}
        · <span class="visita${tarde(dias) ? ' late' : ''}">${icon('calendar', 13)}${dias == null ? 'sin visitas' : `última visita ${esc(hace(dias))}`}</span>
        ${dist ? ` · ${icon('pin', 13)}${esc(dist)}` : u ? '' : ' · sin ubicación'}
      </p>
      ${
        dir.length
          ? `<p class="bh-meta">Dirige ${dir.map((p) => `<button class="link-in" data-per="${esc(p.id)}">${esc(p.data.nombre)}</button>`).join(', ')}</p>`
          : ''
      }
      <div class="row-btns bh-btns">
        ${u ? `<a class="btn ghost sm" href="https://www.google.com/maps/dir/?api=1&destination=${u.lat},${u.lon}" target="_blank" rel="noopener">${icon('route', 16)}Cómo llegar</a>` : ''}
        <button class="btn ghost sm" data-ficha>${icon('edit', 16)}Ficha</button>
        <button class="btn ghost sm" data-ctx-todos>${icon('close', 16)}Todos</button>
      </div>
    </div>
  </div>`;
}

// ── Barra fina (al bajar) ───────────────────────────────────────────────────

export function renderMini(el) {
  const h = hotelActual();
  el.innerHTML = h
    ? `${fotoHotel(h, 'mini-foto')}<button class="mini-nm" data-elegir aria-haspopup="dialog">${esc(h.data.nombre)}${icon('chevron', 16)}</button>
       <button class="icon-btn" data-ctx-todos aria-label="Ver todos los hoteles" title="Todos">${icon('close', 18)}</button>`
    : hoteles().length
      ? `<button class="mini-nm" data-elegir aria-haspopup="dialog">Todos los hoteles${icon('chevron', 16)}</button>`
      : '';
}

// ── Lista para elegir hotel ─────────────────────────────────────────────────

export function openElegirHotel() {
  const actual = hotelActual()?.id || '';
  const estoy = aqui();
  const fila = ({ hotel: h, dias }) => `<button class="eh-row${h.id === actual ? ' on' : ''}" data-ctx="${esc(h.id)}" aria-pressed="${h.id === actual}">
      ${fotoHotel(h, 'eh-foto')}
      <span class="eh-main"><span class="nm">${esc(h.data.nombre)}</span>${h.data.foco ? '<span class="chip foco">Foco</span>' : ''}</span>
      <span class="visita${tarde(dias) ? ' late' : ''}">${estoy.has(h.id) ? `${icon('pin', 13)}Aquí · ` : ''}${esc(textoVisita(dias))}</span>
    </button>`;
  const d = dialog(
    'dlg-elegir',
    `<div class="dlg-head">
      <h2>Elegir hotel</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body eh-lista">
      <button class="eh-row todos${actual ? '' : ' on'}" data-ctx="" aria-pressed="${!actual}"><span class="eh-main"><span class="nm">Todos los hoteles</span></span></button>
      ${hotelesPorVisita().map(fila).join('')}
      <button class="btn ghost sm" data-hotel-nuevo>${icon('plus', 16)}Añadir hotel</button>
    </div>`,
  );
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ctx]');
    if (b) {
      d.close();
      elegirHotel(b.dataset.ctx || null);
    }
    if (e.target.closest('[data-hotel-nuevo]')) {
      d.close();
      openNuevoHotel();
    }
  });
}

// ── Clics (zona y barra fina) ───────────────────────────────────────────────

export function clicZona(e) {
  const t = e.target;
  const c = t.closest('[data-ctx]');
  if (c) return elegirHotel(c.dataset.ctx || null);
  if (t.closest('[data-ctx-todos]')) return elegirHotel(null);
  if (t.closest('[data-elegir]')) return openElegirHotel();
  if (t.closest('[data-ficha]')) return openFichaHotel(hotelActual()?.id);
  if (t.closest('[data-zona-loc]')) return localizar({ pedir: true, forzar: true });
  if (t.closest('[data-hotel-nuevo]')) return openNuevoHotel();
  if (t.closest('[data-carga-excel]')) return openAjustes({ seccion: 'carga' });
  if (t.closest('[data-importar-datos]')) return importarDesdeArchivo();
  const p = t.closest('[data-per]');
  if (p) return openPersona(p.dataset.per);
}
