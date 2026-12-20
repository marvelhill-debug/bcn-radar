// Pruebas de la fase 1 (hotel en contexto, Hoteles, Personas, Interacciones). Uso:
//   python3 -m http.server 8765 --bind 127.0.0.1   (desde la carpeta del proyecto)
//   node tests/fase1.test.js [carpeta-capturas]
// Todos los datos son ficticios.
const { chromium, devices } = require('playwright');
const path = require('path');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) failures++;
};
const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
function watchErrors(page, bag) {
  page.on('pageerror', (e) => bag.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && bag.push(`console: ${m.text()}`));
}

// Coordenadas ficticias (Barcelona) y un punto lejano.
const ALFA = { latitude: 41.3851, longitude: 2.1734 };
const BETA = { latitude: 41.4036, longitude: 2.1744 };
const CERCA_ALFA = { latitude: 41.39, longitude: 2.165 }; // ~900 m de Alfa
const LEJOS = { latitude: 40.4168, longitude: -3.7038 };

const iso = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function bienvenida(page) {
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', 'Ana');
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
}

const seedHoteles = (page, conUbicacion) =>
  page.evaluate(async ({ conUbicacion, ALFA, BETA }) => {
    const s = await import('./js/core/store.js');
    const u = (c) => (conUbicacion ? { lat: c.latitude, lon: c.longitude } : null);
    await s.save('hotel', 'hot_101', { codigo: '0101', nombre: 'Hotel Alfa', marca: 'Marca Uno', foco: false, contexto: '', ubicacion: u(ALFA) });
    await s.save('hotel', 'hot_202', { codigo: '202', nombre: 'Hotel Beta', marca: '', foco: true, contexto: '', ubicacion: u(BETA) });
    await s.save('hotel', 'hot_303', { codigo: '303', nombre: 'Hotel Gamma', marca: 'Marca Dos', foco: false, contexto: '', ubicacion: null });
  }, { conUbicacion, ALFA, BETA });

const chipOn = (page) => page.locator('.ctx-chip.on .nm, .ctx-chip.on:not(:has(.nm))').first().textContent().then((t) => t.trim());
const esperarChip = (page, nombre) =>
  page.waitForFunction((n) => (document.querySelector('.ctx-chip.on .nm') || document.querySelector('.ctx-chip.on'))?.textContent.trim() === n, nombre, { timeout: 5000 });
const localizar = (page) => page.evaluate(async () => (await import('./js/contexto.js')).localizar({ fresca: true }));

const legible = (page) =>
  page.evaluate(() => {
    const visibles = [...document.querySelectorAll('body *')].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed');
    const conTexto = visibles.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
    return {
      minFont: Math.min(...conTexto.map((e) => parseFloat(getComputedStyle(e).fontSize))),
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ── Escritorio ──────────────────────────────────────────────────────────
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, geolocation: ALFA, permissions: ['geolocation'] });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE + '#hoteles');
  await bienvenida(page);
  ok(await page.locator('#ctx').isHidden(), 'Sin hoteles no hay barra de hotel');
  await seedHoteles(page, false);
  await page.waitForSelector('.ctx-chip[data-ctx="hot_101"]');
  ok((await page.locator('.ctx-chip').count()) === 4, 'Barra de hotel: «Todos» y los tres hoteles');
  ok((await chipOn(page)) === 'Todos', 'Sin ubicaciones guardadas: «Todos»');
  ok((await page.locator('[data-ctx-loc]').count()) === 0, 'Sin ubicaciones guardadas no aparece el botón de ubicación');

  // Ficha del hotel y ubicación pegada desde Google Maps
  await page.click('[data-hotel="hot_101"]');
  await page.waitForSelector('[data-hotel-edit]');
  ok((await page.textContent('.view-head h1')) === 'Hotel Alfa', 'Tocar un hotel abre su ficha y lo pone en contexto');
  ok((await page.textContent('.ficha-head .sub')).includes('sin ubicación'), 'La ficha avisa de que falta la ubicación');
  await page.click('[data-hotel-edit]');
  await page.waitForSelector('#dlg-hotel[open]');
  await page.fill('#ht-coords', 'esto no son coordenadas');
  await page.click('[data-ubi-pegar]');
  ok((await page.textContent('#ht-ubi-err')).includes('No reconozco'), 'Coordenadas incorrectas: avisa');
  await page.fill('#ht-coords', '41.38510, 2.17340');
  await page.click('[data-ubi-pegar]');
  await page.waitForFunction(() => document.querySelector('#ht-ubi')?.textContent.includes('41.38510, 2.17340'));
  ok(true, 'Ubicación guardada pegando «41.38510, 2.17340»');
  await page.click('#dlg-hotel [data-close]');
  await page.waitForSelector('.ctx-chip[data-ctx="hot_101"] small');
  ok((await page.textContent('.ctx-chip[data-ctx="hot_101"] small')) === 'aquí', 'Con la ubicación guardada, el hotel sale como «aquí»');
  ok((await page.locator('[data-ctx-loc]').count()) === 1, 'Aparece el botón de ubicación');
  ok((await page.textContent('.ficha-head .sub')).includes('estás aquí'), 'La ficha dice «estás aquí»');

  // Beta con un enlace de Google Maps
  await page.click('.ctx-chip[data-ctx="hot_202"]');
  await esperarChip(page, 'Hotel Beta');
  await page.click('[data-hotel-edit]');
  await page.fill('#ht-coords', 'https://www.google.com/maps/place/Hotel/@41.4030,2.1700,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d41.4036!4d2.1744');
  await page.click('[data-ubi-pegar]');
  await page.waitForFunction(() => document.querySelector('#ht-ubi')?.textContent.includes('41.40360, 2.17440'));
  ok(true, 'Ubicación leída de un enlace de Google Maps (marcador, no el centro del mapa)');
  await page.click('#dlg-hotel [data-close]');

  // Elección manual: se respeta aunque estés en otro hotel…
  ok((await chipOn(page)) === 'Hotel Beta', 'Elección manual (Beta) estando en Alfa: se respeta');
  await page.reload();
  await page.waitForSelector('.ctx-chip.on');
  await localizar(page);
  ok((await chipOn(page)) === 'Hotel Beta', 'Tras recargar sigue tu elección manual');
  // …hasta que llegas a un hotel distinto
  await page.click('.ctx-chip[data-ctx="hot_303"]');
  await esperarChip(page, 'Hotel Gamma');
  await ctx.setGeolocation(BETA);
  await localizar(page);
  await esperarChip(page, 'Hotel Beta');
  ok(true, 'Al llegar a otro hotel (Beta) cambia solo');
  await ctx.setGeolocation(LEJOS);
  await localizar(page);
  await esperarChip(page, 'Todos');
  ok(true, 'Lejos de todos los hoteles: «Todos»');
  await ctx.setGeolocation(CERCA_ALFA);
  await localizar(page);
  await esperarChip(page, 'Hotel Alfa');
  const etiqueta = await page.textContent('.ctx-chip[data-ctx="hot_101"] small');
  ok(/\d+ m$/.test(etiqueta), `Cerca (no dentro): el más cercano, con la distancia (${etiqueta})`);
  await ctx.setGeolocation(ALFA);
  await page.click('[data-ctx-loc]');
  await page.waitForFunction(() => document.querySelector('.ctx-chip[data-ctx="hot_101"] small')?.textContent === 'aquí');
  ok((await chipOn(page)) === 'Hotel Alfa', 'Botón de ubicación: vuelve al hotel en el que estás');
  const meta = await page.evaluate(async () => (await import('./js/core/store.js')).getMeta('contexto'));
  ok(meta.modo === 'auto' && !('lat' in meta) && !('pos' in meta), 'La posición no se guarda; solo el hotel elegido');

  // ── Personas (en contexto Alfa) ─────────────────────────────────────────
  await page.click('.nav-v a[data-tab=personas]');
  await page.waitForSelector('.view-head h1:has-text("Personas")');
  const altaPersona = async (nombre, hotelId, puesto, dep) => {
    await page.click('.view-head [data-per-nueva]');
    await page.waitForSelector('#dlg-nueva-per[open]');
    await page.fill('#pp-nombre', nombre);
    if (hotelId) await page.selectOption('#pp-hotel', hotelId);
    await page.fill('#pp-puesto', puesto);
    await page.fill('#pp-dep', dep);
    await page.click('#dlg-nueva-per button[type=submit]');
  };
  await altaPersona('Marta Soler', null, 'Jefa de recepción', 'Recepción');
  await page.waitForSelector('#dlg-nueva-per', { state: 'detached' });
  await altaPersona('Jordi Puig', 'hot_202', 'Jefe de mantenimiento', 'Mantenimiento');
  await page.waitForSelector('#dlg-nueva-per', { state: 'detached' });
  await altaPersona('marta soler', null, '', '');
  ok((await page.textContent('#pp-err')).includes('Ya tienes a Marta Soler'), 'Nombre repetido: avisa antes de duplicar');
  await page.click('#dlg-nueva-per [data-close]');
  ok((await page.locator('.per-row').count()) === 1, 'En Alfa solo sale quien está en Alfa');
  ok((await page.textContent('.per-row .m')).includes('Jefa de recepción · Recepción'), 'Puesto y departamento en la lista');
  await page.click('.ctx-chip[data-ctx=""]');
  await page.waitForFunction(() => document.querySelectorAll('.per-row').length === 2);
  ok((await page.textContent('[data-per]:has-text("Jordi") .m')).includes('Hotel Beta'), 'Con «Todos» salen todos, con su hotel');

  // Cambio de hotel con histórico
  await page.click('[data-per]:has-text("Jordi")');
  await page.waitForSelector('#dlg-per[open]');
  await page.click('[data-cambiar]');
  await page.waitForSelector('#dlg-cambio[open]');
  await page.selectOption('#dlg-cambio #pp-hotel', 'hot_101');
  await page.fill('#dlg-cambio #pp-puesto', 'Subdirector');
  await page.fill('#dlg-cambio #pp-dep', 'Dirección');
  await page.click('#dlg-cambio button[type=submit]');
  await page.waitForSelector('#dlg-cambio', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('#dlg-per .puesto')?.textContent.includes('Hotel Alfa'));
  ok((await page.textContent('#dlg-per .puesto')).includes('Subdirector · Dirección'), 'Cambio de hotel: nuevo hotel y puesto');
  ok((await page.textContent('#dlg-per .historial')).includes('Hotel Beta · Jefe de mantenimiento'), 'El hotel anterior queda en el histórico');
  await page.fill('#pf-contexto', 'Muy resolutivo');
  await page.waitForFunction(() => document.querySelector('#pf-contexto-st')?.textContent === 'Guardado');
  ok(true, 'Contexto de la persona con guardado automático');
  await shot(page, 'escritorio-claro-persona');
  await page.click('#dlg-per [data-close]');
  await page.click('.ctx-chip[data-ctx="hot_101"]');
  await page.waitForFunction(() => document.querySelectorAll('.per-row').length === 2);
  ok(true, 'Tras el cambio, Jordi sale en Alfa');
  await shot(page, 'escritorio-claro-personas');

  // ── Interacciones (Alfa) ────────────────────────────────────────────────
  await page.click('.nav-v a[data-tab=interacciones]');
  await page.waitForSelector('.int-layout');
  ok((await page.locator('.rail').count()) === 1, 'Pantalla ancha: carril con lo pendiente');
  await page.click('[data-nueva]');
  await page.waitForSelector('#dlg-nueva-int[open]');
  ok((await page.inputValue('#ni-hotel')) === 'hot_101', 'Nueva interacción: el hotel en contexto viene puesto');
  ok((await page.locator('#ni-personas .pick-row').count()) === 2, 'Propone a las personas del hotel');
  await page.click('#dlg-nueva-int label:has(input[value="One-to-one"])');
  await page.fill('#ni-titulo', 'One-to-one de seguimiento');
  await page.check('#ni-personas label:has-text("Marta Soler") input');
  await page.click('#dlg-nueva-int button[type=submit]');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.matches('[data-borr="nota"]'));
  ok(true, 'Al crearla, el cursor queda listo para escribir la primera nota');
  ok((await page.textContent('.det-meta')).includes('registrado por Ana'), 'Se ve quién la registró');

  // Repintado sin perder lo que escribes
  await page.keyboard.type('Quiere formación en idiomas');
  await page.evaluate(async () => (await import('./js/core/store.js')).save('hotel', 'hot_303', { codigo: '303', nombre: 'Hotel Gamma', marca: 'Marca Dos', foco: false, contexto: 'cambio externo', ubicacion: null }));
  ok((await page.evaluate(() => document.activeElement?.value)) === 'Quiere formación en idiomas', 'Un cambio de datos mientras escribes no te quita el texto ni el foco');
  await page.click('[data-form="nota"] button[type=submit]');
  await page.waitForSelector('.nota');
  ok((await page.textContent('.nota .by')).startsWith('Ana'), 'Nota guardada con su autora');
  ok((await page.locator('.nota .tick, .nota [data-tick]').count()) === 0, 'Las notas no tienen estado');
  ok((await page.locator('[data-form="nota"]').count()) === 0, 'El formulario de nota se cierra tras guardar');

  const altaTarea = async (desc, resp, fecha) => {
    await page.click('[data-tarea-nueva]');
    await page.fill('[data-borr="tarea.descripcion"]', desc);
    await page.fill('[data-borr="tarea.responsable"]', resp);
    if (fecha) await page.fill('[data-borr="tarea.fechaPrevista"]', fecha);
    await page.click('[data-form="tarea"] button[type=submit]');
    await page.waitForSelector('[data-form="tarea"]', { state: 'detached' });
  };
  await page.click('[data-tarea-nueva]');
  await page.click('[data-form="tarea"] button[type=submit]');
  ok((await page.textContent('[data-err="tarea"]')).includes('Escribe qué hay que hacer'), 'Tarea vacía: avisa');
  await page.click('[data-cancelar="tarea"]');
  await altaTarea('Revisar cuadrante de verano', 'marta soler', iso(-1));
  await altaTarea('Preparar evaluación', 'Ana', iso(5));
  ok((await page.locator('.int-det .tarea').count()) === 2, 'Dos tareas en la interacción');
  const t1 = await page.evaluate(async () => (await import('./js/core/store.js')).list('tarea').find((t) => t.data.descripcion.startsWith('Revisar')).data);
  ok(t1.responsableId && t1.responsable === 'Marta Soler' && t1.registradoPor === 'Ana' && t1.estado === 'pendiente', 'Responsable enlazado a la persona (aunque se escriba en minúsculas)');
  ok((await page.textContent('.int-det .tarea:has-text("Revisar") .due')).startsWith('Venció'), 'Tarea vencida marcada');
  await page.waitForFunction(() => document.querySelector('.nav-v [data-badge="interacciones"]')?.textContent === '2');
  ok(true, 'Contador de pendientes en el menú: 2');
  ok((await page.textContent('.rail .grupo.vencidas h4')).includes('Vencidas · 1'), 'Carril: agrupadas (vencidas)');

  await page.click('.int-det .tarea:has-text("Preparar") [data-tick]');
  await page.waitForFunction(() => document.querySelector('.nav-v [data-badge="interacciones"]')?.textContent === '1');
  const t2 = await page.evaluate(async () => (await import('./js/core/store.js')).list('tarea').find((t) => t.data.descripcion.startsWith('Preparar')).data);
  ok(t2.estado === 'completada' && /^\d{4}-\d\d-\d\d$/.test(t2.fechaFin), 'Completar una tarea guarda su fecha de fin');
  ok((await page.locator('.int-det .tarea.done').count()) === 1, 'La tarea hecha se ve tachada');

  // Edición de una tarea
  await page.click('.int-det .tarea:has-text("Revisar") [data-tarea]');
  await page.waitForSelector('#dlg-tarea[open]');
  await page.fill('#tr-fecha', iso(2));
  await page.waitForFunction(() => document.querySelector('#tr-st')?.textContent === 'Guardado');
  await page.click('#dlg-tarea [data-close]');
  ok(!(await page.textContent('.int-det .tarea:has-text("Revisar") .due')).startsWith('Venció'), 'Tarea editada con guardado automático (ya no está vencida)');
  await shot(page, 'escritorio-claro-interacciones');

  // Otra interacción en Beta y filtrado
  await page.click('.ctx-chip[data-ctx="hot_202"]');
  await page.waitForFunction(() => document.querySelector('.view-head .sub')?.textContent.includes('Hotel Beta'));
  ok((await page.locator('.int-item').count()) === 0, 'Beta: sus interacciones (ninguna aún)');
  await page.click('[data-nueva]');
  await page.click('#dlg-nueva-int button[type=submit]');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });
  await page.click('[data-cancelar="nota"]');
  await altaTarea('Llamar a mantenimiento', '', '');
  ok((await page.locator('.int-item').count()) === 1, 'Beta: una interacción');
  ok((await page.textContent('.nav-v [data-badge="interacciones"]')) === '1', 'Contador de Beta: 1');
  await page.click('.ctx-chip[data-ctx=""]');
  await page.waitForFunction(() => document.querySelectorAll('.int-item').length === 2);
  ok((await page.textContent('.nav-v [data-badge="interacciones"]')) === '2', 'Con «Todos»: todas las interacciones y todos los pendientes');
  ok((await page.locator('.rail .tarea .m:has-text("Hotel Beta")').count()) === 1, 'Con «Todos», cada tarea dice su hotel');
  await page.click('.ctx-chip[data-ctx="hot_101"]');
  await page.waitForFunction(() => document.querySelectorAll('.int-item').length === 1);
  ok(true, 'Alfa: solo las de Alfa');

  // Ficha del hotel con todo
  await page.click('.nav-v a[data-tab=hoteles]');
  await page.waitForSelector('.ficha-grid');
  ok((await page.locator('.sec-pend .tarea').count()) === 1, 'Ficha: lo pendiente del hotel');
  ok((await page.locator('.sec-per [data-per]').count()) === 2, 'Ficha: las personas del hotel');
  ok((await page.locator('.sec-int .mini-int').count()) === 1, 'Ficha: últimas interacciones');
  await page.fill('#hf-ctx', 'Temporada alta; plantilla de refuerzo');
  await page.waitForFunction(() => document.querySelector('#hf-ctx-st')?.textContent === 'Guardado');
  ok(true, 'Contexto del hotel con guardado automático');
  await page.click('.sec-int .mini-int');
  await page.waitForSelector('.int-item.on');
  ok(page.url().endsWith('#interacciones'), 'Desde la ficha se abre la interacción');
  await page.click('.nav-v a[data-tab=hoteles]');
  await page.waitForSelector('.ficha-grid');
  await shot(page, 'escritorio-claro-ficha');

  // Persona: lo pendiente a su cargo
  await page.click('.sec-per [data-per]:has-text("Marta")');
  await page.waitForSelector('#dlg-per[open] .mini-int');
  ok((await page.locator('#dlg-per .tarea').count()) === 1, 'Ficha de persona: lo pendiente a su cargo');
  ok((await page.locator('#dlg-per .mini-int').count()) === 1, 'Ficha de persona: sus interacciones');
  await page.click('#dlg-per [data-close]');

  // La Agenda ya no existe: un enlace antiguo lleva al inicio (Hoteles)
  ok((await page.locator('[data-tab=agenda]').count()) === 0, 'Sin pestaña Agenda');
  await page.evaluate(() => (location.hash = '#agenda'));
  await page.waitForFunction(() => location.hash === '#hoteles');
  ok(true, 'Un enlace antiguo a la Agenda lleva a Hoteles');

  // Rejilla con «Todos» y modo oscuro
  await page.click('.nav-v a[data-tab=hoteles]');
  await page.click('.ctx-chip[data-ctx=""]');
  await page.waitForSelector('.grid-hotels');
  ok((await page.textContent('[data-hotel="hot_101"]')).includes('2 personas'), 'Rejilla: cuántas personas tiene cada hotel');
  await shot(page, 'escritorio-claro-hoteles');
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await page.click('.ctx-chip[data-ctx="hot_101"]');
  await page.click('.nav-v a[data-tab=interacciones]');
  await page.waitForSelector('.int-det .tarea');
  await shot(page, 'escritorio-oscuro-interacciones');
  const l = await legible(page);
  ok(l.minFont >= 13, `Escritorio: texto mínimo ${l.minFont}px`);

  // Escritorio estrecho (sin carril): conmutador «Lo pendiente»
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForFunction(() => !document.querySelector('.rail'));
  await page.click('.int-modo label:has(input[value=pendiente])');
  await page.waitForSelector('.int-main .tarea');
  ok(true, 'Sin carril: «Lo pendiente» como vista aparte');
  await page.click('.int-modo label:has(input[value=lista])');
  await ctx.close();

  // ── Móvil ───────────────────────────────────────────────────────────────
  for (const scheme of ['light', 'dark']) {
    const m = await browser.newContext({ ...devices['Pixel 7'], colorScheme: scheme, geolocation: ALFA, permissions: ['geolocation'] });
    const mp = await m.newPage();
    watchErrors(mp, errors);
    await mp.goto(BASE + '#hoteles');
    await bienvenida(mp);
    await seedHoteles(mp, true);
    await mp.evaluate(async () => {
      const s = await import('./js/core/store.js');
      const p = await s.save('persona', null, { nombre: 'Laura Vidal', contacto: '', contexto: '' });
      await s.save('asignacion', null, { personaId: p.id, hotelId: 'hot_101', puesto: 'Gobernanta', departamento: 'Pisos', desde: '2026-01-01', hasta: '' });
    });
    await mp.reload();
    await esperarChip(mp, 'Hotel Alfa');
    ok(true, `Móvil (${scheme}): al abrir la app elige el hotel en el que estás`);
    ok(await mp.locator('.fab').isVisible(), `Móvil (${scheme}): botón flotante «Interacción»`);
    await shot(mp, `movil-${scheme}-ficha`);
    let l = await legible(mp);
    ok(l.overflow <= 0 && l.minFont >= 13, `Móvil (${scheme}) ficha: sin desbordamiento (${l.overflow}px), texto mínimo ${l.minFont}px`);

    await mp.click('.fab');
    await mp.waitForSelector('#dlg-nueva-int[open]');
    ok((await mp.inputValue('#ni-hotel')) === 'hot_101', `Móvil (${scheme}): la interacción nace en el hotel en el que estás`);
    await mp.check('#ni-personas input[value]');
    await mp.click('#dlg-nueva-int button[type=submit]');
    await mp.waitForSelector('#dlg-int.full[open]');
    await mp.waitForFunction(() => document.activeElement?.matches('#dlg-int [data-borr="nota"]'));
    const w = await mp.evaluate(() => [document.querySelector('#dlg-int').getBoundingClientRect().width, innerWidth]);
    ok(w[0] === w[1], `Móvil (${scheme}): detalle a pantalla completa, listo para escribir`);
    await mp.keyboard.type('Pide reforzar el turno de tarde');
    await mp.click('#dlg-int [data-form="nota"] button[type=submit]');
    await mp.waitForSelector('#dlg-int .nota');
    await mp.click('#dlg-int [data-tarea-nueva]');
    await mp.fill('#dlg-int [data-borr="tarea.descripcion"]', 'Revisar turnos de tarde');
    await mp.fill('#dlg-int [data-borr="tarea.responsable"]', 'Laura Vidal');
    await mp.click('#dlg-int [data-form="tarea"] button[type=submit]');
    await mp.waitForSelector('#dlg-int .tarea');
    await shot(mp, `movil-${scheme}-detalle`);
    l = await legible(mp);
    ok(l.minFont >= 13, `Móvil (${scheme}) detalle: texto mínimo ${l.minFont}px`);
    await mp.click('#dlg-int [data-close]');
    await mp.click('.nav-h a[data-tab=interacciones]');
    await mp.waitForSelector('.int-item');
    ok((await mp.textContent('.nav-h [data-badge="interacciones"]')) === '1', `Móvil (${scheme}): contador de pendientes en la pestaña`);
    await shot(mp, `movil-${scheme}-interacciones`);
    await mp.click('.int-modo label:has(input[value=pendiente])');
    await mp.waitForSelector('.pend-list .tarea');
    await mp.click('.pend-list [data-tick]');
    await mp.waitForSelector('.pend-list', { state: 'detached' });
    ok((await mp.locator('[data-badge="interacciones"]:not([hidden])').count()) === 0, `Móvil (${scheme}): completar desde «Lo pendiente»`);
    await mp.click('.int-modo label:has(input[value=lista])');
    await mp.click('.int-item');
    await mp.waitForSelector('#dlg-int.full[open] .nota');
    ok(true, `Móvil (${scheme}): tocar una interacción la abre a pantalla completa`);
    await mp.click('#dlg-int [data-close]');
    await mp.click('.nav-h a[data-tab=personas]');
    await mp.waitForSelector('.per-row');
    await shot(mp, `movil-${scheme}-personas`);
    l = await legible(mp);
    ok(l.overflow <= 0 && l.minFont >= 13, `Móvil (${scheme}) personas: sin desbordamiento (${l.overflow}px), texto mínimo ${l.minFont}px`);
    await m.close();
  }

  // ── Sin permiso de ubicación: no lo pide al abrir ───────────────────────
  const np = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pp = await np.newPage();
  watchErrors(pp, errors);
  await pp.goto(BASE);
  await bienvenida(pp);
  await seedHoteles(pp, true);
  await pp.reload();
  await pp.waitForSelector('[data-ctx-loc]');
  ok((await chipOn(pp)) === 'Todos', 'Sin permiso de ubicación: no lo pide al abrir y muestra «Todos»');
  await np.close();

  ok(errors.length === 0, `Sin errores en consola ${errors.join(' | ')}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
