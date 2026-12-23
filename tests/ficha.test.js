// Ficha de persona, tareas al crear la interacción y deslizar entre pestañas (v0.10.0).
// Ficha: cabecera con avatar, puesto, hotel y estado del contacto frente a su umbral; Interacción, Correo y
// Llamar; «Para recordar»; lo pendiente de sus interacciones; línea de tiempo con la primera nota; hotel y
// puesto plegados al final; el lápiz para editar. Tareas: «+ Añadir tarea» en la pantalla nueva (qué y para
// cuándo, sin responsable), varias, plegadas en una línea, con ✕. Móvil: deslizar el dedo cambia de pestaña.
// Uso: node tests/ficha.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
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
const iso = (off) => {
  const d = new Date();
  d.setDate(d.getDate() + off);
  return d.toLocaleDateString('sv-SE');
};
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();

/**
 * Alfa y Beta. Lola (cocina, contacto con correo y teléfono, algo para recordar, 10 interacciones con notas),
 * Marta (dirección: umbral de 30 días, la última hace 40), Nil (sin ninguna) y Pau (ya en ningún hotel).
 */
const sembrar = (page) =>
  page.evaluate(
    async ({ dias }) => {
      const s = await import('./js/core/store.js');
      await s.save('hotel', 'hot_101', { codigo: '101', nombre: 'Hotel Alfa', marca: '', foco: false, contexto: '', ubicacion: null });
      await s.save('hotel', 'hot_202', { codigo: '202', nombre: 'Hotel Beta', marca: '', foco: false, contexto: '', ubicacion: null });
      const per = async (id, nombre, hotelId, puesto, departamento, extra = {}) => {
        await s.save('persona', id, { nombre, contacto: '', contexto: '', ...extra });
        if (hotelId) await s.save('asignacion', null, { personaId: id, hotelId, puesto, departamento, desde: '2025-03-01', hasta: '' });
      };
      await per('per_lola', 'Lola Gil', 'hot_101', 'Jefa de cocina', 'Cocina', {
        contacto: 'lola.gil@ejemplo.com · 600 123 456',
        contexto: 'Lleva 12 años en la casa; quiere crecer hacia F&B.',
      });
      await per('per_marta', 'Marta Soler', 'hot_101', 'Directora de hotel', 'Dirección');
      await per('per_nil', 'Nil Soto', 'hot_202', 'F&B manager', 'F&B');
      await per('per_pau', 'Pau Rius', null);
      await s.save('asignacion', null, { personaId: 'per_pau', hotelId: 'hot_202', puesto: 'Jefe de recepción', departamento: 'Recepción', desde: '2023-01-01', hasta: '2025-06-30' });
      const tipos = ['Individual', 'Briefing', 'Otro', 'Individual', 'Individual'];
      for (let i = 0; i < 10; i++) {
        await s.save('interaccion', `int_l${i}`, { fecha: dias[i], hora: '10:00', hotelId: 'hot_101', personaIds: ['per_lola'], tipo: tipos[i % 5], titulo: '', registradoPor: 'Ana' });
      }
      await s.save('nota', null, { interaccionId: 'int_l0', texto: 'Quiere el curso de pastelería en enero.', registradoPor: 'Ana' });
      await s.save('tarea', 'tar_lola', { interaccionId: 'int_l0', descripcion: 'Buscar el curso de pastelería', fechaPrevista: '', estado: 'pendiente', fechaFin: '', registradoPor: 'Ana' });
      await s.save('interaccion', 'int_m', { fecha: dias[10], hora: '09:00', hotelId: 'hot_101', personaIds: ['per_marta'], tipo: 'Individual', titulo: '', registradoPor: 'Ana' });
      await s.save('tarea', 'tar_marta', { interaccionId: 'int_m', descripcion: 'Mandar el presupuesto', fechaPrevista: '', estado: 'pendiente', fechaFin: '', registradoPor: 'Ana' });
    },
    { dias: [iso(-2), iso(-9), iso(-16), iso(-23), iso(-30), iso(-37), iso(-44), iso(-51), iso(-58), iso(-65), iso(-40)] },
  );

async function ficha(page, nombre) {
  await page.click(`.per-row:has(.nm:text-is("${nombre}"))`);
  await page.waitForSelector('#dlg-per[open] .per-hero');
}
async function cerrarFicha(page) {
  await page.click('#dlg-per .dlg-head [data-close]');
  await page.waitForSelector('#dlg-per', { state: 'detached' });
}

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

  // Ficha de Lola: cabecera
  await ficha(page, 'Lola Gil');
  ok(limpio(await page.textContent('#dlg-per #per-titulo')) === 'Lola Gil' && (await page.getAttribute('#dlg-per', 'aria-labelledby')) === 'per-titulo', 'Cabecera: su nombre, que da nombre a la ficha');
  ok(limpio(await page.textContent('#dlg-per .per-pu')) === 'Jefa de cocina · Cocina', 'Cabecera: puesto y departamento');
  ok(limpio(await page.textContent('#dlg-per .per-id-tx .m')) === 'Hotel Alfa · desde mar 2025', 'Cabecera: hotel y desde cuándo');
  ok((await page.locator('#dlg-per .per-hero .av.xl').count()) === 1, 'Cabecera: avatar grande');
  const est = limpio(await page.textContent('#dlg-per .per-estado'));
  ok((await page.locator('#dlg-per .estado.ok').count()) === 1 && est.includes('Último contacto hace 2 días') && est.includes('umbral 90'), `Estado: dentro de su umbral, en verde (${est})`);
  ok((await page.getAttribute('#dlg-per .per-acc a[href^="mailto:"]', 'href')) === 'mailto:lola.gil@ejemplo.com', '«Correo» abre el correo con su dirección');
  ok((await page.getAttribute('#dlg-per .per-acc a[href^="tel:"]', 'href')) === 'tel:600123456', '«Llamar» marca su teléfono, sin espacios');
  ok(limpio(await page.textContent('#dlg-per .per-acc [data-nueva-int]')) === 'Interacción', 'Botón principal: «Interacción»');
  ok(limpio(await page.textContent('#dlg-per .per-recordar p')) === 'Lleva 12 años en la casa; quiere crecer hacia F&B.', '«Para recordar», a la vista');
  ok(!(await page.isVisible('#pf-contexto')), 'Se abre para leer: sin campos de edición');

  // Pendiente: lo de sus interacciones
  ok(limpio(await page.textContent('#dlg-per .per-pend h3')) === 'Pendiente · 1' && (await page.textContent('#dlg-per .per-pend')).includes('Buscar el curso de pastelería'), 'Pendiente: las tareas abiertas de sus interacciones');
  ok(!(await page.textContent('#dlg-per .per-pend')).includes('Mandar el presupuesto') && !(await page.textContent('#dlg-per .per-pend')).includes('Resp.'), 'Ni las de otras personas ni «Resp.»');

  // Línea de tiempo
  ok(limpio(await page.textContent('#dlg-per .per-ints h3')) === 'Interacciones · 10', 'Interacciones · 10');
  ok((await page.locator('#dlg-per .per-tl .tl-it').count()) === 8 && limpio(await page.textContent('#dlg-per [data-per-todas]')) === 'Ver las 10', 'Línea de tiempo: 8 y «Ver las 10»');
  const primera = page.locator('#dlg-per .per-tl .tl-it').first();
  ok(limpio(await primera.locator('.tl-nota').textContent()) === 'Quiere el curso de pastelería en enero.' && (await primera.getAttribute('class')).includes('ind'), 'La más reciente arriba, con su primera nota y el color de su tipo');
  ok((await page.locator('#dlg-per .per-tl .tl-it.brief').count()) >= 1 && (await page.locator('#dlg-per .per-tl .tl-it.otro').count()) >= 1, 'Cada tipo con su color (Briefing, Grupal; también lo grabado como «Otro»)');
  await page.click('#dlg-per [data-per-todas]');
  await page.waitForFunction(() => document.querySelectorAll('#dlg-per .per-tl .tl-it').length === 10);
  ok((await page.locator('#dlg-per [data-per-todas]').count()) === 0, '«Ver las 10» las despliega todas');

  // Hotel y puesto, plegado y estable al repintar
  ok(limpio(await page.textContent('#dlg-per .per-puesto-t')) === 'Hotel y puesto' && !(await page.isVisible('#dlg-per [data-cambiar]')), 'Hotel y puesto, plegado al final');
  await page.click('#dlg-per .per-puesto > summary');
  ok(await page.isVisible('#dlg-per [data-cambiar]'), 'Al desplegarlo: «Cambiar» y «Ya no está»');
  await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    await s.save('nota', null, { interaccionId: 'int_l3', texto: 'Otra cosa', registradoPor: 'Ana' });
  });
  await page.waitForTimeout(300);
  ok(await page.isVisible('#dlg-per [data-cambiar]'), 'Un cambio de datos no lo vuelve a plegar');
  ok((await page.locator('#dlg-per .per-tl .tl-it').count()) === 10, 'Ni vuelve a recortar la línea de tiempo');
  await shot(page, 'ficha-escritorio');

  // Lápiz: editar
  await page.click('#dlg-per [data-per-editar]');
  ok((await page.isVisible('#pf-nombre')) && (await page.isVisible('#pf-contacto')) && (await page.isVisible('#pf-contexto')), 'El lápiz abre nombre, contacto y «Para recordar»');
  ok((await page.getAttribute('#dlg-per [data-per-editar]', 'aria-pressed')) === 'true' && !(await page.isVisible('#dlg-per .per-hero')), 'Mientras editas, la cabecera se aparta');
  await page.fill('#pf-contacto', 'lola@ejemplo.org');
  await page.waitForFunction(() => document.querySelector('#pf-contacto-st')?.textContent === 'Guardado');
  ok(true, 'Guardado automático al escribir');
  const gens = await page.$$eval('#pf-genero option', (xs) => xs.map((x) => x.textContent).join('|'));
  ok(gens === 'Sin indicar|Mujer|Hombre|Otro' && (await page.inputValue('#pf-genero')) === '', `Género: Sin indicar de serie, nunca se adivina por el nombre (${gens})`);
  await page.selectOption('#pf-genero', 'mujer');
  await page.waitForFunction(() => document.querySelector('#pf-genero-st')?.textContent === 'Guardado');
  ok((await page.evaluate(async () => (await import('./js/core/store.js')).list('persona').find((p) => p.data.nombre.startsWith('Lola'))?.data.genero)) === 'mujer', 'Y se guarda al elegirlo');
  await page.click('#dlg-per [data-per-hecho]');
  ok((await page.isVisible('#dlg-per .per-hero')) && !(await page.isVisible('#pf-contacto')), '«Hecho» vuelve a la ficha');
  const accs = await page.$$eval('#dlg-per .per-acc a', (xs) => xs.map((x) => x.getAttribute('href')));
  ok(accs.join() === 'mailto:lola@ejemplo.org', `Correo nuevo; sin teléfono, sin «Llamar» (${accs.join(', ')})`);

  // Abrir una interacción desde la línea de tiempo
  await page.locator('#dlg-per .per-tl .tl-it').first().click();
  await page.waitForSelector('.int-det h2');
  ok(limpio(await page.textContent('.int-det h2')) === 'Individual con Lola Gil', 'Tocar una de la línea de tiempo la abre');
  await page.click('.tabs a[data-tab=personas]');
  await page.waitForSelector('.per-row');

  // Marta: dirección, fuera de su umbral
  await ficha(page, 'Marta Soler');
  const estM = limpio(await page.textContent('#dlg-per .per-estado'));
  ok((await page.locator('#dlg-per .estado.tarde').count()) === 1 && estM.includes('Último contacto hace 40 días') && estM.includes('umbral 30'), `Dirección: umbral de 30 días; pasada, en aviso (${estM})`);
  ok((await page.locator('#dlg-per .per-acc a').count()) === 0 && (await page.locator('#dlg-per .per-contacto').count()) === 0, 'Sin contacto: solo «Interacción»');
  await cerrarFicha(page);

  // Nil: nunca vista, sin nada que recordar
  await ficha(page, 'Nil Soto');
  const estN = limpio(await page.textContent('#dlg-per .per-estado'));
  ok((await page.locator('#dlg-per .estado.tarde').count()) === 1 && estN.includes('Todavía sin ninguna interacción'), `Sin interacciones: «Todavía sin ninguna interacción», en aviso (${estN})`);
  ok(limpio(await page.textContent('#dlg-per [data-per-recordar]')) === 'Añade lo que conviene recordar' && (await page.locator('#dlg-per .per-pend').count()) === 0, 'Sin «Para recordar»: la invitación a añadirlo; sin pendientes, sin bloque');
  await page.click('#dlg-per [data-per-recordar]');
  await page.waitForFunction(() => document.activeElement?.id === 'pf-contexto');
  ok(true, '«Añade lo que conviene recordar» abre la edición con el cursor ahí');
  await page.fill('#pf-contexto', 'Viene de otra cadena');
  await page.click('#dlg-per [data-per-hecho]');
  ok(limpio(await page.textContent('#dlg-per .per-recordar p')) === 'Viene de otra cadena', 'Y queda como «Para recordar»');
  await cerrarFicha(page);

  // Pau: en ningún hotel
  await page.fill('.buscador input', 'Pau');
  await ficha(page, 'Pau Rius');
  ok(limpio(await page.textContent('#dlg-per .per-pu')) === 'Ahora no está en ningún hotel', 'Sin hotel: lo dice en la cabecera');
  ok(!limpio(await page.textContent('#dlg-per .per-estado')).includes('umbral'), 'Sin hotel, sin umbral');
  ok((await page.getAttribute('#dlg-per .per-puesto', 'open')) !== null && (await page.textContent('#dlg-per .per-puesto')).includes('Hotel Beta · Jefe de recepción'), 'Sin hotel: «Hotel y puesto» abierto, con lo que tuvo');
  await cerrarFicha(page);
  await page.fill('.buscador input', '');

  // ── Tareas al crear la interacción ─────────────────────────────────────────
  await ficha(page, 'Lola Gil');
  await page.click('#dlg-per [data-nueva-int]');
  await page.waitForSelector('#dlg-nueva-int[open]');
  ok(limpio(await page.textContent('#ni-tareas [data-ni-tarea-nueva]')) === 'Añadir tarea' && (await page.locator('#ni-tareas .ni-tarea').count()) === 0, '«+ Añadir tarea», plegado');
  await page.click('#ni-tareas [data-ni-tarea-nueva]');
  await page.waitForFunction(() => document.activeElement?.matches('#ni-tareas [data-ni-t="desc"]'));
  ok(true, 'Al tocarlo, el cursor en «Qué hay que hacer»');
  ok(!(await page.textContent('#ni-tareas')).includes('Responsable'), 'Sin responsable');
  ok(limpio(await page.textContent('#ni-tareas .ni-op:has(input:checked)')) === 'Sin fecha', 'Para: «Sin fecha» de serie');
  const atajos = await page.$$eval('#ni-tareas .ni-op', (xs) => xs.map((x) => x.textContent.trim()).join('|'));
  ok(atajos === 'Sin fecha|Mañana|1 semana|1 mes|Otra', `Atajos: Mañana, 1 semana, 1 mes y Otra (${atajos})`);
  await page.keyboard.type('Llamar a mantenimiento');
  await page.keyboard.press('Enter');
  ok((await page.locator('#dlg-nueva-int[open]').count()) === 1 && !(await page.evaluate(() => document.activeElement?.matches('[data-ni-t="desc"]'))), 'Intro en la tarea no guarda la interacción: solo deja de escribir');
  await page.click('#ni-tareas .ni-op:has-text("1 semana")');
  await page.click('#ni-tareas [data-ni-tarea-nueva]');
  ok(limpio(await page.textContent('#ni-tareas [data-ni-tarea-nueva]')) === 'Otra tarea', 'Con una ya, «+ Otra tarea»');
  const l1 = limpio(await page.textContent('#ni-tareas .ni-tarea-linea'));
  ok(l1.startsWith('Llamar a mantenimiento') && l1.includes('Para el'), `La anterior se queda en una línea (${l1})`);
  await page.keyboard.type('Pedir presupuesto');
  await page.click('#ni-tareas .ni-tarea .ni-op:has-text("Otra")');
  await page.waitForFunction(() => document.activeElement?.matches('[data-ni-t="fechaOtra"]'));
  ok(true, '«Otra» fecha: aparece el calendario, con el cursor');
  await page.fill('[data-ni-t="fechaOtra"]', iso(10));
  await page.click('#ni-tareas [data-ni-tarea-nueva]');
  await page.keyboard.type('Esta sobra');
  await page.click('#ni-tareas .ni-tarea [data-ni-tar-quitar]');
  ok((await page.locator('#ni-tareas .ni-tarea').count()) === 0 && (await page.locator('#ni-tareas .ni-tarea-linea').count()) === 2, 'La ✕ la quita');
  await page.click('#ni-tareas [data-ni-tar-abrir]');
  ok((await page.inputValue('#ni-tareas .ni-tarea [data-ni-t="desc"]')) === 'Llamar a mantenimiento' && (await page.locator('#ni-tareas .ni-tarea-linea').count()) === 1, 'Tocar una línea la vuelve a abrir (y pliega las otras)');
  await page.click('#ni-tareas [data-ni-tarea-nueva]');
  ok((await page.locator('#ni-tareas .ni-tarea').count()) === 1, 'Una tarea nueva, en blanco');
  await shot(page, 'tareas-escritorio');
  await page.click('#dlg-nueva-int button[type=submit]');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });
  const toast = page.locator('.toast.con-accion:has-text("Interacción guardada")');
  const txToast = await toast.evaluate((el) => el.firstChild.textContent);
  ok(txToast === 'Interacción guardada · 2 tareas' && limpio(await toast.locator('.toast-btn').textContent()) === 'Ver', `Aviso: «Interacción guardada · 2 tareas» y «Ver» (${txToast})`);
  const guardadas = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const i = s.list('interaccion').find((x) => x.createdAt && !x.id.startsWith('int_l') && x.id !== 'int_m');
    return { int: i?.id, tareas: s.list('tarea').filter((t) => t.data.interaccionId === i?.id).map((t) => t.data) };
  });
  const t = Object.fromEntries(guardadas.tareas.map((x) => [x.descripcion, x]));
  ok(guardadas.tareas.length === 2, `Se guardan las dos con texto; la vacía no (${guardadas.tareas.map((x) => x.descripcion).join(', ')})`);
  ok(t['Llamar a mantenimiento']?.fechaPrevista === iso(7) && t['Pedir presupuesto']?.fechaPrevista === iso(10), '«1 semana» = dentro de 7 días; «Otra», la fecha elegida');
  ok(guardadas.tareas.every((x) => x.estado === 'pendiente' && x.registradoPor === 'Ana' && !('responsable' in x) && !('responsableId' in x)), 'Pendientes, con quién las registró y sin responsable');
  await toast.locator('.toast-btn').click();
  await page.waitForFunction(() => document.querySelectorAll('.int-det .tarea').length === 2);
  ok(true, '«Ver» abre la interacción con sus dos tareas');

  // Lo pendiente y la edición de una tarea, sin responsable
  await page.click('.int-det .tarea:has-text("Pedir presupuesto") [data-tarea]');
  await page.waitForSelector('#dlg-tarea[open]');
  ok((await page.locator('#dlg-tarea #tr-resp').count()) === 0 && !(await page.textContent('#dlg-tarea')).includes('Responsable'), 'Editar una tarea: sin responsable');
  await page.click('#dlg-tarea [data-close]');
  ok(!(await page.textContent('.rail')).includes('Resp.'), 'Lo pendiente: sin «Resp.»');

  // ── Móvil: deslizar entre pestañas ─────────────────────────────────────────
  const mctx = await browser.newContext({ ...devices['Pixel 7'] });
  const mp = await mctx.newPage();
  watchErrors(mp, errors);
  await mp.goto(BASE);
  await bienvenida(mp);
  await sembrar(mp);
  await mp.reload();
  await mp.waitForSelector('.per-row');
  const cdp = await mctx.newCDPSession(mp);
  const vp = mp.viewportSize();
  const tocar = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  async function deslizar(x0, y0, x1, y1, { pasos = 8, ms = 16 } = {}) {
    await tocar('touchStart', x0, y0);
    for (let i = 1; i <= pasos; i++) {
      await mp.waitForTimeout(ms);
      await tocar('touchMove', x0 + ((x1 - x0) * i) / pasos, y0 + ((y1 - y0) * i) / pasos);
    }
    await tocar('touchEnd');
    await mp.waitForTimeout(350);
  }
  const pestana = () => mp.evaluate(() => location.hash);
  const y = Math.round(vp.height * 0.62);
  await deslizar(vp.width * 0.8, y, vp.width * 0.2, y);
  ok((await pestana()) === '#interacciones', 'Deslizar a la izquierda: Personas → Interacciones');
  ok((await mp.getAttribute('.tabs a[data-tab=interacciones]', 'aria-current')) === 'page', 'La pestaña marcada la sigue');
  await deslizar(vp.width * 0.8, y, vp.width * 0.2, y);
  ok((await pestana()) === '#indicadores', 'Otra vez: Interacciones → Indicadores');
  await deslizar(vp.width * 0.8, y, vp.width * 0.2, y);
  ok((await pestana()) === '#indicadores', 'En la última, no da la vuelta');
  await deslizar(vp.width * 0.2, y, vp.width * 0.8, y);
  ok((await pestana()) === '#interacciones', 'Deslizar a la derecha: vuelve a la anterior');
  ok((await mp.evaluate(() => document.getElementById('view').style.transform)) === '', 'La vista queda en su sitio');
  await deslizar(vp.width * 0.5, y + 120, vp.width * 0.42, y - 160);
  ok((await pestana()) === '#interacciones', 'Arrastrar de arriba abajo (aunque se tuerza un poco) es desplazar, no cambiar');
  await deslizar(vp.width * 0.6, y, vp.width * 0.6 - 30, y, { pasos: 10, ms: 60 });
  ok((await pestana()) === '#interacciones', 'Un arrastre corto y lento no cambia');
  await deslizar(6, y, vp.width * 0.7, y);
  ok((await pestana()) === '#interacciones', 'Desde el borde de la pantalla (el «atrás» del sistema), tampoco');
  await deslizar(vp.width * 0.55, y, vp.width * 0.55 + 44, y, { pasos: 3, ms: 16 });
  ok((await pestana()) === '#personas', 'Un golpe rápido, aunque corto, sí');

  // Ficha en el móvil
  await mp.click('.per-row:has(.nm:text-is("Lola Gil"))');
  await mp.waitForSelector('#dlg-per[open] .per-hero');
  await shot(mp, 'ficha-movil');
  const m = await mp.evaluate(() => {
    const d = document.querySelector('#dlg-per');
    const acc = [...d.querySelectorAll('.per-acc > *')].map((x) => x.getBoundingClientRect());
    const textos = [...d.querySelectorAll('*')].filter((x) => x.offsetParent && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
    return {
      overflow: d.scrollWidth - d.clientWidth,
      unaFila: new Set(acc.map((r) => Math.round(r.top))).size === 1,
      iconos: acc.slice(1).every((r) => r.width <= 48),
      min: Math.min(...textos.map((x) => parseFloat(getComputedStyle(x).fontSize))),
    };
  });
  ok(m.overflow <= 1 && m.min >= 13, `Móvil: la ficha no se sale (${m.overflow}px) y el texto mínimo es ${m.min}px`);
  ok(m.unaFila && m.iconos, 'Móvil: Interacción, Correo y Llamar en una fila (Correo y Llamar, como iconos)');
  await deslizar(vp.width * 0.8, Math.round(vp.height * 0.5), vp.width * 0.2, Math.round(vp.height * 0.5));
  ok((await pestana()) === '#personas' && (await mp.locator('#dlg-per[open]').count()) === 1, 'Con la ficha abierta, deslizar no cambia de pestaña');
  await mctx.close();

  await ctx.close();
  await browser.close();
  ok(errors.length === 0, `Sin errores en consola ${errors.length ? JSON.stringify(errors) : ''}`);
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
