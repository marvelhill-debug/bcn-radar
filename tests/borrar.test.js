// Pruebas de borrar: papelera en la cabecera de cada ficha, qué arrastra cada borrado, «Deshacer»,
// que los borrados viajen al sincronizar y «Empezar de cero». Uso:
//   python3 -m http.server 8765 --bind 127.0.0.1   (desde la carpeta del proyecto)
//   node tests/borrar.test.js [carpeta-capturas]
// Todos los datos son ficticios.
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { descargar: descargarCon, trasAbrir, leerArchivo } = require('./cifrado-ayuda');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bcn-borrar-'));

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
const sinSelectores = () => {
  for (const k of ['showSaveFilePicker', 'showOpenFilePicker']) {
    try {
      delete window[k];
    } catch {}
    window[k] = undefined;
  }
  navigator.canShare = () => false;
};

/** Lo que hay vivo en el almacén (sin lo borrado). */
const estado = (page) =>
  page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const vivos = (t) => s.list(t).map((r) => r.id).sort().join(',');
    const t2 = s.get('tar_2')?.data;
    return {
      hoteles: vivos('hotel'),
      personas: vivos('persona'),
      asg: vivos('asignacion'),
      ints: vivos('interaccion'),
      notas: vivos('nota'),
      tareas: vivos('tarea'),
      inds: s.list('indicador').map((r) => r.data.hotelId).sort().join(','),
      int1: (s.get('int_1')?.data.personaIds || []).join(','),
      int2: (s.get('int_2')?.data.personaIds || []).join(','),
      tar2: t2 ? `${t2.responsable}|${t2.responsableId}` : '',
    };
  });
/** Espera a que el almacén cumpla una condición (las esperas de Playwright no esperan promesas). */
async function hasta(page, cond, ms = 8000) {
  const t = Date.now();
  let e;
  while (Date.now() - t < ms) {
    e = await estado(page);
    if (cond(e)) return e;
    await page.waitForTimeout(100);
  }
  return e;
}
const textoConfirmar = (page) => page.locator('#dlg-confirmar').innerText();
/** La papelera está en la cabecera, justo antes de la X de cerrar. */
const papeleraEnCabecera = (page, dlg) =>
  page.evaluate((dlg) => {
    const b = document.querySelector(`${dlg} .dlg-head [data-borrar]`);
    return !!b && b.classList.contains('papelera') && b.nextElementSibling?.matches('[data-close]');
  }, dlg);
async function deshacerConToast(page, texto) {
  const t = page.locator('.toast.con-accion', { hasText: texto });
  await t.waitFor();
  await t.locator('.toast-btn').click();
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(sinSelectores);
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);
  await bienvenida(page);
  await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const hoy = new Date().toLocaleDateString('sv-SE');
    await s.save('hotel', 'hot_11', { codigo: '11', nombre: 'Hotel Alfa', marca: '', foco: true, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_22', { codigo: '22', nombre: 'Hotel Beta', marca: '', foco: false, contexto: '', ubicacion: null });
    const per = async (id, nombre, hotelId, puesto) => {
      await s.save('persona', id, { nombre, contacto: '', contexto: '' });
      await s.save('asignacion', `asg_${id}`, { personaId: id, hotelId, puesto, departamento: '', desde: '2024-01-01', hasta: '' });
    };
    await per('per_1', 'Marta Soler', 'hot_11', 'Directora General');
    await per('per_2', 'Jordi Puig', 'hot_11', 'Jefe de recepción');
    await per('per_3', 'Rosa Vila', 'hot_22', 'Jefa de sala');
    await per('per_4', 'Pau Vidal', 'hot_11', 'Jefe de cocina');
    await s.save('asignacion', 'asg_antes', { personaId: 'per_4', hotelId: 'hot_22', puesto: 'Cocinero', departamento: '', desde: '2020-01-01', hasta: '2023-12-31' });
    const int = (id, hotelId, personaIds, titulo, hora) => s.save('interaccion', id, { fecha: hoy, hora, hotelId, personaIds, tipo: 'Reunión', titulo, registradoPor: 'Ana' });
    const nota = (id, interaccionId, texto) => s.save('nota', id, { interaccionId, texto, registradoPor: 'Ana' });
    const tarea = (id, interaccionId, descripcion, responsable, responsableId) =>
      s.save('tarea', id, { interaccionId, descripcion, registradoPor: 'Ana', responsable, responsableId, fechaPrevista: '', estado: 'pendiente', fechaFin: '' });
    await int('int_1', 'hot_11', ['per_1', 'per_2'], 'Reunión en Alfa', '09:00');
    await nota('not_1', 'int_1', 'Nota de Alfa');
    await tarea('tar_1', 'int_1', 'Tarea de Alfa', 'Rosa Vila', 'per_3');
    await int('int_2', 'hot_22', ['per_2', 'per_3', 'per_4'], 'Reunión en Beta', '10:00');
    await nota('not_2', 'int_2', 'Nota de Beta');
    await tarea('tar_2', 'int_2', 'Revisar turnos', 'Jordi Puig', 'per_2');
    await int('int_3', 'hot_22', ['per_3'], 'Briefing en Beta', '11:00');
    await nota('not_3', 'int_3', 'Nota del briefing');
    await tarea('tar_3', 'int_3', 'Tarea del briefing', '', null);
    for (const [hotelId, periodo] of [['hot_11', '2026-10'], ['hot_11', '2026-11'], ['bcn', '2026-11'], ['hot_22', '2026-11']]) {
      await s.save('indicador', null, { hotelId, indicador: 'rot_voluntaria', periodo, valor: 2, cierre: true, fechaCorte: '' });
    }
  });
  const inicial = await estado(page);

  // Otro dispositivo con lo mismo, para ver después que los borrados viajan
  const archivo0 = await exportar(page);
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  await ctxB.addInitScript(sinSelectores);
  const pb = await ctxB.newPage();
  watchErrors(pb, errors);
  await pb.goto(BASE);
  await bienvenida(pb, 'Ana', 'Portátil');
  await importar(pb, archivo0);
  await pb.click('#dlg-importar [data-aplicar]');
  await pb.waitForSelector('#dlg-importar', { state: 'detached' });
  if (await pb.locator('#dlg-ajustes[open]').count()) await cerrarAjustes(pb);
  ok((await estado(pb)).ints === inicial.ints, 'El otro dispositivo tiene lo mismo');

  // ── Nota ────────────────────────────────────────────────────────────────
  await page.click('.tabs a[data-tab=interacciones]');
  await page.click('.int-item[data-int="int_1"]');
  await page.waitForSelector('#int-det [data-nota="not_1"]');
  await page.click('#int-det [data-nota="not_1"]');
  await page.waitForSelector('#dlg-nota[open]');
  ok(await papeleraEnCabecera(page, '#dlg-nota'), 'Nota: papelera en la cabecera, junto a la X');
  ok((await page.locator('#dlg-nota .dlg-body [data-borrar], #dlg-nota .dlg-foot [data-borrar]').count()) === 0, 'Nota: sin botón de borrar abajo');
  await page.click('#dlg-nota [data-borrar]');
  await page.waitForSelector('#dlg-confirmar[open]');
  await page.click('#dlg-confirmar [data-si]');
  await page.waitForSelector('#dlg-nota', { state: 'detached' });
  let e = await hasta(page, (x) => !x.notas.includes('not_1'));
  ok(!e.notas.includes('not_1'), 'Nota borrada');
  ok((await page.locator('#int-det [data-nota="not_1"]').count()) === 0, 'Y ya no sale en la interacción');
  await shot(page, 'borrar-toast');
  await deshacerConToast(page, 'Nota borrada');
  e = await hasta(page, (x) => x.notas.includes('not_1'));
  ok(e.notas.includes('not_1'), '«Deshacer» la devuelve');
  await page.waitForSelector('#int-det [data-nota="not_1"]');
  ok(await page.locator('.toast', { hasText: 'Deshecho' }).isVisible(), 'Aviso: «Deshecho»');

  // ── Tarea: cancelar no borra nada ────────────────────────────────────────
  await page.click('#int-det [data-tarea="tar_1"]');
  await page.waitForSelector('#dlg-tarea[open]');
  ok(await papeleraEnCabecera(page, '#dlg-tarea'), 'Tarea: papelera en la cabecera, junto a la X');
  await page.click('#dlg-tarea [data-borrar]');
  await page.waitForSelector('#dlg-confirmar[open]');
  ok((await textoConfirmar(page)).includes('Tarea de Alfa'), 'La confirmación dice qué tarea es');
  await page.click('#dlg-confirmar [data-close]');
  await page.waitForSelector('#dlg-confirmar', { state: 'detached' });
  ok((await page.locator('#dlg-tarea[open]').count()) === 1 && (await estado(page)).tareas === inicial.tareas, 'Cancelar: no se borra y la ficha sigue abierta');
  await page.click('#dlg-tarea [data-borrar]');
  await page.click('#dlg-confirmar [data-si]');
  await page.waitForSelector('#dlg-tarea', { state: 'detached' });
  e = await hasta(page, (x) => !x.tareas.includes('tar_1'));
  ok(!e.tareas.includes('tar_1'), 'Tarea borrada');
  await deshacerConToast(page, 'Tarea borrada');
  ok((await hasta(page, (x) => x.tareas.includes('tar_1'))).tareas.includes('tar_1'), '«Deshacer» la devuelve');

  // ── Interacción: con sus notas y tareas ─────────────────────────────────
  await page.click('.int-item[data-int="int_3"]');
  await page.waitForSelector('#int-det[data-det="int_3"]');
  ok(await page.evaluate(() => !!document.querySelector('#int-det .det-title [data-int-borrar].papelera')), 'Interacción: papelera en su cabecera');
  await page.click('#int-det [data-int-borrar]');
  await page.waitForSelector('#dlg-confirmar[open]');
  ok((await textoConfirmar(page)).includes('También se borran 1 nota y 1 tarea.'), 'Avisa: «También se borran 1 nota y 1 tarea.»');
  await page.click('#dlg-confirmar [data-si]');
  e = await hasta(page, (x) => !x.ints.includes('int_3'));
  ok(!e.ints.includes('int_3') && !e.notas.includes('not_3') && !e.tareas.includes('tar_3'), 'Se va la interacción con su nota y su tarea');
  ok(e.ints.includes('int_2') && e.notas.includes('not_2'), 'Lo demás se queda');
  await deshacerConToast(page, 'Interacción borrada');
  e = await hasta(page, (x) => x.ints.includes('int_3'));
  ok(e.ints === inicial.ints && e.notas === inicial.notas && e.tareas === inicial.tareas, '«Deshacer» la devuelve entera');

  // ── Persona: sale de las interacciones; su nombre se queda en sus tareas ──
  await page.click('.tabs a[data-tab=personas]');
  await page.click('.per-list [data-per="per_2"]');
  await page.waitForSelector('#dlg-per[open]');
  ok(await papeleraEnCabecera(page, '#dlg-per'), 'Persona: papelera en la cabecera, junto a la X');
  await page.click('#dlg-per [data-borrar]');
  await page.waitForSelector('#dlg-confirmar[open]');
  ok((await textoConfirmar(page)).includes('Sale de las 2 interacciones con más gente en las que estaba, que se quedan.'), 'Avisa de las interacciones con más gente en las que estaba');
  const casillas = await page.$$eval('#dlg-confirmar input[type=checkbox]', (xs) => xs.map((x) => `${x.checked}|${x.closest('label').textContent.trim()}`));
  ok(casillas.length === 1 && casillas[0] === 'true|Quitarla también de las copias de seguridad de este dispositivo', `Sin interacciones a solas, solo la casilla de las copias, marcada (${casillas.join(' / ')})`);
  await page.click('#dlg-confirmar [data-si]');
  await page.waitForSelector('#dlg-per', { state: 'detached' });
  e = await hasta(page, (x) => !x.personas.includes('per_2'));
  ok(!e.personas.includes('per_2') && !e.asg.includes('asg_per_2'), 'Persona borrada con su histórico de puestos');
  ok(e.ints === inicial.ints, 'Las interacciones se quedan');
  ok(e.int1 === 'per_1' && e.int2 === 'per_3,per_4', `Y ella sale de ellas (${e.int1} / ${e.int2})`);
  ok(e.tar2 === 'Jordi Puig|null', 'Su tarea se queda con su nombre escrito');
  await deshacerConToast(page, 'Persona borrada');
  e = await hasta(page, (x) => x.personas.includes('per_2'));
  ok(e.personas === inicial.personas && e.asg === inicial.asg && e.int1 === 'per_1,per_2' && e.int2 === 'per_2,per_3,per_4' && e.tar2 === 'Jordi Puig|per_2', '«Deshacer» lo deja todo como estaba');

  // ── Hotel: sus interacciones, sus datos y los puestos; la gente se queda ──
  await page.click('#zona .sel-btn');
  await page.click('#dlg-elegir [data-ctx="hot_11"]');
  await page.waitForFunction(() => document.querySelector('#zona .sel-nm')?.textContent.trim() === 'Hotel Alfa');
  await page.click('#zona .sel-btn');
  await page.click('#dlg-elegir [data-ficha="hot_11"]');
  await page.waitForSelector('#dlg-hotel[open]');
  ok(await papeleraEnCabecera(page, '#dlg-hotel'), 'Hotel: papelera en la cabecera de su ficha (desde el lápiz de la lista)');
  await page.click('#dlg-hotel [data-borrar]');
  await page.waitForSelector('#dlg-confirmar[open]');
  const conf = await textoConfirmar(page);
  ok(conf.includes('¿Borrar Hotel Alfa?'), 'Pregunta con el nombre del hotel');
  ok(conf.includes('También se borran 1 interacción (con 1 nota y 1 tarea) y 2 datos de indicadores.'), `Dice qué arrastra «${conf.split('\n').find((l) => l.startsWith('También')) || ''}»`);
  ok(conf.includes('Las 3 personas que están en él se quedan, sin hotel.'), 'Y que la gente se queda');
  ok(!(await page.isChecked('#dlg-confirmar [data-casilla]')) && (await page.textContent('#dlg-confirmar label.check')).includes('Borrar también a esas 3 personas'), 'Casilla «Borrar también a esas 3 personas», sin marcar');
  await shot(page, 'borrar-hotel-confirmar');
  await page.click('#dlg-confirmar [data-si]');
  await page.waitForSelector('#dlg-hotel', { state: 'detached' });
  e = await hasta(page, (x) => !x.hoteles.includes('hot_11'));
  ok(e.hoteles === 'hot_22', 'Hotel borrado');
  ok(e.ints === 'int_2,int_3' && !e.notas.includes('not_1') && !e.tareas.includes('tar_1'), 'Con su interacción, su nota y su tarea');
  ok(e.inds === 'bcn,hot_22', 'Con sus datos de indicadores (el total BCN y los demás hoteles se quedan)');
  ok(e.personas === inicial.personas, 'Las personas se quedan');
  ok(e.asg === 'asg_antes,asg_per_3', 'Sin sus puestos en ese hotel (el histórico en otros se queda)');
  await page.waitForSelector('#zona[data-modo="todos"]');
  await page.click('#zona .sel-btn');
  await page.waitForSelector('#dlg-elegir[open]');
  ok((await page.locator('#dlg-elegir .eh-row:not(.todos)').count()) === 1, 'El selector vuelve a «Todos» y la lista ya no tiene el hotel borrado');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });
  ok((await page.textContent('.toast.con-accion')).includes('Hotel Alfa borrado'), 'Aviso: «Hotel Alfa borrado» con «Deshacer»');
  await deshacerConToast(page, 'Hotel Alfa borrado');
  e = await hasta(page, (x) => x.hoteles.includes('hot_11'));
  ok(JSON.stringify(e) === JSON.stringify(inicial), '«Deshacer» lo devuelve todo');
  await page.waitForFunction(() => document.querySelector('#zona .sel-nm')?.textContent.trim() === 'Hotel Alfa');
  ok(true, 'Y el hotel vuelve a estar elegido');

  // Ahora con la casilla: también la gente que está en él
  await page.click('#zona .sel-btn');
  await page.click('#dlg-elegir [data-ficha="hot_11"]');
  await page.waitForSelector('#dlg-hotel[open]');
  await page.click('#dlg-hotel [data-borrar]');
  await page.waitForSelector('#dlg-confirmar[open]');
  await page.check('#dlg-confirmar [data-casilla]');
  await page.click('#dlg-confirmar [data-si]');
  e = await hasta(page, (x) => !x.hoteles.includes('hot_11'));
  ok(e.personas === 'per_3', 'Con la casilla: se van las 3 personas que estaban en él (Rosa, en Beta, se queda)');
  ok(e.asg === 'asg_per_3', 'Con todo su histórico de puestos');
  ok(e.int2 === 'per_3', `Dos de ellas compartían una interacción en Beta: salen las dos (${e.int2})`);
  ok(e.tar2 === 'Jordi Puig|null' && e.ints === 'int_2,int_3', 'La interacción de Beta y su tarea se quedan, con el nombre escrito');
  await page.waitForSelector('#zona[data-modo="todos"]');
  ok((await page.locator('.per-list .per-row').count()) === 1, 'Personas: solo queda Rosa');

  // ── Los borrados viajan; si el otro lo cambió, pregunta ───────────────────
  await pb.evaluate(async () => {
    const s = await import('./js/core/store.js');
    await s.save('persona', 'per_1', { ...s.get('per_1').data, contexto: 'Cambiado en el portátil' });
  });
  const archivoA = await exportar(page);
  await importar(pb, archivoA);
  const imp = await pb.locator('#dlg-importar').innerText();
  ok(/\d+\s+borrados?\s+se borraron en «Ordenador»/.test(imp), 'Al importar: dice cuántos se borraron en el otro');
  ok((await pb.locator('#dlg-importar .conf').count()) === 1 && imp.includes('Marta Soler'), 'Marta, cambiada aquí y borrada allí: pregunta qué hacer');
  await shot(pb, 'borrar-sincronizar');
  await pb.check('#dlg-importar .conf input[value="remote"]');
  await pb.click('#dlg-importar [data-aplicar]');
  await pb.waitForSelector('#dlg-importar', { state: 'detached' });
  const eb = await estado(pb);
  ok(eb.hoteles === 'hot_22' && eb.personas === 'per_3' && eb.int2 === 'per_3' && eb.inds === 'bcn,hot_22', 'El otro dispositivo queda igual que este');

  // ── Empezar de cero (en «Datos») ───────────────────────────────────────
  await abrirAjustes(page, 'info');
  await page.click('#dlg-ajustes [data-cero]');
  await page.waitForSelector('#dlg-cero[open]');
  ok(await page.isDisabled('#dlg-cero [data-si]'), '«Borrar todo» desactivado hasta escribir BORRAR');
  await page.fill('#cero-txt', 'borra');
  ok(await page.isDisabled('#dlg-cero [data-si]'), 'Con otra palabra, sigue desactivado');
  await page.fill('#cero-txt', 'borrar');
  ok(await page.isEnabled('#dlg-cero [data-si]'), 'Con «borrar» (da igual mayúsculas) se activa');
  await shot(page, 'borrar-cero');
  await page.click('#dlg-cero [data-si]');
  await page.waitForSelector('#dlg-cero', { state: 'detached' });
  const cero = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const y = await import('./js/core/sync.js');
    const copias = await y.listarCopias();
    return { registros: s.allRecords().length, autor: s.getMeta('author'), copia: copias.some((c) => c.motivo === 'Antes de empezar de cero' && c.records.length > 5), estado: s.syncStatus() };
  });
  ok(cero.registros === 0, 'Sin ningún registro');
  ok(cero.copia, 'Con una copia de seguridad de antes');
  ok(cero.autor === 'Ana', 'Se queda quién eres en este dispositivo');
  ok(await page.locator('#dlg-ajustes #aj-copias').innerText().then((t) => t.includes('Antes de empezar de cero')), 'La copia sale en «Copias de seguridad»');
  await cerrarAjustes(page);
  await page.waitForSelector('#zona[data-modo="vacia"]');
  await page.waitForSelector('#vacia .zona-vacia');
  ok(true, 'El selector vuelve a invitar a añadir el primer hotel, con la bienvenida');
  await page.reload();
  await page.waitForSelector('#vacia .zona-vacia');
  ok((await page.locator('#dlg-bienvenida').count()) === 0, 'Al recargar no vuelve a pedir quién eres');
  ok((await estado(pb)).hoteles === 'hot_22', 'El otro dispositivo no se toca');

  await ctx.close();
  await ctxB.close();
  await browser.close();
  fs.rmSync(DIR, { recursive: true, force: true });
  ok(errors.length === 0, `Sin errores en consola ${errors.length ? JSON.stringify(errors) : ''}`);
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
