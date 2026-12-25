// Pruebas de la identidad del hotel: foto con encuadre, logo de la marca, quién lo dirige, banner,
// Ajustes → General → Marcas y que fotos y logos viajen al sincronizar (y salgan como imagen en un conflicto). Uso:
//   python3 -m http.server 8765 --bind 127.0.0.1   (desde la carpeta del proyecto)
//   node tests/identidad.test.js [carpeta-capturas]
// Todos los datos son ficticios y las imágenes se dibujan en el propio navegador.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { descargar: descargarCon, trasAbrir, leerArchivo } = require('./cifrado-ayuda');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bcn-identidad-'));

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

/** Abre Ajustes (la píldora lleva a Sincronizar) y, si se pide, otra sección. */
async function abrirAjustes(page, sec = 'sync') {
  if (!(await page.locator('#dlg-ajustes[open]').count())) await page.click('#pill');
  await page.waitForSelector('#dlg-ajustes[open] [data-exportar]', { state: 'attached' });
  if ((await page.getAttribute(`#aj-tab-${sec}`, 'aria-selected')) !== 'true') await page.click(`#dlg-ajustes [data-aj-sec="${sec}"]`);
}
const cerrarAjustes = (page) => page.click('#dlg-ajustes > .dlg-head [data-close]');

async function exportar(page) {
  await abrirAjustes(page);
  const dl = await descargarCon(page, '#dlg-ajustes [data-exportar]');
  const p = path.join(DIR, `${Date.now()}-${dl.suggestedFilename()}`);
  await dl.saveAs(p);
  await page.waitForFunction(() => document.querySelector('#dlg-ajustes .sync-state')?.textContent.includes('Todo exportado'));
  await cerrarAjustes(page);
  return p;
}
async function importar(page, archivo) {
  await abrirAjustes(page);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#dlg-ajustes [data-importar]')]);
  await fc.setFiles(archivo);
  await trasAbrir(page);
}

/** Dibuja una imagen en el navegador y la devuelve como archivo para un <input type=file>. */
async function imagen(page, { ancho, alto, ruido = false, color = '#B5532F', texto = '' }) {
  const b64 = await page.evaluate(
    ({ ancho, alto, ruido, color, texto }) => {
      const c = document.createElement('canvas');
      c.width = ancho;
      c.height = alto;
      const g = c.getContext('2d');
      g.fillStyle = color;
      g.fillRect(0, 0, ancho, alto);
      if (ruido) {
        const im = g.getImageData(0, 0, ancho, alto);
        for (let i = 0; i < im.data.length; i += 4) im.data[i + 1] = (Math.random() * 255) | 0;
        g.putImageData(im, 0, 0);
      }
      if (texto) {
        g.fillStyle = '#FFFFFF';
        g.font = `bold ${Math.round(alto / 3)}px sans-serif`;
        g.fillText(texto, alto / 4, alto * 0.65);
      }
      return c.toDataURL('image/png').split(',')[1];
    },
    { ancho, alto, ruido, color, texto },
  );
  return { name: 'imagen.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}

// Sin selectores de archivos del sistema: Playwright los gestiona como descarga y como <input type=file>.
const sinSelectores = () => {
  for (const k of ['showSaveFilePicker', 'showOpenFilePicker']) {
    try {
      delete window[k];
    } catch {}
    window[k] = undefined;
  }
  navigator.canShare = () => false;
};

const hotel = (page, id) => page.evaluate(async (id) => (await import('./js/core/store.js')).get(id)?.data, id);
/** Espera a que el hotel guardado cumpla una condición (sondea el almacén: las esperas de Playwright no esperan promesas). */
/** Lista del selector de hotel: abrir, elegir, abrir una ficha. */
async function abrirLista(page) {
  await page.click('#zona .sel-btn');
  await page.waitForSelector('#dlg-elegir[open]');
}
async function cerrarLista(page) {
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });
}
async function elegir(page, id, nombre) {
  await abrirLista(page);
  await page.click(`#dlg-elegir [data-ctx="${id || ''}"]`);
  if (id) await page.waitForFunction((n) => document.querySelector('#zona .sel-nm')?.textContent.trim() === n, nombre);
  else await page.waitForFunction(() => document.querySelector('#zona')?.dataset.modo === 'todos');
}
async function ficha(page, id) {
  await abrirLista(page);
  await page.click(`#dlg-elegir [data-ficha="${id}"]`);
  await page.waitForSelector('#dlg-hotel[open]');
}
async function hastaHotel(page, id, cond, ms = 10000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (cond((await hotel(page, id)) || {})) return true;
    await page.waitForTimeout(100);
  }
  return false;
}
const marcas = (page) => page.evaluate(async () => (await import('./js/core/store.js')).list('marca').map((m) => ({ id: m.id, ...m.data })));

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ── Ordenador: foto, logo y datos desde «Editar» ──────────────────────────
  const pcCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await pcCtx.addInitScript(sinSelectores);
  const pc = await pcCtx.newPage();
  watchErrors(pc, errors);
  await pc.goto(BASE);
  await bienvenida(pc, 'Ana', 'Ordenador');
  await pc.evaluate(async () => {
    const s = await import('./js/core/store.js');
    await s.save('hotel', 'hot_11', { codigo: '11', nombre: 'Hotel Alfa', marca: 'Alba Hotels', foco: true, contexto: '', ubicacion: { lat: 41.38, lon: 2.17 } });
    await s.save('hotel', 'hot_22', { codigo: '22', nombre: 'Hotel Beta', marca: 'alba hotels', foco: false, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_33', { codigo: '33', nombre: 'Hotel Gamma', marca: 'Marca Libre', foco: false, contexto: '', ubicacion: null });
    await s.save('persona', 'per_1', { nombre: 'Marta Soler', contacto: '', contexto: '' });
    await s.save('asignacion', 'asg_1', { personaId: 'per_1', hotelId: 'hot_11', puesto: 'Directora General', departamento: '', desde: '2024-01-01', hasta: '' });
    await s.save('persona', 'per_2', { nombre: 'Jordi Puig', contacto: '', contexto: '' });
    await s.save('asignacion', 'asg_2', { personaId: 'per_2', hotelId: 'hot_11', puesto: 'Jefe de recepción', departamento: '', desde: '2024-01-01', hasta: '' });
  });
  await pc.waitForSelector('#zona[data-modo="todos"]');
  await abrirLista(pc);
  ok((await pc.locator('#dlg-elegir .foto.patron.eh-foto').count()) === 3, 'Sin foto: cada hotel de la lista lleva el dibujo de la app');
  await cerrarLista(pc);

  await elegir(pc, 'hot_11', 'Hotel Alfa');
  ok((await pc.locator('#zona .foto.sel-foto.patron').count()) === 1, 'Selector sin foto: con el dibujo');
  ok((await pc.textContent('#zona .sel-meta')).includes('Marta S.') && (await pc.getAttribute('#zona .sel-btn', 'title')).includes('Dirige Marta Soler'), 'La directora general sale sola en «Dirige»');
  ok((await pc.locator('#zona a.sel-acc[href*="maps"]').count()) === 1, 'Con ubicación guardada: «Cómo llegar»');

  await ficha(pc, 'hot_11');
  ok((await pc.$$eval('#ht-marcas option', (os) => os.map((o) => o.value))).join('|') === 'Alba Hotels|Marca Libre', 'La marca se elige de la lista (sin duplicar «alba hotels»)');
  ok(!/Teléfono|Estrellas|Habitaciones|Datos del hotel/.test(await pc.textContent('#dlg-hotel')), 'Sin teléfono, estrellas, habitaciones ni dirección postal');
  ok((await pc.inputValue('#ht-codigo-fijo')) === '11' && (await pc.getAttribute('#ht-codigo-fijo', 'readonly')) !== null, 'El código del hotel se ve en «Editar», sin poder cambiarlo');

  // Foto grande y con ruido: se reduce a unos 200 KB
  const grande = await imagen(pc, { ancho: 3000, alto: 2000, ruido: true });
  ok(grande.buffer.length > 3_000_000, `Foto de prueba de ${Math.round(grande.buffer.length / 1024)} KB`);
  await pc.setInputFiles('#ht-foto input[data-foto]', grande);
  await pc.waitForSelector('#ht-foto img.foto.previa', { timeout: 30000 });
  let h = await hotel(pc, 'hot_11');
  ok(h.foto.startsWith('data:image/jpeg;base64,') && h.foto.length * 0.75 <= 225 * 1024, `Foto reducida a ${Math.round((h.foto.length * 0.75) / 1024)} KB en JPEG`);
  ok(h.encuadre === 'centro', 'Encuadre por defecto: centro');
  await pc.click('#ht-foto .seg label:has(input[value=arriba])');
  ok(await hastaHotel(pc, 'hot_11', (d) => d.encuadre === 'arriba'), 'Encuadre «Arriba» guardado');

  // Un archivo que no es una imagen
  await pc.setInputFiles('#ht-foto input[data-foto]', { name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
  await pc.waitForFunction(() => document.querySelector('#ht-foto-err')?.textContent.includes('no es una imagen'));
  ok((await hotel(pc, 'hot_11')).foto === h.foto, 'Un .txt no cambia la foto y avisa');

  // Logo de la marca desde el propio hotel
  await pc.setInputFiles('#ht-logo input[data-logo]', await imagen(pc, { ancho: 1200, alto: 400, color: '#2B3A4A', texto: 'ALBA' }));
  await pc.waitForSelector('#ht-logo .placa img');
  const ms = await marcas(pc);
  ok(ms.length === 1 && ms[0].id === 'mar_alba-hotels' && ms[0].nombre === 'Alba Hotels', 'El logo crea la marca «Alba Hotels»');
  ok(ms[0].logo.startsWith('data:image/') && ms[0].logo.length * 0.75 <= 40 * 1024, `Logo reducido a ${Math.round((ms[0].logo.length * 0.75) / 1024)} KB`);

  await shot(pc, 'identidad-editar');
  await pc.keyboard.press('Escape');
  await pc.waitForSelector('#dlg-hotel', { state: 'detached' });

  // Selector con la foto
  await pc.waitForSelector('#zona img.foto.sel-foto');
  ok((await pc.getAttribute('#zona img.foto.sel-foto', 'style')).includes('center 20%'), 'Selector: la foto respeta el encuadre');
  ok((await pc.getAttribute('#zona a.sel-acc[href*="maps"]', 'href')).endsWith('destination=41.38,2.17'), '«Cómo llegar» con la ubicación del hotel');
  await shot(pc, 'identidad-selector');

  // La lista marca el hotel elegido; el otro de la marca (escrita en minúsculas) comparte el logo en su ficha
  await abrirLista(pc);
  ok((await pc.textContent('#dlg-elegir .eh-fila.on .nm')) === 'Hotel Alfa', 'La lista marca el hotel elegido');
  ok((await pc.locator('#dlg-elegir .eh-row').count()) === 4, 'La lista: «Todos» y los 3 hoteles');
  ok((await pc.locator('#dlg-elegir [data-ctx="hot_11"] img.foto.eh-foto').count()) === 1, 'Lista: miniatura con la foto');
  await cerrarLista(pc);
  await elegir(pc, 'hot_22', 'Hotel Beta');
  await ficha(pc, 'hot_22');
  ok((await pc.locator('#ht-logo .placa img').count()) === 1, 'Hotel Beta («alba hotels») comparte el logo de Alba Hotels');
  await pc.keyboard.press('Escape');
  await pc.waitForSelector('#dlg-hotel', { state: 'detached' });

  // El selector se queda arriba en todas las pestañas
  await elegir(pc, 'hot_11', 'Hotel Alfa');
  for (const tab of ['interacciones', 'indicadores', 'personas']) {
    await pc.click(`.tabs a[data-tab=${tab}]`);
    await pc.waitForFunction((t) => location.hash === `#${t}`, tab);
    ok((await pc.textContent('#zona .sel-nm')).trim() === 'Hotel Alfa', `${tab}: el selector sigue con el hotel elegido`);
  }
  await elegir(pc, '');
  ok((await pc.locator('#zona .sel-foto').count()) === 0 && (await pc.locator('#zona .sel-ico').count()) === 1, '«Todos»: el selector lleva el icono de rejilla');
  await shot(pc, 'identidad-inicio');

  // ── Ajustes → General → Marcas ────────────────────────────────────────────
  await abrirAjustes(pc, 'general');
  const filasMarca = () => pc.$$eval('#aj-marcas .marca-row', (xs) => xs.map((x) => `${x.dataset.marca}:${x.querySelector('.hint').textContent}:${x.querySelector('img') ? 'logo' : 'sin'}`));
  ok((await filasMarca()).join('|') === 'Alba Hotels:2 hoteles:logo|Marca Libre:1 hotel:sin', 'Marcas: las guardadas y las escritas en un hotel, con sus hoteles');
  await pc.fill('#aj-marca-nueva', 'Costa Suites');
  await pc.press('#aj-marca-nueva', 'Enter');
  await pc.waitForSelector('#aj-marcas [data-marca="Costa Suites"]');
  ok(true, 'Añadir una marca');
  await pc.fill('#aj-marca-nueva', 'costa suites');
  await pc.press('#aj-marca-nueva', 'Enter');
  await pc.waitForFunction(() => document.querySelector('#aj-marcas [data-marca-err]').textContent.includes('Ya tienes'));
  ok(true, 'No deja duplicar una marca');
  await pc.fill('#aj-marca-nueva', '');
  await pc.locator('#aj-marca-nueva').blur();
  await pc.setInputFiles('#aj-marcas [data-marca="Marca Libre"] input[data-marca-logo]', await imagen(pc, { ancho: 600, alto: 200, color: '#5E6B34', texto: 'LIBRE' }));
  await pc.waitForSelector('#aj-marcas [data-marca="Marca Libre"] img');
  ok((await marcas(pc)).some((m) => m.nombre === 'Marca Libre' && m.logo), 'Subir el logo a una marca que solo estaba escrita en un hotel');
  const nombre = '#aj-marcas [data-marca="Alba Hotels"] input[data-marca-nombre]';
  await pc.fill(nombre, 'Alba Resorts');
  await pc.press(nombre, 'Enter');
  await pc.waitForSelector('#aj-marcas [data-marca="Alba Resorts"]');
  ok((await hotel(pc, 'hot_11')).marca === 'Alba Resorts' && (await hotel(pc, 'hot_22')).marca === 'Alba Resorts', 'Cambiar el nombre de la marca lo cambia en sus hoteles');
  ok((await marcas(pc)).find((m) => m.nombre === 'Alba Resorts')?.logo, 'Y conserva el logo');
  await shot(pc, 'identidad-ajustes');
  await pc.click('#aj-marcas [data-marca="Marca Libre"] [data-marca-borrar]');
  await pc.waitForSelector('#dlg-confirmar[open]');
  ok((await pc.textContent('#dlg-confirmar')).includes('1 hotel se queda sin marca'), 'Borrar avisa de los hoteles que se quedan sin marca');
  await pc.click('#dlg-confirmar [data-si]');
  await pc.waitForFunction(() => !document.querySelector('#aj-marcas [data-marca="Marca Libre"]'));
  ok((await hotel(pc, 'hot_33')).marca === '' && !(await marcas(pc)).some((m) => m.nombre === 'Marca Libre'), 'Marca borrada: el hotel se queda sin marca');
  await cerrarAjustes(pc);

  // Nada que no sea una imagen se pinta como imagen
  await pc.evaluate(async () => {
    const s = await import('./js/core/store.js');
    await s.save('hotel', 'hot_33', { ...s.get('hot_33').data, foto: 'javascript:alert(1)' });
  });
  await elegir(pc, 'hot_33', 'Hotel Gamma');
  await pc.waitForSelector('#zona .foto.sel-foto.patron');
  ok((await pc.locator('img[src^="javascript"]').count()) === 0, 'Una «foto» que no es imagen no se pinta');

  // ── Sincronizar: fotos y logos viajan; un choque de fotos se ve con imágenes ──
  const archivo = await exportar(pc);
  ok(fs.statSync(archivo).size > 150 * 1024, `El archivo lleva las fotos y los logos (${Math.round(fs.statSync(archivo).size / 1024)} KB)`);
  const movCtx = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true });
  await movCtx.addInitScript(sinSelectores);
  const mov = await movCtx.newPage();
  watchErrors(mov, errors);
  await mov.goto(BASE);
  await bienvenida(mov, 'Ana', 'Móvil');
  await importar(mov, archivo);
  await mov.click('#dlg-importar [data-aplicar]');
  await mov.waitForSelector('#dlg-importar', { state: 'detached' });
  if (await mov.locator('#dlg-ajustes[open]').count()) await cerrarAjustes(mov);
  await abrirLista(mov);
  await mov.waitForSelector('#dlg-elegir [data-ctx="hot_11"] img.foto.eh-foto');
  ok(true, 'Móvil: llega la foto del hotel');
  await mov.click('#dlg-elegir [data-ctx="hot_11"]');
  await mov.waitForSelector('#zona img.foto.sel-foto');
  ok((await mov.getAttribute('#zona img.foto.sel-foto', 'style')).includes('center 20%'), 'Móvil: llega el encuadre');
  ok((await marcas(mov)).some((m) => m.nombre === 'Alba Resorts' && m.logo), 'Móvil: llega el logo de la marca');
  const ancho = await mov.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  ok(ancho[0] <= ancho[1], 'Móvil: el selector no se sale de la pantalla');
  await shot(mov, 'identidad-movil-selector');

  // Cada dispositivo cambia la foto a la vez
  await mov.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const c = document.createElement('canvas');
    c.width = 40;
    c.height = 20;
    c.getContext('2d').fillRect(0, 0, 40, 20);
    await s.save('hotel', 'hot_11', { ...s.get('hot_11').data, foto: c.toDataURL('image/jpeg'), encuadre: 'abajo' });
  });
  const delMovil = await exportar(mov);
  await pc.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const c = document.createElement('canvas');
    c.width = 30;
    c.height = 30;
    await s.save('hotel', 'hot_11', { ...s.get('hot_11').data, foto: c.toDataURL('image/png') });
  });
  await importar(pc, delMovil);
  await pc.waitForSelector('#dlg-importar[open] .conf');
  ok((await pc.locator('#dlg-importar .conf legend').allTextContents()).join('|') === 'Foto', 'Choque de fotos: un solo campo «Foto» (con su encuadre)');
  ok((await pc.locator('#dlg-importar .conf img.conf-img').count()) === 2, 'Las dos fotos se ven como imagen');
  ok(!(await pc.textContent('#dlg-importar .dlg-body')).includes('data:image'), 'Nunca se enseña el texto de la imagen');
  await shot(pc, 'identidad-conflicto');
  await pc.check('#dlg-importar .conf input[data-campo="foto"][value="remote"]');
  await pc.click('#dlg-importar [data-aplicar]');
  await pc.waitForSelector('#dlg-importar', { state: 'detached' });
  h = await hotel(pc, 'hot_11');
  ok(h.foto.startsWith('data:image/jpeg') && h.encuadre === 'abajo', 'Elegir la del móvil trae su foto y su encuadre');

  await pcCtx.close();
  await movCtx.close();
  await browser.close();
  fs.rmSync(DIR, { recursive: true, force: true });

  ok(errors.length === 0, `Sin errores en consola ${errors.length ? JSON.stringify(errors) : ''}`);
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
