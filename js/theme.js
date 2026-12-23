// Apariencia: tema claro (paleta A) / oscuro (paleta B), con «Automático» siguiendo al sistema; tamaño de letra,
// densidad de las listas, fotos de los hoteles, color de acento y animaciones.
// Son preferencias de este dispositivo (no viajan al sincronizar: en el móvil puedes querer la letra más grande
// que en el PC), así que viven en localStorage. index.html las aplica antes del primer pintado, sin parpadeo.
// Se aplican como atributos de <html> (data-theme, data-letra…), solo cuando no son las de serie.

const KEY = 'bcn-theme';
const KEY_AP = 'bcn-apariencia';
const mq = matchMedia('(prefers-color-scheme: dark)');
const mqMov = matchMedia('(prefers-reduced-motion: reduce)');
/** Color de la barra del navegador (meta theme-color): el de la barra de arriba de la app. */
const BAR = { teja: '#B4532F', oliva: '#5F6B34', azul: '#2F6690', granate: '#8E2C3E', dark: '#23251F' };

/** Cada ajuste: su valor de serie (el primero) y sus opciones, en el orden en que salen en Ajustes. */
export const APARIENCIA = {
  letra: [
    ['normal', 'Normal'],
    ['grande', 'Grande'],
    ['muy-grande', 'Muy grande'],
  ],
  densidad: [
    ['compacta', 'Compacta'],
    ['comoda', 'Cómoda'],
  ],
  fotos: [
    ['si', 'Con foto'],
    ['no', 'Solo el nombre'],
  ],
  color: [
    ['teja', 'Teja'],
    ['oliva', 'Oliva'],
    ['azul', 'Azul'],
    ['granate', 'Granate'],
  ],
  animaciones: [
    ['si', 'Sí'],
    ['no', 'No'],
  ],
};
const deSerie = (k) => APARIENCIA[k][0][0];

function leer(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function escribir(key, v) {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* sin localStorage: se aplica solo en esta sesión */
  }
}

export function getThemePref() {
  return leer(KEY) || 'auto';
}

export function resolvedTheme() {
  const p = getThemePref();
  return p === 'auto' ? (mq.matches ? 'dark' : 'light') : p;
}

/** Los ajustes de apariencia (menos el tema), con los de serie donde no hay nada guardado o no vale. */
export function getApariencia() {
  let guardado = {};
  try {
    guardado = JSON.parse(leer(KEY_AP) || '{}') || {};
  } catch {
    guardado = {};
  }
  return Object.fromEntries(
    Object.keys(APARIENCIA).map((k) => [k, APARIENCIA[k].some(([v]) => v === guardado[k]) ? guardado[k] : deSerie(k)]),
  );
}

/** ¿Hay que ahorrarse el movimiento? Por el ajuste de la app o por el del sistema. */
export const menosMovimiento = () => getApariencia().animaciones === 'no' || mqMov.matches;

export function applyTheme() {
  const p = getThemePref();
  const root = document.documentElement;
  if (p === 'auto') delete root.dataset.theme;
  else root.dataset.theme = p;
  const ap = getApariencia();
  for (const [k, v] of Object.entries(ap)) {
    if (v === deSerie(k)) delete root.dataset[k];
    else root.dataset[k] = v;
  }
  const bar = resolvedTheme() === 'dark' ? BAR.dark : BAR[ap.color];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar);
}

export function setThemePref(p) {
  escribir(KEY, p === 'auto' ? null : p);
  applyTheme();
}

/** Cambia un ajuste de apariencia (`letra`, `densidad`, `fotos`, `color` o `animaciones`). */
export function setApariencia(k, v) {
  if (!APARIENCIA[k]?.some(([x]) => x === v)) return;
  const ap = getApariencia();
  ap[k] = v;
  const distintos = Object.fromEntries(Object.entries(ap).filter(([key, val]) => val !== deSerie(key)));
  escribir(KEY_AP, Object.keys(distintos).length ? JSON.stringify(distintos) : null);
  applyTheme();
}

/** Todo como viene de serie, tema incluido. */
export function resetApariencia() {
  escribir(KEY_AP, null);
  escribir(KEY, null);
  applyTheme();
}

export function initTheme() {
  applyTheme();
  mq.addEventListener('change', applyTheme);
}
