// Pruebas de indicadores: barrita de la ficha, pestaña con «Todos» y con un hotel, total BCN cargado,
// mes / acumulado, objetivos, catálogo (visibles, acumulado, mejor si, objetivo, definición) y gráfico. Uso:
//   python3 -m http.server 8765 --bind 127.0.0.1   (desde la carpeta del proyecto)
//   node tests/indicadores.test.js [carpeta-capturas]
// Todos los datos son ficticios y están hechos para que las cuentas se puedan comprobar a mano.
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

async function bienvenida(page, autor = 'Ana', disp = 'Ordenador') {
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', autor);
  await page.fill('#bv-disp', disp);
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
}

// Sep–nov cerrados, dic provisional. Alfa y Beta son hoteles; «bcn» es el total de Barcelona cargado.
const DATOS = {
  hot_11: {
    rot_voluntaria: { '09': 1.0, 10: 1.2, 11: 1.5, 12: 0.6 },
    absentismo: { '09': 4.0, 10: 5.0, 11: 6.0, 12: 3.0 },
    vacantes: { '09': 3, 10: 4, 11: 2, 12: 5 },
    coste_social: { '09': 100000, 10: 100000, 11: 100000 },
    presupuesto: { '09': 95000, 10: 95000, 11: 95000 },
    enps: { 11: 18 },
  },
  hot_22: {
    rot_voluntaria: { 10: 1.8, 11: 2.0 },
    absentismo: { 10: 4.0, 11: 4.4 },
    vacantes: { 10: 9, 11: 7 },
  },
  bcn: {
    rot_voluntaria: { 10: 1.3, 11: 1.4 },
    absentismo: { 10: 4.8, 11: 5.0 },
    vacantes: { 10: 22, 11: 20 },
  },
};

async function sembrar(page) {
  await page.evaluate(async (DATOS) => {
    const s = await import('./js/core/store.js');
    await s.save('hotel', 'hot_11', { codigo: '11', nombre: 'Hotel Alfa', marca: '', foco: true, contexto: '' });
    await s.save('hotel', 'hot_22', { codigo: '22', nombre: 'Hotel Beta', marca: '', foco: false, contexto: '' });
    for (const [hotelId, inds] of Object.entries(DATOS))
      for (const [indicador, meses] of Object.entries(inds))
        for (const [mes, valor] of Object.entries(meses)) {
          const periodo = `2026-${String(mes).padStart(2, '0')}`;
          const cierre = periodo !== '2026-12';
          await s.save('indicador', null, { hotelId, indicador, periodo, valor, cierre, fechaCorte: cierre ? '' : '2026-12-15' });
        }
    const I = await import('./js/core/indicadores.js');
    for (const [code, objetivo] of Object.entries({ rot_voluntaria: 1.5, absentismo: 4.5, vacantes: 5 })) await I.ajustar(code, { objetivo });
    I.setVista({ periodo: '2026-11', modo: 'mes', ver: 'visibles' });
  }, DATOS);
}

const ir = async (page, tab) => {
  await page.evaluate((t) => (location.hash = t), tab);
  await page.waitForTimeout(150);
};
const elegir = (page, id) => page.evaluate(async (id) => (await import('./js/contexto.js')).elegirHotel(id), id);
const vista = (page, v) => page.evaluate(async (v) => (await import('./js/core/indicadores.js')).setVista(v), v);
const texto = (page, sel) => page.locator(sel).first().innerText();
const card = (code) => `#view .ind-card[data-ind="${code}"]`;
const tesela = (code) => `.ind-barra .kpi-t[data-ind-ir="${code}"]`;
const IDS = { 'Hotel Alfa': 'hot_11', 'Hotel Beta': 'hot_22' };
const fila = (code, hotel) => `${card(code)} .ih-fila[data-hotel="${IDS[hotel]}"]`;
const leer = (page, sel) => page.locator(sel).first().getAttribute('aria-label');
const tc = (page, sel) => page.locator(sel).first().textContent();
const limpio = (t) => t.replace(/\s+/g, ' ').trim();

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
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);
  await bienvenida(page);

  // ── Sin datos ──────────────────────────────────────────────────────────────
  await ir(page, '#indicadores');
  await page.waitForSelector('#view .empty');
  ok((await texto(page, '#view .empty')).includes('código BCN'), 'Sin datos: explica que el total de Barcelona se carga con el código BCN');
  await page.click('#view [data-catalogo]');
  await page.waitForSelector('#dlg-catalogo[open]');
  ok((await page.locator('#dlg-catalogo .cat-row').count()) === 11, 'El catálogo tiene todos los indicadores (11, presupuesto incluido)');
  ok(!(await page.isChecked('#dlg-catalogo [data-cat="presupuesto"] [data-cat-visible]')), 'El presupuesto no es visible de serie');
  ok(await page.isChecked('#dlg-catalogo [data-cat="absentismo"] input[data-cat-acum][value="media"]'), 'Absentismo: el acumulado es la media');
  ok(await page.isChecked('#dlg-catalogo [data-cat="vacantes"] input[data-cat-acum][value="ultimo"]'), 'Vacantes: el acumulado es el dato de cierre');
  ok((await texto(page, '#dlg-catalogo [data-cat="desviacion"] .cat-campos')).includes('Se recalcula'), 'Desviación: se recalcula, no se elige');
  await page.click('#dlg-catalogo [data-close]');

  await sembrar(page);
  await page.waitForSelector(card('rot_voluntaria'));

  // ── «Todos»: total BCN, objetivo, evolución en barritas y cada hotel en una barra ──────
  ok((await page.locator('#view .ind-card').count()) === 6, 'Visibles: 6 tarjetas (las que tienen datos en el mes)');
  const vacios = await page.locator('#view .ind-vacios .chip').allInnerTexts();
  ok(vacios.length === 4 && vacios.includes('Rotación involuntaria') && limpio(await tc(page, '#view .ind-vacios h2')) === 'Sin datos en nov 2026', `Las otras 4, sin datos, en una línea al final: ${vacios.join(', ')}`);
  ok((await texto(page, '#view .view-head')).includes('Cierre de mes'), 'Noviembre: cierre de mes, en la línea de arriba');
  // Los controles, en una fila: el mes, Mes/Acumulado y el menú (1.4.1)
  const nFilas = await page.$$eval('#view .ind-filtros > *', (xs) => [...new Set(xs.map((x) => Math.round(x.getBoundingClientRect().top + x.getBoundingClientRect().height / 2)))].length);
  ok(nFilas === 1 && (await page.locator('#view .ind-filtros > *').count()) === 3, `Mes, Mes/Acumulado y el menú, en una sola fila (${nFilas})`);
  ok(!(await page.isVisible('#view .ind-mas-panel')), 'Visibles/Todos y el catálogo, guardados en el menú');
  await page.click('#view .ind-mas summary');
  ok((await page.isVisible('#view input[data-ind-ver][value="todos"] + span')) && (await page.isVisible('#view .ind-mas-panel [data-catalogo]')), 'Al abrir el menú: Visibles/Todos y el catálogo');
  await page.mouse.click(5, 5);
  await page.waitForFunction(() => !document.querySelector('#view .ind-mas').open);
  ok(true, 'Tocar fuera lo cierra');
  const rot = limpio(await tc(page, `${card('rot_voluntaria')} .ih-hero`));
  ok(rot.startsWith('Total BCN 1,4 %') && rot.includes('+0,1 ppvs oct'), `Total BCN cargado (no la media) y su variación: «${rot}»`);
  ok(rot.includes('Objetivo 1,5 %') && rot.includes('el total lo cumple; −0,1 pp') && (await page.locator(`${card('rot_voluntaria')} .ih-chip.bien`).count()) === 1, 'Objetivo, y el total lo cumple');
  ok((await page.locator(`${card('rot_voluntaria')} .ih-chip-w .dl.mal`).count()) === 1, 'Rotación que sube: en rojo');
  const evo = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} .ie-l i`)].map((e) => `${e.className}|${e.title}|${parseFloat(e.style.left)}`), card('rot_voluntaria'));
  ok(evo.join(' · ') === 'cumple|oct 2026: 1,3 % · cumple el objetivo|90.91 · ult cumple|nov 2026: 1,4 % · cumple el objetivo|100', `Evolución en línea con bolitas: oct y nov, la última (el mes elegido) destacada y cada una dice si cumplió el objetivo (${evo.join(' · ')})`);
  ok((await page.locator(`${card('rot_voluntaria')} .ie-l polyline`).count()) === 1 && (await page.locator(`${card('rot_voluntaria')} .ie-obj`).count()) === 1, 'Con su línea y la raya del objetivo');
  ok((await page.getAttribute(`${card('rot_voluntaria')} .ie`, 'aria-label')) === 'Evolución del total BCN: oct 2026 1,3 %, nov 2026 1,4 %; objetivo 1,5 %', 'Y su lectura para lectores de pantalla');
  const alfa = await leer(page, fila('rot_voluntaria', 'Hotel Alfa'));
  ok(alfa === 'Hotel Alfa: 1,5 %, +0,3 pp vs oct, cumple el objetivo (±0,0 pp)', `Fila de Alfa: valor, vs oct y vs objetivo «${alfa}»`);
  ok(limpio(await texto(page, fila('rot_voluntaria', 'Hotel Alfa'))) === 'Hotel Alfa 1,5 % +0,3 pp', 'En una línea: nombre, barra, valor y variación');
  ok((await page.locator(`${fila('rot_voluntaria', 'Hotel Alfa')} > .dl.mal`).count()) === 1, 'Alfa sube la rotación: en rojo');
  ok((await page.locator(`${fila('rot_voluntaria', 'Hotel Alfa')}.cumple`).count()) === 1, 'Alfa justo en el objetivo: cumple (barra verde)');
  ok((await page.locator(`${fila('rot_voluntaria', 'Hotel Beta')}.no-cumple`).count()) === 1, 'Beta por encima del objetivo: no cumple (barra terracota)');
  ok(limpio(await tc(page, `${card('rot_voluntaria')} .ih-cumplen`)) === '1 de 2 en objetivo', '«1 de 2 en objetivo»');
  const barras = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} .ih-fila`)].map((f) => ({ w: parseFloat(f.querySelector('.ih-bar').style.width), obj: parseFloat(f.querySelector('.ih-m.obj').style.left), bcn: parseFloat(f.querySelector('.ih-m.bcn').style.left) })), card('rot_voluntaria'));
  ok(barras[1].w > barras[0].w && barras[0].obj === barras[1].obj && barras[0].bcn < barras[0].obj, 'Barras en la misma escala (desde cero), con el objetivo y el total como marcas');
  const orden = await page.locator(`${card('rot_voluntaria')} .ih-fila .ih-n`).allInnerTexts();
  ok(orden.join('|') === 'Hotel Alfa|Hotel Beta', 'Hoteles en orden fijo: foco primero, luego por nombre');
  const vac = limpio(await tc(page, `${card('vacantes')} .ih-hero`));
  ok(vac.includes('20') && vac.includes('Objetivo 5 por hotel'), `Vacantes: el total es una suma y no se compara con el objetivo por hotel «${vac}»`);
  ok((await page.locator(`${card('vacantes')} .ie-obj`).count()) === 0 && (await page.locator(`${card('vacantes')} .ih-m.bcn`).count()) === 0, 'Vacantes con «Todos»: sin raya de objetivo en la evolución ni marca del total en las barras (es una suma)');
  ok((await page.locator(`${card('vacantes')} .ih-fila .ih-m.obj`).count()) === 2, 'Pero sí el objetivo por hotel en cada barra');
  ok(limpio(await tc(page, `${card('desviacion')} .ih-hero`)).includes('sin cargar') && (await page.locator(`${card('desviacion')} .ie`).count()) === 0, 'Desviación sin datos del total: «sin cargar» y sin evolución vacía');
  ok(limpio(await tc(page, `${card('enps')} .ih-sin`)) === 'Sin dato en nov: Hotel Beta', 'Un hotel sin dato del mes: en una línea');
  await shot(page, 'indicadores-todos');

  // Visibles / Todos (en el menú)
  await page.click('#view .ind-mas summary');
  await page.check('#view input[data-ind-ver][value="todos"]');
  await page.waitForFunction(() => document.querySelectorAll('#view .ind-card').length === 7);
  ok(await page.locator(card('presupuesto')).isVisible(), '«Todos» enseña también el presupuesto');
  ok(limpio(await page.textContent('#view .ind-mas.activo summary')) === 'Todos · 11', 'Con «Todos», el menú lo dice: «Todos · 11»');
  await page.click('#view .ind-mas summary');
  await page.check('#view input[data-ind-ver][value="visibles"]');
  await page.waitForFunction(() => document.querySelectorAll('#view .ind-card').length === 6);

  // ── Acumulado ──────────────────────────────────────────────────────────────
  await page.check('#view input[data-ind-modo][value="acum"]');
  await page.waitForFunction(() => document.querySelector('#view .sub')?.textContent.includes('acumulado'));
  const alfaAcum = await leer(page, fila('rot_voluntaria', 'Hotel Alfa'));
  ok(alfaAcum.includes('3,7 %'), `Acumulado de rotación: se suman los meses (1 + 1,2 + 1,5) «${alfaAcum}»`);
  ok(alfaAcum.includes('cumple el objetivo (−12,8 pp)'), 'Objetivo acumulado de lo que se suma: mensual × meses (1,5 × 11 = 16,5)');
  ok((await page.locator(`${fila('rot_voluntaria', 'Hotel Alfa')} > .dl.neutro`).count()) === 1, 'En acumulado, lo que suma el mes no se juzga');
  ok((await leer(page, fila('absentismo', 'Hotel Alfa'))).startsWith('Hotel Alfa: 5,0 %'), 'Absentismo acumulado: media de los meses (4, 5, 6)');
  ok((await leer(page, fila('vacantes', 'Hotel Alfa'))).startsWith('Hotel Alfa: 2,'), 'Vacantes acumuladas: dato de cierre (el de noviembre)');
  ok((await leer(page, fila('desviacion', 'Hotel Alfa'))).startsWith('Hotel Alfa: 5,3 %'), 'Desviación acumulada: recalculada con coste y presupuesto (300.000 vs 285.000)');
  const evoAcum = limpio(await tc(page, `${card('rot_voluntaria')} .ie-m`));
  ok(evoAcum === 'enenov' && (await page.locator(`${card('rot_voluntaria')} .ie-l i`).count()) === 2, `Evolución acumulada: de enero al mes elegido (${evoAcum})`);
  await shot(page, 'indicadores-acumulado');

  // ── Mes provisional y total que falta ────────────────────────────────────
  await page.check('#view input[data-ind-modo][value="mes"]');
  await page.click('#view [data-mes="1"]');
  await page.waitForFunction(() => document.querySelector('.mes-step strong')?.textContent === 'dic 2026');
  ok((await texto(page, '#view .view-head')).includes('Provisional · datos a 15 dic'), 'Diciembre: provisional con su fecha de corte');
  ok(await page.locator('#view [data-mes="1"]').isDisabled(), 'No se pasa del último mes con datos');
  ok(await page.locator('#view .aviso-bcn').isVisible(), 'Avisa si falta el total BCN del mes');
  await page.click('#view [data-mes="-1"]');
  await page.waitForFunction(() => document.querySelector('.mes-step strong')?.textContent === 'nov 2026');

  // ── Un hotel: solo ese hotel ─────────────────────────────────────────────
  await page.click(fila('rot_voluntaria', 'Hotel Alfa'));
  await page.waitForSelector('#view .g-leyenda');
  ok((await page.locator('#view .ih-filas').count()) === 0, 'Con un hotel no salen los demás');
  const uno = limpio(await texto(page, `${card('rot_voluntaria')} .ind-uno`));
  ok(uno.includes('1,5 %') && uno.includes('+0,3 pp vs oct') && uno.includes('+0,1 pp vs BCN') && uno.includes('±0,0 pp vs obj.'), `Hotel: mes anterior, total BCN y objetivo «${uno}»`);
  ok(!(await texto(page, `${card('vacantes')} .ind-uno`)).includes('BCN'), 'Vacantes de un hotel: no se comparan con el total (es una suma)');
  ok((await page.locator(`${card('rot_voluntaria')} .g-linea.contexto`).count()) === 1, 'Gráfico del hotel: con la línea del total BCN');
  ok((await page.locator(`${card('vacantes')} .g-linea.contexto`).count()) === 0, 'Gráfico de vacantes del hotel: sin el total');
  ok((await texto(page, '#view .g-leyenda')).includes('Total BCN'), 'La leyenda dice «Total BCN»');
  await shot(page, 'indicadores-hotel');

  // Gráfico del hotel: bolitas, etiqueta flotante con ratón y con teclado
  const g = page.locator(`${card('rot_voluntaria')} .graf`);
  ok((await g.locator('svg .g-bola').count()) === 3, 'Gráfico del hotel: una bolita por mes con dato (sep, oct y nov)');
  await g.focus();
  await page.waitForTimeout(50);
  ok((await g.locator('.g-tip').innerText()).startsWith('nov 2026'), 'Con el teclado: el gráfico enseña el último mes');
  await page.keyboard.press('ArrowLeft');
  ok((await g.locator('.g-tip').innerText()).startsWith('oct 2026'), 'Flecha izquierda: el mes anterior');
  const tip = limpio(await g.locator('.g-tip').innerText());
  ok(tip.includes('Hotel Alfa 1,2 %') && tip.includes('Total BCN 1,3 %') && tip.includes('Objetivo 1,5 %'), `La etiqueta lleva el hotel, el total y el objetivo «${tip}»`);
  ok((await page.locator(`${card('rot_voluntaria')} table.sr, ${card('rot_voluntaria')} .sr table`).count()) === 1, 'Cada gráfico lleva su tabla para lectores de pantalla');
  await page.mouse.move(0, 0);
  await g.blur();
  const bb = await g.boundingBox();
  await page.mouse.move(bb.x + bb.width * 0.5, bb.y + bb.height * 0.5);
  ok(await g.locator('.g-tip').isVisible(), 'Con el ratón: aparece la etiqueta');
  ok((await page.locator('#view .ind-card').count()) === 6 && (await page.locator('#view .ind-vacios .chip').count()) === 4, 'Con un hotel, lo que no tiene ningún dato suyo también va en la línea del final');

  // ── Barrita arriba de la pestaña (solo con un hotel) ─────────────────────
  await page.waitForSelector('#view .ind-barra .kpi-t');
  ok((await page.locator('#view .ind-barra .kpi-t').count()) === 10, 'Barrita: una tesela por indicador visible');
  ok(
    await page.evaluate(() => {
      const b = document.querySelector('#view .ind-barra').getBoundingClientRect();
      return b.top < document.querySelector('#view .ind-card').getBoundingClientRect().top && b.top > document.querySelector('#view .ind-filtros').getBoundingClientRect().top;
    }),
    'La barrita va arriba: debajo de los filtros y antes de las tarjetas',
  );
  const t = limpio(await texto(page, tesela('rot_voluntaria')));
  ok(t.includes('1,5 %') && t.includes('+0,3 pp oct') && t.includes('+0,1 pp BCN') && t.includes('±0,0 pp obj.'), `Tesela con las tres comparaciones «${t}»`);
  ok(!(await texto(page, tesela('vacantes'))).includes('BCN'), 'Tesela de vacantes sin comparar con el total');
  await page.check('#view input[data-ind-modo][value="acum"]');
  await page.waitForFunction(() => document.querySelector('.ind-barra .kpi-t strong')?.textContent === '3,7 %');
  ok(true, 'La barrita sigue a Mes / Acumulado de la pestaña');
  await page.check('#view input[data-ind-modo][value="mes"]');
  await page.waitForFunction(() => document.querySelector('.ind-barra .kpi-t strong')?.textContent === '1,5 %');
  await shot(page, 'indicadores-barrita');
  await page.click(tesela('absentismo'));
  await page.waitForSelector(`${card('absentismo')}.destello`);
  ok(page.url().endsWith('#indicadores'), 'Tocar una tesela lleva a ese indicador');
  await elegir(page, null);
  await page.waitForSelector('#view .ih-filas');
  ok((await page.locator('#view .ind-barra').count()) === 0, 'Con «Todos» no hay barrita');
  await elegir(page, 'hot_11');
  await page.waitForSelector('#view .ind-barra');

  // ── Catálogo ──────────────────────────────────────────────────────────────
  await page.click('#view .ind-mas summary');
  await page.click('#view [data-catalogo]');
  await page.waitForSelector('#dlg-catalogo[open]');
  await page.uncheck('#dlg-catalogo [data-cat="enps"] [data-cat-visible]');
  await hasta(page, async () => (await import('./js/core/indicadores.js')).visibles().length === 9);
  ok(true, 'Quitar un visible lo quita de «Visibles»');
  await page.check('#dlg-catalogo [data-cat="absentismo"] input[data-cat-acum][value="ultimo"]');
  await hasta(page, async () => (await import('./js/core/indicadores.js')).indicador('absentismo').acumula === 'ultimo');
  await page.check('#dlg-catalogo [data-cat="absentismo"] input[data-cat-mejor][value="sube"]');
  await page.fill('#dlg-catalogo #cat-vacantes-obj', 'abc');
  await page.press('#dlg-catalogo #cat-vacantes-obj', 'Tab');
  ok(await page.locator('#dlg-catalogo [data-cat="vacantes"] [data-cat-err]').isVisible(), 'Objetivo que no es un número: aviso');
  await page.fill('#dlg-catalogo #cat-vacantes-obj', '3,5');
  await page.press('#dlg-catalogo #cat-vacantes-obj', 'Tab');
  await page.fill('#dlg-catalogo #cat-rot_voluntaria-obj', '');
  await page.press('#dlg-catalogo #cat-rot_voluntaria-obj', 'Tab');
  await page.fill('#dlg-catalogo #cat-lead_time-def', 'Mi definición.');
  await page.press('#dlg-catalogo #cat-lead_time-def', 'Tab');
  await page.check('#dlg-catalogo [data-cat="rot_voluntaria"] input[data-cat-acum][value="ultimo"]');
  ok((await texto(page, '#dlg-catalogo [data-cat="rot_voluntaria"] [data-cat-obj-lbl]')) === 'Objetivo', 'Si deja de sumarse, el objetivo deja de ser «mensual»');
  await page.waitForFunction(() => document.querySelector('#cat-st')?.textContent === 'Guardado');
  await shot(page, 'indicadores-catalogo');
  await page.click('#dlg-catalogo [data-close]');
  const cat = await page.evaluate(async () => {
    const I = await import('./js/core/indicadores.js');
    const s = await import('./js/core/store.js');
    return {
      vac: I.indicador('vacantes').objetivo,
      rot: I.indicador('rot_voluntaria').objetivo,
      def: I.indicador('lead_time').def,
      mejor: I.indicador('absentismo').mejor,
      registros: s.list('catalogo').length,
    };
  });
  ok(cat.vac === 3.5 && cat.rot === null && cat.def === 'Mi definición.' && cat.mejor === 'sube', `Catálogo guardado ${JSON.stringify(cat)}`);
  ok(cat.registros === 5, 'Los cambios del catálogo son registros (uno por indicador tocado) que viajan al sincronizar');
  await page.waitForFunction(() => document.querySelectorAll('#view .ind-card').length === 5);
  ok((await page.locator('#view input[data-ind-ver][value="visibles"] + span').textContent()) === 'Visibles · 9', 'El contador de visibles se actualiza');
  ok(!(await texto(page, `${card('rot_voluntaria')} .ind-uno`)).includes('obj.'), 'Sin objetivo: no hay comparación con él');
  await vista(page, { modo: 'acum' });
  await page.waitForFunction(() => document.querySelector('#view [data-ind="absentismo"] .big')?.textContent === '6,0 %');
  ok((await page.locator(`${card('absentismo')} .ind-uno .dl.bien`).count()) >= 1, 'Absentismo con dato de cierre (6,0 %) y «mejor si sube»: sube en verde');
  await vista(page, { modo: 'mes' });

  // Se recuerda la vista al recargar
  await vista(page, { modo: 'acum', ver: 'todos' });
  await page.reload();
  await page.waitForSelector('#view .ind-card');
  ok((await page.isChecked('#view input[data-ind-modo][value="acum"]')) && (await page.isChecked('#view input[data-ind-ver][value="todos"]')), 'Mes/acumulado y visibles/todos se recuerdan al recargar');
  await vista(page, { modo: 'mes', ver: 'visibles' });

  // ── Móvil: nada se sale por los lados ─────────────────────────────────────
  const mctx = await browser.newContext({ ...devices['Pixel 7'] });
  const m = await mctx.newPage();
  watchErrors(m, errors);
  await m.goto(BASE);
  await bienvenida(m, 'Ana', 'Móvil');
  await sembrar(m);
  // true, o qué se sale por la derecha
  const sinDesborde = () =>
    m.evaluate(() => {
      const W = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth <= W) return true;
      const fuera = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > W + 1 && e.parentElement.getBoundingClientRect().right <= W + 1);
      return `${document.documentElement.scrollWidth} > ${W}: ${fuera.slice(0, 5).map((e) => `${e.tagName}.${e.className?.baseVal ?? e.className}`).join(' ')}`;
    });
  await ir(m, '#indicadores');
  await m.waitForSelector('#view .ind-card .ih-filas');
  ok((await sinDesborde()) === true, 'Móvil, «Todos»: sin desbordar a lo ancho');
  await elegir(m, 'hot_11');
  await m.waitForSelector('#view .g-leyenda');
  ok((await sinDesborde()) === true, 'Móvil, un hotel: sin desbordar a lo ancho');
  await m.waitForSelector('#view .ind-barra .kpi-t');
  const barraMovil = await sinDesborde();
  ok(barraMovil === true, `Móvil: la barrita se desliza dentro de su caja ${barraMovil === true ? '' : barraMovil}`);
  await shot(m, 'indicadores-movil-barrita');
  await mctx.close();

  await ctx.close();
  await browser.close();
  ok(errors.length === 0, `Sin errores en consola ${errors.length ? JSON.stringify(errors) : ''}`);
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
