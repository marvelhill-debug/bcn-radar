// Identidad visual del hotel: su foto (banner, tarjeta o miniatura) y el logo de su marca.
// Las fotos y los logos los sube cada uno desde la app: nunca están en el código (el repositorio es público).

import { marcaDe } from '../core/consultas.js';
import { esImagen } from '../core/imagenes.js';
import { esc } from '../ui.js';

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
