// Aviso de datos delicados (RGPD, art. 9) mientras escribes en un cuadro de texto largo (una nota, «Para
// recordar», el contexto de un hotel): si parece que hay algo de salud, afiliación sindical, religión, orientación sexual, origen étnico,
// ideas políticas o condenas, sale un aviso debajo. No bloquea nada. Se quita en Ajustes → Privacidad.

import { palabrasDelicadas, avisoDelicadoActivo } from '../core/privacidad.js';
import { icon } from '../ui.js';

const lista = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0]);

function revisar(campo) {
  const cats = avisoDelicadoActivo() ? palabrasDelicadas(campo.value) : [];
  let aviso = campo.nextElementSibling?.classList.contains('delicado') ? campo.nextElementSibling : null;
  if (!cats.length) return aviso?.remove();
  if (!aviso) {
    aviso = document.createElement('p');
    aviso.className = 'delicado';
    aviso.setAttribute('role', 'status');
    campo.insertAdjacentElement('afterend', aviso);
  }
  const txt = `Parece un dato delicado (${lista(cats)}). Si no hace falta para tu trabajo, mejor no lo escribas: el RGPD lo protege especialmente.`;
  if (aviso.dataset.txt !== txt) {
    aviso.dataset.txt = txt;
    aviso.innerHTML = `${icon('info', 16)}<span>${txt}</span>`;
  }
}

/** Una vez, al arrancar: mira lo que escribes en cualquier cuadro de texto largo (y en los marcados con data-delicado). */
export function iniciarAvisoDelicado() {
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t instanceof HTMLElement && t.matches('textarea, input[data-delicado]')) revisar(t);
  });
}
