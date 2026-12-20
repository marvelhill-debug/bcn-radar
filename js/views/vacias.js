// Pestaña que se construye en una fase posterior (Indicadores, fase 3).
import { INDICADORES } from '../core/schema.js';
import { esc, icon } from '../ui.js';

const TEXTOS = {
  indicadores: {
    icon: 'chart',
    fase: 'Fase 3',
    titulo: 'Indicadores',
    texto: 'Un dato mensual por hotel e indicador, cargado desde Excel. Cada mes puede ser provisional (acumulado a la fecha de la carga) o de cierre, y al recargarlo se conserva el valor anterior.',
  },
};

export function renderVacia(el, tab) {
  const t = TEXTOS[tab];
  el.innerHTML = `
    <div class="view-head"><h1>${esc(t.titulo)}</h1></div>
    <section class="empty">
      ${icon(t.icon, 32)}
      <span class="phase">Llega en la ${esc(t.fase.toLowerCase())}</span>
      <p>${esc(t.texto)}</p>
      ${
        tab === 'indicadores'
          ? `<div class="catalog" aria-label="Indicadores previstos">${INDICADORES.map(
              (i) => `<span class="chip">${esc(i.nombre)} <span class="unit">${esc(i.unidad)}</span></span>`,
            ).join('')}</div>`
          : ''
      }
    </section>`;
}
