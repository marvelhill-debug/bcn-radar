// 1.4.1: pulido. El aviso de copia («Copia hace 3 días», discreto; naranja con 7 días o sin copia); la barra del
// hotel con frases cortas que caben enteras (y completas para el lector de pantalla); nombres repetidos con la
// inicial del apellido; el historial de la ficha con de qué fue (la nota o la tarea); buscadores con un texto que
// cabe; Interacciones con separadores de fecha y, con un hotel, «Visita» a secas; e Indicadores con los
// controles en una fila y lo demás en un menú.
// La fecha se fija (jueves 17 de diciembre de 2026). Uso: node tests/pulido.test.js [carpeta-capturas]
const { chromium, devices } = require('playwright');
const path = require('path');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const JUEVES = new Date(2026, 11, 17, 10, 0, 0);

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
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
const q = (page, fn, arg) => page.evaluate(fn, arg);
async function arrancar(page, hash = '#personas') {
  await page.goto(`${BASE}${hash}`);
  await page.reload();
  await page.waitForSelector('#pill');
  await page.waitForTimeout(500);
}
const elegirHotel = (page, id) => q(page, async (id) => (await import('./js/contexto.js')).elegirHotel(id), id);
const ir = async (page, tab) => {
  await page.click(`.tabs a[data-tab="${tab}"]`);
  await page.waitForTimeout(300);
};
/** ¿Cabe el texto entero, sin «…»? */
const cabe = (page, sel) => page.$eval(sel, (el) => el.scrollWidth <= el.clientWidth + 1);
/** ¿Cabe el texto de ejemplo del buscador en su caja? (se mide con la letra de la caja) */
const cabeEjemplo = (page, sel) =>
  page.$eval(sel, (el) => {
    const cs = getComputedStyle(el);
    const c = document.createElement('canvas').getContext('2d');
    c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const hueco = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return c.measureText(el.placeholder).width <= hueco;
  });

async function sembrar(page) {
  await q(page, async () => {
    const s = await import('./js/core/store.js');
    await s.save('hotel', 'hot_101', { codigo: '101', nombre: 'Hotel Alfa', marca: '', foco: true, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_202', { codigo: '202', nombre: 'Hotel Beta', marca: '', foco: false, contexto: '', ubicacion: null });
    const P = [
      ['per_marta', 'Marta Soler Gil', 'hot_101', 'Directora de hotel', 'Dirección'],
      ['per_sg', 'Sara Gil', 'hot_101', 'Jefa de recepción', 'Recepción'],
      ['per_sl', 'Sara León', 'hot_101', 'Jefa de pisos', 'Pisos'],
      ['per_rosa', 'Rosa Vidal', 'hot_202', 'Jefa de cocina', 'Cocina'],
      ['per_ana', 'Ana María López Gil', 'hot_202', 'Jefa de administración', 'Administración'],
    ];
    for (const [id, nombre, hotelId, puesto, departamento] of P) {
      await s.save('persona', id, { nombre, contacto: '', contexto: '', genero: '', clave: false, nacimiento: '' });
      await s.save('asignacion', null, { personaId: id, hotelId, puesto, departamento, desde: '2020-01-01', hasta: '' });
    }
    const int = (id, fecha, hotelId, personaIds, extra = {}) => s.save('interaccion', id, { fecha, hora: '10:00', hotelId, personaIds, tipo: 'Individual', titulo: '', registradoPor: 'Ana', termometro: '', ...extra });
    // Te preocupan: dos Saras y una Rosa
    await int('int_sg', '2026-12-15', 'hot_101', ['per_sg'], { termometro: 'preocupa' });
    await int('int_sl', '2026-12-10', 'hot_101', ['per_sl'], { termometro: 'preocupa' });
    await int('int_ro', '2026-12-09', 'hot_202', ['per_rosa'], { termometro: 'preocupa' });
    // Visitas: Alfa el lunes (hace 3 días); Beta, hace casi un mes
    await int('int_va', '2026-12-14', 'hot_101', [], { tipo: 'Visita' });
    await int('int_vb', '2026-11-20', 'hot_202', [], { tipo: 'Visita' });
    // Con Marta: con nota, con tareas, sin nada (del año pasado) y una para más adelante
    await int('int_n', '2026-12-08', 'hot_101', ['per_marta'], { titulo: 'Seguimiento' });
    await s.save('nota', 'not_n', { interaccionId: 'int_n', texto: 'Quiere cambiar de turno en primavera.\nLo hablamos con su jefe.', registradoPor: 'Ana' });
    await int('int_t', '2026-11-10', 'hot_101', ['per_marta'], { titulo: 'Seguimiento' });
    for (const [id, d] of [['tar_1', 'Revisar su plan de formación'], ['tar_2', 'Pedir presupuesto del curso']])
      await s.save('tarea', id, { interaccionId: 'int_t', descripcion: d, fechaPrevista: '', estado: 'pendiente', fechaFin: '', registradoPor: 'Ana' });
    await int('int_x', '2025-12-01', 'hot_101', ['per_marta'], { titulo: 'Seguimiento' });
    await int('int_f', '2026-12-19', 'hot_101', [], { tipo: 'Briefing' });
    // Un indicador, para la pestaña
    await s.save('indicador', null, { hotelId: 'hot_101', indicador: 'absentismo', periodo: '2026-11', valor: 4, cierre: true, fechaCorte: '' });
    await s.setMeta('anioVisto', 2026);
  });
}

(async () => {
  const browser = await chromium.launch();
  const errores = [];

  // ── Núcleo: nombres cortos y textos del aviso de copia ──────────────────────
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.clock.setFixedTime(JUEVES);
  const m = await ctx.newPage();
  watchErrors(m, errores);
  await m.goto(BASE);
  await bienvenida(m);
  const nucleo = await q(m, async () => {
    const C = await import('./js/views/comun.js');
    const L = await import('./js/sync-label.js');
    const P = (id, nombre) => ({ id, data: { nombre } });
    const d = C.nombresDistintos([P('a', 'Sara Gil'), P('b', 'Sara León'), P('c', 'Rosa Vidal'), P('d', 'sara pons')]);
    const hace = (n) => new Date(2026, 11, 17 - n, 9, 0, 0).toISOString();
    const st = (pending, n) => ({ state: pending ? 'pending' : 'ok', pending, conflicts: 0, lastExportAt: n == null ? null : hace(n) });
    return {
      cortos: ['Marta Soler', 'Marta Soler Gil', 'Ana María López Gil', 'María de la Fuente', 'Pau', ''].map(C.nombreCorto),
      distintos: ['a', 'b', 'c', 'd'].map((k) => d.get(k)),
      corto: [st(588, 0), st(588, 1), st(588, 3), st(588, 6), st(588, 7), st(588, null), st(0, 2)].map((s) => `${L.syncShort(s)}|${L.tonoSync(s)}`),
      pill: L.syncPill(st(588, 3)),
      largo: [L.syncLabel(st(588, 3)), L.syncLabel(st(1, null))],
    };
  });
  ok(nucleo.cortos.join(' · ') === 'Marta S. · Marta S. · Ana L. · María F. · Pau · ', `Nombre corto: pila e inicial del primer apellido (${nucleo.cortos.join(' · ')})`);
  ok(nucleo.distintos.join(' · ') === 'Sara G. · Sara L. · Rosa · sara P.', `Nombres repetidos, con la inicial; los que no, solos (${nucleo.distintos.join(' · ')})`);
  ok(
    nucleo.corto.join(' · ') === 'Copia · hoy|quieto · Copia · ayer|quieto · Copia · 3 días|quieto · Copia · 6 días|quieto · Copia · 7 días|pending · Sin copia|pending · Al día|ok',
    `Aviso de copia: discreto hasta 6 días; naranja con 7 o sin copia (${nucleo.corto.join(' · ')})`,
  );
  ok(nucleo.pill === 'Última copia hace 3 días', 'En el ordenador, sin el número de cambios');
  ok(nucleo.largo[0] === 'Última copia hace 3 días · 588 cambios desde entonces' && nucleo.largo[1] === 'Sin copia todavía · 1 cambio sin exportar', `En Sincronización, con el número (${nucleo.largo.join(' | ')})`);

  // ── El aviso en la barra (móvil) ────────────────────────────────────────────
  await sembrar(m);
  await arrancar(m);
  const pill = async () => ({ txt: limpio(await m.locator('#pill .only-movil').innerText()), quieto: await m.locator('#pill.quieto').count(), naranja: await m.locator('#pill .dot.pending').count() });
  let p = await pill();
  ok(p.txt === 'Sin copia' && p.naranja === 1 && !p.quieto, `Sin ninguna copia: «Sin copia», en naranja (${JSON.stringify(p)})`);
  await q(m, async () => (await import('./js/core/store.js')).setMeta('lastExportAt', new Date(2026, 11, 14, 18, 0, 0).toISOString()));
  await m.waitForFunction(() => document.querySelector('#pill .only-movil')?.textContent === 'Copia · 3 días');
  p = await pill();
  ok(p.quieto === 1 && p.naranja === 0, `Con copia hace 3 días: «Copia · 3 días», discreto (${JSON.stringify(p)})`);
  ok(!limpio(await m.textContent('#pill')).match(/\d{2,}/), 'Sin el número de cambios en la barra');
  await shot(m, 'pulido-barra');
  await q(m, async () => (await import('./js/core/store.js')).setMeta('lastExportAt', new Date(2026, 11, 9, 18, 0, 0).toISOString()));
  await m.waitForFunction(() => document.querySelector('#pill .only-movil')?.textContent === 'Copia · 8 días');
  p = await pill();
  ok(p.naranja === 1 && !p.quieto, 'Con 8 días: en naranja');
  const junto = async (pg) =>
    pg.evaluate(() => {
      const br = document.querySelector('.top .brand').getBoundingClientRect();
      const pi = document.querySelector('#pill');
      return { hueco: Math.round(pi.getBoundingClientRect().left - br.right), dentro: pi.scrollWidth <= pi.clientWidth + 1 };
    });
  let j = await junto(m);
  ok(j.hueco >= 8 && j.dentro, `El aviso no se monta sobre «BCN Radar» y cabe en su pastilla (${JSON.stringify(j)})`);
  await m.setViewportSize({ width: 360, height: 760 });
  await m.waitForTimeout(150);
  j = await junto(m);
  ok(j.hueco >= 8 && j.dentro && (await m.$eval('.top .brand > span', (x) => x.getBoundingClientRect().width <= 1)), `En un móvil estrecho (360), queda el icono y el aviso cabe (${JSON.stringify(j)})`);
  await m.setViewportSize({ width: 390, height: 664 });

  // ── La barra del hotel: frases cortas que caben ─────────────────────────────
  ok(limpio(await m.textContent('#zona .sel-meta')) === '1 hotel sin visita en 15 días' && (await cabe(m, '#zona .sel-meta')), `«Todos»: «1 hotel sin visita en 15 días», entero (${limpio(await m.textContent('#zona .sel-meta'))})`);
  ok((await m.getAttribute('#zona .sel-btn', 'title')) === '1 hotel lleva más de 15 días sin visita', 'Completo al pasar por encima');
  await elegirHotel(m, 'hot_101');
  await m.waitForFunction(() => document.querySelector('#zona .sel-nm')?.textContent.includes('Hotel Alfa'));
  ok(limpio(await m.textContent('#zona .sel-meta')) === 'Visita hace 3 días · Marta S.' && (await cabe(m, '#zona .sel-meta')), `Con un hotel: «Visita hace 3 días · Marta S.», entero (${limpio(await m.textContent('#zona .sel-meta'))})`);
  ok((await m.getAttribute('#zona .sel-btn', 'aria-label')).includes('Última visita hace 3 días. Dirige Marta Soler Gil'), 'Y completo para el lector de pantalla');

  // ── Nombres repetidos en «Te preocupan» ─────────────────────────────────────
  await elegirHotel(m, null);
  await m.waitForSelector('#view .preocupan .toca-chip');
  const chips = await m.$$eval('#view .preocupan .toca-chip .nm', (xs) => xs.map((x) => x.textContent.trim()));
  ok(chips.join(' · ') === 'Sara G. · Sara L. · Rosa', `«Te preocupan»: «Sara G.», «Sara L.» y «Rosa» (${chips.join(' · ')})`);

  // ── Buscadores ──────────────────────────────────────────────────────────────
  ok((await m.getAttribute('#per-q', 'placeholder')) === 'Nombre, puesto u hotel' && (await cabeEjemplo(m, '#per-q')), 'Personas: «Nombre, puesto u hotel», cabe entero');
  await ir(m, 'interacciones');
  await m.waitForSelector('#int-q');
  ok((await m.getAttribute('#int-q', 'placeholder')) === 'Asunto, nota, tarea o persona' && (await cabeEjemplo(m, '#int-q')), 'Interacciones: «Asunto, nota, tarea o persona», cabe entero');

  // ── Interacciones: separadores de fecha y «Visita» a secas con un hotel ─────
  const lista = () =>
    m.$$eval('#int-res > *', (xs) => xs.map((x) => (x.classList.contains('int-sep') ? `# ${x.textContent}` : `${x.querySelector('.l1 > span').textContent.trim()} | ${x.querySelector('.l2').textContent.trim()}`)));
  let ls = await lista();
  const seps = ls.filter((x) => x.startsWith('# '));
  ok(seps.join(' ') === '# Más adelante # Esta semana # La semana pasada # Noviembre # Diciembre de 2025', `Separadores por fecha (${seps.join(' ')})`);
  ok(ls[ls.indexOf('# Esta semana') + 1] === 'mar 15 · Individual · Necesita apoyo | Individual con Sara Gil', `Dentro, el día de la semana y el número («${ls[ls.indexOf('# Esta semana') + 1]}»)`);
  ok(ls.includes('lun 14 · Visita | Visita a Hotel Alfa'), 'Con todos los hoteles, la visita dice de qué hotel');
  ok(ls[1].startsWith('19 dic'), `Más adelante, con el mes («${ls[1]}»)`);
  await elegirHotel(m, 'hot_101');
  await m.waitForFunction(() => !document.querySelector('#int-res')?.textContent.includes('Rosa'));
  ls = await lista();
  ok(ls.includes('lun 14 | Visita'), `Con el hotel elegido: «Visita» a secas, sin repetir el tipo (${ls.filter((x) => x.includes('Visita')).join(' / ')})`);
  ok(ls.includes('sáb 19 | Briefing') || ls.some((x) => x.endsWith('| Briefing')), 'Y el briefing sin personas, «Briefing»');
  await shot(m, 'pulido-interacciones');

  // ── Ficha: de qué fue cada interacción ──────────────────────────────────────
  await q(m, async () => (await import('./js/views/personas.js')).openPersona('per_marta'));
  await m.waitForSelector('#dlg-per[open] .per-tl');
  const tl = await m.$$eval('#dlg-per .per-tl .tl-it', (xs) => xs.map((x) => `${x.dataset.int}|${x.querySelector('.tl-nota')?.textContent.trim() || ''}`));
  ok(tl.includes('int_n|Quiere cambiar de turno en primavera.'), `Con nota: su primer párrafo (${tl.find((x) => x.startsWith('int_n'))})`);
  ok(tl.includes('int_t|Tarea: Revisar su plan de formación (y 1 tarea más)'), `Sin nota y con tareas: la primera, y cuántas más (${tl.find((x) => x.startsWith('int_t'))})`);
  ok(tl.includes('int_x|'), 'Sin nada: solo el título');
  await shot(m, 'pulido-ficha');
  await m.keyboard.press('Escape');
  await m.waitForSelector('#dlg-per', { state: 'detached' });

  // ── Indicadores: una fila y un menú ─────────────────────────────────────────
  await ir(m, 'indicadores');
  await m.waitForSelector('#view .ind-filtros');
  const filas = await m.$$eval('#view .ind-filtros > *', (xs) => [...new Set(xs.map((x) => Math.round(x.getBoundingClientRect().top + x.getBoundingClientRect().height / 2)))].length);
  const dentro = await m.$$eval('#view .ind-filtros > *', (xs) => xs.every((x) => x.getBoundingClientRect().right <= innerWidth - 8));
  ok(filas === 1 && dentro, `Móvil: el mes, Mes/Acum. y el menú, en una fila sin salirse (${filas})`);
  ok(limpio(await m.locator('#view .ind-filtros input[value="acum"] + span').innerText()) === 'Acum.', 'En el móvil, «Acum.» para que quepa');
  ok(limpio(await m.textContent('#view .view-head')).includes('Cierre de mes'), 'El cierre de mes, en la línea de arriba');
  await m.click('#view .ind-mas summary');
  ok(await m.isVisible('#view .ind-mas-panel [data-catalogo]'), 'El menú: qué indicadores ver y el catálogo');
  const panel = await m.$eval('#view .ind-mas-panel', (x) => ({ l: x.getBoundingClientRect().left, r: x.getBoundingClientRect().right }));
  ok(panel.l >= 0 && panel.r <= (await m.evaluate(() => innerWidth)), `Sin salirse de la pantalla (${JSON.stringify(panel)})`);
  await shot(m, 'pulido-indicadores');
  await m.click('#view .ind-mas-panel [data-catalogo]');
  await m.waitForSelector('#dlg-catalogo[open]');
  ok(!(await m.$eval('#view .ind-mas', (x) => x.open)), 'Al abrir el catálogo, el menú se cierra');
  await m.keyboard.press('Escape');
  ok(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'Nada se sale por los lados');
  await ctx.close();

  // ── Ordenador: el aviso y la sincronización ─────────────────────────────────
  const pc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await pc.clock.setFixedTime(JUEVES);
  const d = await pc.newPage();
  watchErrors(d, errores);
  await d.goto(BASE);
  await bienvenida(d);
  await sembrar(d);
  await q(d, async () => (await import('./js/core/store.js')).setMeta('lastExportAt', new Date(2026, 11, 15, 18, 0, 0).toISOString()));
  await arrancar(d);
  ok(limpio(await d.locator('#pill .only-desk').innerText()) === 'Última copia hace 2 días', `Ordenador: «Última copia hace 2 días» (${limpio(await d.locator('#pill .only-desk').innerText())})`);
  ok((await d.getAttribute('#pill', 'aria-label')).match(/^Última copia hace 2 días · \d+ cambios desde entonces\. Abrir la sincronización$/), 'Para el lector de pantalla, con el número de cambios');
  await d.click('#pill');
  await d.waitForSelector('#dlg-ajustes[open] .sync-state');
  ok(/^Última copia hace 2 días · \d+ cambios desde entonces$/.test(limpio(await d.textContent('#dlg-ajustes .sync-state'))) && (await d.locator('#dlg-ajustes .sync-state .dot.quieto').count()) === 1, 'En Sincronización: cuándo y cuántos cambios, discreto');
  await pc.close();

  ok(errores.length === 0, `Sin errores en consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
