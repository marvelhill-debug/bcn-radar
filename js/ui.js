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
  report: '<path d="M6.5 3.5h8l4 4v13h-12z"/><path d="M14.5 3.5v4h4M9.5 17v-3M12.5 17v-6M15.5 17v-2"/>',
  print: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 19V7.5A1.5 1.5 0 0 1 5.5 6H10"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  chart: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>',
  sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  gear: '<circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="2.4"/><path stroke-width="3.2" stroke-linecap="butt" d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.35 5.35l1.85 1.85M16.8 16.8l1.85 1.85M5.35 18.65l1.85-1.85M16.8 7.2l1.85-1.85"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.4M4 4v4h4M4 13a8 8 0 0 0 14.6 4.4M20 20v-4h-4"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  locate: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7.5l8.5 6 8.5-6"/>',
  phone: '<path d="M5 4h3.5l2 5-2.5 1.5a11 11 0 0 0 5.5 5.5L15 13.5l5 2V19a1.5 1.5 0 0 1-1.5 1.5A16 16 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4z"/>',
  swap: '<path d="M7 4L3.5 7.5 7 11M3.5 7.5H17M17 13l3.5 3.5L17 20M20.5 16.5H7"/>',
  note: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  task: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 14v5h14v-5"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 14v5h14v-5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z"/><path d="M8.8 12.2l2.2 2.2 4.4-4.6"/>',
  huella: '<path d="M5 8.2a8.3 8.3 0 0 1 14 0M4 13.5a8 8 0 0 1 16 0c0 1.6-.1 3-.5 4.5M7.3 18.5c.5-1.6.7-3.2.7-5a4 4 0 0 1 8 0c0 2.6-.4 4.9-1.3 7M12 13.5c0 2.8-.4 5.2-1.5 7.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  person: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c.9-4.1 3.8-6.3 7.5-6.3s6.6 2.2 7.5 6.3"/>',
  cake: '<path d="M4 20.5h16M5.5 20.5v-7h13v7M5.5 16.2c1.3 1.1 2.4 1.1 3.3 0s2-1.1 3.2 0 2.4 1.1 3.2 0 2-1.1 3.3 0M12 13.5V10.2M12 7.6c-1-.8-1-2.1 0-3.4 1 1.3 1 2.6 0 3.4z"/>',
  gift: '<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5v8h14v-8M12 8.5v12M12 8.5C10.6 5 7 4.4 7 6.6s3.4 1.9 5 1.9zm0 0c1.4-3.5 5-4.1 5-1.9s-3.4 1.9-5 1.9z"/>',
  medal: '<path d="M7.5 3h9l-3.6 7.2M7.5 3l3.6 7.2"/><circle cx="12" cy="15.2" r="5.3"/><path d="M12 13v4.4"/>',
  sprout: '<path d="M12 20.5V12M12 12c0-3.9 2.9-6.5 7-6.5 0 3.9-2.9 6.5-7 6.5zM12 14.5c0-2.8-2.3-5-5.5-5 0 2.8 2.3 5 5.5 5z"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>',
  star: '<path fill="currentColor" stroke="none" d="M12 2.8l2.75 5.6 6.15.9-4.45 4.33 1.05 6.12L12 16.85l-5.5 2.9 1.05-6.12L3.1 9.3l6.15-.9z"/>',
  centro: '<circle cx="12" cy="12" r="2.8"/><circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/><path d="M6.6 6.6l3.3 3.3M17.4 6.6l-3.3 3.3M6.6 17.4l3.3-3.3M17.4 17.4l-3.3-3.3"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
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

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Fecha local como 'AAAA-MM-DD' (nunca toISOString, que va en UTC). */
export const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hoyISO = () => toISODate(new Date());
export const ahoraHM = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** 'AAAA-MM-DD' → Date a medianoche local. */
export function parseISODate(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, m - 1, d);
}
/** «18 dic» · «18 dic 2025» si no es de este año. */
export function fmtFecha(s) {
  if (!s) return '';
  const d = parseISODate(s);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MESES[d.getMonth()]}${y}`;
}
/** «Jueves, 18 dic 2026» */
export function fmtFechaLarga(s) {
  const d = parseISODate(s);
  const dia = DIAS[d.getDay()];
  return `${dia[0].toUpperCase()}${dia.slice(1)}, ${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}`;
}
/** Días desde hoy: negativo = pasado. */
export const diasDesdeHoy = (s) => Math.round((parseISODate(s) - parseISODate(hoyISO())) / 86400000);
/** Hora local 'HH:MM' de una marca de tiempo ISO. */
export function fmtHora(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtDistancia(m) {
  if (m == null) return '';
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toLocaleString('es-ES', { maximumFractionDigits: m < 10000 ? 1 : 0 })} km`;
}

/** «Marta Soler» → «MS» */
export function iniciales(nombre) {
  const p = String(nombre || '?').trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}

export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export function fmtBytes(n) {
  if (n == null) return '—';
  if (n < 1024 * 1024) return `${(n / 1024).toLocaleString('es-ES', { maximumFractionDigits: 0 })} KB`;
  return `${(n / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`;
}

// ── Avisos breves ───────────────────────────────────────────────────────────

/** Aviso breve. Con `accion` ({ texto, fn }) lleva un botón, por ejemplo «Deshacer». */
export function toast(msg, { kind = 'info', ms = 2600, accion = null } = {}) {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.className = 'toasts';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    // En la capa superior (popover) para verse también por encima de un diálogo abierto.
    if ('popover' in HTMLElement.prototype) box.popover = 'manual';
    document.body.append(box);
  }
  // Como mucho dos avisos a la vez: el más antiguo deja sitio al nuevo.
  while (box.children.length >= 2) box.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  if (accion) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-btn';
    b.textContent = accion.texto;
    b.addEventListener('click', () => {
      el.remove();
      accion.fn();
    });
    el.classList.add('con-accion');
    el.append(b);
  }
  box.append(el);
  if (box.popover) {
    if (box.matches(':popover-open')) box.hidePopover();
    box.showPopover(); // vuelve a ponerse encima de todo
  }
  setTimeout(() => {
    el.remove();
    if (box.popover && !box.children.length && box.matches(':popover-open')) box.hidePopover();
  }, ms);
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
  // Con la app bloqueada (PIN), el bloqueo sigue encima de todo lo que se abra.
  const bloqueo = document.getElementById('dlg-bloqueo');
  if (bloqueo?.open) {
    bloqueo.close();
    bloqueo.showModal();
  }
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

/** Pregunta de confirmación propia (sin window.confirm). Resuelve true si se acepta. */
/**
 * Imprimir (o guardar como PDF desde el diálogo de imprimir) una página: va a una capa propia y el resto de la
 * app se esconde al imprimir. `titulo` es el nombre que propone el PDF.
 */
export function imprimirPagina(html, titulo) {
  let raiz = document.getElementById('print-root');
  if (!raiz) {
    raiz = document.createElement('div');
    raiz.id = 'print-root';
    document.body.append(raiz);
  }
  raiz.innerHTML = html;
  const antes = document.title;
  document.title = titulo;
  document.documentElement.classList.add('imprimiendo');
  const fin = () => {
    document.documentElement.classList.remove('imprimiendo');
    document.title = antes;
    raiz.innerHTML = '';
    removeEventListener('afterprint', fin);
  };
  addEventListener('afterprint', fin);
  try {
    window.print();
  } catch {
    fin();
  }
}

/** Copia un texto al portapapeles (con un plan B para navegadores sin permiso). → true si se ha copiado */
export async function copiarTexto(texto, dentro = document.body) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: texto });
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0';
    dentro.append(ta);
    ta.select();
    const ok = !!document.execCommand?.('copy');
    ta.remove();
    return ok;
  }
}

export function confirmar({ titulo, texto, si = 'Sí', no = 'Cancelar', peligro = false }) {
  return new Promise((resolve) => {
    const d = dialog(
      'dlg-confirmar',
      `<div class="dlg-body confirm">
        <h2>${esc(titulo)}</h2>
        ${texto ? `<p>${esc(texto)}</p>` : ''}
        <div class="row-btns">
          <button class="btn ${peligro ? 'danger' : 'primary'}" data-si>${esc(si)}</button>
          <button class="btn ghost" data-close>${esc(no)}</button>
        </div>
      </div>`,
    );
    let ok = false;
    d.querySelector('[data-si]').addEventListener('click', () => {
      ok = true;
      d.close();
    });
    d.addEventListener('close', () => resolve(ok));
  });
}

/** ¿Hay un campo de texto con el foco dentro de este elemento? (para no repintar encima del usuario) */
export function escribiendoEn(el) {
  const a = document.activeElement;
  return !!(a && el?.contains(a) && (a.matches('textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=button])') || a.isContentEditable));
}

/**
 * Mantiene un contenedor al día con los datos: lo repinta cuando cambian, salvo mientras el usuario
 * escribe dentro (entonces espera a que salga del campo). Devuelve una función para dejar de escuchar.
 */
export function vivo(el, pintar, subscribe) {
  let pendiente = false;
  const repintar = () => {
    if (!el.isConnected) return;
    if (escribiendoEn(el)) {
      pendiente = true;
      return;
    }
    pendiente = false;
    const scrolls = [...el.querySelectorAll('[data-scroll]')].map((s) => [s.dataset.scroll, s.scrollTop]);
    pintar(el);
    scrolls.forEach(([k, top]) => {
      const s = el.querySelector(`[data-scroll="${k}"]`);
      if (s) s.scrollTop = top;
    });
  };
  const onOut = () => setTimeout(() => pendiente && repintar(), 0);
  el.addEventListener('focusout', onOut);
  const unsub = subscribe((d) => {
    if (d.id || d.remote || d.ui || d.meta === 'contexto') repintar();
  });
  return () => {
    unsub();
    el.removeEventListener('focusout', onOut);
  };
}
