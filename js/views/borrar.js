// Borrar desde la papelera de cada ficha: siempre con confirmación (que dice qué arrastra) y con
// «Deshacer» durante 10 segundos. Lo que entra en cada borrado lo decide core/borrado.js.

import { get, cambiarVarios, deshacer } from '../core/store.js';
import { flushAll } from '../core/autosave.js';
import { planHotel, planPersona, planInteraccion } from '../core/borrado.js';
import { quitarDeCopias } from '../core/sync.js';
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

/**
 * Confirmación con casillas opcionales. Resuelve { ok, marcada (la primera), marcadas: [bool] }.
 * `casillas`: [{ txt, si (marcada de serie) }]; `casilla` (texto) es una sola, sin marcar.
 */
function confirmarCon({ titulo, texto, casilla, casillas = [], si }) {
  const cs = casilla ? [{ txt: casilla, si: false }] : casillas.filter((c) => c?.txt);
  return new Promise((resolve) => {
    const d = dialog(
      'dlg-confirmar',
      `<div class="dlg-body confirm">
        <h2>${esc(titulo)}</h2>
        ${texto ? `<p>${esc(texto)}</p>` : ''}
        ${cs.map((c, k) => `<label class="check"><input type="checkbox" data-casilla="${k}" ${c.si ? 'checked' : ''}><span>${esc(c.txt)}</span></label>`).join('')}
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
    d.addEventListener('close', () => {
      const marcadas = cs.map((_, k) => !!d.querySelector(`[data-casilla="${k}"]`)?.checked);
      resolve({ ok, marcada: !!marcadas[0], marcadas });
    });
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

/**
 * Borrar a una persona. De serie, de verdad (lo que pide alguien que ejerce su derecho de supresión): también
 * sus interacciones a solas (con sus notas y tareas) y lo suyo en las copias de seguridad de este dispositivo.
 */
export async function borrarPersona(id) {
  const p = get(id);
  if (!p) return false;
  const { n } = planPersona(id);
  const { ok, marcadas } = await confirmarCon({
    titulo: `¿Borrar a ${p.data.nombre}?`,
    texto: `Se borra con su histórico de puestos.${n.conMas ? ` Sale de ${n.conMas === 1 ? 'la interacción con más gente en la que estaba, que se queda' : `las ${n.conMas} interacciones con más gente en las que estaba, que se quedan`}.` : ''}`,
    casillas: [
      n.solas ? { txt: `Borrar también ${n.solas === 1 ? 'su interacción a solas' : `sus ${n.solas} interacciones a solas`}, con sus notas y tareas`, si: true } : null,
      { txt: 'Quitarla también de las copias de seguridad de este dispositivo', si: true },
    ],
    si: 'Borrar',
  });
  if (!ok) return false;
  const conSolas = n.solas ? marcadas[0] : false;
  const deCopias = marcadas[n.solas ? 1 : 0];
  const plan = () => planPersona(id, { conSolas });
  const ids = plan().borrar;
  const hecho = await aplicar(plan, 'Persona borrada');
  if (hecho && deCopias) await quitarDeCopias(ids);
  return hecho;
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
