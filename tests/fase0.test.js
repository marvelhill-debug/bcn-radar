// Pruebas de la fase 0. Uso:
//   python3 -m http.server 8765 --bind 127.0.0.1   (desde la carpeta del proyecto)
//   node tests/fase0.test.js [carpeta-capturas]
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const ROOT = path.join(__dirname, '..');

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) failures++;
};

async function shot(page, name) {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

function watchErrors(page, bag) {
  page.on('pageerror', (e) => bag.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') bag.push(`console: ${m.text()}`);
  });
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ── Escritorio ──────────────────────────────────────────────────────────
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);

  await page.waitForSelector('#dlg-bienvenida[open]');
  ok(true, 'Primer arranque: aparece la bienvenida');
  await page.fill('#bv-autor', 'Ana');
  await page.fill('#bv-disp', 'PC oficina');
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#me')?.textContent.includes('Ana'));
  ok(true, 'El nombre del autor aparece en el menú');

  ok((await page.locator('.tabs a').count()) === 3, 'Tres pestañas, sin «Hoteles»');
  const labels = await page.locator('.tabs a').allTextContents();
  ok(labels.map((s) => s.trim()).join('|') === 'Personas|Interacciones|Indicadores', `Orden de pestañas: ${labels.join(', ')}`);
  ok(page.url().endsWith('#personas'), 'La app abre en Personas');
  const orden = await page.evaluate(() => {
    const y = (s) => document.querySelector(s).getBoundingClientRect().top;
    return y('.top') < y('#zona') && y('#zona') < y('.tabs') && y('.tabs') < y('#view');
  });
  ok(orden, 'Orden: cabecera, selector de hotel, pestañas y la pestaña');
  ok((await page.textContent('#pill')).includes('Sin cambios pendientes'), 'Estado 🟢 sin cambios pendientes');
  ok(
    (await page.getAttribute('#zona', 'data-modo')) === 'vacia' && (await page.textContent('#zona .sel-nm')).includes('Añade tu primer hotel') && (await page.locator('#vacia [data-hotel-nuevo]').count()) === 1,
    'Sin hoteles en el código: el selector invita a añadir el primero',
  );

  // Alta de hoteles (datos ficticios)
  const alta = async (codigo, nombre, marca, foco) => {
    if (await page.locator('#zona [data-hotel-nuevo]').count()) await page.click('#zona [data-hotel-nuevo]');
    else {
      await page.click('#zona .sel-btn');
      await page.click('#dlg-elegir [data-hotel-nuevo]');
    }
    await page.waitForSelector('#dlg-hotel[open]');
    await page.fill('#ht-codigo', codigo);
    await page.fill('#ht-nombre', nombre);
    await page.fill('#ht-marca', marca);
    if (foco) await page.check('#ht-foco');
    await page.click('#dlg-hotel button[type=submit]');
  };
  await alta('AB1', 'Hotel Malo', '', false);
  ok((await page.textContent('#ht-err')).includes('solo cifras'), 'Código con letras: avisa y no lo crea');
  await page.click('#dlg-hotel [data-close]');
  await alta('0101', 'Hotel Alfa', 'Marca Uno', false);
  await page.waitForSelector('#dlg-hotel', { state: 'detached' });
  await alta('202', 'Hotel Beta', '', true);
  await page.waitForSelector('#dlg-hotel', { state: 'detached' });
  await alta('303', 'Hotel Gamma', 'Marca Dos', false);
  await page.waitForSelector('#dlg-hotel', { state: 'detached' });
  await alta('101', 'Hotel Repetido', '', false);
  ok((await page.textContent('#ht-err')).includes('Ya tienes un hotel con el código 0101'), 'Mismo número con o sin ceros a la izquierda: avisa y no lo duplica');
  await page.click('#dlg-hotel [data-close]');
  ok((await page.getAttribute('#zona', 'data-modo')) === 'todos' && (await page.locator('#vacia section').count()) === 0, 'Con hoteles: el selector pasa a «Todos los hoteles» y se va la bienvenida');
  await page.click('#zona .sel-btn');
  await page.waitForSelector('#dlg-elegir[open]');
  ok((await page.locator('#dlg-elegir .eh-row[data-ctx]:not(.todos)').count()) === 3, 'Tres hoteles dados de alta, en la lista del selector');
  const firstName = await page.locator('#dlg-elegir .eh-row:not(.todos) .nm').first().textContent();
  ok(firstName === 'Hotel Beta', 'El hotel foco va primero');
  const ids = await page.evaluate(async () => (await import('./js/core/store.js')).list('hotel').map((h) => h.id).sort());
  ok(ids.join(',') === 'hot_101,hot_202,hot_303', `El ID sale del número de hotel: ${ids.join(', ')}`);

  // Elegir un hotel lo pone en contexto (el selector lo dice); la ficha va con guardado automático
  await page.click('#dlg-elegir [data-ctx="hot_101"]');
  await page.waitForFunction(() => document.querySelector('#zona')?.dataset.modo === 'hotel');
  ok((await page.textContent('#zona .sel-nm')).trim() === 'Hotel Alfa' && !(await page.locator('#dlg-elegir').count()), 'Elegir un hotel de la lista lo pone en contexto y cierra la lista');
  await page.click('#zona .sel-btn');
  await page.waitForSelector('#dlg-elegir[open]');
  ok((await page.textContent('#dlg-elegir .eh-fila.on .nm')) === 'Hotel Alfa', 'La lista marca el hotel elegido');
  await page.click('#dlg-elegir [data-ficha="hot_101"]');
  await page.waitForSelector('#dlg-hotel[open]');
  ok((await page.inputValue('#ht-codigo-fijo')) === '0101', 'La ficha se abre desde la lista; el código se muestra tal como se escribió');
  await page.fill('#ht-nombre', '');
  ok((await page.textContent('#ht-err')).includes('no puede quedar vacío'), 'Nombre vacío: avisa y no guarda');
  await page.fill('#ht-nombre', 'Hotel Alfa Centro');
  await page.waitForFunction(() => document.querySelector('#ht-st')?.textContent === 'Guardado');
  await page.click('#dlg-hotel [data-close]');
  ok((await page.textContent('#zona .sel-nm')).trim() === 'Hotel Alfa Centro', 'El selector refleja la edición');
  await page.click('#zona .sel-btn');
  await page.click('#dlg-elegir [data-ctx=""]');
  await page.waitForFunction(() => document.querySelector('#zona')?.dataset.modo === 'todos');
  await page.click('#zona .sel-btn');
  await page.waitForSelector('#dlg-elegir[open]');
  ok((await page.textContent('#dlg-elegir [data-ctx="hot_101"] .nm')) === 'Hotel Alfa Centro', 'Edición guardada automáticamente');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });
  await shot(page, 'escritorio-claro-hoteles');

  // Ajustes: la ruedecita abre Sincronizar; seis secciones; tu inicial abre General
  await page.click('[data-action="ajustes"].rueda');
  await page.waitForSelector('#dlg-ajustes[open]');
  ok((await page.textContent('#aj-title')) === 'Ajustes' && (await page.isVisible('#aj-sync')) && (await page.getAttribute('#aj-tab-sync', 'aria-selected')) === 'true', 'La ruedecita abre Ajustes en Sincronizar');
  ok((await page.$$eval('#dlg-ajustes .aj-tab', (xs) => xs.map((x) => x.textContent))).join('|') === 'Sincronizar|Cargas masivas|General|Privacidad|Apariencia|Datos', 'Seis secciones: Sincronizar, Cargas masivas, General, Privacidad, Apariencia y Datos');
  await page.click('#dlg-ajustes [data-aj-sec="apariencia"]');
  ok((await page.isVisible('#dlg-ajustes input[name=ap-tema][value=auto]')) && !(await page.isVisible('#aj-marcas')), 'Apariencia, aparte: el tema (automático, claro u oscuro)');
  await page.click('#dlg-ajustes [data-aj-sec="general"]');
  ok((await page.isVisible('#aj-marcas')) && !(await page.isVisible('#dlg-ajustes input[name=ap-tema][value=auto]')), 'General ya no lleva el tema');
  await page.click('#dlg-ajustes [data-aj-sec="info"]');
  ok((await page.isVisible('#aj-storage')) && !(await page.isVisible('#aj-sync')) && (await page.isVisible('#dlg-ajustes .foot')), 'Cada sección enseña solo lo suyo (la versión, en Datos)');
  await page.click('#dlg-ajustes .dlg-head [data-close]');
  await page.waitForSelector('#dlg-ajustes', { state: 'detached' });
  await page.click('#me');
  await page.waitForSelector('#dlg-ajustes[open]');
  ok((await page.getAttribute('#aj-tab-general', 'aria-selected')) === 'true' && (await page.isVisible('#aj-disp')), 'Tu inicial abre General');
  // Autoguardado del nombre del dispositivo y tema
  await page.fill('#aj-disp', 'PC de la oficina');
  await page.waitForFunction(() => document.querySelector('#aj-disp-st')?.textContent === 'Guardado');
  ok(true, 'Nombre del dispositivo guardado automáticamente');
  await page.click('#dlg-ajustes [data-aj-sec="apariencia"]');
  await page.click('#dlg-ajustes label:has(input[value=dark])');
  ok((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'Tema oscuro aplicado');
  await shot(page, 'escritorio-oscuro-ajustes');
  await page.click('#dlg-ajustes [data-close]');
  await page.click('.tabs a[data-tab=indicadores]');
  await page.waitForSelector('#view .empty [data-catalogo], #view [data-catalogo]');
  await shot(page, 'escritorio-oscuro-indicadores');
  await page.click('#view [data-catalogo]');
  await page.waitForSelector('#dlg-catalogo[open]');
  ok((await page.locator('#dlg-catalogo .cat-row').count()) === 11, 'Indicadores: catálogo con los 11 indicadores');
  await page.click('#dlg-catalogo [data-close]');

  // Persistencia tras recargar
  await page.reload();
  await page.waitForSelector('.tabs');
  ok((await page.locator('#dlg-bienvenida').count()) === 0, 'Tras recargar no vuelve a pedir el nombre');
  ok((await page.textContent('#me')).includes('PC de la oficina'), 'El nombre del dispositivo se conserva');
  ok((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'El tema se conserva');
  ok(page.url().endsWith('#indicadores'), 'Vuelve a la última pestaña abierta');

  // Lógica de versiones del almacén
  const v = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const out = { before: s.syncStatus().pending };
    const a = await s.save('nota', null, { texto: 'Prueba', interaccionId: 'int_x' });
    out.newPending = a.pending && !a.shared && a.revs.length === 0;
    out.status1 = s.syncStatus();
    const b = await s.save('nota', a.id, { texto: 'Prueba editada', interaccionId: 'int_x' });
    out.inPlace = b.rev === a.rev;
    const same = await s.save('nota', a.id, { interaccionId: 'int_x', texto: 'Prueba editada' });
    out.noopSameContent = same.updatedAt === b.updatedAt;
    // Simula que esta versión ya salió del dispositivo (exportada)
    const { write } = await import('./js/core/db.js');
    const shared = { ...b, shared: true, pending: false };
    await write('records', (st) => st.records.put(shared));
    location.hash; // noop
    return { out, id: a.id, rev: b.rev };
  });
  ok(v.out.newPending, 'Registro nuevo: pendiente de exportar y sin versiones previas');
  ok(v.out.before === 3 && v.out.status1.state === 'pending' && v.out.status1.pending === 4, 'Estado 🟠: los 3 hoteles y la nota, pendientes de exportar');
  ok(v.out.inPlace, 'Editar antes de exportar no crea una versión nueva');
  ok(v.out.noopSameContent, 'Guardar el mismo contenido no genera cambios');

  await page.reload();
  await page.waitForSelector('.tabs');
  const v2 = await page.evaluate(async ({ id, rev }) => {
    const s = await import('./js/core/store.js');
    const c = await s.save('nota', id, { texto: 'Tras exportar', interaccionId: 'int_x' });
    const r = { newRev: c.rev !== rev, ancestor: c.revs[0] === rev, pending: c.pending };
    await s.remove(id);
    const t = s.getRaw(id);
    // La versión c nunca salió del dispositivo: el borrado la sustituye en el sitio,
    // pero conserva como antecesora la versión que sí se exportó.
    r.tombstone = t && t.deleted === true && t.pending && t.revs.includes(rev);
    const n = await s.save('nota', null, { texto: 'Borrador' });
    await s.remove(n.id);
    r.hardDelete = s.getRaw(n.id) === null;
    r.hotelsUntouched = s.list('hotel').length === 3;
    return r;
  }, v);
  ok(v2.newRev && v2.ancestor && v2.pending, 'Editar tras exportar crea versión nueva y guarda la anterior');
  ok(v2.tombstone, 'Borrar algo ya compartido deja una marca de borrado (viaja a otros dispositivos)');
  ok(v2.hardDelete, 'Borrar algo nunca exportado lo elimina del todo');
  ok(v2.hotelsUntouched, 'Los hoteles siguen intactos');

  // Funcionamiento sin conexión
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // la página pasa a estar controlada por el service worker
  await page.waitForSelector('.tabs');
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('.tabs a', { timeout: 5000 });
  await page.waitForSelector('#zona .sel-btn');
  await page.click('#zona .sel-btn');
  await page.waitForSelector('#dlg-elegir[open]');
  ok((await page.locator('#dlg-elegir .eh-row[data-ctx]:not(.todos)').count()) === 3, 'Sin conexión: la app abre y muestra los datos');
  await page.keyboard.press('Escape');
  await ctx.setOffline(false);

  // Dos pestañas abiertas a la vez
  const page2 = await ctx.newPage();
  watchErrors(page2, errors);
  await page2.goto(BASE + '#hoteles'); // dirección antigua: lleva a Personas
  await page2.waitForSelector('.tabs');
  ok(page2.url().endsWith('#personas'), 'La antigua dirección #hoteles abre Personas');
  await page.evaluate(async () => (await import('./js/core/store.js')).setMeta('author', 'Ana R.'));
  await page2.waitForFunction(() => document.querySelector('#me')?.textContent.includes('Ana R.'), null, { timeout: 3000 });
  ok(true, 'Un cambio en una pestaña aparece en la otra');
  await page.evaluate(async () => (await import('./js/core/store.js')).setMeta('author', 'Ana'));
  await page2.close();

  // Coherencia de versión y caché
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const ver = fs.readFileSync(path.join(ROOT, 'js/core/version.js'), 'utf8');
  ok(sw.match(/VERSION = '([^']+)'/)[1] === ver.match(/APP_VERSION = '([^']+)'/)[1], 'Versión de la app y del service worker coinciden');
  const listed = [...sw.matchAll(/^\s+'([^']+)',$/gm)].map((m) => m[1]).filter((p) => p !== './');
  const missing = listed.filter((p) => !fs.existsSync(path.join(ROOT, p)));
  ok(missing.length === 0, `Todos los archivos de la caché existen ${missing.join(', ')}`);
  const jsFiles = [];
  const walk = (d) => fs.readdirSync(path.join(ROOT, d)).forEach((f) => {
    const p = `${d}/${f}`;
    if (fs.statSync(path.join(ROOT, p)).isDirectory()) walk(p);
    else if (p.endsWith('.js')) jsFiles.push(p);
  });
  walk('js');
  const notCached = jsFiles.filter((p) => !listed.includes(p));
  ok(notCached.length === 0, `Todos los módulos están en la caché offline ${notCached.join(', ')}`);
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  ok(manifest.icons.every((i) => fs.existsSync(path.join(ROOT, i.src))) && manifest.icons.some((i) => i.purpose === 'maskable'), 'Manifiesto con iconos válidos (incluido adaptable)');

  await ctx.close();

  // ── Móvil ───────────────────────────────────────────────────────────────
  for (const scheme of ['light', 'dark']) {
    const m = await browser.newContext({ ...devices['Pixel 7'], colorScheme: scheme });
    const mp = await m.newPage();
    watchErrors(mp, errors);
    await mp.goto(BASE);
    await mp.waitForSelector('#dlg-bienvenida[open]');
    await mp.fill('#bv-autor', 'Ana');
    await mp.click('#dlg-bienvenida button[type=submit]');
    await mp.waitForSelector('.top .pill');
    ok((await mp.locator('.tabs a').count()) === 3, `Móvil (${scheme}): tres pestañas, debajo de la zona de hotel`);
    const tabsCaben = await mp.evaluate(() => { const t = document.querySelector('.tabs'); return t.scrollWidth <= t.clientWidth; });
    ok(tabsCaben, `Móvil (${scheme}): las tres pestañas caben sin deslizar`);
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(overflow <= 0, `Móvil (${scheme}): sin desbordamiento horizontal (${overflow}px)`);
    const minFont = await mp.evaluate(() =>
      Math.min(...[...document.querySelectorAll('body *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize))),
    );
    ok(minFont >= 13, `Móvil (${scheme}): texto mínimo ${minFont}px`);
    await shot(mp, `movil-${scheme}-hoteles`);
    await mp.click('.tabs a[data-tab=interacciones]');
    await shot(mp, `movil-${scheme}-interacciones`);
    await m.close();
  }

  ok(errors.length === 0, `Sin errores en consola ${errors.join(' | ')}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
