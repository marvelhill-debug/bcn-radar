// Pruebas del inicio: la zona de hotel (días sin visita) y «Sin contacto reciente» en Personas. Uso:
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
      ['p13', 'Berta Gil', '33', 'HOTEL MANAGER'], // dirección (en mayúsculas, como sale de un Excel) y sin interacciones
      ['p14', 'Carles Pla', '44', 'Jefe de compras'],
      ['p15', 'Dídac Roig', '66', 'Jefe de mantenimiento'],
      ['p16', 'Elena Ruiz', '22', 'Jefa de reservas'],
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
/** Abre la lista del selector de hotel. */
async function abrirLista(page) {
  await page.click('#zona .sel-btn');
  await page.waitForSelector('#dlg-elegir[open]');
}
async function cerrarLista(page) {
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });
}
async function elegir(page, id) {
  await abrirLista(page);
  await page.click(`#dlg-elegir [data-ctx="${id || ''}"]`);
  await page.waitForFunction((m) => document.querySelector('#zona')?.dataset.modo === m, id ? 'hotel' : 'todos');
}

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

  // La app abre en Personas, con el selector de hotel arriba
  await page.goto(BASE);
  await page.waitForSelector('#zona[data-modo="todos"] .sel-btn');
  ok(new URL(page.url()).hash === '#personas', 'Al abrir la app sin pestaña en la dirección, va a Personas');
  ok((await page.textContent('#zona .sel-meta')).trim() === '4 hoteles sin visita en 15 días', 'Selector con «Todos»: cuántos hoteles pasan del umbral, corto para que quepa');
  ok((await page.getAttribute('#zona .sel-btn', 'title')) === '4 hoteles llevan más de 15 días sin visita', 'Y la frase completa al pasar por encima');

  // Lista del selector. Orden: primero los foco; dentro de cada grupo, más días sin visita (nunca = primero)
  await abrirLista(page);
  ok((await textos(page, '#dlg-elegir .eh-row.todos')).join() === 'Todos los hoteles 4 con más de 15 días', 'Lista: «Todos» arriba, con cuántos pasan del umbral');
  const orden = await textos(page, '#dlg-elegir .eh-row:not(.todos) .nm');
  ok(orden.join('|') === 'Hotel Gamma|Hotel Alfa|Hotel Épsilon|Hotel Zeta|Hotel Beta|Hotel Delta', `Orden de hoteles: ${orden.join(', ')}`);

  const visita = (id) => page.locator(`#dlg-elegir [data-ctx="${id}"] .visita`);
  ok((await visita('hot_11').textContent()).includes('hace 3 días'), 'Una visita futura no cuenta: Alfa, hace 3 días');
  ok((await visita('hot_22').textContent()).includes('hace 22 días'), 'Una llamada no es una visita: Beta, hace 22 días');
  ok((await visita('hot_55').textContent()).includes('Sin visitas'), 'Una reunión no es una visita: Épsilon, sin visitas');
  const tarde = async (id) => (await visita(id).getAttribute('class')).includes('late');
  ok(!(await tarde('hot_33')), '15 días justos: no se marca');
  ok(await tarde('hot_44'), '16 días: en terracota');
  ok(await tarde('hot_55'), 'Sin visitas: en terracota');
  ok(!(await tarde('hot_11')), '3 días: sin marcar');
  await cerrarLista(page);

  // Personas: «Sin contacto reciente». Solo quien pasa de su umbral o no tiene ninguna interacción:
  // primero la dirección, después quien pasa del umbral (más días arriba) y al final quien nunca, por nombre.
  await page.waitForSelector('.sec-radar .rad-row');
  const filas = () => textos(page, '.sec-radar .rad-row .nm');
  const top = await filas();
  ok(top.length === 5, `Plegado: 5 personas (${top.length})`);
  ok(top.join('|') === 'Berta Gil|Àlex Mas|Toni Riera|Carles Pla|Dídac Roig', `Orden: dirección, pasan del umbral y sin interacción: ${top.join(', ')}`);
  ok(!top.includes('Joan Prat'), 'Quien ya no está en ningún hotel no sale');
  ok((await page.locator('.per-list .per-row').count()) === 16, 'Debajo (o al lado), el directorio completo');
  const rowDe = (nombre) => page.locator('.sec-radar .rad-row', { hasText: nombre });
  ok((await rowDe('Àlex Mas').locator('.dias').getAttribute('class')).includes('late'), 'Director general a 31 días: en terracota (umbral 30)');
  ok((await page.textContent('.sec-radar .sec-head .sub')) === '2 pasan del umbral · 5 sin ninguna interacción', 'Resumen: 2 pasan del umbral · 5 sin ninguna interacción');
  ok((await page.textContent('[data-radar="*"]')).includes('Ver todos (7)'), '«Ver todos (7)»: solo cuenta a quien hay que ver');

  await page.click('[data-radar="*"]');
  await page.waitForSelector('[data-radar="*"][aria-expanded="true"]');
  const todas = await filas();
  ok(todas.length === 7, `Desplegado: las 7 personas (${todas.length})`);
  ok((await page.locator('.sec-radar h4').count()) === 0, 'Sin grupo «Dentro del umbral» (ni ningún otro)');
  ok(todas[todas.length - 1] === 'Jordi Puig', 'Una interacción futura no es contacto: Jordi, sin ninguna');
  for (const [n, por] of [['Rosa Vila', '90 días justos'], ['Sergi Pons', 'hotel manager a 29 días'], ['Marta Soler', 'directora a 3 días'], ['Pau Vidal', 'llamada hace 2 días']]) {
    ok((await rowDe(n).count()) === 0, `Quien está al día no sale: ${n} (${por})`);
  }
  const pau = await page.evaluate(async () => (await import('./js/core/consultas.js')).ultimoContacto('per_p4').dias);
  ok(pau === 2, 'Una llamada sí es contacto: Pau, hace 2 días');
  await shot(page, 'personas-escritorio-todos');

  // Sigue desplegado al cambiar los datos
  await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    await s.save('interaccion', 'int_nueva', { fecha: new Date().toLocaleDateString('sv-SE'), hora: '09:00', hotelId: 'hot_66', personaIds: ['per_p10'], tipo: 'Visita', titulo: 'Visita hoy', registradoPor: 'Ana' });
  });
  await page.waitForFunction(() => ![...document.querySelectorAll('.sec-radar .rad-row')].some((r) => r.textContent.includes('Toni Riera')));
  ok(true, 'Una visita hoy: Toni sale de «Sin contacto reciente»');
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
  ok((await visibles()).length === 16 && (await page.isVisible('.sec-radar')), 'Al borrar la búsqueda vuelven las 16 personas');

  // Con un hotel elegido: a quién te toca ver, la dirección destacada y quién estuvo antes
  await elegir(page, 'hot_11');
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
  ok((await page.locator('.per-row.destacada .btn').count()) === 0, 'La tarjeta de la dirección, sin botón propio (ya está el de «Interacción» de abajo)');
  await page.click('.per-row.destacada [data-per]');
  await page.waitForSelector('#dlg-per[open]');
  await page.click('#dlg-per [data-nueva-int]');
  await page.waitForSelector('#dlg-nueva-int[open]');
  const marcadas = await page.$$eval('#ni-chips [data-ni-quitar]', (xs) => xs.map((x) => x.dataset.niQuitar));
  ok(marcadas.join('|') === 'per_p1', 'Desde su ficha, «Interacción» abre una nueva con Marta ya marcada');
  ok(!(await page.isVisible('#ni-buscador')) && (await page.isVisible('[data-ni-otra]')), 'Con Marta puesta, la lista queda plegada tras «Añadir a alguien más»');
  await page.waitForFunction(() => document.activeElement?.id === 'ni-nota');
  ok(true, 'Y el cursor, en la nota');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });

  // Selector con un hotel: última visita y quién lo dirige
  ok((await page.textContent('#zona .sel-nm')).trim() === 'Hotel Alfa', 'Selector: el nombre del hotel');
  ok((await page.textContent('#zona .sel-meta')).trim() === 'Visita hace 3 días · Marta S.', `Selector: última visita y quién lo dirige, corto para que quepa («${(await page.textContent('#zona .sel-meta')).trim()}»)`);
  ok((await page.getAttribute('#zona .sel-btn', 'aria-label')).includes('Última visita hace 3 días. Dirige Marta Soler'), 'Completo para el lector de pantalla y al pasar por encima');
  ok((await page.locator('#zona .sel-aviso').count()) === 0, 'Visitado hace 3 días: sin punto de aviso');
  await elegir(page, 'hot_44');
  await page.waitForFunction(() => document.querySelector('#zona .sel-nm')?.textContent.trim() === 'Hotel Delta');
  ok((await page.locator('#zona .sel-aviso').count()) === 1, 'Delta, 16 días sin visita: con punto de aviso');
  await elegir(page, '');
  await abrirLista(page);
  ok((await textos(page, '#dlg-elegir .eh-row:not(.todos) .nm')).indexOf('Hotel Zeta') === 5, 'Zeta, recién visitado, pasa al final');
  await cerrarLista(page);
  await ctx.close();

  // ── Móvil ───────────────────────────────────────────────────────────────
  for (const scheme of ['light', 'dark']) {
    const m = await browser.newContext({ ...devices['Pixel 7'], colorScheme: scheme });
    const mp = await m.newPage();
    watchErrors(mp, errors);
    await mp.goto(BASE);
    await bienvenida(mp);
    await seed(mp);
    await mp.waitForSelector('#zona[data-modo="todos"] .sel-btn');
    const sel = await mp.evaluate(() => ({ alto: document.querySelector('#zona').getBoundingClientRect().height, loc: !!document.querySelector('#zona [data-zona-loc]') }));
    ok(sel.alto < 100, `Móvil (${scheme}): el selector ocupa una fila (${Math.round(sel.alto)}px)`);
    await abrirLista(mp);
    const hoja = await mp.evaluate(() => {
      const r = document.querySelector('#dlg-elegir').getBoundingClientRect();
      return { abajo: Math.abs(r.bottom - innerHeight) < 2, ancho: Math.abs(r.width - innerWidth) < 2 };
    });
    ok(hoja.abajo && hoja.ancho, `Móvil (${scheme}): la lista de hoteles sube desde abajo, a todo lo ancho`);
    await shot(mp, `inicio-movil-${scheme}-lista`);
    await cerrarLista(mp);
    await shot(mp, `inicio-movil-${scheme}`);
    let l = await legible(mp);
    ok(l.overflow <= 0 && l.minFont >= 13, `Móvil (${scheme}) inicio: sin desbordamiento (${l.overflow}px), texto mínimo ${l.minFont}px`);
    await mp.click('.tabs a[data-tab=personas]');
    await mp.waitForSelector('.sec-radar .rad-row');
    const arriba = await mp.evaluate(() => document.querySelector('.sec-radar').getBoundingClientRect().top < document.querySelector('.per-list').getBoundingClientRect().top);
    ok(arriba, `Móvil (${scheme}): «Sin contacto reciente» encima del directorio`);
    await shot(mp, `personas-movil-${scheme}`);
    l = await legible(mp);
    ok(l.overflow <= 0 && l.minFont >= 13, `Móvil (${scheme}) personas: sin desbordamiento (${l.overflow}px), texto mínimo ${l.minFont}px`);

    // Al bajar, solo se va la fila de la marca: el selector y las pestañas se quedan fijos arriba
    await mp.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await mp.waitForTimeout(150);
    const fija = await mp.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      return { top: r('#pegado').top, marca: r('header.top').bottom, enOrden: r('.tabs').top >= r('#zona').bottom - 1, alto: r('#pegado').height };
    });
    ok(Math.abs(fija.top) < 1 && fija.marca <= 0 && fija.enOrden, `Móvil (${scheme}): al bajar, el selector y las pestañas quedan fijos arriba (${Math.round(fija.alto)}px)`);
    await shot(mp, `personas-movil-${scheme}-al-bajar`);
    const debajo = () =>
      mp.evaluate(() => {
        const v = document.querySelector('#view').getBoundingClientRect().top - document.querySelector('#pegado').getBoundingClientRect().bottom;
        return v >= -1 && v < 40 ? true : Math.round(v);
      });
    await elegir(mp, 'hot_11');
    await mp.waitForTimeout(200);
    ok((await debajo()) === true, `Móvil (${scheme}): al cambiar de hotel con la página bajada, la vista vuelve a empezar arriba`);
    await elegir(mp, '');
    await mp.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await mp.waitForTimeout(150);
    await mp.click('.tabs a[data-tab=interacciones]');
    await mp.waitForFunction(() => document.title.startsWith('Interacciones')); // hashchange llega después del clic
    const vista = await debajo();
    ok(vista === true, `Móvil (${scheme}): al cambiar de pestaña con la página bajada, la vista empieza justo debajo de las pestañas (${vista})`);
    await m.close();
  }

  ok(errors.length === 0, `Sin errores en consola ${errors.join(' | ')}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
