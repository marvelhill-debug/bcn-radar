// Borrar desde la papelera de cada ficha: siempre con confirmación (que dice qué arrastra) y con
// «Deshacer» durante 10 segundos. Lo que entra en cada borrado lo decide core/borrado.js.

import { get, cambiarVarios, deshacer } from '../core/store.js';
import { flushAll } from '../core/autosave.js';
import { planHotel, planPersona, planInteraccion } from '../core/borrado.js';
import { esc, icon, dialog, toast, confirmar, plural } from '../ui.js';

/** Papelera para la cabecera de una ficha (junto a la X de cerrar). */
export const botonBorrar = (etiqueta, attr = 'data-borrar') =>
  `<button class="icon-btn papelera" type="button" ${attr} aria-label="${esc(etiqueta)}" title="${esc(etiqueta)}">${icon('trash', 20)}</button>`;

const lista = (partes) => {
  const p = partes.filter(Boolean);
  return p.length > 1 ? `${p.slice(0, -1).join(', ')} y ${p[p.length - 1]}` : p[0] || '';
};

/** «También se borra 1 nota.» / «También se borran 2 notas y 1 tarea.»: `cuentas` son [número, texto]. */
function tambien(cuentas) {
  const c = cuentas.filter(([n]) => n);
  if (!c.length) return '';
  const uno = c.length === 1 && c[0][0] === 1;
  return `También se ${uno ? 'borra' : 'borran'} ${lista(c.map(([, t]) => t))}.`;
}

/** Aplica el plan (recalculado después de guardar lo pendiente) y ofrece deshacerlo. */
async function aplicar(hacerPlan, hecho) {
  await flushAll();
  const r = await cambiarVarios(hacerPlan());
  if (!r) return false;
  toast(hecho, {
    ms: 10000,
    accion: {
      texto: 'Deshacer',
      fn: async () => {
        await deshacer(r);
        toast('Deshecho');
      },
    },
  });
  return true;
}

/** Confirmación con una casilla opcional. Resuelve { ok, marcada }. */
function confirmarCon({ titulo, texto, casilla, si }) {
  return new Promise((resolve) => {
    const d = dialog(
      'dlg-confirmar',
      `<div class="dlg-body confirm">
        <h2>${esc(titulo)}</h2>
        ${texto ? `<p>${esc(texto)}</p>` : ''}
        ${casilla ? `<label class="check"><input type="checkbox" data-casilla><span>${esc(casilla)}</span></label>` : ''}
        <div class="row-btns">
          <button class="btn danger" data-si>${esc(si)}</button>
          <button class="btn ghost" data-close>Cancelar</button>
        </div>
      </div>`,
    );
    let ok = false;
    d.querySelector('[data-si]').addEventListener('click', () => {
      ok = true;
      d.close();
    });
    d.addEventListener('close', () => resolve({ ok, marcada: !!d.querySelector('[data-casilla]')?.checked }));
  });
}

export async function borrarHotel(id) {
  const h = get(id);
  if (!h) return false;
  const { n } = planHotel(id);
  const conNotas = lista([n.notas ? plural(n.notas, 'nota', 'notas') : '', n.tareas ? plural(n.tareas, 'tarea', 'tareas') : '']);
  const texto = [
    tambien([
      [n.interacciones, `${plural(n.interacciones, 'interacción', 'interacciones')}${conNotas ? ` (con ${conNotas})` : ''}`],
      [n.indicadores, plural(n.indicadores, 'dato de indicadores', 'datos de indicadores')],
    ]),
    n.personas ? `${n.personas === 1 ? 'La persona que está en él se queda' : `Las ${n.personas} personas que están en él se quedan`}, sin hotel.` : '',
    ...n.siguen.map((x) => `${x.nombre} sigue en ${lista(x.hoteles)}.`),
  ]
    .filter(Boolean)
    .join(' ');
  const { ok, marcada } = await confirmarCon({
    titulo: `¿Borrar ${h.data.nombre}?`,
    texto,
    casilla: n.personas ? `Borrar también a ${n.personas === 1 ? 'esa persona' : `esas ${n.personas} personas`}` : '',
    si: 'Borrar',
  });
  if (!ok) return false;
  return aplicar(() => planHotel(id, { conPersonas: marcada }), `${h.data.nombre} borrado`);
}

export async function borrarPersona(id) {
  const p = get(id);
  if (!p) return false;
  const { n } = planPersona(id);
  const ok = await confirmar({
    titulo: `¿Borrar a ${p.data.nombre}?`,
    texto: `Se borra con su histórico de puestos.${n.interacciones ? ` Sale de ${n.interacciones === 1 ? 'la interacción en la que estaba, que se queda' : `las ${n.interacciones} interacciones en las que estaba, que se quedan`}.` : ''}`,
    si: 'Borrar',
    peligro: true,
  });
  return ok && aplicar(() => planPersona(id), 'Persona borrada');
}

export async function borrarInteraccion(id) {
  const i = get(id);
  if (!i) return false;
  const { borrar } = planInteraccion(id);
  const notas = borrar.filter((x) => get(x)?.type === 'nota').length;
  const tareas = borrar.filter((x) => get(x)?.type === 'tarea').length;
  const ok = await confirmar({
    titulo: '¿Borrar esta interacción?',
    texto: tambien([
      [notas, plural(notas, 'nota', 'notas')],
      [tareas, plural(tareas, 'tarea', 'tareas')],
    ]),
    si: 'Borrar',
    peligro: true,
  });
  return ok && aplicar(() => planInteraccion(id), 'Interacción borrada');
}

export async function borrarTarea(id) {
  const t = get(id);
  if (!t) return false;
  const ok = await confirmar({ titulo: '¿Borrar esta tarea?', texto: t.data.descripcion, si: 'Borrar', peligro: true });
  return ok && aplicar(() => ({ borrar: [id] }), 'Tarea borrada');
}

export async function borrarNota(id) {
  if (!get(id)) return false;
  const ok = await confirmar({ titulo: '¿Borrar esta nota?', si: 'Borrar', peligro: true });
  return ok && aplicar(() => ({ borrar: [id] }), 'Nota borrada');
}
