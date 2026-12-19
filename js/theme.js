// Tema claro (paleta A) / oscuro (paleta B). «Automático» sigue el ajuste del sistema.
// La preferencia es solo visual, así que vive en localStorage (se lee antes del primer pintado).

const KEY = 'bcn-theme';
const mq = matchMedia('(prefers-color-scheme: dark)');
const BAR = { light: '#B4532F', dark: '#23251F' };

export function getThemePref() {
  try {
    return localStorage.getItem(KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

export function resolvedTheme() {
  const p = getThemePref();
  return p === 'auto' ? (mq.matches ? 'dark' : 'light') : p;
}

export function applyTheme() {
  const p = getThemePref();
  const root = document.documentElement;
  if (p === 'auto') delete root.dataset.theme;
  else root.dataset.theme = p;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[resolvedTheme()]);
}

export function setThemePref(p) {
  try {
    if (p === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, p);
  } catch {
    /* sin localStorage: se aplica solo en esta sesión */
  }
  applyTheme();
}

export function initTheme() {
  applyTheme();
  mq.addEventListener('change', applyTheme);
}
