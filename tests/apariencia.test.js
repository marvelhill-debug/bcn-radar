// Apariencia (v0.10.1): tema, tamaño de letra, densidad, fotos de los hoteles, color y animaciones, en
// Ajustes → Apariencia. Cada ajuste se aplica al momento, se guarda solo en este dispositivo, se aplica antes
// del primer pintado (sin parpadeo), ignora valores raros y vuelve a lo de serie. Contraste de los cuatro
// colores en claro y oscuro, y el móvil con la letra muy grande sin desbordar.
// Uso: node tests/apariencia.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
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
async function bienvenida(page) {
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', 'Ana');
  await page.fill('#bv-disp', 'Pruebas');
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
}
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();

/** Dos hoteles (Alfa con foto) y tres personas con alguna interacción y tarea. */
const sembrar = (page) =>
  page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 40;
    const g = c.getContext('2d');
    g.fillStyle = '#7a9cc6';
    g.fillRect(0, 0, 64, 40);
    const foto = c.toDataURL('image/jpeg', 0.8);
    await s.save('hotel', 'hot_101', { codigo: '101', nombre: 'Hotel Alfa', marca: '', foco: false, contexto: '', ubicacion: null, foto, encuadre: 'centro' });
    await s.save('hotel', 'hot_202', { codigo: '202', nombre: 'Hotel Beta', marca: '', foco: false, contexto: '', ubicacion: null });
    const per = async (id, nombre, hotelId, puesto, departamento) => {
      await s.save('persona', id, { nombre, contacto: '', contexto: '' });
      await s.save('asignacion', null, { personaId: id, hotelId, puesto, departamento, desde: '2025-03-01', hasta: '' });
    };
    await per('per_lola', 'Lola Gil', 'hot_101', 'Jefa de cocina', 'Cocina');
    await per('per_marta', 'Marta Soler', 'hot_101', 'Directora de hotel', 'Dirección');
    await per('per_nil', 'Nil Soto', 'hot_202', 'F&B manager', 'F&B');
    const hoy = new Date().toLocaleDateString('sv-SE');
    await s.save('interaccion', 'int_1', { fecha: hoy, hora: '10:00', hotelId: 'hot_101', personaIds: ['per_lola'], tipo: 'Individual', titulo: '', registradoPor: 'Ana' });
    await s.save('tarea', 'tar_1', { interaccionId: 'int_1', descripcion: 'Buscar el curso', fechaPrevista: '', estado: 'pendiente', fechaFin: '', registradoPor: 'Ana' });
  });

const raiz = (page) => page.evaluate(() => ({ ...document.documentElement.dataset }));
const guardado = (page) => page.evaluate(() => ({ ap: localStorage.getItem('bcn-apariencia'), tema: localStorage.getItem('bcn-theme') }));
const estilo = (page, sel, prop) => page.evaluate(([sel, prop]) => getComputedStyle(document.querySelector(sel))[prop], [sel, prop]);
async function apariencia(page) {
  await page.click('.rueda');
  await page.waitForSelector('#dlg-ajustes[open]');
  await page.click('#dlg-ajustes [data-aj-sec="apariencia"]');
  await page.waitForSelector('#aj-apariencia .aj-op');
}
const elegir = (page, k, v) => page.click(`#aj-apariencia label:has(input[name="ap-${k}"][value="${v}"])`);
async function cerrarAjustes(page) {
  await page.click('#dlg-ajustes .dlg-head [data-close]');
  await page.waitForSelector('#dlg-ajustes', { state: 'detached' });
}

/** Contraste WCAG de los pares que importan, con el color y el tema que haya puestos. */
const contrastes = (page) =>
  page.evaluate(() => {
    const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
    const lum = (c) => {
      const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const cr = (a, b) => {
      const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    const par = (color, fondo) => {
      const el = document.createElement('div');
      el.style.color = `var(${color})`;
      el.style.background = `var(${fondo})`;
      document.body.append(el);
      const cs = getComputedStyle(el);
      const r = cr(cs.color, cs.backgroundColor);
      el.remove();
      return Math.round(r * 100) / 100;
    };
    return {
      boton: par('--on-accent', '--accent'),
      texto: Math.min(par('--accent-text', '--bg'), par('--accent-text', '--surface'), par('--accent-text', '--surface-2'), par('--accent-text', '--accent-soft')),
      barra: par('--on-topbar', '--topbar'),
      acento: par('--accent', '--bg'),
    };
  });

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ── Ordenador ───────────────────────────────────────────────────────────────
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);
  await bienvenida(page);
  await sembrar(page);
  await page.reload();
  await page.waitForSelector('.per-row');

  ok(Object.keys(await raiz(page)).length === 0, 'De serie, sin ningún ajuste puesto en la página');
  await apariencia(page);
  const grupos = await page.$$eval('#aj-apariencia .aj-op > .lbl', (xs) => xs.map((x) => x.textContent));
  ok(grupos.join('|') === 'Tema|Tamaño de letra|Densidad|Fotos de los hoteles|Color|Animaciones', `Apariencia: ${grupos.join(', ')}`);
  const marcados = await page.$$eval('#aj-apariencia input:checked', (xs) => xs.map((x) => x.closest('label').textContent.trim()));
  ok(marcados.join('|') === 'Automático|Normal|Compacta|Con foto|Teja|Sí', `De serie: ${marcados.join(', ')}`);
  const opciones = await page.$$eval('#aj-apariencia .seg', (gs) => gs.map((g) => [...g.querySelectorAll('label')].map((l) => l.textContent.trim()).join('/')));
  ok(
    opciones.join(' | ') === 'Automático/Claro/Oscuro | Normal/Grande/Muy grande | Compacta/Cómoda | Con foto/Solo el nombre | Teja/Oliva/Azul/Granate | Sí/No',
    'Las opciones de cada ajuste',
  );
  ok((await page.locator('#aj-apariencia .seg-color .muestra').count()) === 4, 'Cada color con su muestra');
  ok((await page.textContent('#aj-apariencia')).includes('no viaja al sincronizar'), 'Dice que es de este dispositivo');
  await shot(page, 'apariencia-escritorio');

  // Tamaño de letra
  ok((await estilo(page, 'body', 'fontSize')) === '15px', 'Letra normal: 15 px de base');
  await elegir(page, 'letra', 'grande');
  ok((await raiz(page)).letra === 'grande' && (await estilo(page, 'body', 'fontSize')) === '16.8px', 'Grande: todo el texto un 12 % más grande, al momento');
  await elegir(page, 'letra', 'muy-grande');
  ok((await estilo(page, 'body', 'fontSize')) === '18.75px', 'Muy grande: un 25 % más');
  ok((await estilo(page, '.per-main .m', 'fontSize')) === '16.25px', 'También el texto pequeño (13 → 16,25 px)');
  ok((await estilo(page, '.brand', 'fontSize')) === '21px' && (await estilo(page, '.pill', 'fontSize')) === '13px', 'La barra de arriba no cambia (cabe siempre en una línea)');

  // Densidad
  ok((await estilo(page, '.per-row', 'paddingTop')) === '9px', 'Compacta: filas de lista apretadas');
  await elegir(page, 'densidad', 'comoda');
  ok((await raiz(page)).densidad === 'comoda' && (await estilo(page, '.per-row', 'paddingTop')) === '14px' && (await estilo(page, '.per-list', 'rowGap')) === '10px', 'Cómoda: más aire en las filas y entre ellas');

  // Color
  ok((await estilo(page, '.top', 'backgroundColor')) === 'rgb(180, 83, 47)', 'Teja: la barra de arriba, en teja');
  await elegir(page, 'color', 'azul');
  ok((await estilo(page, '.top', 'backgroundColor')) === 'rgb(47, 102, 144)' && (await page.getAttribute('meta[name=theme-color]', 'content')) === '#2F6690', 'Azul: la barra de arriba y la del navegador, en azul');
  ok((await estilo(page, '.tabs a[aria-current]', 'borderBottomColor')) === 'rgb(47, 102, 144)', 'Y la pestaña marcada, subrayada en azul');
  ok((await page.locator('.seg-color input[value=azul]:checked').count()) === 1, 'Queda marcado «Azul»');

  // Fotos
  await cerrarAjustes(page);
  await page.click('#zona [data-elegir]');
  await page.waitForSelector('.eh-row');
  ok((await page.locator('.eh-row .foto.eh-foto:visible').count()) === 2, 'Con foto: la lista de hoteles con sus fotos');
  await page.click('.eh-row[data-ctx="hot_101"]');
  await page.waitForSelector('#zona .sel-btn .foto.sel-foto');
  ok(await page.isVisible('#zona .sel-btn .foto.sel-foto'), 'Y el selector con la foto de Alfa');
  await apariencia(page);
  await elegir(page, 'fotos', 'no');
  ok((await raiz(page)).fotos === 'no' && !(await page.isVisible('#zona .sel-btn .foto.sel-foto')), 'Solo el nombre: el selector sin foto');
  await cerrarAjustes(page);
  await page.click('#zona [data-elegir]');
  await page.waitForSelector('.eh-row');
  ok((await page.locator('.eh-row .foto:visible, .eh-row .eh-ico:visible').count()) === 0, 'Ni la lista de hoteles (tampoco el icono de «Todos»)');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // Animaciones
  const anim = () =>
    page.evaluate(() => {
      const el = document.createElement('div');
      el.className = 'view entra-1';
      document.body.append(el);
      const n = getComputedStyle(el).animationName;
      el.remove();
      return n;
    });
  ok((await anim()) === 'entra-1', 'Con animaciones: la vista entra deslizándose');
  await apariencia(page);
  await elegir(page, 'animaciones', 'no');
  ok((await raiz(page)).animaciones === 'no' && (await anim()) === 'none', 'Sin animaciones: ninguna');
  ok(await page.evaluate(async () => (await import('./js/theme.js')).menosMovimiento()), 'Y el gesto de deslizar tampoco mueve la vista');

  // Guardado, solo en este dispositivo y antes del primer pintado
  const g = await guardado(page);
  ok(g.ap === JSON.stringify({ letra: 'muy-grande', densidad: 'comoda', fotos: 'no', color: 'azul', animaciones: 'no' }), `Se guarda en este dispositivo, solo lo que no es de serie (${g.ap})`);
  const enDatos = await page.evaluate(async () => JSON.stringify((await import('./js/core/store.js')).list('hotel')).includes('muy-grande'));
  ok(!enDatos, 'No va con los datos (no viaja al sincronizar)');
  await cerrarAjustes(page);
  await page.route('**/js/app.js', (r) => r.abort());
  await page.reload();
  const antes = await raiz(page);
  ok(antes.letra === 'muy-grande' && antes.color === 'azul' && antes.densidad === 'comoda' && antes.fotos === 'no' && antes.animaciones === 'no', 'Se aplica antes de que arranque la app: sin parpadeo');
  await page.unroute('**/js/app.js');
  await page.reload();
  await page.waitForSelector('.per-row');
  ok((await estilo(page, 'body', 'fontSize')) === '18.75px' && (await estilo(page, '.top', 'backgroundColor')) === 'rgb(47, 102, 144)', 'Y sigue igual al recargar');

  // Tema oscuro con color: la barra de arriba, oscura
  await apariencia(page);
  await elegir(page, 'tema', 'dark');
  ok((await estilo(page, '.top', 'backgroundColor')) === 'rgb(35, 37, 31)' && (await page.getAttribute('meta[name=theme-color]', 'content')) === '#23251F', 'Oscuro: la barra de arriba oscura, sea cual sea el color');
  await shot(page, 'apariencia-escritorio-oscuro');

  // Volver a lo de serie
  await page.click('#aj-apariencia [data-ap-reset]');
  ok(Object.keys(await raiz(page)).length === 0, '«Volver a lo de serie»: todo como venía, tema incluido');
  const g2 = await guardado(page);
  ok(g2.ap === null && g2.tema === null, 'Y no queda nada guardado');
  const marc2 = await page.$$eval('#aj-apariencia input:checked', (xs) => xs.map((x) => x.value));
  ok(marc2.join('|') === 'auto|normal|compacta|si|teja|si', 'Las opciones vuelven a las de serie');
  ok(await page.locator('.toast:has-text("Apariencia de serie")').count(), 'Con su aviso');
  await cerrarAjustes(page);

  // Valores raros (escritos a mano o de otra versión): se ignoran
  await page.evaluate(() => localStorage.setItem('bcn-apariencia', JSON.stringify({ color: 'fucsia', letra: 'enorme', densidad: 'comoda' })));
  await page.reload();
  await page.waitForSelector('.per-row');
  const raro = await raiz(page);
  ok(!raro.color && !raro.letra && raro.densidad === 'comoda', 'Un valor que no existe se ignora; los buenos se aplican');
  await page.evaluate(() => localStorage.setItem('bcn-apariencia', '{roto'));
  await page.reload();
  await page.waitForSelector('.per-row');
  ok(Object.keys(await raiz(page)).length === 0, 'Lo guardado roto no rompe nada');

  // Contraste de los cuatro colores, en claro y en oscuro
  for (const tema of ['light', 'dark']) {
    for (const color of ['teja', 'oliva', 'azul', 'granate']) {
      await page.evaluate(([t, c]) => {
        const r = document.documentElement;
        r.dataset.theme = t;
        if (c === 'teja') delete r.dataset.color;
        else r.dataset.color = c;
      }, [tema, color]);
      const c = await contrastes(page);
      ok(c.boton >= 4.5 && c.texto >= 4.5 && (tema === 'dark' || c.barra >= 4.5) && c.acento >= 3, `Contraste ${color} (${tema === 'light' ? 'claro' : 'oscuro'}): botón ${c.boton}, texto ${c.texto}, barra ${c.barra}, acento ${c.acento}`);
    }
  }
  await ctx.close();

  // ── Móvil con la letra muy grande ──────────────────────────────────────────
  const mctx = await browser.newContext({ ...devices['Pixel 7'] });
  const mp = await mctx.newPage();
  watchErrors(mp, errors);
  await mp.goto(BASE);
  await bienvenida(mp);
  await sembrar(mp);
  await mp.evaluate(() => localStorage.setItem('bcn-apariencia', JSON.stringify({ letra: 'muy-grande', densidad: 'comoda', color: 'granate' })));
  await mp.reload();
  await mp.waitForSelector('.per-row');
  const medir = (sel) =>
    mp.evaluate((sel) => {
      const d = sel ? document.querySelector(sel) : null;
      // Sin la barra de arriba, que no cambia de tamaño a propósito.
      const zonas = d ? [d] : [...document.querySelectorAll('.pegado, .main')];
      const textos = zonas.flatMap((z) => [...z.querySelectorAll('*')]).filter((x) => x.offsetParent && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      return {
        pagina: document.documentElement.scrollWidth - innerWidth,
        dialogo: d ? d.scrollWidth - d.clientWidth : 0,
        min: Math.min(...textos.map((x) => parseFloat(getComputedStyle(x).fontSize))),
      };
    }, sel);
  for (const tab of ['personas', 'interacciones', 'indicadores']) {
    await mp.click(`.tabs a[data-tab=${tab}]`);
    await mp.waitForTimeout(250);
    const m = await medir();
    ok(m.pagina <= 0 && m.min >= 16, `Móvil, letra muy grande, ${tab}: sin desbordar (${m.pagina}px), texto mínimo ${m.min}px`);
  }
  await shot(mp, 'apariencia-movil-indicadores');
  const barra = await mp.evaluate(() => {
    const b = document.querySelector('.brand').getBoundingClientRect();
    const p = document.querySelector('.pill').getBoundingClientRect();
    return [Math.round(b.right), Math.round(p.left), Math.round(b.height)];
  });
  ok(barra[0] <= barra[1] && barra[2] < 40, `La barra de arriba en una línea, sin solaparse (${barra.join(', ')})`);
  await mp.click('.tabs a[data-tab=personas]');
  await mp.click('.per-row:has(.nm:text-is("Lola Gil"))');
  await mp.waitForSelector('#dlg-per[open] .per-hero');
  let m = await medir('#dlg-per');
  ok(m.pagina <= 0 && m.dialogo <= 1, `Móvil, letra muy grande: la ficha no se sale (${m.dialogo}px)`);
  await shot(mp, 'apariencia-movil-ficha');
  await mp.click('#dlg-per .dlg-head [data-close]');
  await mp.click('.fab[data-action="nueva-int"]');
  await mp.waitForSelector('#dlg-nueva-int[open]');
  m = await medir('#dlg-nueva-int');
  const guardarVisible = await mp.evaluate(() => document.querySelector('#dlg-nueva-int .ni-pie button').getBoundingClientRect().bottom <= innerHeight);
  ok(m.dialogo <= 1 && guardarVisible, `Móvil, letra muy grande: nueva interacción sin salirse (${m.dialogo}px) y «Guardar» a la vista`);
  const tipos = await mp.$$eval('#dlg-nueva-int .ni-tipos span', (xs) => xs.every((x) => x.scrollWidth <= x.clientWidth + 1));
  ok(tipos, 'Los cuatro tipos caben en su sitio');
  await mp.click('#dlg-nueva-int .dlg-head [data-close]');
  await apariencia(mp);
  m = await medir('#dlg-ajustes');
  const filasColor = await mp.$$eval('#aj-apariencia .seg-color label', (xs) => new Set(xs.map((x) => Math.round(x.getBoundingClientRect().top))).size);
  ok(m.dialogo <= 1 && filasColor === 2, `Móvil: Apariencia sin salirse (${m.dialogo}px), los colores en 2×2`);
  await shot(mp, 'apariencia-movil-ajustes');
  await mctx.close();

  await browser.close();
  ok(errors.length === 0, `Sin errores en consola ${errors.length ? JSON.stringify(errors) : ''}`);
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
