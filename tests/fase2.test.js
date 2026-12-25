// Pruebas de la fase 2: dos dispositivos (PC y móvil) que se pasan archivos. Uso:
//   python3 -m http.server 8765 --bind 127.0.0.1   (desde la carpeta del proyecto)
//   node tests/fase2.test.js [carpeta-capturas]
// Todos los datos son ficticios.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { descargar, siPideContrasena, trasAbrir, leerArchivo, compartirBinario, cifrar, PW } = require('./cifrado-ayuda');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bcn-radar-'));

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) failures++;
};
const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
function watchErrors(page, bag, quien) {
  page.on('pageerror', (e) => bag.push(`${quien} pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && bag.push(`${quien} console: ${m.text()}`));
}

// Sin «Guardar como» ni «Abrir» del sistema (no se pueden manejar en pruebas): descarga y selector clásico.
// En el móvil, el menú de compartir se simula y guarda lo compartido.
const sinSelectores = () => {
  for (const k of ['showSaveFilePicker', 'showOpenFilePicker']) {
    try {
      delete Window.prototype[k];
    } catch {}
    try {
      delete window[k];
    } catch {}
  }
};
const compartirSimulado = compartirBinario;

const store = (page, fn, arg) => page.evaluate(fn, arg);
const estado = (page) => store(page, async () => (await import('./js/core/store.js')).syncStatus());
const huella = (page) =>
  store(page, async () => {
    const s = await import('./js/core/store.js');
    const { stableStringify } = await import('./js/core/ids.js');
    return stableStringify(s.allRecords().map(({ id, rev, deleted, data }) => ({ id, rev, deleted: !!deleted, data })).sort((a, b) => (a.id < b.id ? -1 : 1)));
  });
const dato = (page, id) => store(page, async (id) => (await import('./js/core/store.js')).getRaw(id), id);

async function bienvenida(page, autor, disp) {
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', autor);
  await page.fill('#bv-disp', disp);
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
}

async function abrirAjustes(page) {
  if (!(await page.locator('#dlg-ajustes[open]').count())) await page.click('#pill');
  await page.waitForSelector('#dlg-ajustes[open] [data-exportar]', { state: 'attached' });
  // La píldora abre Ajustes en Sincronizar; si veníamos de otra sección, se vuelve a ella.
  if (!(await page.isVisible('#dlg-ajustes [data-exportar]'))) await page.click('#dlg-ajustes [data-aj-sec="sync"]');
}
const cerrarAjustes = (page) => page.click('#dlg-ajustes > .dlg-head [data-close]');

async function exportarDescarga(page) {
  await abrirAjustes(page);
  const dl = await descargar(page, '#dlg-ajustes [data-exportar]');
  const p = path.join(DIR, dl.suggestedFilename());
  await dl.saveAs(p);
  await page.waitForFunction(() => document.querySelector('#dlg-ajustes .sync-state')?.textContent.includes('Todo exportado'));
  return p;
}

async function exportarCompartiendo(page) {
  await abrirAjustes(page);
  await page.evaluate(() => (window.__compartido = null));
  await page.click('#dlg-ajustes [data-exportar]');
  await siPideContrasena(page, PW, { timeout: 1500 });
  const c = await page.waitForFunction(() => window.__compartido).then((h) => h.jsonValue());
  const p = path.join(DIR, c.nombre);
  fs.writeFileSync(p, Buffer.from(c.b64, 'base64'));
  return p;
}

async function importar(page, archivo) {
  await abrirAjustes(page);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#dlg-ajustes [data-importar]')]);
  await fc.setFiles(archivo);
  await trasAbrir(page);
}
const resumen = (page) => page.textContent('#dlg-importar .dlg-body');
async function aplicar(page) {
  await page.click('#dlg-importar [data-aplicar]');
  await page.waitForSelector('#dlg-importar', { state: 'detached' });
}

/** Espera a que `fn` (asíncrona, en la página) devuelva algo cierto. waitForFunction no espera a las promesas. */
async function hasta(page, fn) {
  for (let i = 0; i < 160; i++) {
    if (await page.evaluate(fn)) return true;
    await page.waitForTimeout(50);
  }
  throw new Error(`Tiempo agotado esperando: ${fn}`);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ── Dos dispositivos ────────────────────────────────────────────────────
  const pcCtx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  await pcCtx.addInitScript(sinSelectores);
  const pc = await pcCtx.newPage();
  watchErrors(pc, errors, 'PC');
  await pc.goto(BASE);
  await bienvenida(pc, 'Ana', 'PC');

  const movCtx = await browser.newContext({ ...devices['Pixel 7'] });
  await movCtx.addInitScript(sinSelectores);
  await movCtx.addInitScript(compartirSimulado);
  const mov = await movCtx.newPage();
  watchErrors(mov, errors, 'Móvil');
  await mov.goto(BASE);
  await bienvenida(mov, 'Ana', 'Móvil');
  ok((await mov.locator('.empty [data-importar-datos]').count()) === 1, 'Dispositivo vacío: ofrece traer los datos de otro dispositivo');

  // PC: datos de partida
  await store(pc, async () => {
    const s = await import('./js/core/store.js');
    const h = (codigo, nombre, foco = false) => s.save('hotel', `hot_${Number(codigo)}`, { codigo, nombre, marca: '', foco, contexto: '', ubicacion: null });
    await h('0101', 'Hotel Alfa');
    await h('202', 'Hotel Beta', true);
    await h('303', 'Hotel Gamma');
    await s.save('persona', 'per_marta', { nombre: 'Marta Soler', contacto: '', contexto: '' });
    await s.save('asignacion', 'asg_marta', { personaId: 'per_marta', hotelId: 'hot_101', puesto: 'Jefa de recepción', departamento: 'Recepción', desde: '2026-01-01', hasta: '' });
    await s.save('interaccion', 'int_1', { fecha: '2026-12-18', hora: '10:00', hotelId: 'hot_101', personaIds: ['per_marta'], tipo: 'One-to-one', titulo: 'Seguimiento', registradoPor: 'Ana' });
    await s.save('nota', 'not_1', { interaccionId: 'int_1', texto: 'Quiere formación', registradoPor: 'Ana' });
    await s.save('tarea', 'tar_1', { interaccionId: 'int_1', descripcion: 'Revisar cuadrante', responsable: 'Marta Soler', responsableId: 'per_marta', fechaPrevista: '2026-12-30', estado: 'pendiente', fechaFin: '', registradoPor: 'Ana' });
  });
  let e = await estado(pc);
  ok(e.state === 'pending' && e.pending === 8, `PC 🟠: ${e.pending} cambios sin exportar`);

  // ── 1. Primera exportación (PC → móvil) ─────────────────────────────────
  const f1 = await exportarDescarga(pc);
  ok(/^bcn-radar_pc_\d{4}-\d\d-\d\d_\d{4}\.bcnr$/.test(path.basename(f1)), `Nombre del archivo: ${path.basename(f1)} (cifrado)`);
  ok(!fs.readFileSync(f1).includes('Hotel Alfa') && fs.readFileSync(f1).subarray(0, 4).toString() === 'BCNR', 'El archivo va cifrado: sin la contraseña no se lee nada');
  e = await estado(pc);
  ok(e.state === 'ok' && e.lastExportAt, 'PC 🟢 tras exportar («Todo exportado»)');
  const j1 = JSON.parse(await leerArchivo(f1));
  ok(j1.app === 'bcn-radar' && j1.count === 8 && j1.records.every((r) => !('pending' in r) && !('shared' in r)), 'El archivo lleva todos los registros, sin el estado local');
  await cerrarAjustes(pc);

  // Móvil: antes de importar, da de alta Gamma igual y Beta con otro nombre
  await store(mov, async () => {
    const s = await import('./js/core/store.js');
    await s.save('hotel', 'hot_303', { codigo: '303', nombre: 'Hotel Gamma', marca: '', foco: false, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_202', { codigo: '202', nombre: 'Hotel Beta Mar', marca: '', foco: true, contexto: '', ubicacion: null });
  });
  await importar(mov, f1);
  await mov.waitForSelector('#dlg-importar[open]');
  let txt = await resumen(mov);
  ok(/6\s*nuevos/.test(txt) && /1\s*sin cambios/.test(txt), 'Resumen: 6 nuevos y Gamma sin cambios (dado de alta igual en los dos)');
  ok(txt.includes('1 conflicto') && (await mov.locator('#dlg-importar .conf').count()) === 1, 'Beta con distinto nombre en cada dispositivo: 1 conflicto');
  ok((await mov.locator('#dlg-importar .conf legend').first().textContent()) === 'Nombre', 'El conflicto se resuelve campo a campo (Nombre)');
  const anchoDlg = await mov.evaluate(() => [document.querySelector('#dlg-importar').getBoundingClientRect().width, innerWidth]);
  ok(anchoDlg[0] === anchoDlg[1], 'Móvil: importación a pantalla completa');
  await shot(mov, 'movil-importar-conflicto');
  await mov.click('#dlg-importar .row-btns [data-close]');
  e = await estado(mov);
  ok(e.state === 'conflict' && e.conflicts === 1, 'Al dejarlo para luego: 🔴 conflicto por resolver');
  ok(!(await dato(mov, 'hot_101')), 'Mientras tanto no se ha importado nada');
  await mov.reload();
  await mov.waitForSelector('.top .pill');
  ok((await mov.textContent('.top .pill')).includes('Conflicto'), 'Tras recargar sigue el aviso 🔴 en la cabecera');
  await abrirAjustes(mov);
  await mov.click('#dlg-ajustes [data-resolver]');
  await mov.waitForSelector('#dlg-importar[open] .conf');
  await mov.check('#dlg-importar .conf input[data-campo="nombre"][value="remote"]');
  await shot(mov, 'movil-importar-resolver');
  await aplicar(mov);
  ok((await dato(mov, 'hot_202')).data.nombre === 'Hotel Beta', 'Conflicto resuelto con el nombre del PC');
  e = await estado(mov);
  ok(e.state === 'ok' && e.lastImportFrom === 'PC', 'Móvil 🟢, con la última importación «de PC»');
  ok((await mov.locator('#dlg-ajustes .copia-row').count()) === 1 && (await mov.textContent('#dlg-ajustes .copia-row')).includes('Antes de importar'), 'Copia de seguridad automática antes de importar');
  ok((await mov.getAttribute('#aj-tab-sync', 'aria-selected')) === 'true', 'La píldora abre Ajustes en Sincronizar');
  await cerrarAjustes(mov);
  await mov.click('.tabs a[data-tab=interacciones]');
  if ((await mov.getAttribute('#zona', 'data-modo')) === 'hotel') {
    await mov.click('#zona .sel-btn');
    await mov.click('#dlg-elegir [data-ctx=""]');
  }
  await mov.waitForSelector('.int-item');
  ok((await mov.textContent('.int-item')).includes('Seguimiento'), 'Móvil: la interacción del PC aparece');

  // ── 2. Cambios en paralelo que se combinan solos ────────────────────────
  await store(pc, async () => {
    const s = await import('./js/core/store.js');
    const t = s.get('tar_1');
    await s.save('tarea', 'tar_1', { ...t.data, descripcion: 'Revisar cuadrante y festivos' });
    const a = s.get('hot_101');
    await s.save('hotel', 'hot_101', { ...a.data, contexto: 'Temporada alta' });
    await s.save('persona', 'per_jordi', { nombre: 'Jordi Puig', contacto: '', contexto: '' });
    await s.save('tarea', 'tar_2', { interaccionId: 'int_1', descripcion: 'Preparar evaluación', responsable: 'Ana', responsableId: null, fechaPrevista: '', estado: 'pendiente', fechaFin: '', registradoPor: 'Ana' });
  });
  // Móvil: completa la tarea desde la pantalla, cambia la ubicación de Alfa, añade una nota y borra otra
  await mov.click('.int-item');
  await mov.waitForSelector('#dlg-int[open] [data-tick]');
  await mov.click('#dlg-int [data-tick]');
  await mov.waitForSelector('#dlg-int .tarea.done');
  await mov.click('#dlg-int [data-close]');
  await store(mov, async () => {
    const s = await import('./js/core/store.js');
    const a = s.get('hot_101');
    await s.save('hotel', 'hot_101', { ...a.data, ubicacion: { lat: 41.3851, lon: 2.1734 } });
    await s.save('nota', 'not_2', { interaccionId: 'int_1', texto: 'Pide reforzar el turno de tarde', registradoPor: 'Ana' });
    await s.remove('not_1');
  });
  ok((await dato(mov, 'not_1')).deleted === true, 'Borrar algo ya compartido deja marca de borrado');
  const f2 = await exportarCompartiendo(mov);
  ok(path.basename(f2).startsWith('bcn-radar_movil_'), 'Móvil: exporta por el menú de compartir (OneDrive)');
  await mov.waitForFunction(() => document.querySelector('.top .pill')?.textContent.includes('Al día'));
  ok(true, 'Móvil 🟢 tras compartir');
  await cerrarAjustes(mov);

  await importar(pc, f2);
  await pc.waitForSelector('#dlg-importar[open]');
  txt = await resumen(pc);
  ok(/1\s*nuevo/.test(txt) && /2\s*combinados/.test(txt) && /1\s*borrado/.test(txt) && !txt.includes('conflicto'), 'Resumen: 1 nuevo, 2 combinados, 1 borrado y ningún conflicto');
  await shot(pc, 'escritorio-importar-resumen');
  await aplicar(pc);
  const t1 = (await dato(pc, 'tar_1')).data;
  ok(t1.descripcion === 'Revisar cuadrante y festivos' && t1.estado === 'completada' && t1.fechaFin, 'Tarea combinada: la descripción del PC y el «hecha» del móvil');
  const alfa = (await dato(pc, 'hot_101')).data;
  ok(alfa.contexto === 'Temporada alta' && alfa.ubicacion?.lat === 41.3851, 'Hotel combinado: el contexto del PC y la ubicación del móvil');
  ok((await dato(pc, 'not_1')).deleted && !(await dato(pc, 'not_2')).deleted, 'La nota borrada en el móvil se borra; la nueva llega');
  e = await estado(pc);
  ok(e.state === 'pending', `PC 🟠: lo combinado queda pendiente de exportar (${e.pending})`);

  // Vuelta: PC → móvil y los dos quedan idénticos
  const f3 = await exportarDescarga(pc);
  await cerrarAjustes(pc);
  await importar(mov, f3);
  await mov.waitForSelector('#dlg-importar[open]');
  txt = await resumen(mov);
  ok(!txt.includes('conflicto'), 'De vuelta en el móvil: sin conflictos');
  await aplicar(mov);
  ok((await huella(pc)) === (await huella(mov)), 'PC y móvil tienen exactamente los mismos datos y versiones');
  ok((await estado(pc)).state === 'ok' && (await estado(mov)).state === 'ok', 'Los dos 🟢');
  await cerrarAjustes(mov);

  // ── 3. Conflictos de verdad: mismo campo y borrar frente a modificar ────
  await store(pc, async () => {
    const s = await import('./js/core/store.js');
    const m = s.get('per_marta');
    await s.save('persona', 'per_marta', { ...m.data, contexto: 'Quiere formación en idiomas' });
    const t = s.get('tar_2');
    await s.save('tarea', 'tar_2', { ...t.data, fechaPrevista: '2027-01-15' });
  });
  await store(mov, async () => {
    const s = await import('./js/core/store.js');
    const m = s.get('per_marta');
    await s.save('persona', 'per_marta', { ...m.data, contexto: 'Pide cambio de turno' });
    await s.remove('tar_2');
  });
  const f4 = await exportarCompartiendo(mov);
  await cerrarAjustes(mov);
  await importar(pc, f4);
  await pc.waitForSelector('#dlg-importar[open] .conf');
  ok((await pc.locator('#dlg-importar .conf').count()) === 2, 'Dos conflictos: el contexto de Marta y una tarea borrada en el móvil pero cambiada aquí');
  ok((await pc.locator('#dlg-importar .conf input[data-campo="borrado"][value="local"]:checked').count()) === 1, 'Borrar frente a modificar: por defecto se conserva (no se pierde nada)');
  await pc.click('#dlg-importar [data-todo="local"]');
  await pc.check('#dlg-importar .conf input[data-campo="contexto"][value="remote"]');
  await shot(pc, 'escritorio-importar-conflictos');
  await aplicar(pc);
  ok((await dato(pc, 'per_marta')).data.contexto === 'Pide cambio de turno', 'Contexto de Marta: el del móvil, como elegiste');
  const t2 = await dato(pc, 'tar_2');
  ok(!t2.deleted && t2.data.fechaPrevista === '2027-01-15', 'La tarea se conserva con el cambio del PC');
  ok(t2.pending, 'Lo resuelto queda pendiente de exportar para el móvil');

  // ── 4. Copias de seguridad: restaurar ───────────────────────────────────
  await abrirAjustes(pc);
  await shot(pc, 'escritorio-ajustes-sincronizacion');
  await pc.click('#dlg-ajustes [data-aj-sec="info"]');
  await pc.waitForFunction(() => document.querySelectorAll('#dlg-ajustes .copia-row').length >= 2);
  ok(await pc.isVisible('#dlg-ajustes .copia-row'), 'Las copias de seguridad están en «Datos»');
  await pc.click('#dlg-ajustes .copia-row [data-copia-restaurar]');
  await pc.click('#dlg-confirmar [data-si]');
  await hasta(pc, async () => (await import('./js/core/store.js')).get('per_marta')?.data.contexto === 'Quiere formación en idiomas');
  ok(true, 'Restaurar la copia deja los datos como antes de la última importación');
  await pc.waitForFunction(() => document.querySelector('#dlg-ajustes .copia-row')?.textContent.includes('Antes de restaurar'));
  ok(true, 'Antes de restaurar se guarda otra copia (se puede deshacer)');

  // ── 5. Archivos que no valen ────────────────────────────────────────────
  const malos = [
    ['texto.json', 'hola, esto no es JSON', 'no se puede leer'],
    ['otra-app.json', JSON.stringify({ app: 'otra', records: [] }), 'no es una exportación de BCN Radar'],
    ['futuro.json', JSON.stringify({ ...j1, format: 99 }), 'versión más nueva'],
    ['tocado.json', JSON.stringify({ ...j1, records: j1.records.map((r) => (r.id === 'hot_101' ? { ...r, data: { ...r.data, nombre: 'Trampa' } } : r)) }), 'dañado'],
  ];
  for (const [nombre, contenido, espera] of malos) {
    const p = path.join(DIR, nombre);
    fs.writeFileSync(p, contenido);
    await importar(pc, p);
    await pc.waitForSelector('#dlg-aviso[open]');
    ok((await pc.textContent('#dlg-aviso')).includes(espera), `Archivo no válido (${nombre}): «${espera}» y no se cambia nada`);
    await pc.click('#dlg-aviso [data-close]');
  }
  ok((await dato(pc, 'hot_101')).data.nombre === 'Hotel Alfa', 'Ningún archivo malo ha tocado los datos');

  // Reimportar un archivo viejo propio: no deshace nada
  await importar(pc, f1);
  await pc.waitForSelector('#dlg-importar[open]');
  txt = await resumen(pc);
  ok(txt.includes('lo exportó este mismo dispositivo') && txt.includes('más recientes aquí'), 'Archivo antiguo propio: avisa y conserva lo más reciente');
  await aplicar(pc);
  ok((await dato(pc, 'tar_1')).data.estado === 'completada', 'Nada retrocede al importar un archivo antiguo');
  await cerrarAjustes(pc);

  // ── 6. Compartir cancelado en el móvil: no se da por exportado ──────────
  await store(mov, async () => {
    const s = await import('./js/core/store.js');
    await s.save('persona', 'per_laura', { nombre: 'Laura Vidal', contacto: '', contexto: '' });
  });
  await mov.evaluate(() => (window.__cancelar = true));
  await abrirAjustes(mov);
  await mov.click('#dlg-ajustes [data-exportar]');
  await mov.waitForFunction(() => !document.querySelector('#dlg-ajustes [data-exportar]')?.disabled);
  e = await estado(mov);
  ok(e.state === 'pending' && e.pending === 1, 'Si cancelas el menú de compartir, sigue 🟠 (no se da por exportado)');
  await shot(mov, 'movil-ajustes-sincronizacion');
  const l = await mov.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    min: Math.min(...[...document.querySelectorAll('#dlg-ajustes *')].filter((x) => x.offsetParent && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((x) => parseFloat(getComputedStyle(x).fontSize))),
  }));
  ok(l.overflow <= 0 && l.min >= 13, `Móvil: ajustes sin desbordamiento (${l.overflow}px), texto mínimo ${l.min}px`);

  ok(errors.length === 0, `Sin errores en consola ${errors.join(' | ')}`);
  await browser.close();
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
