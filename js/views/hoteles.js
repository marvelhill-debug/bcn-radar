// Pestaña Hoteles: lista compacta, alta y edición básica.
// Los hoteles no vienen escritos en el código: los das de alta tú (o, desde la fase 3, el Excel).
// La ficha completa (contexto, personas, interacciones, agenda e indicadores) llega en la fase 1.

import { list, get, save } from '../core/store.js';
import { codeId } from '../core/ids.js';
import { CODIGO_HOTEL } from '../core/schema.js';
import { esc, icon, dialog, autosaveStatus } from '../ui.js';

const byFocoThenName = (a, b) =>
  Number(b.data.foco) - Number(a.data.foco) || a.data.nombre.localeCompare(b.data.nombre, 'es');

export function renderHoteles(el) {
  const hoteles = list('hotel').sort(byFocoThenName);
  const n = hoteles.length;
  const foco = hoteles.filter((h) => h.data.foco).length;

  el.innerHTML = `
    <div class="view-head">
      <h1>Hoteles</h1>
      ${n ? `<span class="sub">${n === 1 ? '1 hotel' : `${n} hoteles`}${foco ? ` · ${foco} foco` : ''}</span>` : ''}
      ${n ? `<button class="btn ghost sm head-action" data-hotel-new>${icon('plus', 18)}Añadir hotel</button>` : ''}
    </div>
    ${
      n
        ? `<div class="grid-hotels">
            ${hoteles
              .map(
                (h) => `
              <button class="card hotel-card" data-hotel="${esc(h.id)}" aria-label="${esc(h.data.nombre)}. Editar">
                <span class="row">
                  <span class="name">${esc(h.data.nombre)}</span>
                  ${h.data.foco ? '<span class="chip foco">Foco</span>' : ''}
                </span>
                <span class="meta"><span class="code">${esc(h.data.codigo)}</span>${h.data.marca ? ` · ${esc(h.data.marca)}` : ''}</span>
              </button>`,
              )
              .join('')}
          </div>
          <p class="hint">Toca un hotel para corregir sus datos. La ficha completa llega en la fase 1.</p>`
        : `<section class="empty">
            ${icon('hotel', 32)}
            <p>Todavía no hay hoteles. Da de alta los que sigues, cada uno con su código: el código lo identifica en todos tus dispositivos y en el Excel.</p>
            <button class="btn primary" data-hotel-new>${icon('plus', 18)}Añadir el primero</button>
          </section>`
    }`;

  el.onclick = (e) => {
    if (e.target.closest('[data-hotel-new]')) openNuevoHotel();
    const card = e.target.closest('[data-hotel]');
    if (card) openHotel(card.dataset.hotel);
  };
}

const campos = (h = {}) => `
  <div class="field">
    <label for="ht-nombre">Nombre</label>
    <input id="ht-nombre" class="input" value="${esc(h.nombre)}" autocomplete="off" required>
  </div>
  <div class="field">
    <label for="ht-marca">Marca <span class="opt">(opcional)</span></label>
    <input id="ht-marca" class="input" value="${esc(h.marca)}" autocomplete="off">
  </div>
  <label class="check">
    <input type="checkbox" id="ht-foco" ${h.foco ? 'checked' : ''}>
    <span>Hotel foco <small>sale el primero en las listas</small></span>
  </label>`;

const leer = (d) => ({
  nombre: d.querySelector('#ht-nombre').value.trim(),
  marca: d.querySelector('#ht-marca').value.trim(),
  foco: d.querySelector('#ht-foco').checked,
});

function openNuevoHotel() {
  const d = dialog(
    'dlg-hotel',
    `
    <div class="dlg-head">
      <h2>Nuevo hotel</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <form class="dlg-body" novalidate>
      <div class="field">
        <label for="ht-codigo">Código</label>
        <input id="ht-codigo" class="input code-input" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
        <small class="hint">De 2 a 6 letras o números, por ejemplo HBC1. Es único y no se puede cambiar después.</small>
      </div>
      ${campos()}
      <p class="error" id="ht-err" role="alert"></p>
      <button class="btn primary" type="submit">Añadir hotel</button>
    </form>`,
  );
  const codigo = d.querySelector('#ht-codigo');
  codigo.addEventListener('input', () => {
    codigo.value = codigo.value.toUpperCase().replace(/\s/g, '');
  });
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = d.querySelector('#ht-err');
    const cod = codigo.value.trim().toUpperCase();
    const data = { codigo: cod, ...leer(d) };
    const id = codeId('hot', cod);
    const problema = !CODIGO_HOTEL.test(cod)
      ? 'El código tiene que tener de 2 a 6 letras o números, sin espacios.'
      : get(id)
        ? `Ya tienes un hotel con el código ${cod}.`
        : !data.nombre
          ? 'Falta el nombre del hotel.'
          : '';
    err.textContent = problema;
    if (problema) return;
    await save('hotel', id, data);
    d.close();
  });
  codigo.focus();
}

function openHotel(id) {
  const h = get(id);
  if (!h) return;
  const d = dialog(
    'dlg-hotel',
    `
    <div class="dlg-head">
      <h2>${esc(h.data.nombre)}</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <p class="meta-line">Código <span class="code">${esc(h.data.codigo)}</span></p>
      ${campos(h.data)}
      <p class="error" id="ht-err" role="alert"></p>
      <span class="saved" id="ht-st" aria-live="polite"></span>
    </div>`,
  );
  const err = d.querySelector('#ht-err');
  // Se guarda solo, al dejar de escribir; el código no cambia nunca porque de él sale el ID.
  const saver = autosaveStatus(d.querySelector('#ht-st'), (data) => save('hotel', id, { ...get(id).data, ...data }));
  d.addEventListener('input', () => {
    const data = leer(d);
    err.textContent = data.nombre ? '' : 'El nombre no puede quedar vacío.';
    if (data.nombre) saver.schedule(data);
  });
  d.addEventListener('close', () => saver.flush());
}
