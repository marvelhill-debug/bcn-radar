// Arranque de BCN Radar: estructura (menú lateral en escritorio, cabecera con pestañas en móvil),
// barra del hotel en contexto, navegación entre las 4 pestañas, indicador de sincronización y service worker.

import { initStore, subscribe, syncStatus, getMeta, requestPersistence } from './core/store.js';
import { tareasPendientes } from './core/consultas.js';
import { flushAll } from './core/autosave.js';
import { esc, icon, logo, fmtDateTime, vivo } from './ui.js';
import { initTheme } from './theme.js';
import { syncLabel, syncShort } from './sync-label.js';
import { initContexto, renderCtxBar, hotelActualId, hotelActual, elegirHotel } from './contexto.js';
import { franjaHotel } from './views/identidad.js';
import { renderHoteles } from './views/hoteles.js';
import { renderPersonas } from './views/personas.js';
import { renderInteracciones, openNuevaInteraccion } from './views/interacciones.js';
import { renderVacia } from './views/vacias.js';
import { openAjustes, openBienvenida } from './views/ajustes.js';

// Cuatro pestañas. La Agenda se descartó: duplicaba el calendario de Outlook.
// La primera (Hoteles) es el inicio: la app abre en ella.
const TABS = [
  { id: 'hoteles', label: 'Hoteles', icon: 'hotel', render: renderHoteles },
  { id: 'personas', label: 'Personas', icon: 'people', render: renderPersonas },
  { id: 'interacciones', label: 'Interacciones', icon: 'chat', render: renderInteracciones },
  { id: 'indicadores', label: 'Indicadores', icon: 'chart', render: (el) => renderVacia(el, 'indicadores') },
];

const app = document.getElementById('app');
let current = null;

function shell() {
  const links = (withIcon) =>
    TABS.map(
      (t) => `<a href="#${t.id}" data-tab="${t.id}">${withIcon ? icon(t.icon) : ''}<span>${t.label}</span><span class="badge" data-badge="${t.id}" hidden></span></a>`,
    ).join('');

  app.innerHTML = `
    <aside class="side">
      <div class="brand">${logo()}<span>BCN Radar</span></div>
      <nav class="nav-v" aria-label="Secciones">${links(true)}</nav>
      <button class="syncbox" data-action="ajustes" id="syncbox"></button>
      <button class="me" data-action="ajustes" id="me"></button>
    </aside>
    <header class="top">
      <div class="top-row">
        <div class="brand">${logo(22)}<span>BCN Radar</span></div>
        <button class="pill" data-action="ajustes" id="pill"></button>
        <button class="icon-btn" data-action="ajustes" aria-label="Datos y ajustes">${icon('sliders')}</button>
      </div>
      <nav class="nav-h" aria-label="Secciones">${links(false)}</nav>
    </header>
    <main class="main">
      <nav class="ctx" id="ctx" aria-label="Hotel" hidden></nav>
      <div id="franja" class="franja-wrap" hidden></div>
      <div id="view" class="view" tabindex="-1"></div>
    </main>
    <button class="fab" data-action="nueva-int" aria-label="Nueva interacción">${icon('plus', 22)}<span>Interacción</span></button>
    <div class="banner" id="update" role="status" hidden>
      <span>Hay una versión nueva de BCN Radar.</span>
      <button class="btn primary" id="update-btn">${icon('refresh', 18)}Actualizar</button>
    </div>`;
  app.removeAttribute('aria-busy');

  app.addEventListener('click', (e) => {
    const a = e.target.closest('[data-action]');
    if (a?.dataset.action === 'ajustes') openAjustes();
    if (a?.dataset.action === 'nueva-int') openNuevaInteraccion();
    if (e.target.closest('[data-ctx-todos]')) elegirHotel(null);
  });
}

function renderSync() {
  const s = syncStatus();
  const label = syncLabel(s);
  const pill = document.getElementById('pill');
  pill.innerHTML = `<span class="dot ${s.state}"></span>${esc(syncShort(s))}`;
  pill.setAttribute('aria-label', `${label}. Abrir datos y ajustes`);
  document.getElementById('syncbox').innerHTML = `
    <span class="state"><span class="dot ${s.state}"></span>${esc(label)}</span>
    <span>Exportado: ${esc(fmtDateTime(s.lastExportAt))}</span>
    <span>Importado: ${esc(fmtDateTime(s.lastImportAt))}</span>
    <span>Excel: ${esc(fmtDateTime(s.lastExcelAt))}</span>`;
  const author = getMeta('author') || 'Sin nombre';
  document.getElementById('me').innerHTML = `
    <span class="avatar" aria-hidden="true">${esc(author.slice(0, 1).toUpperCase())}</span>
    <span class="me-name">${esc(author)}<small>${esc(getMeta('device')?.name || '')}</small></span>
    ${icon('sliders', 18)}`;
  document.getElementById('me').setAttribute('aria-label', `${author}. Datos y ajustes`);
}

/** Contador de tareas pendientes (del hotel en contexto) junto a «Interacciones». */
function renderBadges() {
  const n = tareasPendientes(hotelActualId()).length;
  document.querySelectorAll('[data-badge="interacciones"]').forEach((b) => {
    b.hidden = !n;
    b.textContent = n || '';
    b.setAttribute('aria-label', `${n} pendientes`);
  });
}

/** Franja del hotel elegido encima de las pestañas que no son Hoteles (allí ya está su ficha). */
function renderFranja() {
  const el = document.getElementById('franja');
  const h = current !== 'hoteles' ? hotelActual() : null;
  el.hidden = !h;
  el.innerHTML = h ? franjaHotel(h) : '';
}

function currentTab() {
  return TABS.find((t) => t.id === current) || TABS[0];
}

function renderView() {
  const view = document.getElementById('view');
  // Cada vista pone sus propios manejadores.
  view.onclick = view.onchange = view.oninput = view.onsubmit = null;
  currentTab().render(view);
}

function route() {
  const wanted = location.hash.slice(1);
  const tab = TABS.find((t) => t.id === wanted) || TABS[0]; // sin pestaña en la dirección: el inicio
  if (wanted !== tab.id) history.replaceState(null, '', `#${tab.id}`);
  const changed = current !== tab.id;
  current = tab.id;
  document.querySelectorAll('[data-tab]').forEach((a) => {
    if (a.dataset.tab === tab.id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  renderFranja();
  renderView();
  document.title = `${tab.label} · BCN Radar`;
  if (changed) {
    document.querySelector(`.nav-h [data-tab="${tab.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  let userAsked = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (userAsked) location.reload();
  });
  navigator.serviceWorker
    .register('sw.js')
    .then((reg) => {
      const offer = () => {
        const banner = document.getElementById('update');
        banner.hidden = false;
        document.getElementById('update-btn').onclick = async () => {
          userAsked = true;
          await flushAll(); // nada pendiente de guardar antes de recargar
          reg.waiting?.postMessage('skipWaiting');
        };
      };
      if (reg.waiting && navigator.serviceWorker.controller) offer();
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) offer();
        });
      });
      // Comprobar actualizaciones al volver a la app.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    })
    .catch((err) => console.warn('Service worker no registrado:', err));
}

function fatal(err) {
  console.error(err);
  app.removeAttribute('aria-busy');
  app.innerHTML = `
    <div class="fatal">
      <h1>No se puede abrir la base de datos</h1>
      <p>BCN Radar guarda los datos en este navegador y ahora mismo no tiene acceso. Suele pasar en modo incógnito o si el navegador bloquea el almacenamiento de sitios.</p>
      <p class="hint">${esc(err?.message || err)}</p>
    </div>`;
}

async function boot() {
  initTheme();
  try {
    await initStore();
  } catch (err) {
    fatal(err);
    return;
  }
  shell();
  const ctxEl = document.getElementById('ctx');
  route();
  renderSync();
  renderBadges();
  renderCtxBar(ctxEl);
  addEventListener('hashchange', route);
  subscribe((d) => {
    renderSync();
    if (d.id || d.remote || d.ui || d.meta === 'contexto') {
      renderBadges();
      renderCtxBar(ctxEl);
      renderFranja();
    }
  });
  // La vista se repinta con cada cambio, pero nunca mientras escribes en ella.
  vivo(document.getElementById('view'), renderView, subscribe);
  // Escritorio ↔ móvil: algunas vistas cambian de forma (columnas o diálogos).
  matchMedia('(min-width: 900px)').addEventListener('change', renderView);
  matchMedia('(min-width: 1280px)').addEventListener('change', renderView);
  initContexto();
  if (!getMeta('author')) openBienvenida();
  requestPersistence();
  registerSW();
}

boot();
