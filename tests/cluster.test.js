// Personas en varios hoteles a la vez: un cluster manager de dos hoteles o alguien con un departamento en dos
// hoteles. Ficha (añadir otro hotel, cambiar uno, «ya no está aquí»), listas, dirección de cluster y su umbral,
// borrar un hotel sin borrar a quien sigue en otro y la carga desde Excel con una fila por persona y hotel.
// Uso: node tests/cluster.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
const { chromium, devices } = require('playwright');
const path = require('path');
const { descargar: descargarCon, trasAbrir, leerArchivo } = require('./cifrado-ayuda');
const fs = require('fs');
const os = require('os');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bcn-cluster-'));

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) failures++;
};
const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
function watchErrors(page, bag) {
  page.on('pageerror', (e) => bag.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && bag.push(`console: ${m.text()}`));
}
async function bienvenida(page) {
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', 'Ana');
  await page.fill('#bv-disp', 'Ordenador');
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
}
const iso = (off) => {
  const d = new Date();
  d.setDate(d.getDate() + off);
  return d.toLocaleDateString('sv-SE');
};
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();

async function elegir(page, id) {
  await page.click('#zona .sel-btn');
  await page.click(`#dlg-elegir [data-ctx="${id || ''}"]`);
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });
  await page.waitForTimeout(100);
}
/** Abre la ficha y despliega «Hotel y puesto» (plegado al final de la ficha). */
async function fichaPersona(page, nombre) {
  await page.click(`.per-list .per-row:has(.nm:text-is("${nombre}"))`);
  await page.waitForSelector('#dlg-per[open]');
  await page.click('#dlg-per .per-puesto > summary');
  await page.waitForSelector('#dlg-per .per-puesto[open] .block');
}
const cerrarFicha = async (page) => {
  await page.click('#dlg-per .dlg-head [data-close]');
  await page.waitForSelector('#dlg-per', { state: 'detached' });
};
/** Puestos de una persona: «hotel puesto desde→hasta», los abiertos primero. */
const puestos = (page, pid) =>
  page.evaluate(async (pid) => {
    const s = await import('./js/core/store.js');
    return s
      .list('asignacion')
      .filter((a) => a.data.personaId === pid)
      .map((a) => `${a.data.hotelId} ${a.data.puesto} ${a.data.desde}→${a.data.hasta}`)
      .sort();
  }, pid);
const abiertos = async (page, pid) => (await puestos(page, pid)).filter((x) => x.endsWith('→')).map((x) => x.split(' ')[0]);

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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);
  await bienvenida(page);
  await page.evaluate(async ({ hace40, hace40b }) => {
    const s = await import('./js/core/store.js');
    for (const [c, n] of [['11', 'Hotel Alfa'], ['22', 'Hotel Beta'], ['33', 'Hotel Gamma']]) await s.save('hotel', `hot_${c}`, { codigo: c, nombre: n, marca: '', foco: false, contexto: '', ubicacion: null });
    const per = async (id, nombre) => s.save('persona', id, { nombre, contacto: '', contexto: '' });
    const asg = async (id, pid, hid, puesto, departamento = '') => s.save('asignacion', id, { personaId: pid, hotelId: hid, puesto, departamento, desde: '2024-01-01', hasta: '' });
    await per('per_1', 'Marta Soler');
    await asg('asg_1', 'per_1', 'hot_11', 'Directora de hotel');
    await per('per_2', 'Jordi Puig');
    await asg('asg_2', 'per_2', 'hot_11', 'Jefe de recepción', 'Recepción');
    await per('per_3', 'Carla Vidal'); // dirige dos hoteles
    await asg('asg_3a', 'per_3', 'hot_22', 'Cluster general manager');
    await asg('asg_3b', 'per_3', 'hot_33', 'Cluster general manager');
    await per('per_4', 'Pau Rius'); // un departamento en dos hoteles
    await asg('asg_4a', 'per_4', 'hot_11', 'Cluster HR manager', 'RR. HH.');
    await asg('asg_4b', 'per_4', 'hot_22', 'Cluster HR manager', 'RR. HH.');
    await per('per_5', 'Lola Gil');
    await asg('asg_5', 'per_5', 'hot_22', 'Jefa de RR. HH.');
    await s.save('interaccion', 'int_1', { fecha: hace40, hora: '10:00', hotelId: 'hot_22', personaIds: ['per_3'], tipo: 'Visita', titulo: '', registradoPor: 'Ana' });
    await s.save('interaccion', 'int_2', { fecha: hace40b, hora: '10:00', hotelId: 'hot_11', personaIds: ['per_4', 'per_1', 'per_2', 'per_5'], tipo: 'Llamada', titulo: '', registradoPor: 'Ana' });
  }, { hace40: iso(-40), hace40b: iso(-40) });
  await page.goto(BASE + '#personas');
  await page.waitForSelector('.per-list .per-row');

  // ── Listas con «Todos» ──────────────────────────────────────────────────────
  const linea = async (nombre) => limpio(await page.textContent(`.per-list .per-row:has(.nm:text-is("${nombre}")) .m`));
  ok((await linea('Carla Vidal')) === 'Cluster general manager · Hotel Beta, Hotel Gamma', `Con «Todos», una sola fila y sus dos hoteles («${await linea('Carla Vidal')}»)`);
  ok((await linea('Pau Rius')) === 'Cluster HR manager · Hotel Alfa, Hotel Beta', 'Un cluster de departamento, igual');
  await page.fill('#per-q', 'gamma');
  await page.waitForTimeout(150);
  const vis = await page.$$eval('.per-list .per-row:not([hidden]) .nm', (xs) => xs.map((x) => x.textContent));
  ok(vis.join('|') === 'Carla Vidal', 'El buscador encuentra a alguien por cualquiera de sus hoteles');
  await page.fill('#per-q', '');
  const radar = await page.$$eval('.sec-radar .rad-row .nm', (xs) => xs.map((x) => x.textContent));
  ok(radar.includes('Carla Vidal') && !radar.includes('Pau Rius'), 'Umbral: la dirección de cluster a los 30 días; un cluster de departamento, a los 90');
  ok(radar[0] === 'Carla Vidal' && limpio(await page.textContent('.sec-radar .rad-row .m')) === 'Cluster general manager · Hotel Beta, Hotel Gamma', 'Sin contacto reciente: primero, como dirección, y con sus dos hoteles');

  // ── En cada uno de sus hoteles ──────────────────────────────────────────────
  await elegir(page, 'hot_22');
  ok(limpio(await page.textContent('#zona .sel-meta')).endsWith('· Carla V.') && (await page.getAttribute('#zona .sel-btn', 'title')).includes('Dirige Carla Vidal'), 'Beta: «Carla V.» («Dirige Carla Vidal» completo)');
  ok(limpio(await page.textContent('.per-row.destacada .m')) === 'Cluster general manager · también en Hotel Gamma', 'Beta: Carla como dirección del hotel, y dónde más está');
  ok(limpio(await page.textContent('#view > .per-list .per-row:has(.nm:text-is("Pau Rius")) .m')) === 'Cluster HR manager · RR. HH. · también en Hotel Alfa', 'Beta: Pau entre los jefes, con su puesto aquí y dónde más');
  await shot(page, 'cluster-beta');
  await elegir(page, 'hot_33');
  ok(limpio(await page.textContent('#zona .sel-meta')).endsWith('· Carla V.') && (await page.getAttribute('#zona .sel-btn', 'title')).includes('Dirige Carla Vidal'), 'Gamma: también «Carla V.»');
  ok((await page.textContent('.per-row.destacada .nm')) === 'Carla Vidal', 'Gamma: Carla también como dirección');
  await elegir(page, 'hot_11');
  ok((await page.textContent('.per-row.destacada .nm')) === 'Marta Soler' && (await page.locator('#view > .per-list .per-row:has(.nm:text-is("Pau Rius"))').count()) === 1, 'Alfa: Marta dirige y Pau sale entre los jefes');

  // ── Ficha: varios puestos ───────────────────────────────────────────────────
  await elegir(page, '');
  await fichaPersona(page, 'Pau Rius');
  ok(limpio(await page.textContent('#dlg-per .per-puesto-t')) === 'Hoteles y puestos · 2' && (await page.locator('#dlg-per .puesto').count()) === 2, 'Ficha: «Hoteles y puestos · 2», uno por hotel');
  ok(limpio(await page.textContent('#dlg-per .per-hero .per-pu')) === 'Cluster HR manager' && limpio(await page.textContent('#dlg-per .per-hero .per-id-tx .m')) === 'Hotel Alfa, Hotel Beta', 'Cabecera: su puesto y sus dos hoteles');
  ok((await page.locator('#dlg-per .puesto [data-cambiar]').count()) === 2 && (await page.locator('#dlg-per .puesto [data-salida]').count()) === 2, 'Cada puesto con su «Cambiar» y su «Ya no está aquí»');
  await shot(page, 'cluster-ficha');
  // Cambiar el de Beta por Gamma: se cierra solo el de Beta
  await page.click('#dlg-per .puesto:has(strong:text-is("Hotel Beta")) [data-cambiar]');
  await page.waitForSelector('#dlg-cambio[open]');
  ok((await page.textContent('#dlg-cambio .hint')).includes('Sigue también en Hotel Alfa'), 'Cambiar uno: avisa de que sigue en el otro');
  await page.selectOption('#dlg-cambio #pp-hotel', 'hot_11');
  await page.click('#dlg-cambio button[type=submit]');
  ok((await page.textContent('#dlg-cambio #pp-err')).includes('Ya está en Hotel Alfa'), 'No deja cambiarlo a un hotel en el que ya está');
  await page.selectOption('#dlg-cambio #pp-hotel', 'hot_33');
  await page.fill('#dlg-cambio #pp-desde', '2026-12-01');
  await page.click('#dlg-cambio button[type=submit]');
  await page.waitForSelector('#dlg-cambio', { state: 'detached' });
  let p4 = await puestos(page, 'per_4');
  ok(p4.join('|') === 'hot_11 Cluster HR manager 2024-01-01→|hot_22 Cluster HR manager 2024-01-01→2026-12-01|hot_33 Cluster HR manager 2026-12-01→', `Cierra Beta, abre Gamma y Alfa sigue (${p4.join(', ')})`);
  await cerrarFicha(page);

  // Jordi, en un hotel: «Añadir otro hotel» lo suma sin cerrar el suyo
  await fichaPersona(page, 'Jordi Puig');
  ok((await page.textContent('#dlg-per .per-puesto-t')) === 'Hotel y puesto' && (await page.textContent('#dlg-per')).includes('«Añadir otro hotel» lo suma sin cerrar este'), 'En un solo hotel: lo de siempre y la pista para añadir otro');
  await page.click('#dlg-per [data-otro-hotel]');
  await page.waitForSelector('#dlg-cambio[open]');
  ok((await page.textContent('#dlg-cambio h2')) === 'Añadir otro hotel' && (await page.inputValue('#dlg-cambio #pp-puesto')) === 'Jefe de recepción', '«Añadir otro hotel», con su puesto ya escrito');
  ok((await page.textContent('#dlg-cambio .hint')).includes('sigue en Hotel Alfa'), 'Dice que sigue en el suyo');
  await page.selectOption('#dlg-cambio #pp-hotel', 'hot_11');
  await page.click('#dlg-cambio button[type=submit]');
  ok((await page.textContent('#dlg-cambio #pp-err')).includes('Ya está en Hotel Alfa'), 'No deja añadir un hotel en el que ya está');
  await page.selectOption('#dlg-cambio #pp-hotel', 'hot_33');
  await page.click('#dlg-cambio button[type=submit]');
  await page.waitForSelector('#dlg-cambio', { state: 'detached' });
  ok(await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Ahora también en Hotel Gamma'))).then(() => true, () => false), 'Aviso: «Ahora también en Hotel Gamma»');
  ok((await abiertos(page, 'per_2')).join('|') === 'hot_11|hot_33', 'Jordi está ahora en Alfa y en Gamma');
  await page.waitForFunction(() => document.querySelectorAll('#dlg-per .puesto').length === 2);
  // «Ya no está aquí» en Gamma: solo cierra ese
  await page.click('#dlg-per .puesto:has(strong:text-is("Hotel Gamma")) [data-salida]');
  await page.waitForSelector('#dlg-confirmar[open]');
  const conf = limpio(await page.textContent('#dlg-confirmar'));
  ok(conf.includes('¿Jordi Puig ya no está en Hotel Gamma?') && conf.includes('Sigue en Hotel Alfa.'), '«Ya no está aquí»: pregunta por ese hotel y dice dónde sigue');
  await page.click('#dlg-confirmar [data-si]');
  await page.waitForFunction(() => document.querySelectorAll('#dlg-per .puesto').length === 1);
  ok((await abiertos(page, 'per_2')).join('|') === 'hot_11', 'Solo se cierra Gamma; sigue en Alfa');
  await cerrarFicha(page);
  await elegir(page, 'hot_33');
  await page.click('.antes summary');
  ok(limpio(await page.textContent('.antes .per-row:has(.nm:text-is("Jordi Puig")) .m')).endsWith('ahora en Hotel Alfa'), 'Gamma: Jordi en «Antes en este hotel», «ahora en Hotel Alfa»');

  // Nueva interacción en Gamma: salen Carla y Pau, con su puesto de allí
  await page.click('.per-row.destacada [data-per]');
  await page.waitForSelector('#dlg-per[open]');
  await page.click('#dlg-per [data-nueva-int]');
  await page.waitForSelector('#dlg-nueva-int[open]');
  ok((await page.textContent('#ni-chips')).includes('Carla Vidal'), 'Interacción con Carla (dirección de Gamma): ya puesta');
  await page.click('[data-ni-otra]');
  const pick = await page.$$eval('#dlg-nueva-int .pick-row .pk', (xs) => xs.map((x) => `${x.querySelector('b').textContent} (${x.querySelector('small').textContent})`));
  ok(pick.includes('Pau Rius (Cluster HR manager)') && !pick.some((x) => x.startsWith('Carla')), `Interacción en Gamma: las personas de Gamma, también las de cluster, con su puesto de allí (${pick.join(', ')})`);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });

  // ── Borrar un hotel: quien sigue en otro no se borra ────────────────────────
  await page.click('#zona .sel-btn');
  await page.click('#dlg-elegir [data-ficha="hot_22"]');
  await page.waitForSelector('#dlg-hotel[open]');
  await page.click('#dlg-hotel [data-borrar]');
  await page.waitForSelector('#dlg-confirmar[open]');
  const cb = limpio(await page.textContent('#dlg-confirmar'));
  ok(cb.includes('La persona que está en él se queda, sin hotel.') && cb.includes('Carla Vidal sigue en Hotel Gamma.'), `Borrar Beta: Lola se queda sin hotel y Carla sigue en Gamma («${cb}»)`);
  ok((await page.textContent('#dlg-confirmar label.check')).includes('Borrar también a esa persona'), 'La casilla es solo para quien está únicamente en Beta');
  await shot(page, 'cluster-borrar-hotel');
  await page.check('#dlg-confirmar [data-casilla]');
  await page.click('#dlg-confirmar [data-si]');
  await page.waitForSelector('#dlg-hotel', { state: 'detached' });
  await hasta(page, async () => !(await import('./js/core/store.js')).get('hot_22'));
  const tras = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    return { lola: !!s.get('per_5'), carla: !!s.get('per_3') };
  });
  ok(!tras.lola && tras.carla && (await abiertos(page, 'per_3')).join('|') === 'hot_33', 'Con la casilla: Lola se borra; Carla no, y se queda con Gamma');
  await page.click('.toast.con-accion button');
  await hasta(page, async () => !!(await import('./js/core/store.js')).get('hot_22'));
  ok((await abiertos(page, 'per_3')).join('|') === 'hot_22|hot_33' && (await page.evaluate(async () => !!(await import('./js/core/store.js')).get('per_5'))), '«Deshacer» lo deja todo como estaba');

  // ── Excel → Personas: una fila por persona y hotel ──────────────────────────
  await page.evaluate(async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'carga' }));
  await page.waitForSelector('#dlg-ajustes[open] #aj-carga');
  const dl = await descargarCon(page, '#aj-carga [data-plantilla="personas"]');
  const plantilla = path.join(TMP, dl.suggestedFilename());
  await dl.saveAs(plantilla);
  const filasPlantilla = await page.evaluate(
    async ([b64, nombre]) => {
      const X = await import('./js/core/xlsx.js');
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const l = await X.leerLibro(await (async () => { const O = await import('./js/core/office-cifrado.js'); return O.esOfficeCifrado(u8) ? (await O.descifrarOffice(u8, 'contraseña de prueba')).buffer : u8.buffer; })(), nombre);
      const h = l.hojas.find((x) => x.nombre === 'Personas');
      return h.filas.slice(1).map((f) => `${f[1]?.v}|${f[2]?.v}`);
    },
    [fs.readFileSync(plantilla).toString('base64'), path.basename(plantilla)],
  );
  ok(filasPlantilla.filter((x) => x.startsWith('Carla Vidal|')).length === 2 && filasPlantilla.filter((x) => x.startsWith('Pau Rius|')).length === 2, `Plantilla: una fila por persona y hotel (${filasPlantilla.length} filas)`);

  const csv = [
    'ID app;Nombre;Código hotel;Puesto;Departamento;Desde;Fecha de salida',
    ';Lola Gil;22;Jefa de RR. HH.;;;', // ya está en Beta: igual
    ';Lola Gil;33;Jefa de RR. HH.;;01/12/2026;', // y además Gamma
    ';Carla Vidal;11;Cluster general manager;;;', // está en Beta y Gamma: ¿cambio o uno más? se rechaza
    'per_4;Pau Rius;11;;;;15/12/2026', // deja Alfa; Gamma sigue
    ';Nil Soto;11;Cluster revenue manager;;;', // nuevo, en dos hoteles
    ';Nil Soto;22;Cluster revenue manager;;;',
    ';Jordi Puig;22;Jefe de recepción;;01/12/2026;', // en un solo hotel: cambio de hotel, como siempre
    ';Marta Soler;11;Directora de hotel;;;', // misma persona y hotel dos veces
    ';Marta Soler;11;Directora;;;',
  ].join('\r\n');
  const archivo = path.join(TMP, 'personas.csv');
  fs.writeFileSync(archivo, csv, 'utf8');
  await page.setInputFiles('#aj-carga [data-carga-archivo]', archivo);
  await page.waitForSelector('#dlg-carga[open]');
  const n = await page.evaluate(() => {
    const el = document.querySelector('#dlg-carga [data-hoja="personas"]');
    const v = (cls) => Number(el.querySelector(`.cg-cuentas .${cls} b`)?.textContent || 0);
    return { nuevos: v('n-nuevo'), actualizados: v('n-cambia'), iguales: v('n-igual'), rechazadas: v('n-rech') };
  });
  ok(JSON.stringify(n) === JSON.stringify({ nuevos: 2, actualizados: 3, iguales: 1, rechazadas: 3 }), `Vista previa: 2 nuevas, 3 cambian, 1 igual y 3 rechazadas (${JSON.stringify(n)})`);
  const t = limpio(await page.locator('#dlg-carga [data-hoja="personas"]').innerText());
  ok(t.includes('Está en Hotel Beta y Hotel Gamma: para sumarle otro hotel, pon también una fila por cada hotel en el que está'), 'Carla, en dos hoteles, con un hotel nuevo en una sola fila: se rechaza y explica qué poner');
  ok((t.match(/Misma persona y mismo hotel repetidos en el archivo \(filas 9 y 10\)/g) || []).length === 2, 'La misma persona y el mismo hotel dos veces: no entra ninguna');
  await shot(page, 'cluster-carga');
  await page.click('#dlg-carga [data-aplicar]');
  await page.waitForSelector('#dlg-carga', { state: 'detached' });
  await page.waitForTimeout(200);
  ok((await abiertos(page, 'per_5')).join('|') === 'hot_22|hot_33', 'Lola: dos filas → sigue en Beta y además en Gamma');
  ok((await abiertos(page, 'per_3')).join('|') === 'hot_22|hot_33', 'Carla: no se toca');
  p4 = await puestos(page, 'per_4');
  ok(p4.includes('hot_11 Cluster HR manager 2024-01-01→2026-12-15') && (await abiertos(page, 'per_4')).join('|') === 'hot_33', 'Pau: «Fecha de salida» cierra solo Alfa; sigue en Gamma');
  const nil = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const ps = s.list('persona').filter((p) => p.data.nombre === 'Nil Soto');
    return { n: ps.length, hoteles: s.list('asignacion').filter((a) => a.data.personaId === ps[0]?.id && !a.data.hasta).map((a) => a.data.hotelId).sort() };
  });
  ok(nil.n === 1 && nil.hoteles.join('|') === 'hot_11|hot_22', 'Nil, nuevo en dos filas: una sola persona con dos hoteles');
  ok((await abiertos(page, 'per_2')).join('|') === 'hot_22', 'Jordi, en un solo hotel: cambio de hotel como siempre (cierra Alfa)');
  await page.keyboard.press('Escape');

  // ── Móvil: la ficha con dos hoteles cabe ────────────────────────────────────
  const m = await browser.newContext({ ...devices['Pixel 7'] });
  const mp = await m.newPage();
  watchErrors(mp, errors);
  await mp.goto(BASE);
  await bienvenida(mp);
  await mp.evaluate(async () => {
    const s = await import('./js/core/store.js');
    await s.save('hotel', 'hot_22', { codigo: '22', nombre: 'Hotel Beta Diagonal Mar', marca: '', foco: false, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_33', { codigo: '33', nombre: 'Hotel Gamma Gran Vía', marca: '', foco: false, contexto: '', ubicacion: null });
    await s.save('persona', 'per_3', { nombre: 'Carla Vidal Fontanals', contacto: '', contexto: '' });
    for (const h of ['hot_22', 'hot_33']) await s.save('asignacion', `asg_${h}`, { personaId: 'per_3', hotelId: h, puesto: 'Cluster general manager', departamento: 'Dirección', desde: '2024-01-01', hasta: '' });
  });
  await mp.goto(BASE + '#personas');
  await mp.waitForSelector('.per-list .per-row');
  await mp.click('.per-list .per-row');
  await mp.waitForSelector('#dlg-per[open]');
  await mp.click('#dlg-per .per-puesto > summary');
  await mp.waitForSelector('#dlg-per[open] .puesto');
  await shot(mp, 'cluster-movil-ficha');
  const ancho = await mp.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector('#dlg-per').scrollWidth - document.querySelector('#dlg-per').clientWidth]);
  ok(ancho[0] <= 0 && ancho[1] <= 1, `Móvil: la ficha con dos hoteles no se sale de la pantalla (${ancho.join(', ')})`);
  await m.close();

  await ctx.close();
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  ok(errors.length === 0, `Sin errores en consola ${errors.length ? JSON.stringify(errors) : ''}`);
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
