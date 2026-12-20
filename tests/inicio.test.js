// Pruebas del inicio (Hoteles: días sin visita) y de «Sin contacto reciente» (Personas). Uso:
//   python3 -m http.server 8765 --bind 127.0.0.1   (desde la carpeta del proyecto)
//   node tests/inicio.test.js [carpeta-capturas]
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
const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
function watchErrors(page, bag) {
  page.on('pageerror', (e) => bag.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && bag.push(`console: ${m.text()}`));
}

async function bienvenida(page) {
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', 'Ana');
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
}

// Hoteles, personas e interacciones ficticios. Días en negativo = hace N días; en positivo = futuro.
const seed = (page) =>
  page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const iso = (off) => {
      const d = new Date();
      d.setDate(d.getDate() + off);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const H = [
      ['11', 'Hotel Alfa', true],
      ['22', 'Hotel Beta', false],
      ['33', 'Hotel Gamma', true],
      ['44', 'Hotel Delta', false],
      ['55', 'Hotel Épsilon', false],
      ['66', 'Hotel Zeta', false],
    ];
    for (const [c, n, f] of H) await s.save('hotel', `hot_${c}`, { codigo: c, nombre: n, marca: '', foco: f, contexto: '', ubicacion: null });
    const P = [
      // [id, nombre, hotel, puesto, cerrada]
      ['p1', 'Marta Soler', '11', 'Directora de hotel'],
      ['p2', 'Jordi Puig', '11', 'Jefe de recepción'],
      ['p3', 'Laia Ferrer', '22', 'Gobernanta'],
      ['p4', 'Pau Vidal', '22', 'Director'],
      ['p5', 'Núria Roca', '33', 'Jefa de cocina'],
      ['p6', 'Àlex Mas', '33', 'Director general'],
      ['p7', 'Clara Font', '44', 'Jefa de sala'],
      ['p8', 'Sergi Pons', '44', 'Hotel manager'],
      ['p9', 'Eva Serra', '55', 'Jefa de mantenimiento'],
      ['p10', 'Toni Riera', '66', 'Jefe de cocina'],
      ['p11', 'Rosa Vila', '66', 'Gobernanta'],
      ['p12', 'Joan Prat', '11', 'Jefe de sala', true], // ya no está en ningún hotel
    ];
    let k = 0;
    for (const [id, n, h, puesto, cerrada] of P) {
      await s.save('persona', `per_${id}`, { nombre: n, contacto: '', contexto: '' });
      await s.save('asignacion', `asg_${++k}`, { personaId: `per_${id}`, hotelId: `hot_${h}`, puesto, departamento: '', desde: iso(-500), hasta: cerrada ? iso(-200) : '' });
    }
    const I = [
      // [hotel, días, tipo, personas]
      ['11', -3, 'Visita', ['p1']],
      ['11', 5, 'Visita', ['p2']], // futura: ni visita ni contacto
      ['11', -300, 'Visita', ['p12']],
      ['22', -22, 'Visita', ['p3']],
      ['22', -2, 'Llamada', ['p4']], // una llamada no es una visita, pero sí un contacto
      ['33', -15, 'Visita', ['p5']], // justo en el umbral: no se marca
      ['33', -31, 'Reunión', ['p6']], // director: pasa de 30
      ['44', -16, 'Visita', ['p7']],
      ['44', -29, 'Videollamada', ['p8']], // hotel manager a 29 días: dentro
      ['55', -40, 'Reunión', ['p9']], // reunión: no es visita
      ['66', -91, 'Visita', ['p10']], // jefe a 91 días: pasa de 90
      ['66', -90, 'One-to-one', ['p11']], // 90 justos: dentro
    ];
    let j = 0;
    for (const [h, d, tipo, ps] of I) {
      await s.save('interaccion', `int_${++j}`, {
        fecha: iso(d), hora: '10:00', hotelId: `hot_${h}`, personaIds: ps.map((x) => `per_${x}`), tipo, titulo: `${tipo} de prueba`, registradoPor: 'Ana',
      });
    }
  });

const textos = (page, sel) => page.locator(sel).allTextContents().then((xs) => xs.map((x) => x.replace(/\s+/g, ' ').trim()));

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
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE + '#personas');
  await bienvenida(page);
  await seed(page);

  // La app abre siempre en el inicio (Hoteles), aunque la última pestaña fuera otra
  await page.goto(BASE);
  await page.waitForSelector('.grid-hotels .hotel-card');
  ok(new URL(page.url()).hash === '#hoteles', 'Al abrir la app sin pestaña en la dirección, va a Hoteles');

  // Orden: primero los foco; dentro de cada grupo, más días sin visita (nunca = primero)
  const orden = await textos(page, '.hotel-card .name');
  ok(orden.join('|') === 'Hotel Gamma|Hotel Alfa|Hotel Épsilon|Hotel Zeta|Hotel Beta|Hotel Delta', `Orden de hoteles: ${orden.join(', ')}`);

  const visita = (id) => page.locator(`[data-hotel="${id}"] .visita`);
  ok((await visita('hot_11').textContent()).includes('hace 3 días'), 'Una visita futura no cuenta: Alfa, hace 3 días');
  ok((await visita('hot_22').textContent()).includes('hace 22 días'), 'Una llamada no es una visita: Beta, hace 22 días');
  ok((await visita('hot_55').textContent()).includes('Sin visitas'), 'Una reunión no es una visita: Épsilon, sin visitas');
  ok((await visita('hot_11').textContent()).includes('Última visita'), 'Escritorio: «Última visita hace…»');
  const tarde = async (id) => (await visita(id).getAttribute('class')).includes('late');
  ok(!(await tarde('hot_33')), '15 días justos: no se marca');
  ok(await tarde('hot_44'), '16 días: en terracota');
  ok(await tarde('hot_55'), 'Sin visitas: en terracota');
  ok(!(await tarde('hot_11')), '3 días: sin marcar');
  ok((await page.textContent('.view-head .sub')).includes('4 llevan más de 15 días sin visita'), 'Cabecera: cuántos hoteles pasan del umbral');

  ok((await page.locator('#view .sec-radar').count()) === 0, 'La home ya no lleva «Sin contacto reciente»');

  // Personas: «Sin contacto reciente», 5 primeras, las que pasan del umbral delante
  await page.click('.nav-v a[data-tab=personas]');
  await page.waitForSelector('.sec-radar .rad-row');
  const filas = () => textos(page, '.sec-radar .rad-row .nm');
  const top = await filas();
  ok(top.length === 5, `Plegado: 5 personas (${top.length})`);
  ok(top.slice(0, 2).join('|') === 'Toni Riera|Àlex Mas', `Primero las que pasan del umbral, por días: ${top.join(', ')}`);
  ok(top[2] === 'Rosa Vila', 'Después, dentro del umbral, la que más días lleva (90)');
  ok(!top.includes('Joan Prat'), 'Quien ya no está en ningún hotel no sale');
  ok((await page.locator('.per-list .per-row').count()) === 12, 'Debajo (o al lado), el directorio completo');
  const rowDe = (nombre) => page.locator('.sec-radar .rad-row', { hasText: nombre });
  ok(!(await rowDe('Rosa Vila').locator('.dias').getAttribute('class')).includes('late'), '90 días justos: no pasa del umbral');
  ok((await rowDe('Àlex Mas').locator('.dias').getAttribute('class')).includes('late'), 'Director general a 31 días: en terracota (umbral 30)');
  ok((await page.textContent('.sec-radar .sec-head .sub')).includes('2 pasan del umbral'), 'Resumen: 2 pasan del umbral');
  ok((await page.textContent('.sec-radar .sec-head .sub')).includes('1 sin ninguna interacción'), 'Resumen: 1 sin ninguna interacción');
  ok((await page.textContent('[data-radar="*"]')).includes('Ver todos (11)'), '«Ver todos (11)»');

  await page.click('[data-radar="*"]');
  await page.waitForSelector('[data-radar="*"][aria-expanded="true"]');
  const todas = await filas();
  ok(todas.length === 11, `Desplegado: las 11 personas (${todas.length})`);
  const grupos = await textos(page, '.sec-radar h4');
  ok(grupos.join('|') === 'Pasan del umbral · 2|Dentro del umbral · 8|Sin ninguna interacción · 1', `Grupos: ${grupos.join(', ')}`);
  ok(todas[todas.length - 1] === 'Jordi Puig', 'Una interacción futura no es contacto: Jordi, sin ninguna');
  ok((await rowDe('Pau Vidal').locator('.dias').textContent()) === 'hace 2 días', 'Una llamada sí es contacto: Pau, hace 2 días');
  ok(!(await rowDe('Sergi Pons').locator('.dias').getAttribute('class')).includes('late'), 'Hotel manager a 29 días: dentro del umbral');
  await shot(page, 'personas-escritorio-todos');

  // Sigue desplegado al cambiar los datos
  await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    await s.save('interaccion', 'int_nueva', { fecha: new Date().toLocaleDateString('sv-SE'), hora: '09:00', hotelId: 'hot_66', personaIds: ['per_p10'], tipo: 'Visita', titulo: 'Visita hoy', registradoPor: 'Ana' });
  });
  await page.waitForFunction(() => [...document.querySelectorAll('.sec-radar .rad-row')].some((r) => r.textContent.includes('Toni Riera') && r.querySelector('.dias').textContent === 'hoy'));
  ok(true, 'Una visita hoy: «hoy»');
  ok((await page.locator('[data-radar="*"][aria-expanded="true"]').count()) === 1, 'La lista sigue desplegada al cambiar los datos');
  await page.click('[data-radar="*"]');
  await page.waitForSelector('[data-radar="*"][aria-expanded="false"]');
  ok((await filas()).length === 5, '«Ver menos» vuelve a las 5');

  // Búsqueda con «Todos»: filtra por nombre, puesto u hotel (sin tildes) y esconde «Sin contacto reciente»
  const visibles = () => page.$$eval('.per-list .per-row:not([hidden]) .nm', (xs) => xs.map((x) => x.textContent));
  await page.fill('#per-q', 'recepcion');
  ok((await visibles()).join('|') === 'Jordi Puig', 'Buscar «recepcion» encuentra a Jordi (Jefe de recepción)');
  ok(!(await page.isVisible('.sec-radar')), 'Mientras buscas no sale «Sin contacto reciente»');
  await page.fill('#per-q', 'hotel epsilon');
  ok((await visibles()).join('|') === 'Eva Serra', 'Buscar por hotel, sin tildes: Eva, de Hotel Épsilon');
  await page.fill('#per-q', 'zzz');
  ok((await page.textContent('.per-nada')).includes('Nadie coincide'), 'Sin resultados: lo dice');
  await page.fill('#per-q', '');
  ok((await visibles()).length === 12 && (await page.isVisible('.sec-radar')), 'Al borrar la búsqueda vuelven las 12 personas');

  // Con un hotel elegido: a quién te toca ver, la dirección destacada y quién estuvo antes
  await page.click('.ctx-chip[data-ctx="hot_11"]');
  await page.waitForSelector('#view .toca');
  ok((await page.locator('#view .sec-radar').count()) === 0, 'Con un hotel elegido no sale la lista general');
  ok((await textos(page, '.toca-chip .nm')).join('|') === 'Jordi', 'A quién te toca ver: Jordi (nunca); Marta está al día');
  ok((await page.textContent('.toca-chip .dias')) === 'nunca', 'Jordi: «nunca»');
  ok((await page.textContent('.toca .sec-head .sub')) === '1 sin ninguna interacción', 'Resumen de a quién te toca ver');
  ok((await page.textContent('.per-row.destacada .nm')) === 'Marta Soler', 'La directora sale destacada');
  ok((await page.textContent('.per-row.destacada .etq')) === 'Dirección del hotel', 'Con la etiqueta «Dirección del hotel»');
  ok((await page.textContent('.per-row.destacada .dias')) === 'hace 3 días', 'Y su último contacto');
  ok((await textos(page, '#view > .per-list .per-row .nm')).join('|') === 'Jordi Puig', 'Debajo, los jefes (sin la directora)');
  ok((await page.textContent('#view > .per-list .per-row .dias')) === 'sin contacto', 'Jordi: «sin contacto»');
  ok((await page.textContent('.antes summary')).includes('Antes en este hotel · 1'), '«Antes en este hotel» con Joan');
  ok(!(await page.isVisible('.antes .per-row')), '«Antes en este hotel» sale plegado');
  await page.click('.antes summary');
  ok((await page.textContent('.antes .per-row')).includes('ya no está en ningún hotel'), 'Joan: ya no está en ningún hotel');
  await shot(page, 'personas-escritorio-hotel');
  await page.click('.toca-chip[data-per="per_p2"]');
  await page.waitForSelector('#dlg-per[open]');
  ok(true, 'Tocar a quien te toca ver abre su ficha');
  await page.click('#dlg-per [data-close]');
  await page.click('.per-row.destacada [data-int-con]');
  await page.waitForSelector('#dlg-nueva-int[open]');
  const marcadas = await page.$$eval('#dlg-nueva-int .pick-row input:checked', (xs) => xs.map((x) => x.value));
  ok(marcadas.join('|') === 'per_p1', '«Interacción» de la dirección abre una nueva con Marta ya marcada');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });

  // Ficha del hotel: última visita, sin el radar de personas
  await page.click('.nav-v a[data-tab=hoteles]');
  await page.waitForSelector('.ficha-grid');
  ok((await page.textContent('.ficha-head .sub')).includes('última visita hace 3 días'), 'Ficha: última visita en la cabecera');
  ok((await page.locator('#view .sec-radar').count()) === 0, 'La ficha del hotel no lleva «Sin contacto reciente»');
  await page.click('.ctx-chip[data-ctx=""]');
  await page.waitForSelector('.grid-hotels');
  ok((await textos(page, '.hotel-card .name')).indexOf('Hotel Zeta') === 5, 'Zeta, recién visitado, pasa al final');
  await ctx.close();

  // ── Móvil ───────────────────────────────────────────────────────────────
  for (const scheme of ['light', 'dark']) {
    const m = await browser.newContext({ ...devices['Pixel 7'], colorScheme: scheme });
    const mp = await m.newPage();
    watchErrors(mp, errors);
    await mp.goto(BASE);
    await bienvenida(mp);
    await seed(mp);
    await mp.waitForSelector('.hotel-card');
    const caja = await mp.evaluate(() => {
      const c = document.querySelector('[data-hotel="hot_44"]');
      const n = c.querySelector('.name').getBoundingClientRect();
      const v = c.querySelector('.visita').getBoundingClientRect();
      return { misma: Math.abs(n.top - v.top) < 12, derecha: v.right > c.getBoundingClientRect().right - 30, pre: getComputedStyle(c.querySelector('.vt-pre')).display };
    });
    ok(caja.misma && caja.derecha && caja.pre === 'none', `Móvil (${scheme}): días de visita a la derecha del nombre, sin «Última visita»`);
    await shot(mp, `inicio-movil-${scheme}`);
    let l = await legible(mp);
    ok(l.overflow <= 0 && l.minFont >= 13, `Móvil (${scheme}) inicio: sin desbordamiento (${l.overflow}px), texto mínimo ${l.minFont}px`);
    await mp.click('.nav-h a[data-tab=personas]');
    await mp.waitForSelector('.sec-radar .rad-row');
    const arriba = await mp.evaluate(() => document.querySelector('.sec-radar').getBoundingClientRect().top < document.querySelector('.per-list').getBoundingClientRect().top);
    ok(arriba, `Móvil (${scheme}): «Sin contacto reciente» encima del directorio`);
    await shot(mp, `personas-movil-${scheme}`);
    l = await legible(mp);
    ok(l.overflow <= 0 && l.minFont >= 13, `Móvil (${scheme}) personas: sin desbordamiento (${l.overflow}px), texto mínimo ${l.minFont}px`);
    await m.close();
  }

  ok(errors.length === 0, `Sin errores en consola ${errors.join(' | ')}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
