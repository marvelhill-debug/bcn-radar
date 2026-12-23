// Visitas e interacción rápida (v0.9.0): aviso «¿Registrar la visita de hoy?» por ubicación, botón «Registrar
// visita» (móvil y ordenador), deshacer, una vez por hotel y día; pantalla única de nueva interacción (tipo,
// personas como chips, nota, «Ver» al guardar); cuatro tipos con los antiguos leídos como los nuevos; asunto
// automático; puesto en la lista; puestos en mayúsculas legibles; Ajustes con ruedecita y sus secciones.
// Uso: node tests/visita.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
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

// Coordenadas inventadas: Alfa y Beta, a unos 2 km; Gamma sin ubicación.
const ALFA = { latitude: 41.387, longitude: 2.17 };
const BETA = { latitude: 41.4036, longitude: 2.1744 };

/** Hoteles, personas (puestos en mayúsculas, como vienen de algunos Excel) e interacciones con tipos antiguos. */
const sembrar = (page) =>
  page.evaluate(
    async ({ ALFA, BETA, d3, d2, d5 }) => {
      const s = await import('./js/core/store.js');
      const u = (c) => ({ lat: c.latitude, lon: c.longitude });
      await s.save('hotel', 'hot_101', { codigo: '101', nombre: 'Hotel Alfa', marca: '', foco: false, contexto: '', ubicacion: u(ALFA) });
      await s.save('hotel', 'hot_202', { codigo: '202', nombre: 'Hotel Beta', marca: '', foco: false, contexto: '', ubicacion: u(BETA) });
      await s.save('hotel', 'hot_303', { codigo: '303', nombre: 'Hotel Gamma', marca: '', foco: false, contexto: '', ubicacion: null });
      const per = async (id, nombre, hotelId, puesto, departamento) => {
        await s.save('persona', id, { nombre, contacto: '', contexto: '' });
        await s.save('asignacion', null, { personaId: id, hotelId, puesto, departamento, desde: '2025-01-01', hasta: '' });
      };
      await per('per_marta', 'Marta Soler', 'hot_101', 'DIRECTORA DE HOTEL', 'DIRECCIÓN');
      await per('per_lola', 'Lola Gil', 'hot_101', 'JEFA DE COCINA', 'Cocina');
      await per('per_jordi', 'Jordi Puig', 'hot_101', 'DIRECTOR DE RRHH', 'RRHH');
      await per('per_nil', 'Nil Soto', 'hot_101', 'F&B MANAGER', 'F&B');
      await per('per_carla', 'Carla Vidal', 'hot_202', 'Chief engineer', 'SSTT');
      const int = (id, fecha, tipo, personaIds, titulo = '') =>
        s.save('interaccion', id, { fecha, hora: '10:00', hotelId: 'hot_101', personaIds, tipo, titulo, registradoPor: 'Ana' });
      await int('int_v', d5, 'Visita', []);
      await int('int_o', d3, 'One-to-one', ['per_marta']);
      await int('int_r', d2, 'Reunión', ['per_lola', 'per_jordi']);
      await int('int_l', d2, 'Llamada', ['per_nil'], 'Pedido de vajilla');
      await int('int_b', d3, 'Briefing', ['per_marta', 'per_lola', 'per_jordi', 'per_nil']);
    },
    { ALFA, BETA, d3: iso(-3), d2: iso(-2), d5: iso(-5) },
  );

const visitasDeHoy = (page, hid) =>
  page.evaluate(
    async ({ hid, hoy }) => (await import('./js/core/store.js')).list('interaccion').filter((i) => i.data.hotelId === hid && i.data.tipo === 'Visita' && i.data.fecha === hoy).map((i) => i.data),
    { hid, hoy: iso(0) },
  );
/** Espera a que la app sepa dónde estás (el selector dice «Estás aquí») y deja margen para un posible aviso. */
async function yaUbicada(page) {
  await page.waitForFunction(() => document.querySelector('#zona .sel-meta')?.textContent.includes('Estás aquí'), null, { timeout: 8000 });
  await page.waitForTimeout(700);
}
const hayAviso = (page) => page.locator('#dlg-visita[open]').count();
const toastCon = (page, txt) => page.locator(`.toast.con-accion:has-text("${txt}")`);

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ── Ordenador, en Hotel Alfa ──────────────────────────────────────────────
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, geolocation: ALFA, permissions: ['geolocation'] });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);
  await bienvenida(page);
  await sembrar(page);
  await page.reload();

  // Aviso por ubicación
  await page.waitForSelector('#dlg-visita[open]', { timeout: 8000 });
  ok(limpio(await page.textContent('#dlg-visita h2')) === 'Estás en Hotel Alfa', 'Estando en un hotel sin visita hoy: «Estás en Hotel Alfa»');
  ok(limpio(await page.textContent('#dlg-visita p')) === '¿Registrar la visita de hoy? La última fue hace 5 días.', 'Pregunta por la visita de hoy y dice cuándo fue la última');
  ok((await page.textContent('#dlg-visita [data-si]')).includes('Registrar visita') && (await page.textContent('#dlg-visita [data-close]')).includes('Ahora no'), 'Dos botones: «Registrar visita» y «Ahora no»');
  await shot(page, 'visita-aviso-escritorio');
  await page.click('#dlg-visita [data-close]');
  await page.waitForSelector('#dlg-visita', { state: 'detached' });
  ok((await visitasDeHoy(page, 'hot_101')).length === 0, '«Ahora no»: no registra nada');
  await page.reload();
  await yaUbicada(page);
  ok((await hayAviso(page)) === 0, '«Ahora no»: hoy no vuelve a preguntar por ese hotel, ni al recargar');

  // Botón en el selector (ordenador)
  ok(await page.isVisible('#zona [data-visita]'), 'Ordenador: botón «Registrar visita» en el selector');
  ok(!(await page.isVisible('#fab-visita')), 'Ordenador: sin botón flotante de visita');
  await page.click('#zona [data-visita]');
  await toastCon(page, 'Visita a Hotel Alfa registrada').waitFor();
  let vs = await visitasDeHoy(page, 'hot_101');
  ok(vs.length === 1 && vs[0].personaIds.length === 0 && vs[0].registradoPor === 'Ana' && /^\d\d:\d\d$/.test(vs[0].hora), 'Un toque: visita de hoy, con la hora de ahora y sin personas');
  await page.waitForFunction(() => document.querySelector('#zona .sel-meta')?.textContent.includes('Última visita hoy'));
  ok(true, 'El selector dice «Última visita hoy»');
  ok((await page.locator('#zona [data-visita]').count()) === 0, 'Con la visita hecha, el botón desaparece');
  ok((await toastCon(page, 'Visita a Hotel Alfa registrada').textContent()).includes('Deshacer'), 'El aviso trae «Deshacer»');
  await toastCon(page, 'Visita a Hotel Alfa registrada').locator('.toast-btn').click();
  await page.waitForSelector('#zona [data-visita]');
  ok((await visitasDeHoy(page, 'hot_101')).length === 0, '«Deshacer» quita la visita y vuelve el botón');
  await page.waitForTimeout(500);
  ok((await hayAviso(page)) === 0, 'Tras deshacer no salta el aviso');

  // Aviso → Registrar visita; con visita hoy ya no pregunta
  await page.evaluate(async () => (await import('./js/core/store.js')).setMeta('visitaNoPreguntar', null));
  await page.reload();
  await page.waitForSelector('#dlg-visita[open]', { timeout: 8000 });
  await page.click('#dlg-visita [data-si]');
  await page.waitForSelector('#dlg-visita', { state: 'detached' });
  await toastCon(page, 'Visita a Hotel Alfa registrada').waitFor();
  ok((await visitasDeHoy(page, 'hot_101')).length === 1, 'Desde el aviso, «Registrar visita» la registra');
  await page.evaluate(async () => (await import('./js/core/store.js')).setMeta('visitaNoPreguntar', null));
  await page.reload();
  await yaUbicada(page);
  ok((await hayAviso(page)) === 0 && (await page.locator('#zona [data-visita]').count()) === 0, 'Con una visita hoy: ni aviso ni botón');

  // Lista de interacciones: tipos nuevos, asunto automático y puesto
  await page.click('.tabs a[data-tab=interacciones]');
  await page.waitForFunction(() => document.querySelectorAll('.int-item').length === 6);
  const item = async (id) => {
    const it = page.locator(`.int-item[data-int="${id}"]`);
    return { l1: limpio(await it.locator('.l1').textContent()), l2: limpio(await it.locator('.l2').textContent()), l3: limpio(await it.locator('.l3').textContent()) };
  };
  let it = await item('int_o');
  ok(it.l1.endsWith('· Individual') && it.l2 === 'Individual con Marta Soler', `«One-to-one» se ve como «Individual», con asunto automático (${it.l1} | ${it.l2})`);
  ok(it.l3 === 'Marta Soler · Directora de hotel', `Debajo, con quién y su puesto, sin mayúsculas (${it.l3})`);
  it = await item('int_r');
  ok(it.l1.endsWith('· Grupal') && it.l2 === 'Grupal con Lola Gil y Jordi Puig', `«Reunión» se ve como «Grupal» (${it.l2})`);
  ok(it.l3 === 'Lola Gil (Jefa de cocina), Jordi Puig (Director de RRHH)', `Varias personas: cada una con su puesto; las siglas se respetan (${it.l3})`);
  it = await item('int_l');
  ok(it.l1.endsWith('· Individual') && it.l2 === 'Pedido de vajilla', '«Llamada» se ve como «Individual» y conserva su asunto');
  ok(it.l3 === 'Nil Soto · F&B manager', `«F&B MANAGER» → «F&B manager» (${it.l3})`);
  it = await item('int_b');
  ok(it.l2 === 'Briefing con Marta Soler y 3 más', `Asunto automático con muchas personas: «${it.l2}»`);
  ok(it.l3.endsWith('y 1 más') && it.l3.startsWith('Marta Soler (Directora de hotel), Lola Gil'), `Lista: tres personas con su puesto y «y 1 más» (${it.l3})`);
  const l3Alto = await page.evaluate(() => {
    const el = document.querySelector('.int-item[data-int="int_b"] .l3');
    return el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight);
  });
  ok(l3Alto <= 2.05, `Como mucho dos renglones (${l3Alto.toFixed(2)})`);
  const vis = await page.locator('.int-item').filter({ hasText: 'Visita a Hotel Alfa' }).count();
  ok(vis === 2, 'Las visitas se ven como «Visita a Hotel Alfa»');
  const guardados = await page.evaluate(async () => (await import('./js/core/store.js')).list('interaccion').map((i) => i.data.tipo).sort().join(','));
  ok(guardados.includes('One-to-one') && guardados.includes('Reunión') && guardados.includes('Llamada'), 'Los datos no se reescriben: solo cambia cómo se ven');
  await page.evaluate(() => (location.hash = '#personas'));
  await page.waitForSelector('.per-list');
  const lineaMarta = limpio(await page.textContent('.per-row:has(.nm:text-is("Marta Soler")) .m'));
  ok(lineaMarta.startsWith('Directora de hotel · Dirección'), `Personas: «DIRECTORA DE HOTEL · DIRECCIÓN» se ve «Directora de hotel · Dirección» (${lineaMarta})`);
  ok(limpio(await page.textContent('.per-row:has(.nm:text-is("Jordi Puig")) .m')).startsWith('Director de RRHH · RRHH'), 'Las siglas se quedan como están (RRHH)');

  // Editar: el tipo antiguo sale marcado como el nuevo y el asunto propone el automático
  await page.click('.tabs a[data-tab=interacciones]');
  await page.click('.int-item[data-int="int_o"]');
  await page.click('[data-int-edit]');
  await page.waitForSelector('#dlg-editar-int[open]');
  ok(await page.isChecked('#dlg-editar-int input[name="ni-tipo"][value="Individual"]'), 'Editar una «One-to-one»: marcado «Individual»');
  ok((await page.getAttribute('#ni-titulo', 'placeholder')) === 'Individual con Marta Soler' && (await page.inputValue('#ni-titulo')) === '', 'El asunto, vacío, propone el automático');
  await page.click('#dlg-editar-int .dlg-head [data-close]');
  await page.waitForSelector('#dlg-editar-int', { state: 'detached' });

  // Nueva interacción con «Todos»: el hotel sale de la primera persona marcada
  await page.click('#zona .sel-btn');
  await page.click('#dlg-elegir [data-ctx=""]');
  await page.waitForSelector('#dlg-elegir', { state: 'detached' });
  await page.click('[data-nueva]');
  await page.waitForSelector('#dlg-nueva-int[open]');
  ok(/^Sin hotel · hoy, \d\d:\d\d$/.test(await page.textContent('#ni-ctx')), `Con «Todos»: «Sin hotel · hoy, HH:MM» (${await page.textContent('#ni-ctx')})`);
  await page.click('#dlg-nueva-int button[type=submit]');
  ok((await page.textContent('#ni-err')) === 'Elige el hotel.' && (await page.isVisible('#ni-hotel')), 'Sin hotel ni personas: lo pide y despliega los campos');
  await page.fill('#ni-buscar', 'cocina');
  ok((await page.$$eval('#ni-personas .pick-row b', (xs) => xs.map((x) => x.textContent))).join() === 'Lola Gil', 'El buscador también encuentra por puesto');
  await page.fill('#ni-buscar', 'VIDAL');
  await page.click('#ni-personas .pick-row:has-text("Carla Vidal")');
  ok((await page.inputValue('#ni-buscar')) === '' && (await page.textContent('#ni-chips')).includes('Carla Vidal'), 'Al tocarla: chip arriba y el buscador se vacía');
  ok((await page.inputValue('#ni-hotel')) === 'hot_202' && (await page.textContent('#ni-ctx')).startsWith('Hotel Beta · hoy'), 'El hotel lo pone la primera persona marcada');
  ok((await page.locator('#ni-personas .pick-row').count()) === 0, 'Con Beta elegido, la lista propone a la gente de Beta (Carla ya está arriba)');
  await page.fill('#ni-buscar', 'marta');
  await page.click('#ni-personas .pick-row:has-text("Marta Soler")');
  ok((await page.inputValue('#ni-hotel')) === 'hot_202', 'Buscando se puede añadir a alguien de otro hotel; el hotel no cambia');
  await page.click('#ni-chips [data-ni-quitar="per_marta"]');
  await page.fill('#ni-buscar', 'marta');
  ok(!(await page.textContent('#ni-chips')).includes('Marta') && (await page.locator('#ni-personas .pick-row:has-text("Marta Soler")').count()) === 1, 'La ✕ del chip la quita y vuelve a la lista');
  await page.fill('#ni-buscar', '');
  await page.click('#dlg-nueva-int label:has(input[value="Briefing"])');
  await page.fill('#ni-fecha', iso(-1));
  ok((await page.textContent('#ni-ctx')).startsWith('Hotel Beta · ayer'), 'Cambiar la fecha: «ayer»');
  await page.click('#dlg-nueva-int button[type=submit]');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });
  await toastCon(page, 'Interacción guardada').waitFor();
  const nueva = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const i = s.list('interaccion').find((x) => x.data.hotelId === 'hot_202');
    return { ...i.data, notas: s.list('nota').filter((n) => n.data.interaccionId === i.id).length };
  });
  ok(nueva.tipo === 'Briefing' && nueva.fecha === iso(-1) && nueva.personaIds.join() === 'per_carla' && nueva.notas === 0, 'Guardada en Beta, de ayer, sin nota (no se escribió)');
  await page.waitForFunction(() => [...document.querySelectorAll('.int-item .l2')].some((x) => x.textContent === 'Briefing con Carla Vidal'));
  ok(true, 'En la lista: «Briefing con Carla Vidal»');

  // Una visita olvidada: «+ Interacción», tipo Visita y otra fecha
  await page.click('[data-nueva]');
  await page.waitForSelector('#dlg-nueva-int[open]');
  await page.click('#dlg-nueva-int label:has(input[value="Visita"])');
  await page.click('[data-ni-cambiar]');
  await page.selectOption('#ni-hotel', 'hot_303');
  await page.fill('#ni-fecha', iso(-2));
  await page.click('#dlg-nueva-int button[type=submit]');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });
  await page.click('#zona .sel-btn');
  ok(limpio(await page.textContent('#dlg-elegir [data-ctx="hot_303"]')).includes('hace 2 días'), 'Una visita olvidada, con su fecha, cuenta como visita de ese día');
  await page.keyboard.press('Escape');

  // Ajustes: ruedecita → Sincronizar; inicial → General
  await page.click('.rueda');
  await page.waitForSelector('#dlg-ajustes[open]');
  ok((await page.getAttribute('#aj-tab-sync', 'aria-selected')) === 'true' && (await page.isVisible('#aj-sync')), 'La ruedecita abre Ajustes en Sincronizar');
  await page.press('#aj-tab-sync', 'ArrowRight');
  ok((await page.getAttribute('#aj-tab-carga', 'aria-selected')) === 'true' && (await page.isVisible('#aj-carga')), 'Las flechas del teclado cambian de sección');
  await page.click('#dlg-ajustes .dlg-head [data-close]');
  await page.waitForSelector('#dlg-ajustes', { state: 'detached' });
  await page.click('#me');
  await page.waitForSelector('#dlg-ajustes[open]');
  ok((await page.getAttribute('#aj-tab-general', 'aria-selected')) === 'true' && (await page.isVisible('#aj-marcas')), 'Tu inicial abre General (con Marcas)');
  await page.click('#dlg-ajustes .dlg-head [data-close]');
  await ctx.close();

  // ── Sin hoteles: «Cargarlos desde Excel» abre Cargas masivas ──────────────
  const vacio = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const pv = await vacio.newPage();
  watchErrors(pv, errors);
  await pv.goto(BASE);
  await bienvenida(pv);
  await pv.click('#vacia [data-carga-excel]');
  await pv.waitForSelector('#dlg-ajustes[open]');
  ok((await pv.getAttribute('#aj-tab-carga', 'aria-selected')) === 'true' && (await pv.isVisible('#aj-carga')), '«Cargarlos desde Excel» abre Ajustes en Cargas masivas');
  await vacio.close();

  // ── Móvil, en Hotel Alfa ──────────────────────────────────────────────────
  const m = await browser.newContext({ ...devices['Pixel 7'], geolocation: ALFA, permissions: ['geolocation'] });
  const mp = await m.newPage();
  watchErrors(mp, errors);
  await mp.goto(BASE);
  await bienvenida(mp);
  await sembrar(mp);
  await mp.reload();
  await mp.waitForSelector('#dlg-visita[open]', { timeout: 8000 });
  await mp.waitForTimeout(400);
  const hoja = await mp.evaluate(() => {
    const r = document.querySelector('#dlg-visita').getBoundingClientRect();
    return { w: Math.round(r.width), b: Math.round(r.bottom), iw: innerWidth, ih: innerHeight };
  });
  ok(hoja.w === hoja.iw && Math.abs(hoja.b - hoja.ih) <= 1, `Móvil: el aviso sale abajo, de lado a lado (${JSON.stringify(hoja)})`);
  await shot(mp, 'visita-aviso-movil');
  await mp.click('#dlg-visita [data-close]');
  await mp.waitForSelector('#dlg-visita', { state: 'detached' });

  // Botón flotante encima de «+ Interacción»
  await mp.waitForSelector('#fab-visita:not([hidden])');
  const pos = await mp.evaluate(() => {
    const v = document.querySelector('#fab-visita').getBoundingClientRect();
    const f = document.querySelector('.fab[data-action="nueva-int"]').getBoundingClientRect();
    return { encima: v.bottom <= f.top, dentro: v.right <= innerWidth && v.left >= 0 };
  });
  ok(pos.encima && pos.dentro, 'Móvil: «Registrar visita» encima de «+ Interacción»');
  ok(!(await mp.isVisible('#zona [data-visita]')), 'Móvil: sin botón de visita en el selector');
  await shot(mp, 'visita-boton-movil');
  await mp.click('#fab-visita');
  await toastCon(mp, 'Visita a Hotel Alfa registrada').waitFor();
  await mp.waitForSelector('#fab-visita[hidden]', { state: 'attached' });
  ok((await visitasDeHoy(mp, 'hot_101')).length === 1, 'Un toque en el botón registra la visita y el botón se va');
  const tapa = await mp.evaluate(() => {
    const t = document.querySelector('.toast').getBoundingClientRect();
    const f = document.querySelector('.fab[data-action="nueva-int"]').getBoundingClientRect();
    return t.bottom <= f.top;
  });
  ok(tapa, 'El aviso con «Deshacer» no tapa los botones');

  // Nueva interacción desde una persona: ya puesta, lista plegada, cursor en la nota
  await mp.click('.per-row:has(.nm:text-is("Lola Gil"))');
  await mp.waitForSelector('#dlg-per[open]');
  await mp.click('#dlg-per [data-nueva-int]');
  await mp.waitForSelector('#dlg-nueva-int[open]');
  ok((await mp.textContent('#ni-chips')).includes('Lola Gil') && !(await mp.isVisible('#ni-buscador')), 'Desde la ficha de Lola: Lola puesta y la lista plegada');
  await mp.waitForFunction(() => document.activeElement?.id === 'ni-nota');
  ok(true, 'El cursor, directo en la nota');
  await mp.click('[data-ni-otra]');
  ok((await mp.isVisible('#ni-buscador')) && !(await mp.isVisible('[data-ni-otra]')), '«+ Añadir a alguien más» despliega el buscador');
  ok(limpio(await mp.textContent('#ni-personas .pick-row:has-text("Jordi Puig") small')) === 'Director de RRHH', 'Lista compacta: nombre y puesto');
  await mp.fill('#ni-nota', 'Pide un pinche más para Navidad');
  await shot(mp, 'visita-nueva-movil');
  const l = await mp.evaluate(() => {
    const d = document.querySelector('#dlg-nueva-int');
    const textos = [...d.querySelectorAll('*')].filter((x) => x.offsetParent && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
    const g = d.querySelector('.ni-pie button').getBoundingClientRect();
    return { overflow: document.documentElement.scrollWidth - innerWidth, min: Math.min(...textos.map((x) => parseFloat(getComputedStyle(x).fontSize))), guardar: g.bottom <= innerHeight };
  });
  ok(l.overflow <= 0 && l.min >= 13 && l.guardar, `Móvil: sin desbordar (${l.overflow}px), texto ≥ 13px (${l.min}) y «Guardar» a la vista`);
  await mp.click('#dlg-nueva-int button[type=submit]');
  await mp.waitForSelector('#dlg-nueva-int', { state: 'detached' });
  await toastCon(mp, 'Interacción guardada').locator('.toast-btn').click();
  await mp.waitForSelector('#dlg-int[open] .nota');
  ok((await mp.textContent('#dlg-int .nota .txt')) === 'Pide un pinche más para Navidad', '«Ver»: la interacción con su nota');
  await mp.click('#dlg-int .dlg-head [data-close]');

  // Ajustes en el móvil: cinco secciones, dos arriba y tres debajo, a todo el ancho
  await mp.click('.rueda');
  await mp.waitForSelector('#dlg-ajustes[open]');
  const rej = await mp.$$eval('#dlg-ajustes .aj-tab', (xs) => xs.map((x) => x.getBoundingClientRect()).map((r) => [Math.round(r.top), Math.round(r.left)]));
  const filas = rej.map((r) => r[0]);
  ok(rej.length === 5 && filas[0] === filas[1] && filas[2] === filas[3] && filas[3] === filas[4] && filas[2] > filas[0], `Móvil: las cinco secciones, dos arriba y tres debajo (${JSON.stringify(rej)})`);
  const anchos = await mp.$$eval('#dlg-ajustes .aj-tab', (xs) => xs.map((x) => [x.scrollWidth <= x.clientWidth + 1, x.getBoundingClientRect().height]));
  ok(anchos.every(([cabe, alto]) => cabe && alto === anchos[0][1]), `Móvil: los nombres caben en una línea, todas igual de altas (${JSON.stringify(anchos)})`);
  await mp.click('#dlg-ajustes [data-aj-sec="info"]');
  await shot(mp, 'visita-ajustes-movil');
  const la = await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok(la <= 0, `Móvil: Ajustes sin desbordar (${la}px)`);
  await m.close();

  ok(errors.length === 0, `Sin errores en consola ${errors.join(' | ')}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
