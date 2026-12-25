// La fecha de nacimiento, solo día y mes («guarda solo lo necesario», RGPD art. 5): basta para el cumpleaños y la
// edad no se sabe ni sale en ningún sitio. Se guarda como '--MM-DD'; el año, si lo hubiera, lo quita la app sola
// (ver quitarAniosNacimiento en core/privacidad.js).

import { MESES_LARGOS } from './acceso.js';

const DIAS_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** El campo (con su etiqueta) del cumpleaños: dos desplegables, día y mes. */
export function campoNacimiento(id, valor = '', opcional = '') {
  const [m, d] = valor ? valor.slice(-5).split('-').map(Number) : [0, 0];
  return `<label for="${id}-d">Cumpleaños <span class="opt">(día y mes${opcional ? `; ${opcional.replace(/^\(|\)$/g, '')}` : ''})</span></label>
    <div class="nac-dm" id="${id}" role="group" aria-label="Cumpleaños: día y mes">
      <select id="${id}-d" class="input" aria-label="Día"><option value="">Día</option>${Array.from({ length: 31 }, (_, k) => `<option value="${k + 1}" ${d === k + 1 ? 'selected' : ''}>${k + 1}</option>`).join('')}</select>
      <select id="${id}-m" class="input" aria-label="Mes"><option value="">Mes</option>${MESES_LARGOS.map((n, k) => `<option value="${k + 1}" ${m === k + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select>
    </div>`;
}

/**
 * Lo que hay elegido: { v, estado } con estado 'ok' (v: '--MM-DD' o '' si está vacío), 'medias' (falta el día o
 * el mes) o 'mal' (un día que ese mes no tiene).
 */
export function leerNacimiento(el) {
  if (!el) return { v: '', estado: 'ok' };
  const d = Number(el.querySelector('select[id$="-d"]').value);
  const m = Number(el.querySelector('select[id$="-m"]').value);
  if (!d && !m) return { v: '', estado: 'ok' };
  if (!d || !m) return { v: '', estado: 'medias' };
  if (d > DIAS_MES[m - 1]) return { v: '', estado: 'mal' };
  return { v: `--${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, estado: 'ok' };
}
