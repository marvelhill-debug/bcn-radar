// Panel «Datos y ajustes»: sincronización, carga desde Excel, autor, dispositivo, marcas, tema, almacenamiento
// y «Empezar de cero».
// No es una pestaña: se abre desde el indicador de estado o desde el botón de ajustes.

import { getMeta, setMeta, subscribe, storageInfo, requestPersistence } from '../core/store.js';
import { esc, icon, fmtBytes, dialog, bindAutosave, vivo, toast } from '../ui.js';
import { empezarDeCero } from '../core/sync.js';
import { getThemePref, setThemePref } from '../theme.js';
import { APP_VERSION, APP_PHASE } from '../core/version.js';
import { pintarSync, pintarCopias, clicSync } from './sincronizar.js';
import { pintarMarcas, engancharMarcas } from './marcas.js';
import { pintarCarga, engancharCarga } from './carga.js';

/** `seccion: 'carga'` abre el panel directamente en «Carga desde Excel». */
export function openAjustes({ seccion = null } = {}) {
  const author = getMeta('author') || '';
  const device = getMeta('device');
  const theme = getThemePref();

  const d = dialog(
    'dlg-ajustes',
    `
    <div class="dlg-head">
      <h2 id="aj-title">Datos y ajustes</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body" aria-labelledby="aj-title">
      <section class="block" id="aj-sync"></section>

      <section class="block" id="aj-carga"></section>

      <section class="block">
        <h3>Tú y este dispositivo</h3>
        <div class="field">
          <label for="aj-autor">Nombre con el que firmas tus registros</label>
          <input id="aj-autor" class="input" autocomplete="given-name" value="${esc(author)}">
          <span class="saved" id="aj-autor-st" aria-live="polite"></span>
        </div>
        <div class="field">
          <label for="aj-disp">Nombre de este dispositivo</label>
          <input id="aj-disp" class="input" value="${esc(device?.name || '')}">
          <span class="saved" id="aj-disp-st" aria-live="polite"></span>
          <small class="hint">Sirve para saber de qué dispositivo viene cada archivo al sincronizar.</small>
        </div>
      </section>

      <section class="block">
        <h3>Marcas</h3>
        <p class="hint">El logo se sube una vez por marca y sale en todos sus hoteles. Se reduce solo, a unos 30 KB, y viaja al sincronizar.</p>
        <div id="aj-marcas"></div>
      </section>

      <section class="block">
        <h3 id="aj-tema">Apariencia</h3>
        <div class="seg" role="radiogroup" aria-labelledby="aj-tema">
          ${[
            ['auto', 'Automático'],
            ['light', 'Claro'],
            ['dark', 'Oscuro'],
          ]
            .map(
              ([v, l]) =>
                `<label><input type="radio" name="tema" value="${v}" ${theme === v ? 'checked' : ''}><span>${l}</span></label>`,
            )
            .join('')}
        </div>
      </section>

      <section class="block">
        <h3>Copias de seguridad</h3>
        <p class="hint">Se hace una automáticamente antes de cada importación que cambie datos. Se guardan las 10 últimas, en este dispositivo.</p>
        <div id="aj-copias" class="storage"></div>
      </section>

      <section class="block">
        <h3>Almacenamiento</h3>
        <div id="aj-storage" class="storage">Comprobando…</div>
      </section>

      <section class="block">
        <h3>Empezar de cero</h3>
        <p class="hint">Borra todos los datos de este dispositivo (hoteles, personas, interacciones, indicadores…) y lo deja como recién instalado. Antes se guarda una copia de seguridad, así que se puede deshacer. Los demás dispositivos no se tocan.</p>
        <button class="btn ghost danger-txt" type="button" data-cero>${icon('trash', 18)}Empezar de cero</button>
      </section>

      <p class="foot">BCN Radar ${esc(APP_VERSION)} · ${esc(APP_PHASE)}</p>
    </div>`,
  );

  bindAutosave(d.querySelector('#aj-autor'), d.querySelector('#aj-autor-st'), (v) => setMeta('author', v));
  bindAutosave(d.querySelector('#aj-disp'), d.querySelector('#aj-disp-st'), (v) =>
    setMeta('device', { ...getMeta('device'), name: v || 'Sin nombre' }),
  );
  d.querySelectorAll('input[name="tema"]').forEach((r) =>
    r.addEventListener('change', () => setThemePref(r.value)),
  );
  renderStorage(d.querySelector('#aj-storage'));

  // Sincronización y copias, siempre al día mientras el panel está abierto.
  const syncEl = d.querySelector('#aj-sync');
  const copiasEl = d.querySelector('#aj-copias');
  pintarSync(syncEl);
  pintarCopias(copiasEl);
  const stop = subscribe((ev) => {
    pintarSync(syncEl);
    if (ev.remote) pintarCopias(copiasEl);
  });
  // Marcas: se repintan con los datos, pero nunca encima de un nombre que estás escribiendo.
  const marcasEl = d.querySelector('#aj-marcas');
  pintarMarcas(marcasEl);
  engancharMarcas(marcasEl);
  const stopMarcas = vivo(marcasEl, pintarMarcas, subscribe);
  // Carga desde Excel: plantillas, subir y últimas cargas.
  const cargaEl = d.querySelector('#aj-carga');
  pintarCarga(cargaEl);
  engancharCarga(cargaEl);
  const stopCarga = vivo(cargaEl, pintarCarga, subscribe);
  d.addEventListener('close', () => {
    stop();
    stopMarcas();
    stopCarga();
  });
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-cero]')) return openEmpezarDeCero();
    clicSync(e, { copiasEl });
  });
  if (seccion === 'carga') requestAnimationFrame(() => cargaEl.scrollIntoView({ block: 'start' }));
}

/** Pide escribir BORRAR antes de dejar el dispositivo sin datos (con copia de seguridad antes). */
function openEmpezarDeCero() {
  const d = dialog(
    'dlg-cero',
    `<form class="dlg-body confirm" novalidate>
      <h2>¿Empezar de cero en este dispositivo?</h2>
      <p>Se borran todos los datos de este dispositivo. Antes se guarda una copia de seguridad: para deshacerlo, restáurala en «Copias de seguridad». Los demás dispositivos no se tocan, y lo que tengan vuelve si importas su archivo.</p>
      <div class="field">
        <label for="cero-txt">Escribe BORRAR para confirmar</label>
        <input id="cero-txt" class="input" autocomplete="off" autocapitalize="characters" spellcheck="false">
      </div>
      <div class="row-btns">
        <button class="btn danger" type="submit" data-si disabled>Borrar todo</button>
        <button class="btn ghost" type="button" data-close>Cancelar</button>
      </div>
    </form>`,
  );
  const txt = d.querySelector('#cero-txt');
  const si = d.querySelector('[data-si]');
  const listo = () => txt.value.trim().toUpperCase() === 'BORRAR';
  txt.addEventListener('input', () => (si.disabled = !listo()));
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!listo()) return;
    si.disabled = true;
    try {
      await empezarDeCero();
      d.close();
      toast('Datos borrados. La copia está en «Copias de seguridad».', { ms: 5000 });
    } catch (x) {
      console.error(x);
      si.disabled = false;
      toast('No se ha podido borrar', { kind: 'error', ms: 4000 });
    }
  });
  txt.focus();
}

async function renderStorage(el) {
  const info = await storageInfo();
  if (!info.supported) {
    el.innerHTML = '<p>Este navegador no informa del almacenamiento.</p>';
    return;
  }
  el.innerHTML = `
    <p class="persist ${info.persisted ? 'yes' : 'no'}">
      ${info.persisted ? icon('check', 18) : ''}
      ${
        info.persisted
          ? 'Almacenamiento persistente: el navegador no borrará los datos para liberar espacio.'
          : 'Almacenamiento no persistente todavía: si el dispositivo se queda sin espacio, el navegador podría liberar estos datos. Instalar la app suele activarlo.'
      }
    </p>
    ${info.persisted ? '' : '<button class="btn ghost" id="aj-persist">Pedir almacenamiento persistente</button>'}
    <p class="hint">Ocupa ${esc(fmtBytes(info.usage))}. Si borras los datos del navegador o desinstalas la app, se pierde lo guardado en este dispositivo: por eso conviene exportar a menudo.</p>`;
  el.querySelector('#aj-persist')?.addEventListener('click', async () => {
    await requestPersistence();
    renderStorage(el);
  });
}

export function openBienvenida() {
  const device = getMeta('device');
  const d = dialog(
    'dlg-bienvenida',
    `
    <form method="dialog" class="dlg-body welcome">
      <h2>Bienvenido a BCN Radar</h2>
      <p>Tus datos se guardan solo en este dispositivo y se guardan solos, sin pulsar nada.</p>
      <div class="field">
        <label for="bv-autor">Nombre con el que firmarás tus registros</label>
        <input id="bv-autor" class="input" autocomplete="given-name" required>
      </div>
      <div class="field">
        <label for="bv-disp">Nombre de este dispositivo</label>
        <input id="bv-disp" class="input" value="${esc(device?.name || '')}">
      </div>
      <button class="btn primary" type="submit">Empezar</button>
    </form>`,
  );
  d.querySelector('form').addEventListener('submit', async () => {
    const name = d.querySelector('#bv-autor').value.trim();
    const dev = d.querySelector('#bv-disp').value.trim();
    if (name) await setMeta('author', name);
    if (dev) await setMeta('device', { ...getMeta('device'), name: dev });
  });
  d.querySelector('#bv-autor').focus();
}
