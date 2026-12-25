// Centro de operaciones (v0.11.0): un tipo de hotel que no se visita ni tiene ubicación y sale siempre el
// primero (sin marcarlo como foco). Personas, interacciones, indicadores y umbrales, como un hotel más.
// Uso: node tests/centro.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
const { chromium, devices } = require('playwright');
const path = require('path');
const { descargar: descargarCon, trasAbrir, leerArchivo } = require('./cifrado-ayuda');
const fs = require('fs');
const os = require('os');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bcn-centro-'));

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
async function bienvenida(page) {
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', 'Ana');
  await page.fill('#bv-disp', 'Pruebas');
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
}
const iso = (off) => {
  const d = new Date();
  d.setDate(d.getDate() + off);
  return d.toLocaleDateString('sv-SE');
};
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
/** Espera a que `fn` (asíncrona, en la página) devuelva algo cierto. waitForFunction no espera a las promesas. */
async function hasta(page, fn, arg) {
  for (let i = 0; i < 160; i++) {
    if (await page.evaluate(fn, arg)) return true;
    await page.waitForTimeout(50);
  }
  throw new Error(`Tiempo agotado esperando: ${fn}`);
}
const datos = (page, id) => page.evaluate(async (id) => (await import('./js/core/store.js')).get(id)?.data, id);

// Coordenadas inventadas. El centro tiene una ubicación antigua justo donde estás: no debe contar nunca.
const ALFA = { latitude: 41.387, longitude: 2.17 };
const BETA = { latitude: 41.4036, longitude: 2.1744 };
const AQUI = { latitude: 41.37, longitude: 2.13 };

const sembrar = (page) =>
  page.evaluate(
    async ({ ALFA, BETA, AQUI, d3, d40 }) => {
      const s = await import('./js/core/store.js');
      const u = (c) => ({ lat: c.latitude, lon: c.longitude });
      await s.save('hotel', 'hot_101', { codigo: '101', nombre: 'Hotel Alfa', marca: '', foco: false, contexto: '', ubicacion: u(ALFA) });
      await s.save('hotel', 'hot_202', { codigo: '202', nombre: 'Hotel Beta', marca: '', foco: true, contexto: '', ubicacion: u(BETA) });
      // Centro: marcado como foco y con ubicación (como si viniera de antes): ni una cosa ni otra deben verse.
      await s.save('hotel', 'hot_900', { codigo: '900', nombre: 'Oficina Central', marca: '', tipo: 'centro', foco: true, contexto: '', ubicacion: u(AQUI) });
      const per = async (id, nombre, hotelId, puesto, departamento) => {
        await s.save('persona', id, { nombre, contacto: '', contexto: '' });
        await s.save('asignacion', null, { personaId: id, hotelId, puesto, departamento, desde: '2025-01-01', hasta: '' });
      };
      await per('per_eva', 'Eva Ruiz', 'hot_900', 'Directora general', 'Dirección');
      await per('per_pau', 'Pau Mas', 'hot_900', 'Analista de operaciones', 'Operaciones');
      await per('per_marta', 'Marta Soler', 'hot_101', 'Directora de hotel', 'Dirección');
      const int = (id, fecha, tipo, hotelId, personaIds) =>
        s.save('interaccion', id, { fecha, hora: '10:00', hotelId, personaIds, tipo, titulo: '', registradoPor: 'Ana' });
      await int('int_a', d3, 'Visita', 'hot_101', []);
      await int('int_e', d40, 'Individual', 'hot_900', ['per_eva']); // Eva: 40 días > 30 (dirección) → le toca
      await int('int_cv', d40, 'Visita', 'hot_900', []); // una «visita» antigua al centro: se respeta al editarla
    },
    { ALFA, BETA, AQUI, d3: iso(-3), d40: iso(-40) },
  );

async function abrirLista(page) {
  await page.click('#zona .sel-btn');
  await page.waitForSelector('#dlg-elegir[open] .eh-row');
}
async function elegir(page, id) {
  await abrirLista(page);
  await page.click(`#dlg-elegir [data-ctx="${id}"]`);
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ── Ordenador, «donde está» la ubicación antigua del centro ───────────────
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, geolocation: AQUI, permissions: ['geolocation'], acceptDownloads: true });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);
  await bienvenida(page);
  await sembrar(page);
  await page.reload();
  await page.waitForSelector('#zona .sel-btn');
  await page.waitForTimeout(1500);

  ok((await page.locator('#dlg-visita[open]').count()) === 0, 'Junto a la ubicación antigua del centro: no pregunta por ninguna visita');
  ok(limpio(await page.textContent('#zona .sel-nm')) === 'Todos los hoteles', 'Y no lo elige solo: sigue en «Todos los hoteles»');
  ok(limpio(await page.textContent('#zona .sel-meta')) === '1 hotel sin visita en 15 días', `«Todos»: el centro no cuenta en los días sin visita («${limpio(await page.textContent('#zona .sel-meta'))}»)`);

  // Lista para elegir: el centro, el primero y sin visitas, foco ni distancia
  await abrirLista(page);
  await page.waitForSelector('#dlg-elegir .eh-dist');
  const filas = await page.$$eval('#dlg-elegir .eh-fila:not(:first-child) .eh-row', (xs) => xs.map((x) => x.dataset.ctx));
  ok(filas.join('|') === 'hot_900|hot_202|hot_101', `Orden: centro, foco y después por días sin visita (${filas.join(', ')})`);
  const c = '#dlg-elegir .eh-fila.centro';
  ok(limpio(await page.textContent(`${c} .eh-tipo`)) === 'Centro de operaciones', 'Fila del centro: «Centro de operaciones» debajo del nombre');
  ok((await page.locator(`${c} .visita, ${c} .chip.foco, ${c} .eh-dist`).count()) === 0, 'Sin «Sin visitas», sin «Foco» (aunque lo tuviera marcado) y sin distancia ni «Sin ubicación»');
  ok((await page.locator(`${c} .foto.centro svg`).count()) === 1, 'Sin foto: lleva su propio icono');
  ok((await page.locator('#dlg-elegir .eh-row[data-ctx="hot_101"] .eh-dist').count()) === 1, 'Los hoteles siguen diciendo a cuánto están');
  ok(limpio(await page.textContent('#dlg-elegir .eh-row.todos .visita')) === '1 con más de 15 días', '«Todos»: 1 con más de 15 días (Beta), sin contar el centro');
  await shot(page, 'centro-lista');
  await page.click('#dlg-elegir [data-ctx="hot_900"]');
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });

  // Selector con el centro elegido
  ok(limpio(await page.textContent('#zona .sel-meta')) === 'Centro de operaciones · Eva R.', 'Selector: «Centro de operaciones · Eva R.»');
  ok((await page.locator('#zona .sel-aviso, #zona [data-visita], #zona a.sel-acc').count()) === 0, 'Sin punto de aviso, sin «Registrar visita» y sin «Cómo llegar»');
  await page.evaluate(async () => (await import('./js/views/visita.js')).registrarVisita('hot_900'));
  await page.waitForTimeout(200);
  const visitasHoy = await page.evaluate(async (hoy) => (await import('./js/core/store.js')).list('interaccion').filter((i) => i.data.hotelId === 'hot_900' && i.data.fecha === hoy).length, iso(0));
  ok(visitasHoy === 0, 'Registrar una visita al centro no hace nada');
  await shot(page, 'centro-selector');

  // Personas: como en un hotel, con los mismos umbrales
  await page.waitForSelector('.per-row.destacada');
  ok(limpio(await page.textContent('.per-row.destacada .nm')) === 'Eva Ruiz' && limpio(await page.textContent('.per-row.destacada .etq')) === 'Dirección del centro', 'Personas: Eva destacada como «Dirección del centro»');
  const toca = await page.$$eval('.toca-chip', (xs) => xs.map((x) => x.dataset.per));
  ok(toca.includes('per_eva') && toca.includes('per_pau'), `A quién te toca ver: Eva (40 días, umbral 30) y Pau (sin interacción) (${toca.join(', ')})`);

  // Nueva interacción en el centro: sin «Visita»
  await page.evaluate(async () => (await import('./js/views/interacciones.js')).openNuevaInteraccion());
  await page.waitForSelector('#dlg-nueva-int[open]');
  const tipos = () => page.$$eval('#dlg-nueva-int .ni-tipos label:not([hidden]) input', (xs) => xs.map((x) => x.value));
  ok((await tipos()).join('|') === 'Individual|Briefing|Grupal', `Nueva interacción en el centro: Individual, Briefing y Grupal (${(await tipos()).join(', ')})`);
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#dlg-nueva-int .ni-tipos')).gridTemplateColumns.split(' ').length === 3), 'Los tres tipos ocupan la fila entera');
  await page.click('#dlg-nueva-int [data-ni-cambiar]');
  await page.selectOption('#ni-hotel', 'hot_101');
  ok((await tipos()).includes('Visita'), 'Si cambias a un hotel, vuelve «Visita»');
  await page.check('#dlg-nueva-int .ni-tipos input[value="Visita"]', { force: true });
  await page.selectOption('#ni-hotel', 'hot_900');
  ok(!(await tipos()).includes('Visita') && (await page.isChecked('#dlg-nueva-int .ni-tipos input[value="Individual"]')), 'Con «Visita» marcada y vuelta al centro: pasa a «Individual»');
  await shot(page, 'centro-nueva-interaccion');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });

  // Una «visita» antigua al centro: al editarla se respeta
  await page.evaluate(async () => (await import('./js/views/interacciones.js')).abrirInteraccion('int_cv'));
  await page.waitForFunction(() => document.querySelector('#view .det-title h2')?.textContent.includes('Oficina Central'));
  await page.click('#view [data-int-edit]');
  await page.waitForSelector('#dlg-editar-int[open]');
  ok(await page.isChecked('#dlg-editar-int .ni-tipos input[value="Visita"]'), 'Editar una visita antigua al centro: sigue siendo «Visita»');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-editar-int', { state: 'detached' });

  // Indicadores: el centro cuenta como un hotel más
  await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    for (const hotelId of ['hot_101', 'hot_202', 'hot_900']) await s.save('indicador', null, { hotelId, indicador: 'rot_voluntaria', periodo: '2026-10', valor: 2, cierre: true, fechaCorte: '' });
    await (await import('./js/contexto.js')).elegirHotel(null);
  });
  await page.click('.tabs a[data-tab=indicadores]');
  await page.waitForFunction(() => document.querySelector('#view .view-head .sub')?.textContent.includes('Total BCN'));
  ok(limpio(await page.textContent('#view .view-head .sub')).includes('Total BCN · 3 hoteles'), 'Indicadores: el total BCN cuenta el centro como un hotel más');
  await page.click('.tabs a[data-tab=personas]');

  // Ficha: tipo arriba; con «Centro», fuera foco y ubicación
  await abrirLista(page);
  await page.click('#dlg-elegir [data-ficha="hot_900"]');
  await page.waitForSelector('#dlg-hotel[open]');
  ok(await page.isChecked('#dlg-hotel input[name="ht-tipo"][value="centro"]'), 'Ficha del centro: Tipo «Centro de operaciones»');
  ok(!(await page.isVisible('#ht-foco-l')) && !(await page.isVisible('#ht-ubi-blk')) && (await page.isVisible('#ht-tipo-hint')), 'Sin «Hotel foco» ni «Ubicación», con una línea que explica por qué');
  await shot(page, 'centro-ficha');
  await page.click('#dlg-hotel .ht-tipo label:has(input[value="hotel"])');
  ok((await page.isVisible('#ht-foco-l')) && (await page.isVisible('#ht-ubi-blk')) && !(await page.isVisible('#ht-tipo-hint')), 'Al pasarlo a Hotel vuelven «Hotel foco» y «Ubicación»');
  await page.waitForFunction(() => document.querySelector('#ht-st')?.textContent.includes('Guardado'));
  ok((await datos(page, 'hot_900')).tipo === 'hotel', 'Y se guarda solo como Hotel');
  await page.click('#dlg-hotel .ht-tipo label:has(input[value="centro"])');
  await hasta(page, async () => (await import('./js/core/store.js')).get('hot_900').data.tipo === 'centro');
  const d900 = await datos(page, 'hot_900');
  ok(d900.tipo === 'centro' && d900.ubicacion?.lat === AQUI.latitude, 'De vuelta a Centro: guardado, y la ubicación de antes se conserva por si vuelve a ser hotel');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-hotel', { state: 'detached' });

  // Ficha de un hotel: igual que siempre
  await abrirLista(page);
  await page.click('#dlg-elegir [data-ficha="hot_101"]');
  await page.waitForSelector('#dlg-hotel[open]');
  ok((await page.isChecked('#dlg-hotel input[name="ht-tipo"][value="hotel"]')) && (await page.isVisible('#ht-foco-l')) && (await page.isVisible('#ht-ubi-blk')), 'Ficha de un hotel: Tipo «Hotel», con foco y ubicación');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-hotel', { state: 'detached' });

  // Alta de un centro
  await abrirLista(page);
  await page.click('#dlg-elegir [data-hotel-nuevo]');
  await page.waitForSelector('#dlg-hotel[open]');
  ok(await page.isChecked('#dlg-hotel input[name="ht-tipo"][value="hotel"]'), 'Nuevo hotel: de serie, Tipo «Hotel»');
  await page.fill('#ht-codigo', '950');
  await page.fill('#ht-nombre', 'Centro Sur');
  await page.click('#dlg-hotel .ht-tipo label:has(input[value="centro"])');
  ok(!(await page.isVisible('#ht-foco-l')), 'Al elegir Centro, desaparece «Hotel foco»');
  await page.click('#dlg-hotel button[type=submit]');
  await page.waitForSelector('#dlg-hotel', { state: 'detached' });
  ok((await datos(page, 'hot_950'))?.tipo === 'centro', 'Se da de alta como centro de operaciones');
  await abrirLista(page);
  const filas2 = await page.$$eval('#dlg-elegir .eh-fila:not(:first-child) .eh-row', (xs) => xs.map((x) => x.dataset.ctx));
  ok(filas2.slice(0, 2).join('|') === 'hot_950|hot_900', `Dos centros: los dos arriba, por nombre (${filas2.join(', ')})`);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });

  // ── Excel: columna «Tipo» ─────────────────────────────────────────────────
  await page.evaluate(async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'carga' }));
  await page.waitForSelector('#dlg-ajustes[open] #aj-carga');
  const dl = await descargarCon(page, '#aj-carga [data-plantilla="hoteles"]');
  const plantilla = path.join(TMP, dl.suggestedFilename());
  await dl.saveAs(plantilla);
  const pl = await page.evaluate(
    async ([b64, nombre]) => {
      const X = await import('./js/core/xlsx.js');
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const l = await X.leerLibro(await (async () => { const O = await import('./js/core/office-cifrado.js'); return O.esOfficeCifrado(u8) ? (await O.descifrarOffice(u8, 'contraseña de prueba')).buffer : u8.buffer; })(), nombre);
      const h = l.hojas.find((x) => x.nombre === 'Hoteles');
      const cab = h.filas[0].map((x) => x?.v);
      const t = cab.indexOf('Tipo');
      return { cab, tipos: h.filas.slice(1).map((f) => `${f[0]?.v}:${f[t]?.v}`) };
    },
    [fs.readFileSync(plantilla).toString('base64'), path.basename(plantilla)],
  );
  ok(pl.cab.slice(0, 5).join('|') === 'Código|Nombre|Marca|Tipo|Foco', `Plantilla de hoteles: columna «Tipo» tras la marca (${pl.cab.join(', ')})`);
  ok(pl.tipos.includes('900:Centro de operaciones') && pl.tipos.includes('101:Hotel'), `Y cada uno con su tipo (${pl.tipos.join(', ')})`);

  const csv = [
    'Código;Nombre;Tipo',
    '101;;Centro de operaciones', // un hotel que pasa a centro
    '900;;', // vacío: se queda como estaba (centro)
    '777;Hotel Nuevo;', // nuevo y sin tipo: hotel
    '778;Centro Este;centro', // nuevo centro
    '202;;Oficina', // no se entiende: aviso y no se cambia
  ].join('\r\n');
  const archivo = path.join(TMP, 'hoteles.csv');
  fs.writeFileSync(archivo, csv, 'utf8');
  await page.setInputFiles('#aj-carga [data-carga-archivo]', archivo);
  await page.waitForSelector('#dlg-carga[open]');
  const txt = limpio(await page.locator('#dlg-carga [data-hoja="hoteles"]').innerText());
  ok(txt.includes('Tipo: pon Hotel o Centro de operaciones (no se ha cambiado).'), 'Un tipo que no se entiende: aviso y no se cambia');
  await page.click('#dlg-carga [data-aplicar]');
  await page.waitForSelector('#dlg-carga', { state: 'detached' });
  await page.waitForTimeout(200);
  const tras = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    return ['hot_101', 'hot_900', 'hot_777', 'hot_778', 'hot_202'].map((id) => `${id}:${s.get(id)?.data.tipo || '-'}`).join('|');
  });
  ok(tras === 'hot_101:centro|hot_900:centro|hot_777:hotel|hot_778:centro|hot_202:-', `Excel: 101 pasa a centro, 900 sigue, 777 hotel, 778 centro, 202 sin cambio (${tras})`);
  if (await page.locator('#dlg-ajustes[open]').count()) {
    await page.keyboard.press('Escape');
    await page.waitForSelector('#dlg-ajustes', { state: 'detached' });
  }
  await ctx.close();

  // ── Móvil ───────────────────────────────────────────────────────────────
  const m = await browser.newContext({ ...devices['Pixel 7'], geolocation: { latitude: 0, longitude: 0 }, permissions: [] });
  const mp = await m.newPage();
  watchErrors(mp, errors);
  await mp.goto(BASE);
  await bienvenida(mp);
  await sembrar(mp);
  await mp.reload();
  await mp.waitForSelector('#zona .sel-btn');
  await elegir(mp, 'hot_101');
  await mp.waitForFunction(() => !document.getElementById('fab-visita').hidden);
  ok(true, 'Móvil, con un hotel sin visita hoy: botón «Registrar visita»');
  await elegir(mp, 'hot_900');
  await mp.waitForFunction(() => document.getElementById('fab-visita').hidden);
  ok((await mp.isVisible('.fab[data-action="nueva-int"]')) && !(await mp.isVisible('#fab-visita')), 'Con el centro: solo «+ Interacción», sin «Registrar visita»');
  const desborda = await mp.evaluate(() => {
    const z = document.querySelector('#zona .sel-btn').getBoundingClientRect();
    return z.right > innerWidth + 1;
  });
  ok(!desborda, 'El selector del centro cabe en el móvil');
  await shot(mp, 'centro-movil');
  await abrirLista(mp);
  await shot(mp, 'centro-movil-lista');
  await m.close();

  ok(errors.length === 0, `Sin errores en la consola${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
