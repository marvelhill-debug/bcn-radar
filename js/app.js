// Arranque de BCN Radar. Estructura (igual en móvil y en ordenador):
//   barra (marca, sincronización, ajustes) → selector de hotel, en la misma barra (zona.js) → pestañas
//   (Personas · Interacciones · Indicadores) → la pestaña. Al bajar, el selector y las pestañas se
//   quedan fijos arriba.
// También: indicador de sincronización y service worker.

import { initStore, subscribe, syncStatus, getMeta, requestPersistence, get } from './core/store.js';
import { tareasPendientes } from './core/consultas.js';
import { flushAll } from './core/autosave.js';
import { esc, icon, logo, fmtDateTime, vivo, toast } from './ui.js';
import { initTheme } from './theme.js';
import { syncLabel, syncShort, syncPill, tonoSync } from './sync-label.js';
import { initContexto, hotelActualId, estadoUbicacion } from './contexto.js';
import { renderZona, renderVacia, clicZona, openElegirHotel } from './views/zona.js';
import { renderPersonas } from './views/personas.js';
import { renderInteracciones, openNuevaInteraccion } from './views/interacciones.js';
import { registrarVisita, avisoVisita, puedeVisitar, visitadoHoy } from './views/visita.js';
import { renderIndicadores } from './views/indicadores.js';
import { openAjustes, openBienvenida } from './views/ajustes.js';
import { openReportes } from './views/reportes.js';
import { alArrancar } from './views/estreno.js';
import { iniciarAvisos } from './views/avisos.js';
import { deslizarPestanas } from './deslizar.js';
import { mantenimiento } from './core/privacidad.js';
import { hayPin } from './core/bloqueo.js';
import { iniciarBloqueo } from './views/bloqueo.js';
import { iniciarAvisoDelicado } from './views/delicado.js';

// Tres pestañas, debajo del selector de hotel. La app abre en Personas («A quién te toca ver»).
// Hoteles ya no es una pestaña: el hotel se elige en el selector. La Agenda se descartó (duplicaba Outlook).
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
        <button class="me" data-action="ajustes-general" id="me"></button>
        <button class="icon-btn rep-btn" data-action="reportes" aria-label="Reportes" title="Reportes">${icon('report', 22)}</button>
        <button class="icon-btn rueda" data-action="ajustes" aria-label="Ajustes" title="Ajustes">${icon('gear', 22)}</button>
      </div>
    </header>
    <div class="pegado" id="pegado">
      <section class="selector" id="zona" aria-label="Hotel"></section>
      <nav class="tabs" aria-label="Secciones">${TABS.map(
        (t) => `<a href="#${t.id}" data-tab="${t.id}">${icon(t.icon, 18)}<span>${t.label}</span><span class="badge" data-badge="${t.id}" hidden></span></a>`,
      ).join('')}</nav>
    </div>
    <main class="main">
      <div class="bienvenida" id="vacia"></div>
      <div id="view" class="view" tabindex="-1"></div>
    </main>
    <button class="fab fab-visita" id="fab-visita" data-action="visita" hidden>${icon('pin', 20)}<span>Registrar visita</span></button>
    <button class="fab" data-action="nueva-int" aria-label="Nueva interacción">${icon('plus', 22)}<span>Interacción</span></button>
    <div class="banner" id="update" role="status" hidden>
      <span>Hay una versión nueva de BCN Radar.</span>
      <button class="btn primary" id="update-btn">${icon('refresh', 18)}Actualizar</button>
    </div>`;
  app.removeAttribute('aria-busy');

  app.addEventListener('click', (e) => {
    const a = e.target.closest('[data-action]');
    if (a?.dataset.action === 'ajustes') openAjustes();
    if (a?.dataset.action === 'ajustes-general') openAjustes({ seccion: 'general' });
    if (a?.dataset.action === 'nueva-int') openNuevaInteraccion();
    if (a?.dataset.action === 'reportes') openReportes();
    if (a?.dataset.action === 'visita') registrarVisita(hotelActualId());
    if (e.target.closest('#zona, #vacia')) clicZona(e);
  });
}

/** Selector de hotel (y la bienvenida sin hoteles): se repintan cuando cambia el hotel elegido o sus datos. */
function renderHotel() {
  renderZona(document.getElementById('zona'));
  renderVacia(document.getElementById('vacia'));
  // «Registrar visita» (móvil): con un hotel elegido (no un centro de operaciones) que hoy aún no tiene visita.
  const fv = document.getElementById('fab-visita');
  fv.hidden = !puedeVisitar(hotelActualId());
  document.body.classList.toggle('con-visita', !fv.hidden);
}

function renderSync() {
  const s = syncStatus();
  const label = syncLabel(s);
  const tono = tonoSync(s);
  const pill = document.getElementById('pill');
  pill.classList.toggle('quieto', tono === 'quieto');
  pill.innerHTML = `<span class="dot ${tono}"></span><span class="only-desk">${esc(syncPill(s))}</span><span class="only-movil">${esc(syncShort(s))}</span>`;
  pill.setAttribute('aria-label', `${label}. Abrir la sincronización`);
  pill.title = `${label} · Exportado: ${fmtDateTime(s.lastExportAt)} · Importado: ${fmtDateTime(s.lastImportAt)} · Excel: ${fmtDateTime(s.lastExcelAt)}`;
  const author = getMeta('author') || 'Sin nombre';
  document.getElementById('me').innerHTML = `
    <span class="avatar" aria-hidden="true">${esc(author.slice(0, 1).toUpperCase())}</span>
    <span class="me-name">${esc(author)}<small>${esc(getMeta('device')?.name || '')}</small></span>`;
  document.getElementById('me').setAttribute('aria-label', `${author}. Tu nombre y este dispositivo`);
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
 * Al cambiar de pestaña o de hotel habiendo bajado, la vista vuelve a empezar justo debajo del selector y las
 * pestañas (si no, te quedarías a media lista de otra cosa). La parte fija empieza donde acaba la barra de
 * arriba (offsetTop de un elemento fijo daría dónde está pegado, no su sitio en la página).
 */
function alPrincipioDeLaVista() {
  const y = document.querySelector('header.top').getBoundingClientRect().bottom + scrollY;
  if (scrollY > y + 1) scrollTo({ top: y });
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
  // Con PIN, nada se ve hasta escribirlo (la pantalla de bloqueo sale al acabar de arrancar).
  if (hayPin()) document.documentElement.classList.add('bloqueada');
  shell();
  route();
  // En el móvil, deslizar el dedo de lado sobre la vista pasa a la pestaña de al lado.
  deslizarPestanas(app.querySelector('main.main'), document.getElementById('view'), (paso) => {
    const t = TABS[TABS.findIndex((x) => x.id === current) + paso];
    if (!t) return false;
    location.hash = `#${t.id}`;
    return true;
  });
  renderSync();
  renderBadges();
  renderHotel();
  addEventListener('hashchange', route);
  // «Copia hace N días» cambia con el día: al volver a la app se repinta (y se mira lo que caduca).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    renderSync();
    mantenimiento({ siHaceFalta: true });
  });
  mantenimiento();
  let hotel = hotelActualId();
  subscribe((d) => {
    renderSync();
    if (d.id || d.remote || d.ui || d.meta === 'contexto') {
      renderBadges();
      renderHotel();
    }
    // ¿Estás en un hotel sin visita hoy? Se mira cuando cambia lo que se sabe de dónde estás.
    if (d.ui || d.meta === 'contexto') avisoVisita();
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
  // Primera vez: la bienvenida. Con un atajo del icono, a lo que se pidió. Si no, el estreno de la 1.0 (una vez)
  // o tu año (del 15 de diciembre en adelante, una vez).
  if (!getMeta('author')) openBienvenida();
  else if (new URLSearchParams(location.search).has('atajo')) atajo();
  else alArrancar();
  requestPersistence();
  registerSW();
  iniciarAvisos();
  iniciarAvisoDelicado();
  iniciarBloqueo();
}

/**
 * Atajos del icono de la app (mantenerlo pulsado): «Nueva interacción», «Registrar visita» y «Reportes». Llegan como
 * ?atajo=… en la dirección, que se quita en cuanto se lee (si no, recargar repetiría la acción).
 */
async function atajo() {
  const q = new URLSearchParams(location.search);
  const a = q.get('atajo');
  if (!a) return;
  history.replaceState(null, '', location.pathname + location.hash);
  if (a === 'interaccion') return openNuevaInteraccion();
  if (a === 'reportes') return openReportes();
  if (a !== 'visita') return;
  // Primero, mirar dónde estás (la app ya lo está mirando al abrir): como mucho, unos segundos.
  for (let t = 0; t < 30 && estadoUbicacion().buscando; t++) await new Promise((r) => setTimeout(r, 200));
  if (document.querySelector('#dlg-visita[open]')) return; // ya te lo está preguntando el aviso por ubicación
  const id = hotelActualId();
  if (puedeVisitar(id)) return registrarVisita(id);
  if (id && visitadoHoy(id)) return toast(`La visita de hoy a ${get(id).data.nombre} ya está registrada.`);
  openElegirHotel();
  toast('Elige el hotel y pulsa «Registrar visita».', { ms: 4000 });
}

boot();
