// Pruebas de la fase 1 (hotel en contexto y zona de hotel, ficha del hotel, Personas, Interacciones). Uso:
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
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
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
    // Esta suite prueba la ubicación y el selector: el aviso «¿Registrar la visita de hoy?» se prueba en visita.test.js.
    await s.setMeta('visitaNoPreguntar', { fecha: new Date().toLocaleDateString('sv-SE'), ids: ['hot_101', 'hot_202', 'hot_303'] });
  }, { conUbicacion, ALFA, BETA });

// Hotel elegido según el selector de la barra: el nombre del hotel o «Todos».
const leerElegido = () => {
  const z = document.querySelector('#zona');
  return z?.dataset.modo === 'hotel' ? z.querySelector('.sel-nm')?.textContent.trim() : z?.dataset.modo === 'todos' ? 'Todos' : null;
};
const elegido = (page) => page.evaluate(leerElegido);
const esperarElegido = (page, nombre) => page.waitForFunction(`(${leerElegido})() === ${JSON.stringify(nombre)}`, null, { timeout: 5000 });
/** Elige un hotel (o «Todos» con id vacío) desde la lista del selector. */
async function elegir(page, id) {
  await page.click('#zona .sel-btn');
  await page.click(`#dlg-elegir [data-ctx="${id || ''}"]`);
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });
}
/** Abre la ficha de un hotel desde la lista del selector (el lápiz de su fila). */
async function ficha(page, id) {
  await page.click('#zona .sel-btn');
  await page.click(`#dlg-elegir [data-ficha="${id}"]`);
  await page.waitForSelector('#dlg-hotel[open]');
}
/** Lee algo de la lista del selector y la cierra. */
async function enLista(page, fn) {
  await page.click('#zona .sel-btn');
  await page.waitForSelector('#dlg-elegir[open]');
  const r = await fn();
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });
  return r;
}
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
  await page.goto(BASE);
  await bienvenida(page);
  ok(
    (await page.locator('#zona [data-hotel-nuevo]').isVisible()) && (await page.locator('#vacia [data-hotel-nuevo]').isVisible()),
    'Sin hoteles: el selector y la bienvenida invitan a darlos de alta',
  );
  await seedHoteles(page, false);
  await page.waitForFunction(() => document.querySelector('#zona')?.dataset.modo === 'todos');
  ok((await page.textContent('#zona .sel-nm')).trim() === 'Todos los hoteles', 'Selector con «Todos los hoteles»');
  ok((await enLista(page, () => page.locator('#dlg-elegir .eh-row[data-ctx]:not(.todos)').count())) === 3, 'La lista del selector: «Todos» y los tres hoteles');
  ok((await elegido(page)) === 'Todos', 'Sin ubicaciones guardadas: «Todos»');
  ok((await page.locator('[data-zona-loc]').count()) === 0, 'Sin ubicaciones guardadas no aparece el botón de ubicación');

  // Ficha del hotel y ubicación pegada desde Google Maps
  await elegir(page, 'hot_101');
  await esperarElegido(page, 'Hotel Alfa');
  ok(true, 'Elegir un hotel de la lista lo pone en contexto: el selector lo dice');
  ok((await page.locator('#zona .sel-acc:not(.sel-visita)').count()) === 0, 'Sin ubicación guardada: no hay «Cómo llegar»');
  await ficha(page, 'hot_101');
  await page.fill('#ht-coords', 'esto no son coordenadas');
  await page.click('[data-ubi-pegar]');
  ok((await page.textContent('#ht-ubi-err')).includes('No reconozco'), 'Coordenadas incorrectas: avisa');
  await page.fill('#ht-coords', '41.38510, 2.17340');
  await page.click('[data-ubi-pegar]');
  await page.waitForFunction(() => document.querySelector('#ht-ubi')?.textContent.includes('41.38510, 2.17340'));
  ok(true, 'Ubicación guardada pegando «41.38510, 2.17340»');
  await page.click('#dlg-hotel [data-close]');
  await page.waitForFunction(() => document.querySelector('#zona .sel-meta')?.textContent.includes('Estás aquí'));
  ok(true, 'Con la ubicación guardada, el selector dice «Estás aquí»');
  ok((await page.getAttribute('#zona a.sel-acc', 'href')).endsWith('destination=41.3851,2.1734'), 'Con ubicación: «Cómo llegar» al lado del selector');
  ok((await enLista(page, () => page.locator('#dlg-elegir [data-eh-loc]').count())) === 1, 'Aparece el botón de ubicación (en la lista)');

  // Beta con un enlace de Google Maps
  await elegir(page, 'hot_202');
  await esperarElegido(page, 'Hotel Beta');
  await ficha(page, 'hot_202');
  await page.fill('#ht-coords', 'https://www.google.com/maps/place/Hotel/@41.4030,2.1700,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d41.4036!4d2.1744');
  await page.click('[data-ubi-pegar]');
  await page.waitForFunction(() => document.querySelector('#ht-ubi')?.textContent.includes('41.40360, 2.17440'));
  ok(true, 'Ubicación leída de un enlace de Google Maps (marcador, no el centro del mapa)');
  await page.click('#dlg-hotel [data-close]');

  // Elección manual: se respeta aunque estés en otro hotel…
  ok((await elegido(page)) === 'Hotel Beta', 'Elección manual (Beta) estando en Alfa: se respeta');
  await page.reload();
  await page.waitForSelector('#zona[data-modo="hotel"]');
  await localizar(page);
  ok((await elegido(page)) === 'Hotel Beta', 'Tras recargar sigue tu elección manual');
  // …hasta que llegas a un hotel distinto
  await elegir(page, 'hot_303');
  await esperarElegido(page, 'Hotel Gamma');
  await ctx.setGeolocation(BETA);
  await localizar(page);
  await esperarElegido(page, 'Hotel Beta');
  ok(true, 'Al llegar a otro hotel (Beta) cambia solo');
  await ctx.setGeolocation(LEJOS);
  await localizar(page);
  await esperarElegido(page, 'Todos');
  ok(true, 'Lejos de todos los hoteles: «Todos»');
  await ctx.setGeolocation(CERCA_ALFA);
  await localizar(page);
  await page.waitForTimeout(200);
  ok((await elegido(page)) === 'Todos', 'Cerca de un hotel (a unos 900 m) pero no en él: sigue «Todos»');
  const filas900 = await enLista(page, () =>
    page.$$eval('#dlg-elegir .eh-row[data-ctx]:not(.todos)', (xs) => Object.fromEntries(xs.map((x) => [x.dataset.ctx, x.querySelector('.eh-dist')?.textContent.trim() ?? ''])))
  );
  ok(/^a \d{3} m$/.test(filas900.hot_101), `A 900 m, la fila del hotel dice a cuánto está, no «Estás aquí» («${filas900.hot_101}»)`);
  ok(/^a \d+(,\d)? km$/.test(filas900.hot_202), `Y la de otro hotel, en km («${filas900.hot_202}»)`);
  ok(filas900.hot_303 === 'Sin ubicación', 'Un hotel sin ubicación guardada lo dice');
  ok((await page.locator('#zona [data-zona-loc]').count()) === 1, 'Con «Todos», el botón de ubicación sale al lado del selector');
  await ctx.setGeolocation(ALFA);
  await page.click('[data-zona-loc]');
  await esperarElegido(page, 'Hotel Alfa');
  ok((await page.textContent('#zona .sel-meta')).includes('Estás aquí'), 'Botón de ubicación: vuelve al hotel en el que estás');
  const meta = await page.evaluate(async () => (await import('./js/core/store.js')).getMeta('contexto'));
  ok(meta.modo === 'auto' && !('lat' in meta) && !('pos' in meta), 'La posición no se guarda; solo el hotel elegido');

  // ── Personas (en contexto Alfa) ─────────────────────────────────────────
  await page.click('.tabs a[data-tab=personas]');
  await page.waitForSelector('.view-head h1:has-text("Personas")');
  const altaPersona = async (nombre, hotelId, puesto, dep, genero = '') => {
    await page.click('.view-head [data-per-nueva]');
    await page.waitForSelector('#dlg-nueva-per[open]');
    await page.fill('#pp-nombre', nombre);
    if (hotelId) await page.selectOption('#pp-hotel', hotelId);
    await page.fill('#pp-puesto', puesto);
    await page.fill('#pp-dep', dep);
    if (genero) await page.selectOption('#pp-genero', genero);
    await page.click('#dlg-nueva-per button[type=submit]');
  };
  await altaPersona('Marta Soler', null, 'Jefa de recepción', 'Recepción', 'mujer');
  await page.waitForSelector('#dlg-nueva-per', { state: 'detached' });
  await altaPersona('Jordi Puig', 'hot_202', 'Jefe de mantenimiento', 'Mantenimiento');
  await page.waitForSelector('#dlg-nueva-per', { state: 'detached' });
  const gAlta = await page.evaluate(async () => (await import('./js/core/store.js')).list('persona').map((p) => `${p.data.nombre}=${p.data.genero || '-'}`).sort().join(' '));
  ok(gAlta === 'Jordi Puig=- Marta Soler=mujer', `Alta de persona: el género es opcional (${gAlta})`);
  await altaPersona('marta soler', null, '', '');
  ok((await page.textContent('#pp-err')).includes('Ya tienes a Marta Soler'), 'Nombre repetido: avisa antes de duplicar');
  await page.click('#dlg-nueva-per [data-close]');
  ok((await page.locator('.per-row').count()) === 1, 'En Alfa solo sale quien está en Alfa');
  ok((await page.textContent('.per-row .m')).includes('Jefa de recepción · Recepción'), 'Puesto y departamento en la lista');
  await elegir(page, '');
  await page.waitForFunction(() => document.querySelectorAll('.per-row').length === 2);
  ok((await page.textContent('[data-per]:has-text("Jordi") .m')).includes('Hotel Beta'), 'Con «Todos» salen todos, con su hotel');

  // Cambio de hotel con histórico
  await page.click('[data-per]:has-text("Jordi")');
  await page.waitForSelector('#dlg-per[open]');
  ok(!(await page.isVisible('#dlg-per [data-cambiar]')), 'Ficha: hotel y puesto, plegado al final');
  await page.click('#dlg-per .per-puesto > summary');
  await page.click('#dlg-per [data-cambiar]');
  await page.waitForSelector('#dlg-cambio[open]');
  await page.selectOption('#dlg-cambio #pp-hotel', 'hot_101');
  await page.fill('#dlg-cambio #pp-puesto', 'Subdirector');
  await page.fill('#dlg-cambio #pp-dep', 'Dirección');
  await page.click('#dlg-cambio button[type=submit]');
  await page.waitForSelector('#dlg-cambio', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('#dlg-per .puesto')?.textContent.includes('Hotel Alfa'));
  ok((await page.textContent('#dlg-per .puesto')).includes('Subdirector · Dirección'), 'Cambio de hotel: nuevo hotel y puesto');
  ok((await page.textContent('#dlg-per .historial')).includes('Hotel Beta · Jefe de mantenimiento'), 'El hotel anterior queda en el histórico');
  ok((await page.textContent('#dlg-per .per-hero .per-pu')) === 'Subdirector · Dirección', 'La cabecera de la ficha sigue el cambio');
  ok(!(await page.isVisible('#pf-contexto')), 'La ficha se abre para leer');
  await page.click('#dlg-per [data-per-recordar]');
  await page.fill('#pf-contexto', 'Muy resolutivo');
  await page.waitForFunction(() => document.querySelector('#pf-contexto-st')?.textContent === 'Guardado');
  ok(true, '«Para recordar» con guardado automático');
  await page.click('#dlg-per [data-per-hecho]');
  ok((await page.textContent('#dlg-per .per-recordar p')) === 'Muy resolutivo' && !(await page.isVisible('#pf-contexto')), '«Hecho»: vuelve a la ficha, con «Para recordar»');
  await shot(page, 'escritorio-claro-persona');
  await page.click('#dlg-per [data-close]');
  await elegir(page, 'hot_101');
  await page.waitForFunction(() => document.querySelectorAll('.per-row').length === 2);
  ok(true, 'Tras el cambio, Jordi sale en Alfa');
  await shot(page, 'escritorio-claro-personas');

  // ── Interacciones (Alfa) ────────────────────────────────────────────────
  await page.click('.tabs a[data-tab=interacciones]');
  await page.waitForSelector('.int-layout');
  ok((await page.locator('.rail').count()) === 1, 'Pantalla ancha: carril con lo pendiente');
  await page.click('[data-nueva]');
  await page.waitForSelector('#dlg-nueva-int[open]');
  const ctxTxt = await page.textContent('#ni-ctx');
  ok(ctxTxt.startsWith('Hotel Alfa · hoy, ') && (await page.inputValue('#ni-hotel')) === 'hot_101' && !(await page.isVisible('#ni-hotel')), `Nueva interacción: el hotel en contexto, hoy y la hora en una línea, sin desplegar los campos («${ctxTxt}»)`);
  ok(
    (await page.$$eval('#dlg-nueva-int input[name="ni-tipo"]', (xs) => xs.map((x) => x.value))).join('|') === 'Individual|Briefing|Grupal|Visita' &&
      (await page.isChecked('#dlg-nueva-int input[name="ni-tipo"][value="Individual"]')),
    'Cuatro tipos (Individual, Briefing, Grupal y Visita), con «Individual» marcado',
  );
  ok((await page.inputValue('#dlg-nueva-int #ni-titulo')) === '', 'Asunto opcional, vacío de entrada');
  ok((await page.locator('#ni-personas .pick-row').count()) === 2, 'Propone a las personas del hotel');
  await page.click('#ni-personas label:has-text("Marta Soler") input');
  ok((await page.textContent('#ni-chips')).includes('Marta Soler') && (await page.locator('#ni-personas .pick-row').count()) === 1, 'Marta sube arriba, como chip, y sale de la lista');
  ok((await page.getAttribute('#ni-titulo', 'placeholder')) === 'Individual con Marta Soler', 'El asunto propone el automático según con quién');
  ok(await page.evaluate(() => !!(document.querySelector('.ni-quien').compareDocumentPosition(document.querySelector('#ni-titulo')) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(document.querySelector('#ni-titulo').compareDocumentPosition(document.querySelector('#ni-nota')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'El asunto, entre «Con quién» y la nota');
  await page.click('[data-ni-cambiar]');
  ok(await page.isVisible('#ni-fecha'), '«Cambiar» despliega fecha, hora y hotel');
  await page.fill('#ni-hora', '09:15');
  ok((await page.textContent('#ni-ctx')) === 'Hotel Alfa · hoy, 09:15', 'La línea de arriba sigue lo que cambias');
  await page.fill('#ni-nota', 'Quiere formación en idiomas');
  await page.click('#dlg-nueva-int button[type=submit]');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });
  await page.waitForSelector('.toast.con-accion:has-text("Interacción guardada")');
  const creada = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const i = s.list('interaccion')[0];
    return { tipo: i.data.tipo, hora: i.data.hora, titulo: i.data.titulo, notas: s.list('nota').filter((n) => n.data.interaccionId === i.id).map((n) => n.data.texto) };
  });
  ok(creada.tipo === 'Individual' && creada.hora === '09:15' && creada.titulo === '' && creada.notas.join() === 'Quiere formación en idiomas', 'Se guarda con su nota, en una sola pantalla');
  ok((await page.textContent('.toast.con-accion:has-text("Interacción guardada") .toast-btn')) === 'Ver', 'El aviso trae «Ver»');
  await page.click('.toast.con-accion:has-text("Interacción guardada") .toast-btn');
  await page.waitForSelector('.int-det h2');
  ok((await page.textContent('.int-det h2')) === 'Individual con Marta Soler', '«Ver» la abre; asunto automático: «Individual con Marta Soler»');
  ok((await page.textContent('.det-meta')).includes('registrado por Ana'), 'Se ve quién la registró');
  ok((await page.textContent('.int-item .l3')) === 'Marta Soler · Jefa de recepción', 'En la lista: con quién y su puesto');

  // Repintado sin perder lo que escribes
  await page.click('[data-nota-nueva]');
  await page.keyboard.type('Y mentoring para su segundo');
  await page.evaluate(async () => (await import('./js/core/store.js')).save('hotel', 'hot_303', { codigo: '303', nombre: 'Hotel Gamma', marca: 'Marca Dos', foco: false, contexto: 'cambio externo', ubicacion: null }));
  ok((await page.evaluate(() => document.activeElement?.value)) === 'Y mentoring para su segundo', 'Un cambio de datos mientras escribes no te quita el texto ni el foco');
  await page.click('[data-form="nota"] button[type=submit]');
  await page.waitForFunction(() => document.querySelectorAll('.nota').length === 2);
  ok((await page.textContent('.nota .by')).startsWith('Ana'), 'Nota guardada con su autora');
  ok((await page.locator('.nota .tick, .nota [data-tick]').count()) === 0, 'Las notas no tienen estado');
  ok((await page.locator('[data-form="nota"]').count()) === 0, 'El formulario de nota se cierra tras guardar');

  const altaTarea = async (desc, fecha) => {
    await page.click('[data-tarea-nueva]');
    ok((await page.locator('[data-form="tarea"] input').count()) === 2, `Nueva tarea: qué y fecha, sin responsable (${desc})`);
    await page.fill('[data-borr="tarea.descripcion"]', desc);
    if (fecha) await page.fill('[data-borr="tarea.fechaPrevista"]', fecha);
    await page.click('[data-form="tarea"] button[type=submit]');
    await page.waitForSelector('[data-form="tarea"]', { state: 'detached' });
  };
  await page.click('[data-tarea-nueva]');
  await page.click('[data-form="tarea"] button[type=submit]');
  ok((await page.textContent('[data-err="tarea"]')).includes('Escribe qué hay que hacer'), 'Tarea vacía: avisa');
  await page.click('[data-cancelar="tarea"]');
  await altaTarea('Revisar cuadrante de verano', iso(-1));
  await altaTarea('Preparar evaluación', iso(5));
  ok((await page.locator('.int-det .tarea').count()) === 2, 'Dos tareas en la interacción');
  const t1 = await page.evaluate(async () => (await import('./js/core/store.js')).list('tarea').find((t) => t.data.descripcion.startsWith('Revisar')).data);
  ok(!('responsable' in t1) && !('responsableId' in t1) && t1.registradoPor === 'Ana' && t1.estado === 'pendiente', 'Se guarda sin responsable, con quién la registró');
  ok(!(await page.textContent('.int-det .tarea')).includes('Resp.'), 'La fila de tarea ya no habla de responsable');
  ok((await page.textContent('.int-det .tarea:has-text("Revisar") .due')).startsWith('Venció'), 'Tarea vencida marcada');
  await page.waitForFunction(() => document.querySelector('.tabs [data-badge="interacciones"]')?.textContent === '2');
  ok(true, 'Contador de pendientes en el menú: 2');
  ok((await page.textContent('.rail .grupo.vencidas h4')).includes('Vencidas · 1'), 'Carril: agrupadas (vencidas)');

  await page.click('.int-det .tarea:has-text("Preparar") [data-tick]');
  await page.waitForFunction(() => document.querySelector('.tabs [data-badge="interacciones"]')?.textContent === '1');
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
  await elegir(page, 'hot_202');
  await esperarElegido(page, 'Hotel Beta');
  await page.waitForFunction(() => document.querySelector('.rail h2')?.textContent.includes('Hotel Beta'));
  ok((await page.locator('.int-item').count()) === 0, 'Beta: sus interacciones (ninguna aún)');
  await page.click('[data-nueva]');
  await page.click('#dlg-nueva-int button[type=submit]');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });
  await page.waitForSelector('.int-det [data-tarea-nueva]');
  await altaTarea('Llamar a mantenimiento', '', '');
  ok((await page.locator('.int-item').count()) === 1, 'Beta: una interacción');
  ok((await page.textContent('.tabs [data-badge="interacciones"]')) === '1', 'Contador de Beta: 1');
  await elegir(page, '');
  await page.waitForFunction(() => document.querySelectorAll('.int-item').length === 2);
  ok((await page.textContent('.tabs [data-badge="interacciones"]')) === '2', 'Con «Todos»: todas las interacciones y todos los pendientes');
  ok((await page.locator('.rail .tarea .m:has-text("Hotel Beta")').count()) === 1, 'Con «Todos», cada tarea dice su hotel');
  await elegir(page, 'hot_101');
  await page.waitForFunction(() => document.querySelectorAll('.int-item').length === 1);
  ok(true, 'Alfa: solo las de Alfa');

  // Ficha del hotel: contexto con guardado automático
  await ficha(page, 'hot_101');
  await page.fill('#hf-ctx', 'Temporada alta; plantilla de refuerzo');
  await page.waitForFunction(() => document.querySelector('#hf-ctx-st')?.textContent === 'Guardado');
  ok(true, 'Contexto del hotel con guardado automático');
  await shot(page, 'escritorio-claro-ficha');
  await page.click('#dlg-hotel [data-close]');
  const ctxHotel = await page.evaluate(async () => (await import('./js/core/store.js')).get('hot_101').data.contexto);
  ok(ctxHotel === 'Temporada alta; plantilla de refuerzo', 'El contexto queda guardado en el hotel');

  // Persona: lo pendiente de sus interacciones
  await page.click('.tabs a[data-tab=personas]');
  await page.click('.per-list [data-per]:has-text("Marta")');
  await page.waitForSelector('#dlg-per[open] .mini-int');
  ok((await page.locator('#dlg-per .tarea').count()) === 1, 'Ficha de persona: lo pendiente de sus interacciones');
  ok((await page.locator('#dlg-per .mini-int').count()) === 1, 'Ficha de persona: sus interacciones');
  await page.click('#dlg-per [data-close]');

  // La Agenda ya no existe: un enlace antiguo lleva al inicio (Personas)
  ok((await page.locator('[data-tab=agenda]').count()) === 0, 'Sin pestaña Agenda');
  await page.evaluate(() => (location.hash = '#agenda'));
  await page.waitForFunction(() => location.hash === '#personas');
  ok(true, 'Un enlace antiguo a la Agenda lleva a Personas');

  // Lista con «Todos» y modo oscuro
  await elegir(page, '');
  await esperarElegido(page, 'Todos');
  await page.click('#zona .sel-btn');
  await page.waitForSelector('#dlg-elegir[open]');
  ok((await page.textContent('#dlg-elegir [data-ctx="hot_101"] .eh-dist.aqui')).trim() === 'Estás aquí', 'Lista: el hotel en el que estás dice «Estás aquí»');
  ok((await page.locator('#dlg-elegir [data-eh-dist]').count()) === 0, 'Sabiendo dónde estás, no ofrece mirarlo');
  await shot(page, 'escritorio-claro-hoteles');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await elegir(page, 'hot_101');
  await page.click('.tabs a[data-tab=interacciones]');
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
    await mp.goto(BASE);
    await bienvenida(mp);
    await seedHoteles(mp, true);
    await mp.evaluate(async () => {
      const s = await import('./js/core/store.js');
      const p = await s.save('persona', null, { nombre: 'Laura Vidal', contacto: '', contexto: '' });
      await s.save('asignacion', null, { personaId: p.id, hotelId: 'hot_101', puesto: 'Gobernanta', departamento: 'Pisos', desde: '2026-01-01', hasta: '' });
    });
    await mp.reload();
    await esperarElegido(mp, 'Hotel Alfa');
    ok(true, `Móvil (${scheme}): al abrir la app elige el hotel en el que estás`);
    ok(await mp.locator('.fab[data-action="nueva-int"]').isVisible(), `Móvil (${scheme}): botón flotante «Interacción»`);
    await shot(mp, `movil-${scheme}-inicio`);
    let l = await legible(mp);
    ok(l.overflow <= 0 && l.minFont >= 13, `Móvil (${scheme}) inicio: sin desbordamiento (${l.overflow}px), texto mínimo ${l.minFont}px`);

    await mp.click('.fab[data-action="nueva-int"]');
    await mp.waitForSelector('#dlg-nueva-int[open]');
    ok((await mp.inputValue('#ni-hotel')) === 'hot_101' && (await mp.textContent('#ni-ctx')).startsWith('Hotel Alfa · hoy'), `Móvil (${scheme}): la interacción nace en el hotel en el que estás`);
    const aLaVista = await mp.evaluate(() => {
      const r = document.querySelector('#dlg-nueva-int .ni-pie button').getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    });
    ok(aLaVista, `Móvil (${scheme}): «Guardar» se ve sin bajar`);
    await mp.click('#ni-personas input[value]');
    await mp.fill('#ni-nota', 'Pide reforzar el turno de tarde');
    await mp.click('[data-ni-tarea-nueva]');
    await mp.keyboard.type('Revisar turnos de tarde');
    await mp.click('#ni-tareas .ni-op:has-text("1 semana")');
    await shot(mp, `movil-${scheme}-nueva`);
    l = await legible(mp);
    ok(l.overflow <= 0 && l.minFont >= 13, `Móvil (${scheme}) nueva interacción: sin desbordamiento (${l.overflow}px), texto mínimo ${l.minFont}px`);
    await mp.click('#dlg-nueva-int button[type=submit]');
    await mp.waitForSelector('#dlg-nueva-int', { state: 'detached' });
    await mp.click('.toast.con-accion:has-text("Interacción guardada · 1 tarea") .toast-btn');
    await mp.waitForSelector('#dlg-int.full[open] .tarea');
    const w = await mp.evaluate(() => [document.querySelector('#dlg-int').getBoundingClientRect().width, innerWidth]);
    ok(w[0] === w[1], `Móvil (${scheme}): «Ver» abre el detalle a pantalla completa`);
    ok((await mp.textContent('#dlg-int .nota .txt')) === 'Pide reforzar el turno de tarde', `Móvil (${scheme}): la nota escrita al crearla está guardada`);
    const prev = await mp.evaluate(async () => (await import('./js/core/store.js')).list('tarea').find((t) => t.data.descripcion === 'Revisar turnos de tarde')?.data.fechaPrevista);
    ok(limpio(await mp.textContent('#dlg-int .tarea')).includes('Revisar turnos de tarde') && prev === iso(7), `Móvil (${scheme}): y la tarea, para dentro de una semana (${prev})`);
    await shot(mp, `movil-${scheme}-detalle`);
    l = await legible(mp);
    ok(l.minFont >= 13, `Móvil (${scheme}) detalle: texto mínimo ${l.minFont}px`);
    await mp.click('#dlg-int [data-close]');
    await mp.click('.tabs a[data-tab=interacciones]');
    await mp.waitForSelector('.int-item');
    ok((await mp.textContent('.tabs [data-badge="interacciones"]')) === '1', `Móvil (${scheme}): contador de pendientes en la pestaña`);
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
    await mp.click('.tabs a[data-tab=personas]');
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
  await pp.waitForSelector('[data-zona-loc]');
  ok((await elegido(pp)) === 'Todos', 'Sin permiso de ubicación: no lo pide al abrir y muestra «Todos»');
  await pp.click('#zona .sel-btn');
  await pp.waitForSelector('#dlg-elegir[open]');
  ok((await pp.locator('#dlg-elegir .eh-dist').count()) === 0 && (await pp.isVisible('#dlg-elegir [data-eh-dist]')), 'Sin saber dónde estás: la lista ofrece «Ver a cuánto está cada hotel»');
  await np.grantPermissions(['geolocation']);
  await np.setGeolocation(LEJOS);
  await pp.click('#dlg-elegir [data-eh-dist]');
  await pp.waitForSelector('#dlg-elegir .eh-dist');
  const lejos = await pp.$$eval('#dlg-elegir .eh-dist', (xs) => xs.map((x) => x.textContent.trim()));
  ok(lejos.length === 3 && lejos.filter((t) => /^a \d+ km$/.test(t)).length === 2 && lejos.includes('Sin ubicación'), `Al tocarlo, la lista sigue abierta con la distancia de cada hotel (${lejos.join(', ')})`);
  ok((await pp.locator('#dlg-elegir [data-eh-dist]').count()) === 0, 'Y el aviso desaparece');
  await np.close();

  ok(errors.length === 0, `Sin errores en consola ${errors.join(' | ')}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
