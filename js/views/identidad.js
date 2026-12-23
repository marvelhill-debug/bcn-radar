// Identidad visual del hotel: su foto (en el selector, en la lista de hoteles y en su ficha).
// Las fotos y los logos los sube cada uno desde la app: nunca están en el código (el repositorio es público).

import { esImagen } from '../core/imagenes.js';
import { esCentro } from '../core/schema.js';
import { esc, icon } from '../ui.js';

export const ENCUADRE = { arriba: 'center 20%', centro: 'center', abajo: 'center 80%' };

/** Foto del hotel; sin foto, un dibujo geométrico con los colores de la app (o el icono, si es un centro de operaciones). */
export function fotoHotel(h, cls = '') {
  const f = h.data.foto;
  if (esImagen(f)) return `<img class="foto ${cls}" src="${esc(f)}" alt="" style="object-position:${ENCUADRE[h.data.encuadre] || 'center'}">`;
  // Sin foto: el centro de operaciones lleva su icono; los hoteles, el patrón.
  return esCentro(h) ? `<span class="foto centro ${cls}" aria-hidden="true">${icon('centro', 24)}</span>` : `<span class="foto patron ${cls}" aria-hidden="true"></span>`;
}
