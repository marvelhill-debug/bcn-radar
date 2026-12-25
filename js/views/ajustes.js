// Panel «Ajustes», en seis secciones (pestañas arriba, en dos filas de tres):
//  · Sincronizar: exportar e importar entre dispositivos y los conflictos. Es la que se abre por defecto.
//  · Cargas masivas: plantillas de Excel y subir archivos.
//  · General: tu nombre, el del dispositivo, cumpleaños y aniversarios (notificación y Outlook) y marcas.
//  · Privacidad: contraseña de los archivos, PIN, caducidad de las marcas, fecha de nacimiento, datos delicados,
//    limpieza y la ficha del tratamiento (views/privacidad.js).
//  · Apariencia: tema, tamaño de letra, densidad, fotos de los hoteles, color y animaciones (de este dispositivo).
//  · Datos: copias de seguridad, almacenamiento, «Empezar de cero» y la versión.
// No es una pestaña de la app: se abre con la ruedecita, con el indicador de sincronización o con tu inicial.

import { getMeta, setMeta, subscribe, storageInfo, requestPersistence } from '../core/store.js';
import { esc, icon, fmtBytes, dialog, bindAutosave, vivo, toast, fmtFecha, plural } from '../ui.js';
import { fechasDeCarga } from '../core/consultas.js';
import { empezarDeCero } from '../core/sync.js';
import { getThemePref, setThemePref, APARIENCIA, getApariencia, setApariencia, resetApariencia } from '../theme.js';
import { APP_VERSION, APP_PHASE, VERSION_MAYOR } from '../core/version.js';
import { pintarAvisos, engancharAvisos } from './avisos.js';
import { VERSIONES, DIAS } from '../core/historia.js';
import { anioPorDefecto } from '../core/anio.js';
import { openEstreno, openAnio, openHistoria, darPorVisto } from './estreno.js';
import { pintarSync, pintarCopias, clicSync } from './sincronizar.js';
import { pintarMarcas, engancharMarcas } from './marcas.js';
import { pintarCarga, engancharCarga } from './carga.js';
import { pintarPrivacidad, engancharPrivacidad } from './privacidad.js';

// Secciones de Ajustes, como pestañas arriba del panel. Se abre en Sincronizar salvo que se pida otra:
// tu inicial abre General y «Cargarlos desde Excel», Cargas masivas.
const SECCIONES = [
  ['sync', 'Sincronizar'],
  ['carga', 'Cargas masivas'],
  ['general', 'General'],
  ['privacidad', 'Privacidad'],
  ['apariencia', 'Apariencia'],
  ['info', 'Datos'],
];

let toques = 0;
let ultimoToque = 0;

/** `seccion`: 'sync' (por defecto), 'carga', 'general', 'privacidad', 'apariencia' o 'info' (Datos). */
export function openAjustes({ seccion = 'sync' } = {}) {
  if (!SECCIONES.some(([k]) => k === seccion)) seccion = 'sync';
  const panel = (k) => `class="aj-sec" role="tabpanel" id="aj-sec-${k}" aria-labelledby="aj-tab-${k}" ${k === seccion ? '' : 'hidden'}`;
  const author = getMeta('author') || '';
  const device = getMeta('device');

  const d = dialog(
    'dlg-ajustes',
    `
    <div class="dlg-head">
      <h2 id="aj-title">Ajustes</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="aj-nav">
      <div class="aj-tabs" role="tablist" aria-label="Secciones de ajustes">
        ${SECCIONES.map(([k, l]) => `<button type="button" class="aj-tab" role="tab" id="aj-tab-${k}" data-aj-sec="${k}" aria-controls="aj-sec-${k}" aria-selected="${k === seccion}">${l}</button>`).join('')}
      </div>
    </div>
    <div class="dlg-body aj-body" aria-labelledby="aj-title">
     <div ${panel('sync')}>
      <section class="block" id="aj-sync"></section>
     </div>

     <div ${panel('carga')}>
      <section class="block" id="aj-carga"></section>
     </div>

     <div ${panel('general')}>
      <section class="block">
        <h3 class="aj-yo"><span class="avatar" id="aj-inicial" aria-hidden="true">${esc((author || '?').slice(0, 1).toUpperCase())}</span>Tú y este dispositivo</h3>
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

      <section class="block aj-avisos" id="aj-avisos"></section>

      <section class="block">
        <h3>Marcas</h3>
        <p class="hint">El logo se sube una vez por marca y sale en los reportes de sus hoteles (también al imprimir o en PDF). Se reduce solo, a unos 30 KB, y viaja al sincronizar.</p>
        <div id="aj-marcas"></div>
      </section>

     </div>

     <div ${panel('privacidad')}>
      <div id="aj-privacidad" class="aj-privacidad"></div>
     </div>

     <div ${panel('apariencia')}>
      <section class="block aj-apariencia" id="aj-apariencia"></section>
     </div>

     <div ${panel('info')}>
      ${avisoFechasCarga()}
      <section class="block">
        <h3>Copias de seguridad</h3>
        <p class="hint">Se hace una automáticamente antes de cada importación que cambie datos. Se guardan las 10 últimas, en este dispositivo, y se borran solas a los 30 días.</p>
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

      <section class="block aj-acerca">
        <h3>Acerca de BCN Radar</h3>
        <div class="sello-fila">
          <span class="sello" aria-hidden="true"><b>${esc(VERSION_MAYOR)}</b></span>
          <p class="foot"><button type="button" class="aj-version" data-aj-version>BCN Radar ${esc(APP_VERSION)}</button><small>${esc(APP_PHASE)} · de la 0.1 a la 1.0, ${VERSIONES} versiones en ${DIAS} días</small></p>
        </div>
        <div class="row-btns">
          <button class="btn ghost sm" type="button" data-aj-historia>${icon('list', 18)}Cómo hemos llegado aquí</button>
          <button class="btn ghost sm" type="button" data-aj-anio>${icon('star', 18)}Tu ${anioPorDefecto()}</button>
        </div>
      </section>
     </div>
    </div>`,
  );

  bindAutosave(d.querySelector('#aj-autor'), d.querySelector('#aj-autor-st'), (v) => setMeta('author', v));
  d.querySelector('#aj-autor').addEventListener('input', (e) => {
    d.querySelector('#aj-inicial').textContent = (e.target.value.trim() || '?').slice(0, 1).toUpperCase();
  });
  bindAutosave(d.querySelector('#aj-disp'), d.querySelector('#aj-disp-st'), (v) =>
    setMeta('device', { ...getMeta('device'), name: v || 'Sin nombre' }),
  );
  const apEl = d.querySelector('#aj-apariencia');
  pintarApariencia(apEl);
  apEl.addEventListener('change', (e) => {
    const k = e.target.dataset.ap;
    if (!k) return;
    if (k === 'tema') setThemePref(e.target.value);
    else setApariencia(k, e.target.value);
  });
  apEl.addEventListener('click', (e) => {
    if (!e.target.closest('[data-ap-reset]')) return;
    resetApariencia();
    pintarApariencia(apEl);
    apEl.querySelector('input[data-ap]:checked')?.focus();
    toast('Apariencia de serie');
  });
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
  // Cumpleaños y aniversarios: notificación y Outlook.
  const avisosEl = d.querySelector('#aj-avisos');
  pintarAvisos(avisosEl);
  engancharAvisos(avisosEl);
  const stopAvisos = vivo(avisosEl, () => pintarAvisos(avisosEl), subscribe);
  // Carga desde Excel: plantillas, subir y últimas cargas.
  const cargaEl = d.querySelector('#aj-carga');
  pintarCarga(cargaEl);
  engancharCarga(cargaEl);
  const stopCarga = vivo(cargaEl, pintarCarga, subscribe);
  // Privacidad: contraseña, PIN, caducidad, nacimiento, avisos, limpieza y ficha del tratamiento.
  const privEl = d.querySelector('#aj-privacidad');
  pintarPrivacidad(privEl);
  engancharPrivacidad(privEl);
  const stopPriv = vivo(privEl, pintarPrivacidad, subscribe);
  d.addEventListener('close', () => {
    stop();
    stopMarcas();
    stopCarga();
    stopAvisos();
    stopPriv();
  });
  d.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-aj-sec]');
    if (tab) return verSeccion(d, tab.dataset.ajSec);
    if (e.target.closest('[data-cero]')) return openEmpezarDeCero();
    if (e.target.closest('[data-ir-privacidad]')) return verSeccion(d, 'privacidad');
    if (e.target.closest('[data-aj-historia]')) return openHistoria();
    if (e.target.closest('[data-aj-anio]')) return openAnio();
    // Huevo de pascua: 5 toques seguidos en la versión repiten el estreno.
    if (e.target.closest('[data-aj-version]')) {
      const ahora = Date.now();
      toques = ahora - ultimoToque < 1500 ? toques + 1 : 1;
      ultimoToque = ahora;
      if (toques >= 5) {
        toques = 0;
        return openEstreno({ repetir: true });
      }
      return;
    }
    clicSync(e, { copiasEl });
  });
  // Flechas entre pestañas, como en cualquier lista de pestañas.
  d.querySelector('.aj-nav').addEventListener('keydown', (e) => {
    const ks = SECCIONES.map(([k]) => k);
    const i = ks.indexOf(e.target.dataset?.ajSec);
    if (i < 0 || !['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
    const k = ks[(i + (e.key === 'ArrowRight' ? 1 : ks.length - 1)) % ks.length];
    verSeccion(d, k);
    d.querySelector(`[data-aj-sec="${k}"]`).focus();
  });
}

// ── Apariencia ──────────────────────────────────────────────────────────────
// Cada ajuste, una fila de opciones; se aplica al momento en toda la app (también detrás del panel).

const OPCIONES_AP = [
  ['tema', 'Tema', [['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']], 'Automático sigue al teléfono o al ordenador: claro de día y oscuro de noche, si lo tienes así.'],
  ['letra', 'Tamaño de letra', APARIENCIA.letra, ''],
  ['densidad', 'Densidad', APARIENCIA.densidad, 'Cómoda: las listas con más aire entre filas.'],
  ['fotos', 'Fotos de los hoteles', APARIENCIA.fotos, 'En el selector de hotel y en la lista de hoteles.'],
  ['color', 'Color', APARIENCIA.color, 'El de la barra de arriba, los botones principales y lo marcado.'],
  ['animaciones', 'Animaciones', APARIENCIA.animaciones, 'Sin animaciones, las pantallas cambian de golpe (también al deslizar entre pestañas).'],
];

function pintarApariencia(el) {
  const actual = { tema: getThemePref(), ...getApariencia() };
  el.innerHTML = `
    ${OPCIONES_AP.map(
      ([k, titulo, ops, ayuda]) => `<div class="aj-op">
        <span class="lbl" id="aj-ap-${k}">${titulo}</span>
        <div class="seg${k === 'color' ? ' seg-color' : ''}" role="radiogroup" aria-labelledby="aj-ap-${k}">
          ${ops
            .map(
              ([v, l]) =>
                `<label><input type="radio" name="ap-${k}" value="${v}" data-ap="${k}" ${actual[k] === v ? 'checked' : ''}><span>${k === 'color' ? `<i class="muestra c-${v}" aria-hidden="true"></i>` : ''}${l}</span></label>`,
            )
            .join('')}
        </div>
        ${ayuda ? `<small class="hint">${ayuda}</small>` : ''}
      </div>`,
    ).join('')}
    <p class="hint">Es de este dispositivo: no viaja al sincronizar (en el móvil puedes querer la letra más grande que en el PC).</p>
    <button type="button" class="link-btn" data-ap-reset>${icon('refresh', 16)}Volver a lo de serie</button>`;
}

function verSeccion(d, k) {
  d.querySelectorAll('[data-aj-sec]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.ajSec === k)));
  d.querySelectorAll('.aj-sec').forEach((p) => (p.hidden = p.id !== `aj-sec-${k}`));
  d.scrollTop = 0;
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
    if (dev) await setMeta('device', { ...getMeta('device'), name: dev });
    await darPorVisto(); // quien empieza ahora no tiene nada que estrenar ni que resumir
    if (name) await setMeta('author', name);
  });
  d.querySelector('#bv-autor').focus();
}

/**
 * Fechas «Desde» de una carga masiva sin fecha (se puso la del día de la carga): no cuentan para los primeros
 * 90 días ni para los aniversarios hasta que se corrijan (por Excel, columna «Desde», o en la ficha).
 */
function avisoFechasCarga() {
  const fs = fechasDeCarga();
  if (!fs.length) return '';
  const lista = fs.map((f) => `${fmtFecha(f.fecha)} (${plural(f.personas, 'persona', 'personas')})`).join(', ');
  return `<section class="block aj-fechas-carga">
      <h3>Fechas «Desde» de una carga</h3>
      <p class="hint">${esc(fs.length === 1 ? 'Esta fecha la comparten' : 'Estas fechas las comparten')} muchas personas: ${esc(lista)}. Parece el día de una carga desde Excel sin «Desde», así que no cuentan para los primeros 90 días ni para los aniversarios. Si quieres que cuenten, pon la fecha real en la columna «Desde» del Excel de Personas.</p>
    </section>`;
}
