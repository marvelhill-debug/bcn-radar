// Identidad visual del hotel: su foto (banner o miniatura), el logo de su marca y la franja del hotel
// elegido que se ve encima de Personas, Interacciones e Indicadores.
// Las fotos y los logos los sube cada uno desde la app: nunca están en el código (el repositorio es público).

import { marcaDe, ultimaVisita } from '../core/consultas.js';
import { esImagen } from '../core/imagenes.js';
import { esc, icon } from '../ui.js';
import { hace } from './comun.js';

export const ENCUADRE = { arriba: 'center 20%', centro: 'center', abajo: 'center 80%' };

/** Foto del hotel; sin foto, un dibujo geométrico con los colores de la app. */
export function fotoHotel(h, cls = '') {
  const f = h.data.foto;
  return esImagen(f)
    ? `<img class="foto ${cls}" src="${esc(f)}" alt="" style="object-position:${ENCUADRE[h.data.encuadre] || 'center'}">`
    : `<span class="foto patron ${cls}" aria-hidden="true"></span>`;
}

/** Logo de la marca del hotel sobre una placa blanca (se ve igual en modo claro y oscuro). */
export function logoMarca(h, cls = '') {
  const m = marcaDe(h);
  return esImagen(m?.data.logo) ? `<span class="placa ${cls}"><img src="${esc(m.data.logo)}" alt="${esc(m.data.nombre)}"></span>` : '';
}

/** Franja del hotel elegido: foto, logo, nombre, última visita y vuelta a «Todos». */
export function franjaHotel(h) {
  const { dias } = ultimaVisita(h.id);
  return `<div class="franja">
    ${fotoHotel(h, 'mini')}
    ${logoMarca(h, 'sm')}
    <span class="franja-txt">
      <strong>${esc(h.data.nombre)}</strong>
      <span class="m"><span class="code">${esc(h.data.codigo)}</span>${h.data.marca ? ` · ${esc(h.data.marca)}` : ''} · ${
        dias == null ? 'sin visitas' : `última visita ${esc(hace(dias))}`
      }</span>
    </span>
    <button class="link-btn franja-x" data-ctx-todos aria-label="Ver todos los hoteles">${icon('close', 16)}<span>Ver todos</span></button>
  </div>`;
}
