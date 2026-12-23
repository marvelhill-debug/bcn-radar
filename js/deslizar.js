// Cambiar de pestaña deslizando el dedo a un lado o al otro sobre la vista (solo con el dedo: el ratón no).
// Hacia la izquierda, la pestaña siguiente; hacia la derecha, la anterior; en la primera y la última, nada.
// No se cuenta como gesto: si empieza en el borde de la pantalla (el «atrás» del sistema), en un campo de texto,
// en algo que se desplaza de lado o en lo marcado con data-no-deslizar (el gráfico), ni con un diálogo abierto.
// Si el dedo va más de arriba abajo que de lado, es desplazar la página y se deja en paz.

import { menosMovimiento } from './theme.js';

const BORDE = 24; // px desde el borde de la pantalla reservados al gesto del sistema
const MINIMO = 64; // px de recorrido lateral para cambiar de pestaña
const RAPIDO = 0.45; // px/ms: un golpe rápido cuenta aunque sea más corto
const CAMPOS = 'input, textarea, select, [contenteditable], [data-no-deslizar]';

// Sin animaciones (por el ajuste de la app o del sistema), el gesto cambia de pestaña igual, pero sin moverse.
const reducido = menosMovimiento;

function seDesplazaDeLado(el, hasta) {
  for (let n = el; n && n !== hasta; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
  }
  return false;
}

/**
 * @param {HTMLElement} zona  donde se escucha el gesto
 * @param {HTMLElement} vista lo que se mueve un poco con el dedo
 * @param {(paso: 1 | -1) => boolean} ir cambia a la pestaña siguiente (1) o anterior (-1); false si no hay
 */
export function deslizarPestanas(zona, vista, ir) {
  let g = null;
  const soltar = (animar) => {
    vista.style.transition = animar && !reducido() ? 'transform .18s ease-out' : '';
    vista.style.transform = '';
  };
  zona.addEventListener(
    'touchstart',
    (e) => {
      g = null;
      if (e.touches.length !== 1 || document.querySelector('dialog[open]')) return;
      const t = e.touches[0];
      if (t.clientX < BORDE || t.clientX > innerWidth - BORDE) return;
      if (e.target.closest?.(CAMPOS) || seDesplazaDeLado(e.target, zona)) return;
      g = { x: t.clientX, y: t.clientY, t: e.timeStamp, eje: null, dx: 0 };
    },
    { passive: true },
  );
  zona.addEventListener(
    'touchmove',
    (e) => {
      if (!g || e.touches.length !== 1) return (g = null);
      const t = e.touches[0];
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (!g.eje && Math.hypot(dx, dy) > 10) g.eje = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y';
      if (g.eje !== 'x') return;
      g.dx = dx;
      if (!reducido()) {
        vista.style.transition = '';
        vista.style.transform = `translateX(${Math.round(dx * 0.25)}px)`;
      }
    },
    { passive: true },
  );
  const fin = (e) => {
    const x = g;
    g = null;
    if (!x || x.eje !== 'x') return;
    const rapido = Math.abs(x.dx) / Math.max(1, e.timeStamp - x.t) > RAPIDO && Math.abs(x.dx) > 30;
    const paso = x.dx < 0 ? 1 : -1;
    if ((Math.abs(x.dx) >= MINIMO || rapido) && ir(paso)) {
      soltar(false);
      if (!reducido()) {
        vista.classList.remove('entra-1', 'entra--1');
        void vista.offsetWidth; // reinicia la animación si se desliza dos veces seguidas
        vista.classList.add(`entra-${paso}`);
      }
    } else soltar(true);
  };
  zona.addEventListener('touchend', fin);
  zona.addEventListener('touchcancel', () => {
    g = null;
    soltar(true);
  });
  vista.addEventListener('animationend', () => vista.classList.remove('entra-1', 'entra--1'));
}
