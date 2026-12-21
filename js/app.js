// Arranque de BCN Radar. Estructura (igual en móvil y en ordenador):
//   cabecera (marca, sincronización, ajustes) → zona de hotel (zona.js) → pestañas fijas
//   (Personas · Interacciones · Indicadores) → la pestaña. Al bajar, la zona de hotel sale de la
//   pantalla y queda una barra fina con el hotel encima de las pestañas.
// También: indicador de sincronización y service worker.

import { initStore, subscribe, syncStatus, getMeta, requestPersistence } from './core/store.js';
import { tareasPendientes } from './core/consultas.js';
import { flushAll } from './core/autosave.js';
import { esc, icon, logo, fmtDateTime, vivo } from './ui.js';
import { initTheme } from './theme.js';
import { syncLabel, syncShort } from './sync-label.js';
import { initContexto, hotelActualId } from './contexto.js';
import { renderZona, renderMini, clicZona } from './views/zona.js';
import { renderPersonas } from './views/personas.js';
import { renderInteracciones, openNuevaInteraccion } from './views/interacciones.js';
import { renderIndicadores } from './views/indicadores.js';
import { openAjustes, openBienvenida } from './views/ajustes.js';

// Tres pestañas, debajo de la zona de hotel. La app abre en Personas («A quién te toca ver»).
// Hoteles ya no es una pestaña: el hotel se elige en la zona de hotel. La Agenda se descartó (duplicaba Outlook).
const TABS = [
  { id: 'personas', label: 'Personas', icon: 'people', render: renderPersonas },
  { id: 'interacciones', label: 'Interacciones', icon: 'chat', render: renderInteracciones },
  { id: 'indicadores', label: 'Indicadores', icon: 'chart', render: renderIndicadores },
];

const app = document.getElementById('app');
let current = null;

function shell() {
  app.innerHTML = `
    <header class="top">
      <div class="top-row">
        <div class="brand">${logo(24)}<span>BCN Radar</span></div>
        <button class="pill" data-action="ajustes" id="pill"></button>
        <button class="me" data-action="ajustes" id="me"></button>
      </div>
    </header>
    <section class="zona" id="zona" aria-label="Hotel"></section>
    <div class="pegado" id="pegado">
      <div class="mini" id="mini"></div>
      <nav class="tabs" aria-label="Secciones">${TABS.map(
        (t) => `<a href="#${t.id}" data-tab="${t.id}">${icon(t.icon, 18)}<span>${t.label}</span><span class="badge" data-badge="${t.id}" hidden></span></a>`,
      ).join('')}</nav>
    </div>
    <main class="main">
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
    if (e.target.closest('#zona, #mini')) clicZona(e);
  });

  // Barra fina: aparece cuando la zona de hotel sale de la pantalla.
  const pegado = document.getElementById('pegado');
  new IntersectionObserver(([x]) => pegado.classList.toggle('compacta', !x.isIntersecting), { threshold: 0 }).observe(document.getElementById('zona'));
}

/** Zona de hotel y barra fina: se repintan cuando cambia el hotel elegido o sus datos. */
function renderHotel() {
  renderZona(document.getElementById('zona'));
  renderMini(document.getElementById('mini'));
}

function renderSync() {
  const s = syncStatus();
  const label = syncLabel(s);
  const pill = document.getElementById('pill');
  pill.innerHTML = `<span class="dot ${s.state}"></span><span class="only-desk">${esc(label)}</span><span class="only-movil">${esc(syncShort(s))}</span>`;
  pill.setAttribute('aria-label', `${label}. Abrir datos y ajustes`);
  pill.title = `${label} · Exportado: ${fmtDateTime(s.lastExportAt)} · Importado: ${fmtDateTime(s.lastImportAt)} · Excel: ${fmtDateTime(s.lastExcelAt)}`;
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
  const tab = TABS.find((t) => t.id === wanted) || TABS[0]; // sin pestaña (o la antigua #hoteles): Personas
  if (wanted !== tab.id) history.replaceState(null, '', `#${tab.id}`);
  const changed = current !== tab.id;
  current = tab.id;
  document.querySelectorAll('[data-tab]').forEach((a) => {
    if (a.dataset.tab === tab.id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  renderView();
  document.title = `${tab.label} · BCN Radar`;
  if (changed) alPrincipioDeLaVista();
}

/**
 * Al cambiar de pestaña o de hotel con la zona de hotel ya fuera de la pantalla, la vista empieza arriba
 * del todo, justo debajo de la barra fija (si no, te quedarías a media lista de otra cosa).
 */
function alPrincipioDeLaVista() {
  const pegado = document.getElementById('pegado');
  if (!pegado.classList.contains('compacta')) return;
  // offsetTop de un elemento fijo (sticky) da dónde está pegado, no su sitio en la página: se mide desde la
  // zona de hotel, que va justo encima. Un píxel más para que la zona siga fuera y no vuelva a abrirse.
  const zona = document.getElementById('zona');
  scrollTo({ top: zona.getBoundingClientRect().bottom + scrollY + parseFloat(getComputedStyle(pegado).marginTop || 0) + 1 });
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
  route();
  renderSync();
  renderBadges();
  renderHotel();
  addEventListener('hashchange', route);
  let hotel = hotelActualId();
  subscribe((d) => {
    renderSync();
    if (d.id || d.remote || d.ui || d.meta === 'contexto') {
      renderBadges();
      renderHotel();
    }
    if (hotelActualId() !== hotel) {
      hotel = hotelActualId();
      alPrincipioDeLaVista();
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
