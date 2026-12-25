// 1.2: fecha de nacimiento y cumpleaños; desde la 1.5, solo día y mes (el año no se guarda: la edad no se sabe).
// Los datos de prueba traen el año, como los de antes de la 1.5: al abrir, la app se lo quita. La fecha en la
// ficha (alta y lápiz: día y mes) y en el Excel de Personas (plantilla, carga, avisos, quitar); «Hoy» arriba de Personas (cumpleaños, aniversarios y días 30/60/90; el viernes con el
// fin de semana y el lunes con el que acaba de pasar) con «Felicitar»; «Esta semana»; la ficha; los reportes
// (A hoy, semanal y mensual); «Añadir a Outlook» con eventos de cada año (y el 29 de febrero); y los avisos
// (la casilla, lo que se prepara para el service worker, sin nombres, y el propio service worker).
// La fecha se fija (jueves 17 de diciembre de 2026) para que las cuentas salgan iguales cualquier día.
// Uso: node tests/cumpleanos.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
const { chromium, devices } = require('playwright');
const path = require('path');
const { descargar: descargarCon, trasAbrir, leerArchivo } = require('./cifrado-ayuda');
const fs = require('fs');
const os = require('os');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bcn-cumple-'));
const JUEVES = new Date(2026, 11, 17, 10, 0, 0);
const VIERNES = new Date(2026, 11, 18, 10, 0, 0);
const LUNES = new Date(2026, 11, 21, 10, 0, 0);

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
const meta = (page, k) => q(page, async (k) => (await import('./js/core/store.js')).getMeta(k), k);
const persona = (page, id) => q(page, async (id) => (await import('./js/core/store.js')).get(id)?.data, id);
async function arrancar(page, hash = '#personas') {
  await page.goto(`${BASE}${hash}`);
  await page.reload();
  await page.waitForSelector('#pill');
  await page.waitForTimeout(500);
}
const elegirHotel = (page, id) => q(page, async (id) => (await import('./js/contexto.js')).elegirHotel(id), id);
const filasHoy = (page) => page.$$eval('#view .hoy-per .hoy-fila', (xs) => xs.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
const filasSemana = (page) => page.$$eval('#view .aniv[aria-label="Esta semana"] .rad-row', (xs) => xs.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
// Sin «Guardar como» del sistema: el .ics se descarga.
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
// Notificaciones y sincronización periódica de mentira: lo que pide la app queda apuntado en window.__av.
const avisosDeMentira = (permiso) => {
  window.__av = { permiso, registros: [], quitados: [] };
  Notification.requestPermission = async () => window.__av.permiso;
  const query = navigator.permissions.query.bind(navigator.permissions);
  navigator.permissions.query = async (d) => (d?.name === 'periodic-background-sync' ? { state: 'granted' } : query(d));
  Object.defineProperty(ServiceWorkerRegistration.prototype, 'periodicSync', {
    configurable: true,
    get: () => ({ register: async (tag, o) => window.__av.registros.push([tag, o?.minInterval]), unregister: async (tag) => window.__av.quitados.push(tag) }),
  });
};

/** Dos hoteles y seis personas con lo que cuenta: cumpleaños, aniversarios, un día 90, alguien que ya no está y un 29 de febrero. */
async function sembrar(page) {
  await q(page, async () => {
    const s = await import('./js/core/store.js');
    await s.save('hotel', 'hot_101', { codigo: '101', nombre: 'Hotel Alfa', marca: '', tipo: '', foco: true, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_202', { codigo: '202', nombre: 'Hotel Beta', marca: '', tipo: '', foco: false, contexto: '', ubicacion: null });
    const P = [
      // id, nombre, clave, contacto, nacimiento, hotel, desde, hasta
      ['per_lola', 'Lola Gil', true, 'lola@ejemplo.com', '1986-12-17', 'hot_101', '2020-03-01', ''], // cumple 40 hoy
      ['per_pepe', 'Pepe Ruiz', false, '600 123 456', '1990-12-19', 'hot_202', '2021-12-17', ''], // 5 años en Beta hoy; cumple el sábado
      ['per_rafa', 'Rafa Mas', false, '', '1995-12-20', 'hot_101', '2026-09-18', ''], // día 90 hoy; cumple el domingo
      ['per_nora', 'Nora Vidal', false, '', '1988-12-14', 'hot_202', '2022-05-05', ''], // cumplió el lunes
      ['per_sara', 'Sara Leal', false, '', '1980-12-17', 'hot_101', '2015-01-10', '2026-06-30'], // ya no está: no sale
      ['per_ivan', 'Iván Sanz', false, '', '1992-02-29', 'hot_101', '2019-02-28', ''], // 29 de febrero
    ];
    for (const [id, nombre, clave, contacto, nacimiento, hotelId, desde, hasta] of P) {
      await s.save('persona', id, { nombre, contacto, contexto: '', genero: '', clave, nacimiento });
      await s.save('asignacion', null, { personaId: id, hotelId, puesto: 'Jefe de recepción', departamento: 'Recepción', desde, hasta });
    }
    await s.setMeta('anioVisto', 2026);
  });
}

(async () => {
  const browser = await chromium.launch();
  const errores = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.clock.setFixedTime(JUEVES);
  await ctx.addInitScript(sinSelectores);
  await ctx.addInitScript(avisosDeMentira, 'granted');
  const page = await ctx.newPage();
  watchErrors(page, errores);
  await page.goto(BASE);
  await bienvenida(page);
  await sembrar(page);
  await arrancar(page);
  await page.waitForFunction(async () => (await import('./js/core/store.js')).list('persona').every((p) => !p.data.nacimiento || p.data.nacimiento.startsWith('--')), null, { timeout: 5000 }).catch(() => {});
  const nacs = await q(page, async () => (await import('./js/core/store.js')).list('persona').map((p) => `${p.id}:${p.data.nacimiento}`).sort().join(' '));
  ok(nacs === 'per_ivan:--02-29 per_lola:--12-17 per_nora:--12-14 per_pepe:--12-19 per_rafa:--12-20 per_sara:--12-17', `Al abrir, las fechas de nacimiento que traían el año se quedan en día y mes (${nacs})`);
  const conAnioEnBase = await q(page, async () => (await import('./js/core/store.js')).allRecords().filter((r) => r.type === 'persona' && /^\d{4}/.test(r.base?.data?.nacimiento || '')).length);
  ok(conAnioEnBase === 0, 'Tampoco queda el año en lo último compartido de cada persona');

  // ── 1. El núcleo ──────────────────────────────────────────────────────────
  const n = await q(page, async () => {
    const c = await import('./js/core/consultas.js');
    const f = (xs) => xs.map((x) => `${x.tipo || ''}:${x.persona.data.nombre}:${x.anios ?? x.hito ?? ''}:${x.fecha}`);
    return {
      semana: f(c.cumpleanos('2026-12-14', '2026-12-20')),
      feb: f(c.cumpleanos('2027-02-01', '2027-03-31')),
      feb28: f(c.cumpleanos('2028-02-01', '2028-03-31')),
      edad: [c.edad('2016-12-17', '2026-12-16'), c.edad('2016-12-17', '2026-12-17'), c.edad(''), c.edad('--12-17')],
      hoy: f(c.eventosPersonas('2026-12-17', '2026-12-17')),
      v: [c.ventanaHoy('2026-12-17'), c.ventanaHoy('2026-12-18'), c.ventanaHoy('2026-12-21'), c.ventanaHoy('2026-12-19')],
    };
  });
  ok(n.semana.join(' · ') === ':Nora Vidal::2026-12-14 · :Lola Gil::2026-12-17 · :Pepe Ruiz::2026-12-19 · :Rafa Mas::2026-12-20', `Cumpleaños de la semana, sin edad; quien ya no está (Sara) no sale (${n.semana.join(' · ')})`);
  ok(n.feb.join() === ':Iván Sanz::2027-02-28' && n.feb28.join() === ':Iván Sanz::2028-02-29', `El 29 de febrero: el 28 si el año no es bisiesto (${n.feb.join()} / ${n.feb28.join()})`);
  ok(n.edad.join() === '9,10,,', 'Años cumplidos (para la antigüedad): el mismo día ya cuenta; sin año, nada');
  ok(n.hoy.join(' · ') === 'cumple:Lola Gil::2026-12-17 · aniv:Pepe Ruiz:5:2026-12-17 · hito:Rafa Mas:90:2026-12-17', `Lo de hoy: cumpleaños, aniversarios y días 30/60/90, en ese orden (${n.hoy.join(' · ')})`);
  ok(
    n.v[0].desde === '2026-12-17' && n.v[0].hasta === '2026-12-17' && n.v[1].hasta === '2026-12-20' && n.v[1].extra === 'finde' && n.v[2].desde === '2026-12-19' && n.v[2].extra === 'finde-pasado' && n.v[3].hasta === '2026-12-19',
    'Ventana de «Hoy»: un día; el viernes, hasta el domingo; el lunes, desde el sábado; el sábado, solo el sábado',
  );

  // ── 2. «Hoy» y «Esta semana» en Personas (jueves) ─────────────────────────
  const lado = await page.$$eval('.per-lado > section', (xs) => xs.map((x) => x.getAttribute('aria-label')));
  ok(lado[0] === 'Hoy', `«Hoy», lo primero (${lado.join(' | ')})`);
  ok(limpio(await page.innerText('#view .hoy-per .sec-head')) === 'Hoy jueves 17 dic', `Con la fecha (${limpio(await page.innerText('#view .hoy-per .sec-head'))})`);
  const hoy = await filasHoy(page);
  ok(hoy.length === 3 && hoy[0] === 'LG Lola Gil Cumpleaños hoy Felicitar' && hoy[1] === 'PR Pepe Ruiz 5 años en Hotel Beta hoy Felicitar' && hoy[2] === 'RM Rafa Mas Día 90 en Hotel Alfa hoy', `Lola, su cumpleaños (sin la edad); Pepe, 5 años en Beta; Rafa, su día 90 (${hoy.join(' | ')})`);
  ok(await page.isVisible('#view .hoy-fila [data-per="per_lola"] .estrella'), 'Lola (clave) con ★');
  const fel = await page.$$eval('#view .hoy-fila .hoy-fel', (xs) => xs.map((x) => x.getAttribute('href')));
  ok(fel[0] === 'mailto:lola@ejemplo.com?subject=%C2%A1Feliz%20cumplea%C3%B1os!' && fel[1] === 'tel:600123456' && fel.length === 2, `Felicitar: correo con el asunto puesto, o teléfono; sin contacto o en un día 90, no (${fel.join(' | ')})`);
  ok((await page.getAttribute('#view .hoy-fila .hoy-fel', 'aria-label')) === 'Felicitar a Lola Gil por correo', 'Felicitar dice a quién y cómo');
  ok(!hoy.some((t) => t.includes('Sara')), 'Sara, que ya no está, no sale aunque sea su cumpleaños');
  const sem = await filasSemana(page);
  ok(sem.join(' | ') === 'NV Nora Vidal Cumpleaños lun | PR Pepe Ruiz Cumpleaños sáb | RM Rafa Mas Cumpleaños dom', `«Esta semana»: lo de los otros días, sin repetir lo de hoy ni los días 90 (${sem.join(' | ')})`);
  await shot(page, 'cumple-personas-todos');
  await page.click('#view .hoy-fila [data-per="per_lola"]');
  await page.waitForSelector('#dlg-per[open]');
  ok(limpio(await page.textContent('#dlg-per .per-nac')) === '17 de diciembre' && limpio(await page.textContent('#dlg-per .per-aniv')) === 'Hoy es su cumpleaños', 'Tocar la fila abre su ficha: «17 de diciembre» (sin edad) y «Hoy es su cumpleaños»');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-per', { state: 'detached' });

  // Con un hotel elegido: solo lo suyo, sin repetir el hotel.
  await elegirHotel(page, 'hot_101');
  await page.waitForFunction(() => document.querySelector('#view .hoy-per') && !document.querySelector('#view .per-lado'));
  const hoyA = await filasHoy(page);
  ok(hoyA.length === 2 && hoyA[0].startsWith('LG Lola Gil Cumpleaños hoy') && hoyA[1] === 'RM Rafa Mas Día 90 en su puesto hoy', `Con Hotel Alfa: Lola y el día 90 de Rafa, sin el hotel (${hoyA.join(' | ')})`);
  const vista = await page.$$eval('#view > section', (xs) => xs.map((x) => x.getAttribute('aria-label') || x.className));
  ok(vista[0] === 'Hoy', `Con un hotel, «Hoy» también arriba (${vista.slice(0, 3).join(' | ')})`);
  ok((await filasSemana(page)).join(' | ') === 'RM Rafa Mas Cumpleaños dom', '«Esta semana» de Alfa: el cumpleaños de Rafa');
  await shot(page, 'cumple-personas-hotel');
  await elegirHotel(page, 'hot_202');
  await page.waitForTimeout(200);
  ok((await filasHoy(page)).join(' | ') === 'PR Pepe Ruiz 5 años en el hotel hoy Felicitar', 'Con Hotel Beta: el aniversario de Pepe');
  await elegirHotel(page, null);
  await page.waitForSelector('#view .per-lado');

  // ── 3. La ficha: el cumpleaños (día y mes) en el alta y con el lápiz ─────
  await q(page, async () => (await import('./js/views/personas.js')).openPersona('per_pepe'));
  await page.waitForSelector('#dlg-per[open]');
  const fichaPepe = (await page.$$eval('#dlg-per .per-aniv', (xs) => xs.map((x) => x.textContent.trim()))).join(' | ');
  ok(fichaPepe === 'Su cumpleaños es el sábado | Hoy cumple 5 años en Hotel Beta', `Pepe: su cumpleaños de la semana y su aniversario (${fichaPepe})`);
  await page.click('#dlg-per [data-per-editar]');
  const nacPf = await q(page, () => ({ l: document.querySelector('label[for="pf-nacimiento-d"]')?.textContent.replace(/\s+/g, ' ').trim(), d: document.querySelector('#pf-nacimiento-d')?.value, m: document.querySelector('#pf-nacimiento-m')?.value, fecha: document.querySelectorAll('#dlg-per input[type=date]#pf-nacimiento').length }));
  ok(nacPf.l === 'Cumpleaños (día y mes)' && nacPf.d === '19' && nacPf.m === '12' && nacPf.fecha === 0, `Con el lápiz, su cumpleaños: día y mes, sin año (${JSON.stringify(nacPf)})`);
  const guardaNac = (v) => page.waitForFunction(async (v) => (await import('./js/core/store.js')).get('per_pepe').data.nacimiento === v, v);
  await page.selectOption('#pf-nacimiento-d', '22');
  await guardaNac('--12-22');
  ok((await page.textContent('#pf-nacimiento-st')) === 'Guardado', 'Cambiarlo se guarda solo');
  await page.waitForTimeout(150);
  ok(limpio(await page.textContent('#dlg-per .per-nac')) === '22 de diciembre', 'Y la cabecera se pone al día');
  await page.selectOption('#pf-nacimiento-d', '31');
  await guardaNac('--12-31');
  await page.selectOption('#pf-nacimiento-m', '2');
  await page.waitForTimeout(100);
  ok((await page.textContent('#pf-nacimiento-st')) === 'Fecha no válida' && (await persona(page, 'per_pepe')).nacimiento === '--12-31', 'Un día que ese mes no tiene (31 de febrero) no se guarda');
  await page.selectOption('#pf-nacimiento-d', '');
  await page.waitForTimeout(100);
  ok((await page.textContent('#pf-nacimiento-st')) === 'Elige día y mes' && (await persona(page, 'per_pepe')).nacimiento === '--12-31', 'Con solo el mes, espera a que elijas el día');
  await page.selectOption('#pf-nacimiento-m', '');
  await guardaNac('');
  ok((await page.locator('#dlg-per .per-nac').count()) === 0, 'Sin día ni mes, se quita');
  await page.selectOption('#pf-nacimiento-d', '19');
  await page.selectOption('#pf-nacimiento-m', '12');
  await guardaNac('--12-19');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-per', { state: 'detached' });

  await page.click('#view [data-per-nueva]');
  await page.waitForSelector('#dlg-nueva-per[open]');
  await page.fill('#pp-nombre', 'Gema Rey');
  await page.selectOption('#pp-hotel', 'hot_101');
  await page.fill('#pp-puesto', 'Camarera');
  await page.selectOption('#pp-nacimiento-d', '30');
  await page.selectOption('#pp-nacimiento-m', '2');
  await page.click('#dlg-nueva-per button[type=submit]');
  ok((await page.textContent('#pp-err')) === 'Revisa la fecha de nacimiento.', 'Alta: el 30 de febrero no vale');
  await page.selectOption('#pp-nacimiento-d', '17');
  await page.selectOption('#pp-nacimiento-m', '');
  await page.click('#dlg-nueva-per button[type=submit]');
  ok((await page.textContent('#pp-err')) === 'Elige el día y el mes del cumpleaños (o ninguno).', 'Alta: con el día y sin el mes, lo pide');
  await page.selectOption('#pp-nacimiento-m', '12');
  await page.click('#dlg-nueva-per button[type=submit]');
  await page.waitForSelector('#dlg-nueva-per', { state: 'detached' });
  const gema = await q(page, async () => (await import('./js/core/store.js')).list('persona').find((p) => p.data.nombre === 'Gema Rey')?.data);
  ok(gema?.nacimiento === '--12-17', `Alta con su cumpleaños (opcional), sin año (${gema?.nacimiento})`);
  await page.waitForTimeout(200);
  ok((await filasHoy(page)).some((t) => t.startsWith('GR Gema Rey Cumpleaños hoy')), 'Y sale enseguida en «Hoy»');

  // ── 4. Excel de Personas ──────────────────────────────────────────────────
  const col = await q(page, async () => (await import('./js/core/carga.js')).TIPOS?.personas?.columnas?.map((c) => c.titulo) ?? null);
  await page.evaluate(async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'carga' }));
  await page.waitForSelector('#dlg-ajustes[open] #aj-carga');
  const dl = await descargarCon(page, '#aj-carga [data-plantilla="personas"]');
  const plantilla = path.join(TMP, dl.suggestedFilename());
  await dl.saveAs(plantilla);
  const libro = await page.evaluate(
    async ([b64, nombre]) => {
      const X = await import('./js/core/xlsx.js');
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const l = await X.leerLibro(await (async () => { const O = await import('./js/core/office-cifrado.js'); return O.esOfficeCifrado(u8) ? (await O.descifrarOffice(u8, 'contraseña de prueba')).buffer : u8.buffer; })(), nombre);
      const h = l.hojas.find((x) => x.nombre === 'Personas');
      const cab = (h.filas[0] || []).map((c) => c?.v ?? null);
      const k = cab.indexOf('Fecha de nacimiento');
      const fila = h.filas.find((f) => f?.[1]?.v === 'Lola Gil');
      return { cab, k, lola: fila?.[k] ?? null };
    },
    [fs.readFileSync(plantilla).toString('base64'), path.basename(plantilla)],
  );
  ok(libro.k === libro.cab.indexOf('Género') + 1, `La plantilla lleva «Fecha de nacimiento», después del género (${libro.cab.join(' | ')})`);
  ok(libro.lola?.v === '17/12', `Con tus datos: el cumpleaños de Lola, día y mes, sin año (${JSON.stringify(libro.lola)})`);
  const csv = path.join(TMP, 'personas-cumple.csv');
  fs.writeFileSync(
    csv,
    'Nombre;Código hotel;Puesto;Fecha de nacimiento\n' +
      'Nora Vidal;;;03/04/1988\n' + // se cambia, sin el año
      'Lola Gil;;;31/02/1990\n' + // no es una fecha: aviso, no se cambia
      'Rafa Mas;;;15/06\n' + // solo día y mes: tal cual
      'Pepe Ruiz;;;-\n' + // se quita
      'Iván Sanz;;;\n' + // vacía: no se cambia
      'Hugo Paz;101;Barman;1985-12-25\n', // alta con fecha: sin el año
  );
  await page.setInputFiles('#aj-carga [data-carga-archivo]', csv);
  await page.waitForSelector('#dlg-carga[open]');
  const vista2 = limpio(await page.locator('#dlg-carga [data-hoja="personas"]').innerText());
  ok(vista2.includes('Fecha de nacimiento: «31/02/1990» no es una fecha (usa dd/mm); no se ha cambiado.') && !vista2.includes('no puede ser'), `Vista previa: avisa de la fecha que no vale (${vista2.slice(0, 160)})`);
  await page.click('#dlg-carga [data-aplicar]');
  await page.waitForSelector('#dlg-carga', { state: 'detached' });
  await page.waitForTimeout(150);
  const tras = await q(page, async () => {
    const s = await import('./js/core/store.js');
    const por = (n) => s.list('persona').find((p) => p.data.nombre === n)?.data.nacimiento;
    return ['Nora Vidal', 'Lola Gil', 'Rafa Mas', 'Pepe Ruiz', 'Iván Sanz', 'Hugo Paz'].map(por);
  });
  ok(tras.join() === '--04-03,--12-17,--06-15,,--02-29,--12-25', `Cargado sin el año: Nora cambia, Lola no, Rafa con día y mes, Pepe se quita con «-», Iván no se toca, Hugo entra con la suya (${tras.join()})`);
  await page.keyboard.press('Escape');
  // Lo de antes, para seguir.
  await q(page, async () => {
    const s = await import('./js/core/store.js');
    for (const [id, n] of [['per_pepe', '--12-19'], ['per_nora', '--12-14'], ['per_rafa', '--12-20']]) await s.save('persona', id, { ...s.get(id).data, nacimiento: n });
  });

  // ── 5. Reportes ───────────────────────────────────────────────────────────
  const rep = await q(page, async () => {
    const R = await import('./js/core/reportes.js');
    const hoyTxt = R.textoReporte(R.reporte('hoy'));
    const sem = R.reporte('semanal', { ref: '2026-12-07' });
    const viene = sem.secciones?.find((x) => x.id === 'viene') ?? null;
    const ag = JSON.stringify(viene || sem).match(/"k":"cumple"/g)?.length || 0;
    const semTxt = R.textoReporte(sem);
    const men = R.textoReporte(R.reporte('mensual', { ref: '2026-11' }));
    return { hoyTxt, ag, semTxt, men };
  });
  ok(rep.hoyTxt.includes('Cumpleaños de los próximos 30 días · 5') && rep.hoyTxt.includes('Aniversarios de los próximos 30 días'), 'A hoy: «Cumpleaños de los próximos 30 días · 5» (Gema, Lola, Pepe, Rafa y Hugo), junto a los aniversarios');
  ok(rep.hoyTxt.includes('· Lola Gil ★ — Jefe de recepción · Hotel Alfa · cumpleaños · jue 17 dic') && !/cumple \d/.test(rep.hoyTxt), 'Cada uno con su puesto, su hotel y el día, sin la edad');
  ok(rep.ag >= 4, `Semanal, lo que viene día a día: los cumpleaños, con 🎂 (${rep.ag})`);
  ok(rep.semTxt.includes('Nora Vidal · cumpleaños') && rep.semTxt.includes('Lola Gil ★ · cumpleaños') && !/cumple \d/.test(rep.semTxt), 'En el texto: «Nora Vidal · cumpleaños», sin la edad');
  ok(/Cumpleaños · \d+/.test(rep.men) && rep.men.includes('· Pepe Ruiz — Jefe de recepción · Hotel Beta · sáb 19 dic') && !rep.men.includes('Pepe Ruiz · 36 años'), `Mensual, lo que viene en diciembre: «Cumpleaños · N» con Pepe, sin la edad (${rep.men.split('\n').filter((l) => /umple|Pepe/.test(l)).join(' / ')})`);

  // ── 6. Ajustes → General: Outlook ─────────────────────────────────────────
  await page.evaluate(async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'general' }));
  await page.waitForSelector('#dlg-ajustes[open] #aj-avisos h3');
  const av = limpio(await page.textContent('#aj-avisos'));
  ok(av.includes('Cumpleaños y aniversarios') && av.includes('7 cumpleaños y 7 aniversarios como eventos que se repiten cada año, a las 9:00 con aviso'), `Bloque de avisos: 7 cumpleaños y 7 aniversarios para Outlook (Gema y Hugo, el primero en 2027) (${av.slice(0, 200)})`);
  const [ics] = await Promise.all([page.waitForEvent('download'), page.click('#aj-avisos [data-av-outlook]')]);
  ok(ics.suggestedFilename() === 'Cumpleanos y aniversarios.ics', `Descarga «${ics.suggestedFilename()}»`);
  const icsPath = path.join(TMP, 'anual.ics');
  await ics.saveAs(icsPath);
  const t = fs.readFileSync(icsPath, 'utf8');
  const evs = t.split('BEGIN:VEVENT').slice(1);
  const ev = (uid) => evs.find((e) => e.includes(`UID:${uid}@bcn-radar`)) || '';
  ok(evs.length === 14 && t.startsWith('BEGIN:VCALENDAR\r\n') && t.trimEnd().endsWith('END:VCALENDAR'), `Un .ics con 14 eventos (${evs.length})`);
  ok(ev('cumple-per_lola').includes('DTSTART:20261217T090000') && ev('cumple-per_lola').includes('RRULE:FREQ=YEARLY\r\n') && ev('cumple-per_lola').includes('SUMMARY:Cumpleaños de Lola Gil'), 'Lola: hoy a las 9:00, cada año, «Cumpleaños de Lola Gil»');
  ok(ev('cumple-per_ivan').includes('DTSTART:20270228T090000') && ev('cumple-per_ivan').includes('RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1'), 'Iván (29 de febrero): el último día de febrero de cada año');
  ok(ev('aniv-per_pepe-hot_202').includes('DTSTART:20261217T090000') && ev('aniv-per_pepe-hot_202').includes('SUMMARY:Aniversario de Pepe Ruiz en Hotel Beta') && ev('aniv-per_pepe-hot_202').includes('DESCRIPTION:En Hotel Beta desde el 17 dic 2021'), 'Pepe: su aniversario en Hotel Beta, desde el 17 dic 2021');
  ok(ev('aniv-per_rafa-hot_101').includes('DTSTART:20270918T090000'), 'Rafa (entró en septiembre): el primero, en 2027');
  ok(!t.includes('per_sara') && !t.includes('1986') && evs.every((e) => e.includes('BEGIN:VALARM') && e.includes('TRIGGER:-PT0M')), 'Sin quien ya no está, sin el año de nacimiento y con aviso a la hora');
  await page.waitForTimeout(200);
  ok(limpio(await page.textContent('#aj-avisos .av-outlook')).includes('Todos añadidos a Outlook desde este dispositivo'), 'Después: «Todos añadidos»');
  await q(page, async () => {
    const s = await import('./js/core/store.js');
    await s.save('persona', 'per_hugo2', { nombre: 'Íñigo Sol', contacto: '', contexto: '', genero: '', clave: false, nacimiento: '--07-07' });
    await s.save('asignacion', null, { personaId: 'per_hugo2', hotelId: 'hot_202', puesto: 'Cocinero', departamento: '', desde: '', hasta: '' });
  });
  await page.waitForTimeout(250);
  ok((await page.textContent('#aj-avisos [data-av-outlook]'))?.includes('Añadir los nuevos · 1'), 'Alguien nuevo con fecha: «Añadir los nuevos · 1»');
  const [ics2] = await Promise.all([page.waitForEvent('download'), page.click('#aj-avisos [data-av-outlook]')]);
  await ics2.saveAs(path.join(TMP, 'nuevos.ics'));
  ok(fs.readFileSync(path.join(TMP, 'nuevos.ics'), 'utf8').split('BEGIN:VEVENT').length === 2, 'Y solo va ese');

  // ── 7. La notificación ────────────────────────────────────────────────────
  ok((await meta(page, 'avisos')) == null && !(await page.isChecked('#av-on')), 'De serie, sin notificación');
  await page.check('#av-on');
  await page.waitForFunction(async () => (await import('./js/core/store.js')).getMeta('avisos') === true);
  await page.waitForTimeout(150);
  const reg = await page.evaluate(() => window.__av.registros);
  ok(reg.length === 1 && reg[0][0] === 'bcn-hoy' && reg[0][1] === 12 * 3600 * 1000, `Pide la sincronización periódica «bcn-hoy», cada 12 horas como mucho (${JSON.stringify(reg)})`);
  ok(limpio(await page.textContent('#av-st')).startsWith('Avisos puestos') && (await page.isChecked('#av-on')), 'Casilla puesta y «Avisos puestos»');
  const dias = await meta(page, 'avisosDias');
  ok(dias?.['2026-12-17'] === 'Hoy: 2 cumpleaños, 1 aniversario y 1 incorporación en su día 90.', `Preparado para hoy, sin nombres: «${dias?.['2026-12-17']}»`);
  ok(dias?.['2026-12-19'] === 'Hoy: 1 cumpleaños.' && dias?.['2026-12-25'] === 'Hoy: 1 cumpleaños.' && !('2026-12-18' in dias), 'Y para los próximos días (solo los que tienen algo)');
  ok(!JSON.stringify(dias).match(/Lola|Pepe|Rafa|Nora|Iván|Gema|Hugo/), 'Ningún nombre en lo preparado');
  await q(page, async () => {
    const s = await import('./js/core/store.js');
    await s.save('persona', 'per_nora', { ...s.get('per_nora').data, nacimiento: '--12-18' });
  });
  await page.waitForFunction(async () => !!(await import('./js/core/store.js')).getMeta('avisosDias')?.['2026-12-18'], null, { timeout: 4000 });
  ok(true, 'Al cambiar un dato, lo preparado se pone al día');
  await page.uncheck('#av-on');
  await page.waitForFunction(async () => (await import('./js/core/store.js')).getMeta('avisos') === false);
  ok((await page.evaluate(() => window.__av.quitados)).join() === 'bcn-hoy', 'Quitar la casilla deja de pedirla');
  await page.evaluate(() => (window.__av.permiso = 'denied'));
  await page.click('#av-on');
  await page.waitForFunction(() => document.querySelector('#av-st')?.textContent.startsWith('Sin permiso'));
  ok(!(await page.isChecked('#av-on')) && (await meta(page, 'avisos')) === false, 'Sin permiso del navegador: lo dice y la casilla se queda sin marcar');
  await page.evaluate(() => (window.__av.permiso = 'granted'));
  await page.check('#av-on');
  await page.waitForFunction(async () => (await import('./js/core/store.js')).getMeta('avisos') === true);
  await shot(page, 'cumple-ajustes');
  await page.keyboard.press('Escape');

  // El service worker: avisa una vez al día con lo preparado para hoy (su propio reloj).
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 5000 }).catch(() => null));
  if (sw) {
    const r = await sw.evaluate(async () => {
      const out = [];
      self.registration.showNotification = async (titulo, o) => out.push([titulo, o.body, o.tag, o.data?.url]);
      const db = await abrirBase();
      await ponerMeta(db, 'avisosDias', { [hoyLocal()]: 'Hoy: 1 cumpleaños.' });
      await ponerMeta(db, 'avisosUltimo', '');
      db.close();
      await avisarHoy();
      await avisarHoy();
      const db2 = await abrirBase();
      const ultimo = await leerMeta(db2, 'avisosUltimo');
      db2.close();
      return { out, ultimo, hoy: hoyLocal() };
    });
    ok(r.out.length === 1 && r.out[0].join('|') === 'BCN Radar|Hoy: 1 cumpleaños.|bcn-hoy|./#personas', `Service worker: una notificación «BCN Radar · Hoy: 1 cumpleaños.» que abre Personas (${JSON.stringify(r.out)})`);
    ok(r.ultimo === r.hoy, 'Y no repite el mismo día');
  } else ok(false, 'Sin service worker para probar la notificación');

  // ── 8. Viernes: con el fin de semana ──────────────────────────────────────
  await ctx.clock.setFixedTime(VIERNES);
  await arrancar(page);
  const hv = limpio(await page.innerText('#view .hoy-per .sec-head'));
  ok(hv === 'Hoy viernes 18 dic · y el fin de semana', `El viernes: «y el fin de semana» (${hv})`);
  const hoyV = await filasHoy(page);
  ok(hoyV.join(' | ') === 'NV Nora Vidal Cumpleaños hoy | PR Pepe Ruiz Cumpleaños mañana Felicitar | RM Rafa Mas Cumpleaños el domingo', `Nora hoy, Pepe mañana, Rafa el domingo (${hoyV.join(' | ')})`);
  await shot(page, 'cumple-viernes');

  // ── 9. Lunes: con el fin de semana que acaba de pasar ─────────────────────
  await ctx.clock.setFixedTime(LUNES);
  await arrancar(page);
  ok(limpio(await page.innerText('#view .hoy-per .sec-head')) === 'Hoy lunes 21 dic · y el fin de semana pasado', 'El lunes: «y el fin de semana pasado»');
  const hoyL = await filasHoy(page);
  ok(hoyL.join(' | ') === 'PR Pepe Ruiz Cumpleaños el sábado Felicitar | RM Rafa Mas Cumpleaños ayer', `Lo del finde, por si no abriste la app (${hoyL.join(' | ')})`);
  ok((await page.locator('#view .hoy-per .dias.paso').count()) === 2, 'Lo que ya pasó, en gris');

  // ── 10. Sin nada hoy, no sale ─────────────────────────────────────────────
  await ctx.clock.setFixedTime(new Date(2026, 11, 23, 10, 0, 0));
  await arrancar(page);
  ok((await page.locator('#view .hoy-per').count()) === 0, 'Un día sin nada: ni rastro de «Hoy»');

  // ── 10b. Antigüedad en la compañía (1.3) ──────────────────────────────────
  await ctx.clock.setFixedTime(JUEVES);
  await q(page, async () => {
    const s = await import('./js/core/store.js');
    const pon = (id, antiguedad) => s.save('persona', id, { ...s.get(id).data, antiguedad });
    await pon('per_nora', '2016-12-17'); // 10 años en la compañía hoy (en Hotel Beta, desde 2022)
    await pon('per_pepe', '2021-12-17'); // entró en la compañía en Hotel Beta: el mismo día que en el hotel
    await pon('per_rafa', '2010-02-01');
  });
  await arrancar(page);
  const ant = await q(page, async () => {
    const c = await import('./js/core/consultas.js');
    return c.aniversariosTodos('2026-12-14', '2026-12-20').map((x) => `${x.tipo}:${x.persona.data.nombre}:${x.anios}`);
  });
  ok(ant.join(' · ') === 'antig:Nora Vidal:10 · antig:Pepe Ruiz:5', `Aniversarios de la semana: en la compañía; el de Pepe en el hotel no se repite, porque entró en la compañía allí (${ant.join(' · ')})`);
  const hoyAnt = await filasHoy(page);
  ok(
    hoyAnt.join(' | ') === 'GR Gema Rey Cumpleaños hoy | LG Lola Gil Cumpleaños hoy Felicitar | NV Nora Vidal 10 años en la compañía hoy | PR Pepe Ruiz 5 años en la compañía hoy Felicitar | RM Rafa Mas Día 90 en Hotel Alfa hoy',
    `«Hoy»: cumpleaños, aniversarios en la compañía y el día 90, por ese orden (${hoyAnt.join(' | ')})`,
  );
  ok((await page.locator('#view .hoy-fila.ev-antig .hoy-que svg').count()) === 2, 'Los de la compañía, con su medalla');
  await shot(page, 'antig-personas');
  await q(page, async () => (await import('./js/views/personas.js')).openPersona('per_nora'));
  await page.waitForSelector('#dlg-per[open]');
  const fNora = await page.$$eval('#dlg-per .per-aniv', (xs) => xs.map((x) => x.textContent.trim()));
  ok(limpio(await page.textContent('#dlg-per .per-antig')) === 'En la compañía desde dic 2016 · 10 años', 'Ficha: «En la compañía desde dic 2016 · 10 años»');
  ok(fNora.join(' | ') === 'Su cumpleaños es el viernes | Hoy cumple 10 años en la compañía', `Y lo de esta semana (${fNora.join(' | ')})`);
  await page.click('#dlg-per [data-per-editar]');
  ok((await page.inputValue('#pf-antiguedad')) === '2016-12-17', 'Con el lápiz, su antigüedad');
  await page.fill('#pf-antiguedad', '2027-01-01');
  await page.dispatchEvent('#pf-antiguedad', 'change');
  await page.waitForTimeout(100);
  ok((await page.textContent('#pf-antiguedad-st')) === 'Fecha no válida' && (await persona(page, 'per_nora')).antiguedad === '2016-12-17', 'Una antigüedad futura, no');
  await page.fill('#pf-antiguedad', '2016-12-01');
  await page.dispatchEvent('#pf-antiguedad', 'change');
  await page.waitForFunction(async () => (await import('./js/core/store.js')).get('per_nora').data.antiguedad === '2016-12-01');
  ok((await page.textContent('#pf-antiguedad-st')) === 'Guardado', 'Cambiarla se guarda sola');
  await page.fill('#pf-antiguedad', '2016-12-17');
  await page.dispatchEvent('#pf-antiguedad', 'change');
  await page.waitForFunction(async () => (await import('./js/core/store.js')).get('per_nora').data.antiguedad === '2016-12-17');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-per', { state: 'detached' });

  // Excel: la columna, con tus datos, y cargarla (con otro nombre de columna que también vale).
  await page.evaluate(async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'carga' }));
  await page.waitForSelector('#dlg-ajustes[open] #aj-carga');
  const dl3 = await descargarCon(page, '#aj-carga [data-plantilla="personas"]');
  const pl3 = path.join(TMP, `ant-${dl3.suggestedFilename()}`);
  await dl3.saveAs(pl3);
  const lib3 = await page.evaluate(
    async ([b64, nombre]) => {
      const X = await import('./js/core/xlsx.js');
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const h = (await X.leerLibro(await (async () => { const O = await import('./js/core/office-cifrado.js'); return O.esOfficeCifrado(u8) ? (await O.descifrarOffice(u8, 'contraseña de prueba')).buffer : u8.buffer; })(), nombre)).hojas.find((x) => x.nombre === 'Personas');
      const cab = (h.filas[0] || []).map((c) => c?.v ?? null);
      const k = cab.indexOf('Antigüedad en la compañía');
      return { k, nac: cab.indexOf('Fecha de nacimiento'), nora: h.filas.find((f) => f?.[1]?.v === 'Nora Vidal')?.[k] ?? null };
    },
    [fs.readFileSync(pl3).toString('base64'), path.basename(pl3)],
  );
  ok(lib3.k === lib3.nac + 1 && lib3.nora, `La plantilla lleva «Antigüedad en la compañía» después de la fecha de nacimiento, con la de Nora (${JSON.stringify(lib3)})`);
  const csvA = path.join(TMP, 'personas-antiguedad.csv');
  fs.writeFileSync(csvA, 'Nombre;Fecha de antigüedad\nRafa Mas;01/02/2009\nLola Gil;01/01/2030\nIván Sanz;30/02/2015\nHugo Paz;-\n');
  await page.setInputFiles('#aj-carga [data-carga-archivo]', csvA);
  await page.waitForSelector('#dlg-carga[open]');
  const vistaA = limpio(await page.locator('#dlg-carga [data-hoja="personas"]').innerText());
  ok(vistaA.includes('Antigüedad: 1 ene 2030 no puede ser; no se ha cambiado.') && vistaA.includes('Antigüedad: «30/02/2015» no es una fecha (usa dd/mm/aaaa); no se ha cambiado.'), 'Vista previa: avisa de la futura y de la que no existe');
  await page.click('#dlg-carga [data-aplicar]');
  await page.waitForSelector('#dlg-carga', { state: 'detached' });
  await page.waitForTimeout(150);
  const trasA = await q(page, async () => {
    const s = await import('./js/core/store.js');
    return ['per_rafa', 'per_lola', 'per_ivan'].map((id) => s.get(id).data.antiguedad || '');
  });
  ok(trasA.join() === '2009-02-01,,', `Cargado: Rafa cambia; Lola e Iván, no (${trasA.join()})`);

  // Outlook, aviso y reportes
  const out = await q(page, async () => {
    const A = await import('./js/views/avisos.js');
    return A.eventosAnuales().map((e) => e.uid);
  });
  ok(out.includes('antig-per_nora') && out.includes('antig-per_pepe') && !out.includes('aniv-per_pepe-hot_202') && out.includes('aniv-per_nora-hot_202'), 'Outlook: los de la compañía; el de Pepe en el hotel, no (sería el mismo día)');
  await page.click('#dlg-ajustes [data-aj-sec="general"]');
  await page.waitForSelector('#aj-avisos [data-av-outlook]');
  const [ics3] = await Promise.all([page.waitForEvent('download'), page.click('#aj-avisos [data-av-outlook]')]);
  await ics3.saveAs(path.join(TMP, 'antig.ics'));
  const t3 = fs.readFileSync(path.join(TMP, 'antig.ics'), 'utf8');
  const evN = t3.split('BEGIN:VEVENT').find((e) => e.includes('UID:antig-per_nora@bcn-radar')) || '';
  ok(evN.includes('DTSTART:20261217T090000') && evN.includes('SUMMARY:Aniversario de Nora Vidal en la compañía') && evN.includes('DESCRIPTION:En la compañía desde el 17 dic 2016') && evN.includes('RRULE:FREQ=YEARLY'), 'El evento: «Aniversario de Nora Vidal en la compañía», cada año, desde el 17 dic 2016');
  await page.keyboard.press('Escape');
  await page.waitForFunction(async () => (await import('./js/core/store.js')).getMeta('avisosDias')?.['2026-12-17']?.includes('2 aniversarios'), null, { timeout: 4000 }).catch(() => {});
  const dias3 = await meta(page, 'avisosDias');
  ok(dias3?.['2026-12-17'] === 'Hoy: 2 cumpleaños, 2 aniversarios y 1 incorporación en su día 90.', `El aviso los cuenta como aniversarios: «${dias3?.['2026-12-17']}»`);
  const rep3 = await q(page, async () => {
    const R = await import('./js/core/reportes.js');
    return { hoy: R.textoReporte(R.reporte('hoy')), sem: R.textoReporte(R.reporte('semanal', { ref: '2026-12-07' })) };
  });
  ok(rep3.hoy.includes('Aniversarios de los próximos 30 días · 2') && rep3.hoy.includes('· Nora Vidal — Jefe de recepción · Hotel Beta · 10 años en la compañía · jue 17 dic'), 'A hoy: el aniversario en la compañía, con puesto, hotel, años y día');
  ok(rep3.sem.includes('Nora Vidal · 10 años en la compañía') && !rep3.sem.includes('Pepe Ruiz · 5 años en Hotel Beta'), 'Semanal, lo que viene: «Nora Vidal · 10 años en la compañía», y el de Pepe no se repite');

  // Alta con antigüedad
  await page.click('#view [data-per-nueva]');
  await page.waitForSelector('#dlg-nueva-per[open]');
  await page.fill('#pp-nombre', 'Teo Gil');
  await page.selectOption('#pp-hotel', 'hot_101');
  await page.fill('#pp-puesto', 'Botones');
  await page.fill('#pp-antiguedad', '2027-03-01');
  await page.click('#dlg-nueva-per button[type=submit]');
  ok((await page.textContent('#pp-err')) === 'Revisa la antigüedad en la compañía.', 'Alta: una antigüedad futura no vale');
  await page.fill('#pp-antiguedad', '2020-05-04');
  await page.click('#dlg-nueva-per button[type=submit]');
  await page.waitForSelector('#dlg-nueva-per', { state: 'detached' });
  const teo = await q(page, async () => (await import('./js/core/store.js')).list('persona').find((p) => p.data.nombre === 'Teo Gil')?.data);
  ok(teo?.antiguedad === '2020-05-04' && teo.nacimiento === '', 'Alta con antigüedad (opcional)');
  await page.close();

  // ── 11. Móvil ─────────────────────────────────────────────────────────────
  const mctx = await browser.newContext({ ...devices['iPhone 13'] });
  await mctx.clock.setFixedTime(JUEVES);
  const m = await mctx.newPage();
  watchErrors(m, errores);
  await m.goto(BASE);
  await bienvenida(m);
  await sembrar(m);
  await arrancar(m);
  const desborde = await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  const filasM = await m.$$eval('#view .hoy-fila', (xs) => xs.map((x) => Math.round(x.getBoundingClientRect().height)));
  ok(!desborde && filasM.length === 3 && filasM.every((h) => h < 70), `Móvil: «Hoy» sin desbordar, una línea por persona (${filasM.join(', ')} px)`);
  await shot(m, 'cumple-movil');
  await mctx.close();

  ok(errores.length === 0, `Sin errores en consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
