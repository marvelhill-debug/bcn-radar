// Utilidades de interfaz: escape de texto, iconos, fechas, diálogos y avisos breves.

import { autosaver } from './core/autosave.js';

/** Todo texto que venga de datos pasa por aquí antes de entrar en el HTML. */
export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const PATHS = {
  radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6.5-6.5"/>',
  hotel: '<path d="M4 21V5l8-3 8 3v16M9 21v-4h6v4M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3.2 2.4 3.6 5.2"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  chart: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>',
  sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.4M4 4v4h4M4 13a8 8 0 0 0 14.6 4.4M20 20v-4h-4"/>',
};

export function icon(name, size = 20, extra = '') {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${PATHS[name] || ''}</svg>`;
}

export function logo(size = 26) {
  return `<svg class="logo" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${PATHS.radar}<circle cx="12" cy="12" r="1.7" fill="var(--mustard)" stroke="none"/></svg>`;
}

// ── Fechas (siempre en hora local) ──────────────────────────────────────────

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const pad = (n) => String(n).padStart(2, '0');

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** «hoy, 09:12» · «ayer, 18:40» · «18 dic, 18:40» · «18 dic 2025, 18:40» */
export function fmtDateTime(iso) {
  if (!iso) return 'nunca';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (dayKey(d) === dayKey(now)) return `hoy, ${hm}`;
  if (dayKey(d) === dayKey(yesterday)) return `ayer, ${hm}`;
  const y = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MESES[d.getMonth()]}${y}, ${hm}`;
}

export function fmtBytes(n) {
  if (n == null) return '—';
  if (n < 1024 * 1024) return `${(n / 1024).toLocaleString('es-ES', { maximumFractionDigits: 0 })} KB`;
  return `${(n / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`;
}

// ── Avisos breves ───────────────────────────────────────────────────────────

export function toast(msg, { kind = 'info', ms = 2600 } = {}) {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.className = 'toasts';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.append(box);
  }
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  box.append(el);
  setTimeout(() => el.remove(), ms);
}

// ── Diálogos ────────────────────────────────────────────────────────────────

/** Abre un diálogo modal. Se cierra con Esc, tocando fuera o con cualquier botón [data-close]. */
export function dialog(id, html) {
  document.getElementById(id)?.remove();
  const d = document.createElement('dialog');
  d.id = id;
  d.className = 'dlg';
  d.innerHTML = html;
  document.body.append(d);
  d.addEventListener('click', (e) => {
    if (e.target === d || e.target.closest('[data-close]')) d.close();
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

const STATE_TEXT = { saving: 'Guardando…', saved: 'Guardado', error: 'No se ha podido guardar', dirty: '' };

/** Guardado automático de un formulario: llama a `save` cuando el usuario deja de escribir. */
export function autosaveStatus(statusEl, save) {
  return autosaver(save, {
    onState: (s) => {
      statusEl.textContent = STATE_TEXT[s] ?? '';
      statusEl.dataset.state = s;
    },
  });
}

/** Un campo de texto con guardado automático. */
export function bindAutosave(input, statusEl, save) {
  const saver = autosaveStatus(statusEl, save);
  input.addEventListener('input', () => saver.schedule(input.value.trim()));
  input.addEventListener('blur', () => saver.flush());
  return saver;
}
