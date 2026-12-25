// 1.5 · Privacidad (RGPD). Lo que la app hace sola al abrir (marcas de hace más de 12 meses, borrados de antes,
// copias de más de 30 días, el año del nacimiento), la caducidad de «¿Qué necesita?», los grupos de menos de 5,
// lo que sale sin nombres fuera de la app, «Todo lo de esta persona», el borrado de verdad, la limpieza y la
// revisión anual, el aviso de datos delicados, el PIN, la ficha del tratamiento, el archivo cifrado (de ida y
// vuelta entre dos dispositivos) y el Excel con contraseña. Todos los datos son ficticios.
// Uso: node tests/privacidad.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
const { chromium, devices } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PW, descargar, trasAbrir, leerArchivo, siPideContrasena } = require('./cifrado-ayuda');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bcn-priv-'));

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) failures++;
};
const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
function watchErrors(page, bag, quien) {
  page.on('pageerror', (e) => bag.push(`${quien} pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && bag.push(`${quien} console: ${m.text()}`));
}
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
const q = (page, fn, arg) => page.evaluate(fn, arg);
async function hasta(page, fn, arg) {
  for (let i = 0; i < 160; i++) {
    if (await page.evaluate(fn, arg)) return true;
    await page.waitForTimeout(50);
  }
  throw new Error(`Tiempo agotado esperando: ${fn}`);
}
async function bienvenida(page, disp) {
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', 'Ana');
  await page.fill('#bv-disp', disp);
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
}
const sinSelectores = () => {
  for (const k of ['showSaveFilePicker', 'showOpenFilePicker', 'canShare', 'share']) {
    for (const o of [Window.prototype, window, Navigator.prototype]) {
      try {
        delete o[k];
      } catch {}
    }
  }
};
const abrirPrivacidad = async (page) => {
  await q(page, async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'privacidad' }));
  await page.waitForSelector('#dlg-ajustes[open] #aj-privacidad .pv-blq');
};
const cerrarAjustes = async (page) => {
  await page.click('#dlg-ajustes > .dlg-head [data-close]');
  await page.waitForSelector('#dlg-ajustes', { state: 'detached' });
};
const raw = (page, id) => q(page, async (id) => (await import('./js/core/store.js')).getRaw(id), id);
const dato = async (page, id) => (await raw(page, id))?.data;

/**
 * Hotel Alfa, 6 personas con marca reciente (dan índice); Hotel Beta, 2 (no lo dan). Lucía trae el año en su
 * nacimiento (como antes de la 1.5); Marcos, una marca de hace 400 días; Sara, una de hace 70 (caducada a los 60).
 * Víctor dejó Alfa hace 500 días. Y, por debajo de la app: un borrado de antes de la 1.5 que aún guarda lo que se
 * borró y una copia de seguridad de hace 40 días.
 */
async function sembrar(page) {
  await q(page, async () => {
    const s = await import('./js/core/store.js');
    const { write } = await import('./js/core/db.js');
    const h = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    await s.save('hotel', 'hot_a', { codigo: '101', nombre: 'Hotel Alfa', marca: '', foco: true, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_b', { codigo: '202', nombre: 'Hotel Beta', marca: '', foco: false, contexto: '', ubicacion: null });
    const gente = [
      ['per_0', 'Lucía Prueba', 'hot_a', 'preocupa', { contacto: 'lucia@ejemplo.test', nacimiento: '1990-04-12', antiguedad: '2015-03-01', contexto: 'Prefiere reuniones por la mañana' }],
      ['per_1', 'Marcos Ficticio', 'hot_a', 'bien', {}],
      ['per_2', 'Sara Ejemplo', 'hot_a', 'regular', {}],
      ['per_3', 'Pablo Inventado', 'hot_a', 'preocupa', {}],
      ['per_4', 'Irene Demo', 'hot_a', 'bien', {}],
      ['per_5', 'Teo Muestra', 'hot_a', 'bien', {}],
      ['per_6', 'Nora Test', 'hot_b', 'preocupa', {}],
      ['per_7', 'Iker Modelo', 'hot_b', '', {}],
    ];
    for (const [k, [id, nombre, hotelId, termo, extra]] of gente.entries()) {
      await s.save('persona', id, { nombre, contacto: '', contexto: '', genero: '', clave: false, nacimiento: '', antiguedad: '', ...extra });
      await s.save('asignacion', `asg_${id}`, { personaId: id, hotelId, puesto: 'JEFE DE EQUIPO', departamento: k % 2 ? 'RECEPCIÓN' : 'PISOS', desde: '2020-01-01', hasta: '' });
      // Sara: su marca, de hace 70 días (con 60, ya no cuenta); el resto, de esta semana.
      await s.save('interaccion', `int_${id}`, { fecha: h(id === 'per_2' ? 70 : 2 + k), hora: '10:00', hotelId, personaIds: [id], tipo: 'Individual', titulo: 'Charla', registradoPor: 'Ana', termometro: termo });
    }
    await s.save('nota', 'not_0', { interaccionId: 'int_per_0', texto: 'Quiere formación en idiomas', registradoPor: 'Ana' });
    await s.save('tarea', 'tar_0', { interaccionId: 'int_per_0', descripcion: 'Buscar curso de inglés', estado: 'pendiente', fechaPrevista: h(-10), fechaFin: '', registradoPor: 'Ana' });
    await s.save('interaccion', 'int_g', { fecha: h(12), hora: '12:00', hotelId: 'hot_a', personaIds: ['per_0', 'per_1'], tipo: 'Grupal', titulo: 'Turnos', registradoPor: 'Ana', termometro: '' });
    await s.save('nota', 'not_g', { interaccionId: 'int_g', texto: 'Turnos de verano', registradoPor: 'Ana' });
    await s.save('interaccion', 'int_viejo', { fecha: h(400), hora: '10:00', hotelId: 'hot_a', personaIds: ['per_1'], tipo: 'Individual', titulo: 'Hace mucho', registradoPor: 'Ana', termometro: 'regular' });
    // Víctor: se fue hace 500 días
    await s.save('persona', 'per_v', { nombre: 'Víctor Antiguo', contacto: '', contexto: 'Se fue a otra cadena', genero: '', clave: false, nacimiento: '', antiguedad: '' });
    await s.save('asignacion', 'asg_v', { personaId: 'per_v', hotelId: 'hot_a', puesto: 'JEFE DE EQUIPO', departamento: '', desde: '2019-01-01', hasta: h(500) });
    await s.save('interaccion', 'int_v', { fecha: h(520), hora: '10:00', hotelId: 'hot_a', personaIds: ['per_v'], tipo: 'Individual', titulo: 'Despedida', registradoPor: 'Ana', termometro: '' });
    await s.save('nota', 'not_v', { interaccionId: 'int_v', texto: 'Quería cambiar de hotel', registradoPor: 'Ana' });
    // Por debajo: un borrado de antes de la 1.5 (con lo borrado dentro) y una copia de hace 40 días con un año.
    const vieja = new Date(Date.now() - 40 * 864e5).toISOString();
    await write(['records', 'backups'], (st) => {
      st.records.put({ id: 'not_borrada', type: 'nota', rev: '3-borr', revs: ['2-viej'], deleted: true, pending: true, shared: true, createdAt: vieja, updatedAt: vieja, origin: 'manual', data: { interaccionId: 'int_per_1', texto: 'Algo que se borró' }, base: { rev: '2-viej', deleted: false, data: { interaccionId: 'int_per_1', texto: 'Algo que se borró' } } });
      st.backups.put({ id: 'bk_viejo', createdAt: vieja, motivo: 'Antes de importar', total: 1, records: [{ id: 'per_0', type: 'persona', rev: 1, data: { nombre: 'Lucía Prueba', nacimiento: '1990-04-12' } }] });
    });
  });
}

(async () => {
  const browser = await chromium.launch();
  const errores = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, acceptDownloads: true });
  await ctx.addInitScript(sinSelectores);
  const page = await ctx.newPage();
  watchErrors(page, errores, 'PC');
  await page.goto(BASE);
  await bienvenida(page, 'PC');
  await sembrar(page);
  // Una copia reciente que también trae el año (para ver que se limpia y que no caduca).
  await q(page, async () => {
    const sy = await import('./js/core/sync.js');
    await sy.crearCopia('Copia de prueba');
  });

  // ── 1. Al abrir: lo que la app hace sola ─────────────────────────────────
  await page.reload();
  await page.waitForSelector('#pill');
  await hasta(page, async () => (await import('./js/core/store.js')).get('per_0')?.data.nacimiento === '--04-12');
  await page.waitForTimeout(400);
  ok((await dato(page, 'int_viejo')).termometro === '' && (await raw(page, 'int_viejo')) && !(await raw(page, 'int_viejo')).deleted, 'Una marca de hace más de 12 meses se borra sola (la interacción se queda)');
  ok((await dato(page, 'int_per_1')).termometro === 'bien', 'Las recientes, no');
  const borrada = await raw(page, 'not_borrada');
  ok(borrada?.deleted && Object.keys(borrada.data).length === 0 && !borrada.base?.data && borrada.rev === '3-borr', `Un borrado de antes de la 1.5 se vacía (queda que existió, sin lo borrado ni cambiar su versión) (${JSON.stringify(borrada)})`);
  ok((await dato(page, 'per_0')).nacimiento === '--04-12' && (await dato(page, 'per_0')).antiguedad === '2015-03-01', 'Del nacimiento se quita el año (queda 12 de abril); la antigüedad se queda con el suyo');
  const copias = await q(page, async () => (await (await import('./js/core/sync.js')).listarCopias()).map((b) => ({ id: b.id, nac: b.records.filter((r) => r.type === 'persona' && r.data?.nacimiento).map((r) => r.data.nacimiento) })));
  ok(!copias.some((c) => c.id === 'bk_viejo'), 'La copia de seguridad de hace 40 días se borra (duran 30)');
  ok(copias.length >= 1 && copias.every((c) => c.nac.every((n) => n.startsWith('--'))), `En las copias que quedan, el nacimiento tampoco lleva el año (${JSON.stringify(copias.map((c) => c.nac))})`);

  // ── 2. «¿Qué necesita?»: cada marca vale 60 días (o 30 o 90) ──────────────
  const termo = (id) => q(page, async (id) => (await import('./js/core/consultas.js')).termometroDe(id)?.valor ?? null, id);
  ok((await termo('per_2')) === null && (await termo('per_0')) === 'preocupa', 'De serie, 60 días: la marca de Sara (hace 70) ya no cuenta; la de Lucía, sí');
  await abrirPrivacidad(page);
  await shot(page, 'priv-panel');
  ok((await page.isChecked('#aj-privacidad input[data-pv="caducidad"][value="60"]')) && limpio(await page.textContent('#aj-privacidad')).includes('dejan de contar a los 60 días'), 'Ajustes → Privacidad: «Cada marca vale 60 días»');
  ok(!(await page.$('#aj-privacidad [data-pv="nacimiento"]')) && limpio(await page.textContent('#aj-privacidad')).includes('Del nacimiento, solo el día y el mes'), 'Sin opción para el nacimiento: siempre día y mes (lo dice en «Lo que hace la app sola»)');
  await page.check('#aj-privacidad input[data-pv="caducidad"][value="90"]');
  await hasta(page, async () => (await import('./js/core/store.js')).getMeta('caducidadTermo') === 90);
  ok((await termo('per_2')) === 'regular', 'Con 90 días, la de Sara vuelve a contar');
  await page.check('#aj-privacidad input[data-pv="caducidad"][value="60"]');
  await hasta(page, async () => (await import('./js/core/store.js')).getMeta('caducidadTermo') === 60);
  const tabs = await page.$$eval('#dlg-ajustes .aj-tab', (xs) => xs.map((x) => x.textContent));
  ok(tabs.join('|') === 'Sincronizar|Cargas masivas|General|Privacidad|Apariencia|Datos', `«Privacidad», una sección de Ajustes (${tabs.join(', ')})`);
  await cerrarAjustes(page);

  // ── 3. Reportes: grupos de menos de 5 y sin nombres fuera de la app ───────
  const r = await q(page, async () => {
    const R = await import('./js/core/reportes.js');
    const V = await import('./js/views/reportes.js');
    const todos = R.reporteHoy(null);
    const beta = R.reporteHoy('hot_b');
    const ind = (m) => m.secciones.find((s) => s.id === 'animo')?.bloques.find((b) => b.t === 'indice');
    const sem = todos.secciones.find((s) => s.id === 'animo')?.bloques.find((b) => b.t === 'semaforo');
    const div = document.createElement('div');
    div.innerHTML = V.htmlReporte(todos, 'Ana', { papel: true });
    const papel = div.querySelector('[data-sec="animo"]')?.textContent.replace(/\s+/g, ' ') || '';
    div.innerHTML = V.htmlReporte(todos, 'Ana');
    const pantalla = div.querySelector('[data-sec="animo"]')?.textContent.replace(/\s+/g, ' ') || '';
    return {
      min: R.MIN_GRUPO,
      todos: ind(todos)?.valor,
      reparto: !!ind(todos)?.reparto,
      beta: ind(beta)?.valor,
      repartoBeta: ind(beta)?.reparto,
      filas: sem?.filas.map((f) => `${f.nombre}:${f.pocos ? 'pocos' : f.indice}`),
      texto: R.textoReporte(todos, { seccion: 'animo', autor: 'Ana' }),
      textoBeta: R.textoReporte(beta, { seccion: 'animo', autor: 'Ana' }),
      entero: R.textoReporte(todos, { autor: 'Ana' }),
      papel,
      pantalla,
    };
  });
  ok(r.min === 5, 'El mínimo de grupo es 5');
  ok(typeof r.todos === 'number' && r.reparto, `Con 7 personas marcadas, el índice y el reparto salen (${r.todos})`);
  ok(r.beta === null && r.repartoBeta === null, 'Hotel Beta (2 personas): ni índice ni reparto');
  ok(r.filas?.join(' / ') === 'Hotel Alfa:42 / Hotel Beta:pocos' || r.filas?.some((f) => f === 'Hotel Beta:pocos'), `En el semáforo por hotel, Beta va como «menos de 5 personas» (${r.filas?.join(' / ')})`);
  ok(r.textoBeta.includes('no se da con menos de 5 personas'), 'En el texto, lo dice');
  const nombres = /Lucía|Pablo|Nora/;
  ok(r.texto.includes('3 personas necesitan apoyo') && !nombres.test(r.texto), `Copiado: cuánta gente necesita apoyo, sin nombres (${r.texto.split('\n').filter((l) => /apoyo/.test(l)).join(' / ')})`);
  ok(r.entero.trim().endsWith('Confidencial · datos personales'), 'Y al final, «Confidencial · datos personales»');
  ok(!nombres.test(r.papel) && r.papel.includes('3 personas necesitan apoyo'), 'Impreso: sin nombres');
  ok(nombres.test(r.pantalla) && r.pantalla.includes('Al copiar o imprimir, sin nombres'), 'En pantalla (solo para ti), con nombres y el aviso de que fuera no salen');

  // ── 4. «Todo lo de esta persona» ──────────────────────────────────────────
  await q(page, async () => (await import('./js/views/personas.js')).openPersona('per_0'));
  await page.waitForSelector('#dlg-per[open] [data-per-acceso]');
  await page.click('#dlg-per [data-per-acceso]');
  await page.waitForSelector('#dlg-acceso[open]');
  const acc = limpio(await page.textContent('#dlg-acceso'));
  await shot(page, 'priv-acceso');
  ok(acc.includes('Lucía Prueba') && acc.includes('lucia@ejemplo.test') && acc.includes('Prefiere reuniones por la mañana') && acc.includes('Quiere formación en idiomas') && acc.includes('Buscar curso de inglés'), 'Todo lo suyo: datos, «Para recordar», notas y tareas');
  ok(acc.includes('12 de abril') && !acc.includes('1990') && acc.includes('Necesita apoyo'), 'Su cumpleaños (sin año) y lo marcado en «¿Qué necesita?»');
  ok(!acc.includes('Marcos Ficticio') && acc.includes('con 1 persona más'), 'De las interacciones con más gente, sin los nombres de los demás');
  const txtAcc = await q(page, async () => {
    const a = await import('./js/views/acceso.js');
    return a.textoDocumento(a.documentoPersona('per_0'), 'Ana');
  });
  ok(/Confidencial · datos personales · Generado el .+ con BCN Radar por Ana$/.test(txtAcc.trim()), `En texto, con el pie (${txtAcc.trim().split('\n').at(-1)})`);
  ok((await page.locator('#dlg-acceso [data-acc-imprimir]').count()) === 1 && (await page.locator('#dlg-acceso [data-acc-copiar]').count()) === 1, 'Para imprimir (o PDF) o copiar');
  await page.click('#dlg-acceso .dlg-head [data-close]');
  await page.waitForSelector('#dlg-acceso', { state: 'detached' });
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-per', { state: 'detached' });

  // ── 5. Aviso de datos delicados ───────────────────────────────────────────
  await q(page, async () => (await import('./js/views/personas.js')).openPersona('per_3'));
  await page.waitForSelector('#dlg-per[open]');
  await page.click('#dlg-per [data-per-editar]');
  await page.fill('#pf-contexto', 'Está de baja médica por ansiedad');
  await page.waitForSelector('#dlg-per .delicado');
  ok(limpio(await page.textContent('#dlg-per .delicado')).length > 10, `Escribir algo de salud avisa (${limpio(await page.textContent('#dlg-per .delicado'))})`);
  await page.fill('#pf-contexto', 'Quiere cambiar de turno');
  await page.waitForTimeout(200);
  ok(!(await page.isVisible('#dlg-per .delicado')), 'Si ya no hay nada delicado, el aviso se va');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-per', { state: 'detached' });

  // ── 6. Limpieza y revisión anual ──────────────────────────────────────────
  await page.goto(`${BASE}#personas`);
  await page.waitForSelector('#view .per-revision');
  ok(limpio(await page.textContent('#view .per-revision')).length > 0, 'Personas: la tarjeta de la revisión anual (hay quien lleva más de 12 meses fuera)');
  await page.click('#view [data-per-revision]');
  await page.waitForSelector('#dlg-ajustes[open] #pv-limpieza');
  const fuera = limpio(await page.textContent('#pv-limpieza .pv-fuera'));
  ok(fuera.includes('Víctor Antiguo') && !fuera.includes('Lucía'), `Limpieza: Víctor, que se fue hace 500 días (${fuera.slice(0, 80)})`);
  await page.click('#pv-limpieza [data-pv-olvidar="per_v"]');
  await page.waitForSelector('#dlg-confirmar[open]');
  ok(limpio(await page.textContent('#dlg-confirmar')).includes('Se borra: 1 nota de sus interacciones a solas, y su «Para recordar».'), `Borrar sus notas y marcas: dice qué (${limpio(await page.textContent('#dlg-confirmar .dlg-body')).slice(0, 140)})`);
  await page.click('#dlg-confirmar [data-si]');
  await hasta(page, async () => (await import('./js/core/store.js')).get('per_v')?.data.contexto === '');
  ok(!(await q(page, async () => !!(await import('./js/core/store.js')).get('not_v'))) && !!(await dato(page, 'per_v')) && !!(await dato(page, 'asg_v')), 'Se van su nota y su «Para recordar»; se quedan ella y su puesto');
  await page.click('#pv-limpieza [data-pv-revisado]');
  await hasta(page, async () => (await import('./js/core/store.js')).getMeta('revisionPrivacidad') === (await import('./js/ui.js')).hoyISO());
  ok(limpio(await page.textContent('#pv-limpieza .pv-revision')).startsWith('Revisión anual: hecha el'), '«Revisado hoy»: queda apuntado');
  await cerrarAjustes(page);
  await page.waitForTimeout(200);
  ok((await page.locator('#view .per-revision').count()) === 0, 'Y la tarjeta se va (hasta dentro de un año)');

  // ── 7. Borrar de verdad ───────────────────────────────────────────────────
  // Como si ya se hubiera exportado: lo borrado deja marca para el otro dispositivo.
  await q(page, async () => {
    const st = await import('./js/core/store.js');
    await st.commit({ put: st.allRecords().map((x) => ({ ...x, pending: false, shared: true, base: null })) });
    await (await import('./js/core/sync.js')).crearCopia('Antes de borrar');
  });
  await q(page, async () => (await import('./js/views/personas.js')).openPersona('per_0'));
  await page.waitForSelector('#dlg-per[open]');
  await page.click('#dlg-per [data-borrar]');
  await page.waitForSelector('#dlg-confirmar[open]');
  const casillas = await page.$$eval('#dlg-confirmar input[type=checkbox]', (xs) => xs.map((x) => `${x.checked}|${x.closest('label').textContent.trim()}`));
  ok(casillas.join(' / ') === 'true|Borrar también su interacción a solas, con sus notas y tareas / true|Quitarla también de las copias de seguridad de este dispositivo', `Dos casillas, marcadas de serie (${casillas.join(' / ')})`);
  await shot(page, 'priv-borrar');
  await page.click('#dlg-confirmar [data-si]');
  await page.waitForSelector('#dlg-per', { state: 'detached' });
  await hasta(page, async () => !(await import('./js/core/store.js')).get('per_0'));
  const per0 = await raw(page, 'per_0');
  ok(per0.deleted && Object.keys(per0.data).length === 0 && !per0.base?.data && !!per0.base?.h, `Lo que queda de ella: que existió, sin sus datos (${JSON.stringify(per0)})`);
  const suyo = await q(page, async () => {
    const st = await import('./js/core/store.js');
    return { int: st.getRaw('int_per_0')?.deleted, nota: st.getRaw('not_0')?.deleted, tarea: st.getRaw('tar_0')?.deleted, grupo: st.get('int_g')?.data.personaIds.join(), notaG: !!st.get('not_g') };
  });
  ok(suyo.int && suyo.nota && suyo.tarea, 'Su interacción a solas, con su nota y su tarea, también');
  ok(suyo.grupo === 'per_1' && suyo.notaG, 'La de grupo se queda, sin ella');
  const enCopias = await q(page, async () => (await (await import('./js/core/sync.js')).listarCopias()).reduce((n, b) => n + b.records.filter((x) => ['per_0', 'asg_per_0', 'int_per_0', 'not_0', 'tar_0'].includes(x.id)).length, 0));
  ok(enCopias === 0, 'Y nada suyo en las copias de seguridad');

  // ── 8. Ficha del tratamiento ──────────────────────────────────────────────
  await abrirPrivacidad(page);
  await page.click('#aj-privacidad [data-pv-ficha]');
  await page.waitForSelector('#dlg-ficha-rat[open]');
  const rat = limpio(await page.textContent('#dlg-ficha-rat'));
  await shot(page, 'priv-ficha');
  ok(['Responsable', 'Finalidad', 'Base jurídica (a validar por el DPD)', 'Datos', 'Dónde se guardan', 'Destinatarios', 'Plazos', 'Seguridad'].every((k) => rat.includes(k)), 'Ficha del tratamiento: responsable, finalidad, base jurídica (a validar por el DPD), datos, dónde, destinatarios, plazos y seguridad');
  ok(rat.includes('solo día y mes, sin el año') && rat.includes('deja de contar a los 60 días') && rat.includes('AES-256-GCM'), 'Con lo de este dispositivo: nacimiento sin año, 60 días y el cifrado');
  ok((await page.locator('#dlg-ficha-rat [data-rat-imprimir]').count()) === 1 && (await page.locator('#dlg-ficha-rat [data-rat-copiar]').count()) === 1, 'Para imprimir o copiar y pasársela al DPD');
  await page.click('#dlg-ficha-rat .dlg-head [data-close]');
  await page.waitForSelector('#dlg-ficha-rat', { state: 'detached' });

  // ── 9. PIN ────────────────────────────────────────────────────────────────
  await page.click('#aj-privacidad [data-pv-pin]');
  await page.waitForSelector('#dlg-pin[open]');
  await page.fill('#pin-1', '12');
  await page.fill('#pin-2', '12');
  await page.click('#dlg-pin [type=submit]');
  await page.waitForTimeout(200);
  ok(await page.isVisible('#dlg-pin .pw-error'), `Un PIN de menos de 4 cifras no vale (${limpio(await page.textContent('#dlg-pin .pw-error'))})`);
  await page.fill('#pin-1', '2468');
  await page.fill('#pin-2', '2468');
  await page.click('#dlg-pin [type=submit]');
  await page.waitForSelector('#dlg-pin', { state: 'detached', timeout: 15000 });
  const pin = await q(page, async () => (await import('./js/core/store.js')).getMeta('pin'));
  ok(pin && !JSON.stringify(pin).includes('2468') && pin.huella && pin.sal, 'Se guarda una huella del PIN, nunca el PIN');
  await page.reload();
  await page.waitForSelector('#dlg-bloqueo[open]');
  ok((await q(page, () => getComputedStyle(document.getElementById('app')).visibility)) === 'hidden', 'Al abrir, la app se tapa hasta poner el PIN');
  await shot(page, 'priv-bloqueo');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  ok((await page.locator('#dlg-bloqueo[open]').count()) === 1, 'Escape no lo quita');
  await page.fill('#bq-pin', '1111');
  await page.click('#dlg-bloqueo [type=submit]');
  await page.waitForFunction(() => document.querySelector('#dlg-bloqueo .pw-error')?.textContent);
  ok(limpio(await page.textContent('#dlg-bloqueo .pw-error')) === 'PIN incorrecto.', 'Un PIN equivocado: «PIN incorrecto.»');
  await page.fill('#bq-pin', '2468');
  await page.click('#dlg-bloqueo [type=submit]');
  await page.waitForSelector('#dlg-bloqueo', { state: 'detached', timeout: 15000 });
  ok(!(await q(page, () => document.documentElement.classList.contains('bloqueada'))), 'Con el bueno, se abre');
  await abrirPrivacidad(page);
  await page.click('#aj-privacidad [data-pv-sin-pin]');
  await page.click('#dlg-confirmar [data-si]');
  await hasta(page, async () => !(await import('./js/core/store.js')).getMeta('pin'));
  ok(true, '«Quitar el PIN»: deja de pedirlo');
  await cerrarAjustes(page);

  // ── 10. El archivo de sincronización, cifrado, de un dispositivo a otro ───
  await q(page, async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'sync' }));
  await page.waitForSelector('#dlg-ajustes[open] [data-exportar]');
  await page.click('#dlg-ajustes [data-exportar]');
  await page.waitForSelector('#dlg-contrasena[open]');
  await page.fill('#pw-1', 'corta');
  await page.fill('#pw-2', 'corta');
  await page.click('#dlg-contrasena [data-si]');
  await page.waitForTimeout(150);
  ok(await page.isVisible('#dlg-contrasena .pw-error'), `La primera vez pide la contraseña; una corta no vale (${limpio(await page.textContent('#dlg-contrasena .pw-error'))})`);
  await page.fill('#pw-1', PW);
  await page.fill('#pw-2', 'otra distinta');
  await page.click('#dlg-contrasena [data-si]');
  await page.waitForTimeout(150);
  ok(limpio(await page.textContent('#dlg-contrasena .pw-error')).length > 0, 'Si no coinciden, lo dice');
  await page.fill('#pw-2', PW);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.click('#dlg-contrasena [data-si]')]);
  const archivo = path.join(TMP, dl.suggestedFilename());
  await dl.saveAs(archivo);
  const bytes = fs.readFileSync(archivo);
  ok(/\.bcnr$/.test(archivo) && bytes.subarray(0, 4).toString() === 'BCNR' && !bytes.includes('Marcos') && !bytes.includes('Hotel Alfa'), `Un .bcnr cifrado: sin la contraseña no se lee nada (${path.basename(archivo)})`);
  const llaves = await q(page, async () => JSON.stringify((await import('./js/core/store.js')).getMeta('llaves')));
  ok(!llaves.includes(PW), 'Del dispositivo se guarda la llave, nunca la contraseña');
  const json = JSON.parse(await leerArchivo(archivo));
  ok(json.app === 'bcn-radar' && json.records.some((x) => x.id === 'per_1'), 'Con la contraseña, dentro va la exportación de siempre');
  ok(!JSON.stringify(json).includes('1990-04-12') && !JSON.stringify(json).includes('Prefiere reuniones'), 'Y sin lo borrado ni el año del nacimiento');
  await cerrarAjustes(page);

  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx2.addInitScript(sinSelectores);
  const m = await ctx2.newPage();
  watchErrors(m, errores, 'Otro');
  await m.goto(BASE);
  await bienvenida(m, 'Otro');
  await q(m, async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'sync' }));
  await m.waitForSelector('#dlg-ajustes[open] [data-importar]');
  const [fc] = await Promise.all([m.waitForEvent('filechooser'), m.click('#dlg-ajustes [data-importar]')]);
  await fc.setFiles(archivo);
  await m.waitForSelector('#dlg-pw-archivo[open]');
  ok(true, 'En el otro dispositivo, al importarlo pide la contraseña');
  await m.fill('#pw-a', 'no es esta contraseña');
  await m.click('#dlg-pw-archivo [data-si]');
  await m.waitForFunction(() => document.querySelector('#dlg-pw-archivo .pw-error')?.textContent, null, { timeout: 30000 });
  ok(limpio(await m.textContent('#dlg-pw-archivo .pw-error')) === 'No es esa. Prueba otra vez.', 'Con otra: «No es esa. Prueba otra vez.»');
  await m.fill('#pw-a', PW);
  await m.click('#dlg-pw-archivo [data-si]');
  await m.waitForSelector('#dlg-importar[open]', { timeout: 30000 });
  await m.click('#dlg-importar [data-aplicar]');
  await m.waitForSelector('#dlg-importar', { state: 'detached' });
  ok((await dato(m, 'per_1'))?.nombre === 'Marcos Ficticio' && !(await q(m, async () => !!(await import('./js/core/store.js')).get('per_0'))), 'Con la buena, entra todo (y lo borrado, borrado)');
  ok(await q(m, async () => (await import('./js/core/cifrado.js')).hayContrasena()), 'Y ese dispositivo se queda con la llave: la próxima vez no la pide');
  // Un archivo de antes de la 1.5, sin cifrar y con un año en un nacimiento
  const viejo = path.join(TMP, 'bcn-radar_antiguo.json');
  const sinCifrar = JSON.parse(JSON.stringify(json));
  const marcos = sinCifrar.records.find((x) => x.id === 'per_1');
  marcos.rev += 1;
  marcos.data = { ...marcos.data, nacimiento: '1985-07-30' };
  marcos.updatedAt = new Date().toISOString();
  sinCifrar.checksum = await q(m, async (recs) => {
    const { hash, stableStringify } = await import('./js/core/ids.js');
    return hash(stableStringify(recs));
  }, sinCifrar.records);
  fs.writeFileSync(viejo, JSON.stringify(sinCifrar));
  const [fc2] = await Promise.all([m.waitForEvent('filechooser'), m.click('#dlg-ajustes [data-importar]')]);
  await fc2.setFiles(viejo);
  await m.waitForSelector('#dlg-importar[open], #dlg-aviso[open]');
  if (await m.locator('#dlg-importar[open]').count()) {
    ok(limpio(await m.textContent('#dlg-importar')).includes('Este archivo no va cifrado'), 'Un archivo sin cifrar (de antes de la 1.5): avisa de que lo borres de donde lo tengas');
    await m.click('#dlg-importar [data-aplicar]');
    await m.waitForSelector('#dlg-importar', { state: 'detached' });
    await hasta(m, async () => (await import('./js/core/store.js')).get('per_1')?.data.nacimiento === '--07-30');
    ok(true, 'Y si trae un nacimiento con año, se queda en día y mes');
  } else {
    ok(false, `El archivo sin cifrar no se ha podido importar (${limpio(await m.textContent('#dlg-aviso'))})`);
  }
  await ctx2.close();

  // ── 11. Excel «con tus datos», con contraseña ─────────────────────────────
  await q(page, async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'carga' }));
  await page.waitForSelector('#dlg-ajustes[open] #aj-carga');
  await page.click('#aj-carga [data-plantilla="personas"]');
  await page.waitForSelector('#dlg-pw-excel[open]');
  ok(true, 'Bajar el Excel «con tus datos» pide una contraseña para él');
  await page.fill('#pw-x1', PW);
  await page.fill('#pw-x2', PW);
  const [dx] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.click('#dlg-pw-excel [data-si]')]);
  const xls = path.join(TMP, dx.suggestedFilename());
  await dx.saveAs(xls);
  const xb = fs.readFileSync(xls);
  ok(xb.subarray(0, 4).toString('hex') === 'd0cf11e0' && !xb.includes('Marcos'), 'Va cifrado como los de Office (sin la contraseña no se abre)');
  const hoja = await q(page, async ([b64, pw]) => {
    const O = await import('./js/core/office-cifrado.js');
    const X = await import('./js/core/xlsx.js');
    const u8 = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const l = await X.leerLibro((await O.descifrarOffice(u8, pw)).buffer, 'personas.xlsx');
    const h = l.hojas.find((x) => x.nombre === 'Personas');
    const ins = l.hojas.find((x) => x.nombre === 'Instrucciones');
    return { filas: h.filas.length, cab: h.filas[0].map((c) => c?.v), pie: JSON.stringify(ins?.filas || []).includes('Confidencial · datos personales') || JSON.stringify(h.filas).includes('Confidencial · datos personales') };
  }, [xb.toString('base64'), PW]);
  ok(hoja.filas > 5 && hoja.cab.includes('Fecha de nacimiento'), 'Con la contraseña, Excel lo abre con tus datos');
  ok(hoja.pie, 'Y lleva «Confidencial · datos personales»');
  await page.setInputFiles('#aj-carga [data-carga-archivo]', xls);
  await page.waitForSelector('#dlg-pw-archivo[open]');
  ok(true, 'Subirlo cifrado: pide la contraseña');
  await page.fill('#pw-a', PW);
  await page.click('#dlg-pw-archivo [data-si]');
  await page.waitForSelector('#dlg-carga[open]', { timeout: 30000 });
  ok(true, 'Y con ella, la vista previa de siempre');
  await page.click('#dlg-carga [data-close]:not(.icon-btn)');

  // ── 12. Móvil ─────────────────────────────────────────────────────────────
  const mctx = await browser.newContext({ ...devices['Pixel 7'] });
  const mp = await mctx.newPage();
  watchErrors(mp, errores, 'Móvil');
  await mp.goto(BASE);
  await bienvenida(mp, 'Móvil');
  await sembrar(mp);
  await abrirPrivacidad(mp);
  await shot(mp, 'priv-movil');
  const l = await mp.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    min: Math.min(...[...document.querySelectorAll('#aj-privacidad *')].filter((x) => x.offsetParent && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((x) => parseFloat(getComputedStyle(x).fontSize))),
  }));
  ok(l.overflow <= 0 && l.min >= 13, `Móvil: Privacidad sin desbordar (${l.overflow}px), texto mínimo ${l.min}px`);
  await mctx.close();

  ok(errores.length === 0, `Sin errores en consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
