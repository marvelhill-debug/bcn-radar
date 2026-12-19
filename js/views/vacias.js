// Pestañas que se construyen en fases posteriores.
import { INDICADORES } from '../core/schema.js';
import { esc, icon } from '../ui.js';

const TEXTOS = {
  personas: {
    icon: 'people',
    fase: 'Fase 1',
    titulo: 'Personas',
    texto: 'Directorio de personas con su puesto, departamento y hotel. Si alguien cambia de hotel se guarda el histórico, y desde su ficha verás todas sus interacciones sin duplicar nada.',
  },
  interacciones: {
    icon: 'chat',
    fase: 'Fase 1',
    titulo: 'Interacciones',
    texto: 'Lo importante y lo pendiente de cada reunión, visita o llamada: notas sin estado y tareas con responsable, fecha prevista y estado. Cada registro guarda quién lo creó y cuándo.',
  },
  agenda: {
    icon: 'calendar',
    fase: 'Fase 3',
    titulo: 'Agenda',
    texto: 'Reuniones, citas y eventos con fecha, hora, lugar, hotel y personas. La Agenda no muestra tareas: lo pendiente vive solo en Interacciones.',
  },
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
