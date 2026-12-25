// La 1.0 (v1.0.0): el estreno (radar con los hoteles, confeti, una vez por dispositivo y sin movimiento si se
// pide), «Tu año» (pantallas, cifras, navegación, años, la tarjeta sin nombres de personas y la copia), cuándo se
// abre solo (del 15 de diciembre en adelante, una vez), «Cómo hemos llegado aquí», el sello y el huevo de pascua
// en Ajustes → Datos, el botón de Reportes, el pie «BCN Radar 1.0» y el móvil.
// La fecha se fija (20 de diciembre de 2026) para que las cuentas salgan iguales cualquier día.
// Uso: node tests/estreno.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
const { chromium, devices } = require('playwright');
const path = require('path');
const { descargar: descargarCon, trasAbrir, leerArchivo } = require('./cifrado-ayuda');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const HOY = new Date(2026, 11, 20, 10, 0, 0);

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
async function bienvenida(page, disp = 'Pruebas') {
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', 'Ana');
  await page.fill('#bv-disp', disp);
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
}
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
const q = (page, fn, arg) => page.evaluate(fn, arg);
const meta = (page, k) => q(page, async (k) => (await import('./js/core/store.js')).getMeta(k), k);
const setMeta = (page, k, v) => q(page, async ([k, v]) => (await import('./js/core/store.js')).setMeta(k, v), [k, v]);
const abierto = (page, id) => q(page, (id) => !!document.querySelector(`#${id}[open]`), id);
const pantalla = (page) => page.getAttribute('#dlg-anio .an-s', 'data-an');
const textoPantalla = async (page) => limpio(await page.innerText('#dlg-anio .an-s'));
async function arrancar(page) {
  await page.reload();
  await page.waitForSelector('#pill');
  await page.waitForTimeout(700);
}
// Sin «Guardar como» del sistema ni menú de compartir: la tarjeta y el archivo se descargan.
const sinSelectores = () => {
  for (const k of ['showSaveFilePicker', 'showOpenFilePicker', 'canShare', 'share']) {
    try {
      delete Window.prototype[k];
    } catch {}
    try {
      delete window[k];
    } catch {}
    try {
      delete Navigator.prototype[k];
    } catch {}
  }
};

/** Datos de 2026 (y uno de 2025) con todo lo que el resumen sabe contar. */
async function sembrar(page) {
  await q(page, async () => {
    const s = await import('./js/core/store.js');
    const H = [
      ['hot_u', '101', 'Hotel Uno', { lat: 41.38, lon: 2.17 }, ''],
      ['hot_d', '202', 'Hotel Dos', { lat: 41.48, lon: 2.17 }, ''], // 0,1° al norte: ≈ 11,1 km en línea recta
      ['hot_t', '303', 'Hotel Tres', null, ''],
      ['hot_c', '900', 'Oficina Central', null, 'centro'],
    ];
    for (const [id, codigo, nombre, ubicacion, tipo] of H) await s.save('hotel', id, { codigo, nombre, marca: '', tipo, foco: false, contexto: '', ubicacion });
    const P = [
      ['per_l', 'Lola Gil', true, 'hot_u'],
      ['per_p', 'Pepe Ruiz', false, 'hot_d'],
      ['per_r', 'Rafa Mas', false, 'hot_u'],
    ];
    for (const [id, nombre, clave, hotelId] of P) {
      await s.save('persona', id, { nombre, contacto: '', contexto: '', genero: '', clave });
      await s.save('asignacion', null, { personaId: id, hotelId, puesto: 'Jefe de recepción', departamento: 'Recepción', desde: '2020-01-01', hasta: '' });
    }
    const V = (fecha, hora, hotelId) => s.save('interaccion', null, { fecha, hora, hotelId, personaIds: [], tipo: 'Visita', titulo: '', registradoPor: 'Ana', termometro: '' });
    await V('2026-03-02', '09:00', 'hot_u');
    await V('2026-03-02', '12:00', 'hot_d');
    await V('2026-03-03', '09:00', 'hot_u');
    await V('2026-03-03', '11:00', 'hot_d');
    await V('2026-11-05', '10:00', 'hot_u');
    const I = (id, fecha, hora, pid, hotelId, termometro) => s.save('interaccion', id, { fecha, hora, hotelId, personaIds: [pid], tipo: 'Individual', titulo: 'Charla', registradoPor: 'Ana', termometro });
    await I('int_1', '2026-11-02', '10:00', 'per_l', 'hot_u', 'bien');
    await I('int_2', '2026-11-09', '10:00', 'per_l', 'hot_u', 'regular');
    await I('int_3', '2026-11-16', '10:00', 'per_l', 'hot_u', 'bien');
    await I('int_4', '2026-11-10', '16:00', 'per_p', 'hot_d', 'preocupa');
    await I('int_5', '2026-11-17', '16:00', 'per_p', 'hot_d', '');
    await I('int_6', '2026-11-18', '10:00', 'per_r', 'hot_u', 'bien');
    await I('int_7', '2026-12-28', '10:00', 'per_r', 'hot_u', ''); // aún no ha pasado: no cuenta
    await I('int_8', '2025-06-10', '10:00', 'per_r', 'hot_u', ''); // el año pasado
    const T = (id, estado, fechaPrevista, fechaFin) => s.save('tarea', id, { interaccionId: 'int_1', descripcion: `Tarea ${id}`, registradoPor: 'Ana', fechaPrevista, estado, fechaFin });
    await T('tar_1', 'completada', '2026-06-01', '2026-06-10');
    await T('tar_2', 'pendiente', '2026-12-01', '');
    await T('tar_3', 'pendiente', '', '');
    for (const [periodo, valor] of [['2026-01', 6], ['2026-10', 4]]) await s.save('indicador', null, { hotelId: 'bcn', indicador: 'absentismo', periodo, valor, cierre: true, fechaCorte: '' }); // el total BCN
  });
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ── 1. Quien empieza ahora no ve el estreno ni el año ───────────────────────
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.clock.setFixedTime(HOY);
  await ctx.addInitScript(sinSelectores);
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);
  await bienvenida(page);
  await page.waitForTimeout(500);
  ok(!(await abierto(page, 'dlg-estreno')) && !(await abierto(page, 'dlg-anio')), 'Al empezar de cero (la bienvenida), ni estreno ni resumen del año');
  ok((await meta(page, 'estreno')) === '1.0' && (await meta(page, 'anioVisto')) === 2026, 'La bienvenida da por visto el estreno de la 1.0 y el año');
  await sembrar(page);
  await arrancar(page);
  ok(!(await abierto(page, 'dlg-estreno')) && !(await abierto(page, 'dlg-anio')), 'Al volver a abrir, tampoco');

  // ── 2. El núcleo: las cuentas del año ───────────────────────────────────────
  const r = await q(page, async () => (await import('./js/core/anio.js')).resumenAnio(2026));
  ok(r.enCurso && r.hasta === '2026-12-20' && r.primera === '2026-03-02', `Año en curso, hasta hoy, desde la primera fecha (${r.hasta}, ${r.primera})`);
  ok(r.total === 11 && r.visitas === 5 && r.interacciones === 6, `11 apuntes: 5 visitas y 6 interacciones; lo de después de hoy y lo de 2025 no cuentan (${r.total}, ${r.visitas}, ${r.interacciones})`);
  ok(r.personas === 3 && r.dias === 9, `3 personas distintas y 9 días con algo apuntado (${r.personas}, ${r.dias})`);
  ok(r.hotelTop?.nombre === 'Hotel Uno' && r.hotelTop.n === 3 && r.hotelesVisitados === 2 && r.hotelesVisitables === 3, 'Hotel más visitado: Hotel Uno (3); 2 de 3 hoteles (el centro de operaciones no cuenta)');
  ok(r.mesTop?.nombre === 'noviembre' && r.mesTop.n === 7 && r.porMes[2].visitas === 4 && r.porMes[11].futuro === false, 'Mejor mes: noviembre (7); marzo, 4 visitas');
  ok(r.diaTop?.nombre === 'lunes' && r.diaTop.n === 5 && r.diaTop.pct === 45, `Día favorito: lunes (5, el 45 %) (${JSON.stringify(r.diaTop)})`);
  ok(r.horaTop?.hora === 10 && r.horaTop.n === 5, 'Hora favorita: de 10 a 11');
  ok(r.km?.km === 22 && r.km.dias === 2, `≈ 22 km en línea recta en 2 días (${JSON.stringify(r.km)})`);
  ok(r.personasTop.map((p) => `${p.nombre}:${p.n}`).join() === 'Lola Gil:3,Pepe Ruiz:2', 'Con quien más hablaste: Lola (3) y Pepe (2); con una sola, no sale');
  ok(r.tareas.hechas === 1 && r.tareas.pendientes === 2 && r.tareas.vencidas === 1, 'Tareas: 1 cerrada en el año, 2 pendientes (1 vencida)');
  ok(r.animo?.total === 5 && r.animo.semaforos.bien === 3 && r.animo.semaforos.regular === 1 && r.animo.semaforos.preocupa === 1, 'Qué necesitaba tu equipo: 5 marcas (3 todo en orden, 1 seguir de cerca, 1 necesita apoyo)');
  ok(r.animo?.indice === null && r.animo.antes?.mes === 'noviembre' && r.animo.antes.valor === null, 'Con solo 3 personas marcadas, sin índice (ni hoy ni a finales de tu primer mes): menos de 5, no se da');
  ok(r.indicador?.code === 'absentismo' && r.indicador.mesDesde === 'enero' && r.indicador.mesHasta === 'octubre', `El indicador que más ha mejorado: absentismo, de enero a octubre (${r.indicador?.code})`);
  const r25 = await q(page, async () => (await import('./js/core/anio.js')).resumenAnio(2025));
  ok(!r25.enCurso && r25.hasta === '2025-12-31' && r25.total === 1, 'Un año pasado: de enero a diciembre');
  const anios = await q(page, async () => (await import('./js/core/anio.js')).aniosConDatos());
  ok(anios.join() === '2025,2026', 'Años con datos: 2025 y 2026');

  // ── 3. El estreno, al actualizar a la 1.0 ───────────────────────────────────
  await setMeta(page, 'estreno', '0.17');
  await arrancar(page);
  ok(await abierto(page, 'dlg-estreno'), 'Quien viene de una 0.x ve el estreno al abrir');
  ok((await meta(page, 'estreno')) === '1.0', 'Y queda visto (una vez por dispositivo)');
  ok((await page.locator('#dlg-estreno .es-punto').count()) === 3, 'En el radar, un punto por hotel (el centro de operaciones es el centro)');
  const pts = await q(page, () => [...document.querySelectorAll('#dlg-estreno .es-punto')].map((e) => ({ t: e.title, top: parseFloat(e.style.top), left: parseFloat(e.style.left), d: parseFloat(e.style.getPropertyValue('--d')) })));
  const P = Object.fromEntries(pts.map((p) => [p.t, p]));
  ok(P['Hotel Dos'].top < P['Hotel Uno'].top && Math.abs(P['Hotel Dos'].left - P['Hotel Uno'].left) < 1, 'Colocados por su ubicación: Hotel Dos, al norte de Hotel Uno');
  ok(Math.hypot(P['Hotel Tres'].left - 50, P['Hotel Tres'].top - 50) > 40, 'El hotel sin ubicación, en el anillo de fuera');
  ok(pts.every((p) => p.d >= 0 && p.d <= 2.6), 'Cada punto se enciende cuando pasa el barrido');
  await page.waitForTimeout(3800);
  const es = limpio(await page.textContent('#dlg-estreno'));
  ok(es.includes('1.0') && es.includes('Ya no está en construcción: ahora es tu herramienta.') && es.includes('35 versiones en 5 días · 3 hoteles en tu radar'), `El «1.0», el lema y las cifras (${es.slice(0, 160)})`);
  ok((await page.locator('#dlg-estreno .es-confeti i').count()) > 30, 'Con confeti');
  ok(await q(page, () => getComputedStyle(document.querySelector('#dlg-estreno .es-v')).opacity === '1'), 'El texto aparece tras la vuelta del radar');
  ok(!(await page.$('#dlg-estreno.quieto')), 'Con animaciones');
  await shot(page, 'estreno');

  // La historia, desde el estreno
  await page.click('#dlg-estreno [data-es-historia]');
  await page.waitForSelector('#dlg-historia[open]');
  const hist = await q(page, () => ({
    items: document.querySelectorAll('#dlg-historia .hist-l li').length,
    dias: [...document.querySelectorAll('#dlg-historia .hist-dia h3')].map((h) => h.textContent),
    uno: document.querySelector('#dlg-historia li.uno')?.textContent.replace(/\s+/g, ' ').trim(),
    cifras: document.querySelector('#dlg-historia .hist-cifras').innerText.replace(/\s+/g, ' ').trim(),
    primero: document.querySelector('#dlg-historia .hist-v').textContent,
  }));
  ok(hist.items === 18 && hist.primero === '0.1', `«Cómo hemos llegado aquí»: 18 grandes pasos, de la 0.1 (${hist.items})`);
  ok(hist.dias.length === 5 && hist.dias[0].startsWith('Sábado, 19 dic') && hist.dias.at(-1).startsWith('Miércoles, 23 dic'), `Por días, del 19 al 23 de diciembre (${hist.dias.join(' | ')})`);
  ok(hist.uno?.startsWith('1.0') && hist.cifras.includes('35 versiones') && hist.cifras.includes('5 días'), 'La 1.0, destacada al final; arriba, 35 versiones en 5 días');
  await page.click('#dlg-historia [data-close]');
  await page.waitForSelector('#dlg-historia', { state: 'detached' });

  // ── 4. Tu 2026, desde el estreno ────────────────────────────────────────────
  await page.click('#dlg-estreno [data-es-anio]');
  await page.waitForSelector('#dlg-anio[open]');
  ok(!(await abierto(page, 'dlg-estreno')), '«Ver tu 2026» cierra el estreno y abre el año');
  ok((await page.locator('#dlg-anio .an-prog i').count()) === 11, 'Once pantallas, con su barra de progreso');
  const vistas = [];
  for (let k = 0; k < 11; k++) {
    vistas.push({ id: await pantalla(page), tema: await page.getAttribute('#dlg-anio', 'data-tema'), t: await textoPantalla(page) });
    if (k < 10) await page.click('#dlg-anio [data-an-mover="1"]');
  }
  const V = Object.fromEntries(vistas.map((v) => [v.id, v]));
  ok(vistas.map((v) => v.id).join() === 'portada,numeros,hotel,mes,ritmo,km,personas,tareas,animo,indicador,final', `En orden: ${vistas.map((v) => v.id).join(', ')}`);
  ok(vistas.map((v) => v.tema).join() === 'ink,terra,oliva,mostaza,crema,terra,ink,mostaza,ink,crema,ink', 'Cada una con su color');
  ok(V.portada.t.includes('Tu 2026') && V.portada.t.includes('hasta hoy, 20 dic') && V.portada.t.includes('Empezaste el 20 dic'), `Portada: «Tu 2026», hasta hoy y desde cuándo (${V.portada.t.slice(0, 120)})`);
  ok(/5 visitas.*6 interacciones.*3 personas distintas.*9 días con algo apuntado/.test(V.numeros.t), `Números: ${V.numeros.t}`);
  ok(V.hotel.t.includes('Hotel Uno') && V.hotel.t.includes('3 visitas') && V.hotel.t.includes('Visitaste 2 de tus 3 hoteles.'), `Hotel: ${V.hotel.t}`);
  ok(V.mes.t.includes('noviembre') && V.mes.t.includes('7 entre visitas e interacciones'), `Mejor mes: ${V.mes.t}`);
  ok(V.ritmo.t.includes('lunes') && V.ritmo.t.includes('el 45 % de lo que apuntaste') && V.ritmo.t.includes('entre las 10 y las 11'), `Ritmo: ${V.ritmo.t}`);
  ok(V.km.t.includes('≈ 22 km') && V.km.t.includes('en línea recta') && V.km.t.includes('(2 días)') && V.km.t.includes('2 veces la Diagonal'), `Km: ${V.km.t}`);
  ok(V.personas.t.includes('Solo para ti') && V.personas.t.includes('Lola Gil ★') && V.personas.t.includes('3 conversaciones') && V.personas.t.includes('Pepe Ruiz (2)') && !V.personas.t.includes('Rafa'), `Personas, solo para ti: ${V.personas.t}`);
  ok(V.tareas.t.includes('1 tarea cerrada') && V.tareas.t.includes('Te quedan 2 pendientes (1 vencida)'), `Tareas: ${V.tareas.t}`);
  ok(V.animo.t.includes('5 semáforos marcados') && V.animo.t.includes('Todo en orden 60 %') && V.animo.t.includes('Seguir de cerca 20 %') && V.animo.t.includes('Necesita apoyo 20 %') && !V.animo.t.includes('Índice'), `Qué necesitaba tu equipo, sin índice con menos de 5 personas: ${V.animo.t}`);
  ok(V.indicador.t.includes('Absentismo') && V.indicador.t.includes('De enero a octubre') && (await page.$('#dlg-anio .an-s')) !== null, `Indicador: ${V.indicador.t}`);
  ok(V.final.t.includes('Empieza la 1.0 con tu copia hecha') && V.final.t.includes('Sin nombres de personas'), 'Al final: la tarjeta y «Empieza la 1.0 con tu copia hecha»');
  ok((await page.textContent('#dlg-anio .an-n')) === '11 / 11' && (await page.$('#dlg-anio .an-nav [data-close]')) !== null, 'En la última, «Cerrar» en vez de «Siguiente»');
  await page.waitForFunction(() => document.querySelector('#dlg-anio .an-tarjeta')?.src.startsWith('data:image/png'));
  ok(true, 'La vista previa de la tarjeta se dibuja');
  await shot(page, 'anio-final');

  // La tarjeta: sin nombres de personas
  const card = await q(page, async () => {
    const e = await import('./js/views/estreno.js');
    const a = await import('./js/core/anio.js');
    const r = a.resumenAnio(2026);
    const c = await e.dibujarTarjeta(r);
    return { w: c.width, h: c.height, lineas: e.lineasTarjeta(r) };
  });
  ok(card.w === 1080 && card.h === 1350, 'Tarjeta de 1080 × 1350 (formato de historia vertical)');
  ok(JSON.stringify(card.lineas) === JSON.stringify([['Hotel más visitado', 'Hotel Uno (3)'], ['Mejor mes', 'noviembre'], ['Día favorito', 'lunes'], ['De hotel en hotel', '≈ 22 km']]), `Lo destacado de la tarjeta: ${JSON.stringify(card.lineas)}`);
  ok(!/Lola|Pepe|Rafa/.test(JSON.stringify(card.lineas)), 'Y ningún nombre de persona');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#dlg-anio [data-an-compartir]')]);
  ok(dl.suggestedFilename() === 'BCN-Radar-2026.png', `Sin menú de compartir, se descarga ${dl.suggestedFilename()}`);
  const pngPath = path.join(require('os').tmpdir(), `bcn-tarjeta-${Date.now()}.png`);
  await dl.saveAs(pngPath);
  const buf = require('fs').readFileSync(pngPath);
  ok(buf.slice(1, 4).toString() === 'PNG' && buf.readUInt32BE(16) === 1080 && buf.readUInt32BE(20) === 1350 && buf.length > 20000, `Es un PNG de 1080 × 1350 (${buf.length} bytes)`);

  // La copia del estreno
  await page.click('#dlg-anio [data-an-copia]');
  await page.waitForTimeout(500);
  const copias = await q(page, async () => (await (await import('./js/core/sync.js')).listarCopias()).map((c) => c.motivo));
  ok(copias.includes('Copia del estreno de la 1.0'), `«Hacer la copia» guarda una copia en el dispositivo (${copias.join(' | ')})`);
  const dl2 = await descargarCon(page, '#dlg-anio [data-an-exportar]');
  ok(/\.bcnr$/.test(dl2.suggestedFilename()), `«Exportar el archivo» descarga el de sincronizar, cifrado (${dl2.suggestedFilename()})`);

  // Moverse: teclas, toques y deslizar
  await page.keyboard.press('Home');
  await page.click('#dlg-anio [data-an-mover="-1"]');
  ok((await pantalla(page)) === 'indicador', 'La flecha de atrás vuelve a la anterior');
  await page.keyboard.press('ArrowLeft');
  ok((await pantalla(page)) === 'animo', 'La tecla ← también');
  await page.keyboard.press('ArrowRight');
  ok((await pantalla(page)) === 'indicador', 'Y → adelante');
  const box = await page.locator('#dlg-anio .an-s').boundingBox();
  await page.mouse.click(box.x + box.width * 0.15, box.y + box.height / 2);
  ok((await pantalla(page)) === 'animo', 'Un toque en el tercio izquierdo: atrás');
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height / 2);
  ok((await pantalla(page)) === 'indicador', 'Un toque a la derecha: adelante');
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  ok((await pantalla(page)) === 'final', 'Deslizar hacia la izquierda: la siguiente (y el toque de después no cuenta)');
  await page.click('#dlg-anio .an-nav [data-close]');
  await page.waitForSelector('#dlg-anio', { state: 'detached' });

  // ── 5. Años: flechas en la portada; un año casi vacío ───────────────────────
  await q(page, async () => (await import('./js/views/estreno.js')).openAnio({ anio: 2026 }));
  await page.waitForSelector('#dlg-anio[open]');
  ok((await page.locator('#dlg-anio [data-an-anio]').count()) === 2 && (await page.isDisabled('#dlg-anio [aria-label="Año siguiente"]')), 'Con más de un año, flechas en la portada (la de 2027, apagada)');
  await page.click('#dlg-anio [aria-label="Año anterior"]');
  ok(limpio(await page.textContent('#dlg-anio .an-s')).includes('Tu 2025') && (await page.textContent('#dlg-anio .an-n')) === '1 / 3', 'Año anterior: 2025, con solo lo que hay (portada, números y final)');
  ok((await textoPantalla(page)).includes('de enero a diciembre'), 'Un año cerrado: de enero a diciembre');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  ok((await textoPantalla(page)).includes('Cierra 2025 con tu copia hecha'), 'Fuera del estreno: «Cierra 2025 con tu copia hecha»');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-anio', { state: 'detached' });

  // ── 6. Cuándo se abre solo ──────────────────────────────────────────────────
  await setMeta(page, 'anioVisto', 2025);
  await arrancar(page);
  ok(await abierto(page, 'dlg-anio'), 'Del 15 de diciembre en adelante, con 10 apuntes o más, el año se abre solo');
  ok((await meta(page, 'anioVisto')) === 2026 && (await textoPantalla(page)).includes('Tu 2026'), 'Con el año en curso, y queda visto');
  await arrancar(page);
  ok(!(await abierto(page, 'dlg-anio')), 'Una vez al año: al volver a abrir, ya no');
  await setMeta(page, 'anioVisto', 2025);
  await ctx.clock.setFixedTime(new Date(2026, 11, 10, 10));
  await arrancar(page);
  ok(!(await abierto(page, 'dlg-anio')), 'Antes del 15 de diciembre, no se abre solo');
  await ctx.clock.setFixedTime(HOY);
  await q(page, async () => {
    const s = await import('./js/core/store.js');
    for (const id of ['int_1', 'int_2']) await s.remove(id);
  });
  await arrancar(page);
  ok(!(await abierto(page, 'dlg-anio')), 'Con menos de 10 apuntes en el año, tampoco');
  await setMeta(page, 'anioVisto', 2026);

  // ── 7. Ajustes → Datos: el sello, la historia, tu año y el huevo de pascua ──
  await arrancar(page);
  await page.click('#pill');
  await page.waitForSelector('#dlg-ajustes[open]');
  await page.click('#dlg-ajustes [data-aj-sec="info"]');
  await page.waitForSelector('#dlg-ajustes .aj-acerca', { state: 'visible' });
  const ac = limpio(await page.textContent('#dlg-ajustes .aj-acerca'));
  ok(ac.includes('Acerca de BCN Radar') && /BCN Radar 1\.\d+\.\d+/.test(ac) && ac.includes('Versión estable') && ac.includes('de la 0.1 a la 1.0, 35 versiones en 5 días'), `Acerca de: ${ac}`);
  ok(limpio(await page.textContent('#dlg-ajustes .sello')) === '1.0', 'El sello «1.0»');
  await page.click('#dlg-ajustes [data-aj-historia]');
  await page.waitForSelector('#dlg-historia[open]');
  ok(true, '«Cómo hemos llegado aquí» desde Ajustes');
  await page.click('#dlg-historia [data-close]');
  await page.waitForSelector('#dlg-historia', { state: 'detached' });
  await page.click('#dlg-ajustes [data-aj-anio]');
  await page.waitForSelector('#dlg-anio[open]');
  ok((await textoPantalla(page)).includes('Tu 2026'), '«Tu 2026» desde Ajustes');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-anio', { state: 'detached' });
  for (let k = 0; k < 4; k++) await page.click('#dlg-ajustes [data-aj-version]');
  ok(!(await abierto(page, 'dlg-estreno')), 'Cuatro toques en la versión: nada');
  await page.click('#dlg-ajustes [data-aj-version]');
  await page.waitForSelector('#dlg-estreno[open]');
  ok(true, 'El quinto: vuelve el estreno (huevo de pascua)');
  ok((await meta(page, 'estreno')) === '1.0', 'Sin tocar lo guardado');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-estreno', { state: 'detached' });
  await page.click('#dlg-ajustes > .dlg-head [data-close]');

  // ── 8. Reportes: el botón y el pie ──────────────────────────────────────────
  await q(page, async () => (await import('./js/views/reportes.js')).openReportes({ tipo: 'semanal' }));
  await page.waitForSelector('#rep-doc h1');
  ok(limpio(await page.textContent('#dlg-reportes [data-rep-anio]')) === 'Tu 2026', 'En Reportes, el botón «Tu 2026»');
  ok(limpio(await page.textContent('#rep-doc .rep-pie')).match(/^BCN Radar 1\.\d+ · 20 dic/), `El pie de los reportes lleva el sello: ${limpio(await page.textContent('#rep-doc .rep-pie'))}`);
  await page.click('#dlg-reportes [data-rep-anio]');
  await page.waitForSelector('#dlg-anio[open]');
  ok(true, 'Y abre tu año');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-anio', { state: 'detached' });
  await page.keyboard.press('Escape');
  await ctx.close();

  // ── 9. Sin movimiento (animaciones apagadas en el sistema) ──────────────────
  const ctxQ = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await ctxQ.clock.setFixedTime(HOY);
  const pq = await ctxQ.newPage();
  watchErrors(pq, errors);
  await pq.goto(BASE);
  await bienvenida(pq);
  await q(pq, async () => (await import('./js/views/estreno.js')).openEstreno({ repetir: true }));
  await pq.waitForSelector('#dlg-estreno[open]');
  const quieto = await q(pq, () => ({
    clase: document.querySelector('#dlg-estreno').classList.contains('quieto'),
    texto: getComputedStyle(document.querySelector('#dlg-estreno .es-v')).opacity,
    confeti: getComputedStyle(document.querySelector('#dlg-estreno .es-confeti')).display,
    barrido: getComputedStyle(document.querySelector('#dlg-estreno .es-barrido')).animationName,
  }));
  ok(quieto.clase && quieto.texto === '1' && quieto.confeti === 'none' && quieto.barrido === 'none', `Sin movimiento: todo visible al momento, sin confeti ni barrido (${JSON.stringify(quieto)})`);
  ok(limpio(await pq.textContent('#dlg-estreno .es-btns')).startsWith('Empezar'), 'Sin nada apuntado: «Empezar» en vez de «Ver tu 2026»');
  await pq.keyboard.press('Escape');
  await q(pq, async () => (await import('./js/views/estreno.js')).openAnio());
  await pq.waitForSelector('#dlg-anio[open]');
  ok((await pq.textContent('#dlg-anio .an-n')) === '1 / 1' && (await textoPantalla(pq)).includes('Todavía no hay nada apuntado en 2026'), 'Un año sin nada: solo la portada');
  ok((await pq.$('#dlg-anio .an-s.entra')) === null, 'Y las pantallas entran sin animación');
  await ctxQ.close();

  // ── 10. En el móvil ─────────────────────────────────────────────────────────
  const ctxM = await browser.newContext({ ...devices['iPhone 13'] });
  await ctxM.clock.setFixedTime(HOY);
  await ctxM.addInitScript(sinSelectores);
  const pm = await ctxM.newPage();
  watchErrors(pm, errors);
  await pm.goto(BASE);
  await bienvenida(pm);
  await sembrar(pm);
  await setMeta(pm, 'estreno', '0.17');
  await arrancar(pm);
  ok(await abierto(pm, 'dlg-estreno'), 'Móvil: el estreno al abrir');
  const anchoE = await q(pm, () => [document.querySelector('#dlg-estreno').getBoundingClientRect().width, innerWidth]);
  ok(Math.abs(anchoE[0] - anchoE[1]) < 1, `Móvil: a pantalla completa (${anchoE.join(' / ')})`);
  await pm.waitForTimeout(3800);
  const fueraE = await q(pm, () => [...document.querySelectorAll('#dlg-estreno .es-texto *')].some((e) => e.getBoundingClientRect().right > innerWidth + 1));
  ok(!fueraE, 'Móvil: nada del estreno se sale');
  await shot(pm, 'estreno-movil');
  await pm.tap('#dlg-estreno [data-es-anio]');
  await pm.waitForSelector('#dlg-anio[open]');
  const desbordes = [];
  for (let k = 0; k < 11; k++) {
    await pm.waitForTimeout(80);
    const m = await q(pm, () => {
      const s = document.querySelector('#dlg-anio .an-s');
      const d = document.querySelector('#dlg-anio');
      const fuera = [...d.querySelectorAll('*')].some((e) => e.getBoundingClientRect().right > innerWidth + 1);
      return { id: s.dataset.an, fuera, ancho: s.scrollWidth > s.clientWidth + 1, alto: s.scrollHeight > s.clientHeight + 1, full: Math.abs(d.getBoundingClientRect().width - innerWidth) < 1 };
    });
    if (m.fuera || m.ancho || !m.full) desbordes.push(m.id);
    if (m.alto) desbordes.push(`${m.id} (alto)`);
    if (SHOTS) await shot(pm, `anio-movil-${String(k).padStart(2, '0')}-${m.id}`);
    const sig = await pm.$('#dlg-anio [data-an-mover="1"]');
    if (!sig) break;
    await sig.tap();
  }
  ok(!desbordes.length, `Móvil: las 11 pantallas caben, sin salirse ni scroll (${desbordes.join(', ') || 'ninguna'})`);
  await pm.tap('#dlg-anio .an-nav [data-close]');
  await pm.waitForSelector('#dlg-anio', { state: 'detached' });
  await q(pm, async () => (await import('./js/views/reportes.js')).openReportes({ tipo: 'semanal' }));
  await pm.waitForSelector('#rep-doc h1');
  const btn = await q(pm, () => {
    const b = document.querySelector('#dlg-reportes [data-rep-anio]');
    return { span: getComputedStyle(b.querySelector('span')).display, label: b.getAttribute('aria-label') };
  });
  ok(btn.span === 'none' && btn.label === 'Tu 2026 en BCN Radar', 'Móvil: en Reportes, solo la estrella (con su nombre para lectores de pantalla)');
  await ctxM.close();

  ok(!errors.length, `Sin errores en la consola${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} comprobaciones fallidas` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
