// Seguimiento de personas (v0.12.0): termómetro «¿Cómo lo ves?», primeros 90 días, aniversarios, persona
// clave, fechas «Desde» de carga, buscador de Interacciones, «Añadir a Outlook» y atajos del icono.
// Uso: node tests/seguimiento.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
const { chromium, devices } = require('playwright');
const path = require('path');
const { descargar: descargarCon, trasAbrir, leerArchivo } = require('./cifrado-ayuda');
const fs = require('fs');
const os = require('os');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bcn-seg-'));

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
/** Fecha ISO de hoy menos `anios` años y más `dias` días. */
const iso = (dias = 0, anios = 0) => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - anios);
  d.setDate(d.getDate() + dias);
  return d.toLocaleDateString('sv-SE');
};
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
async function hasta(page, fn, arg) {
  for (let i = 0; i < 160; i++) {
    if (await page.evaluate(fn, arg)) return true;
    await page.waitForTimeout(50);
  }
  throw new Error(`Tiempo agotado esperando: ${fn}`);
}
const q = (page, fn, arg) => page.evaluate(fn, arg);

// Nombres inventados. Hotel Alfa: dirección fuera de umbral, una clave al día y otra fuera, dos en sus primeros
// 90 días (día 30 y día 60), otra nueva ya vista, dos aniversarios hoy (uno con cambio de puesto dentro).
// Hotel Beta: 10 personas cargadas en dos fechas compartidas por 5 (fechas de carga: no cuentan).
const F = {
  hoy: iso(0),
  d2: iso(-2), d5: iso(-5), d10: iso(-10), d30: iso(-30), d35: iso(-35), d40: iso(-40), d50: iso(-50), d100: iso(-100), d120: iso(-120),
  nil: iso(-32), rita: iso(-33), oscar: iso(-65),
  lola: iso(0, 4), jordiA: iso(0, 5), jordiAfin: iso(-1, 1), jordiB: iso(0, 1),
  marta: iso(60, 7), pere: iso(90, 5), xavi: iso(100, 3), carla: iso(30, 3),
  cargaA: iso(0, 2), cargaB: iso(-35),
  t5: iso(5),
};

const sembrar = (page) =>
  page.evaluate(async (F) => {
    const s = await import('./js/core/store.js');
    await s.save('hotel', 'hot_1', { codigo: '101', nombre: 'Hotel Alfa', marca: '', foco: false, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_2', { codigo: '202', nombre: 'Hotel Beta', marca: '', foco: false, contexto: '', ubicacion: null });
    const per = async (id, nombre, hotelId, puesto, desde, extra = {}) => {
      await s.save('persona', id, { nombre, contacto: '', contexto: '', ...extra });
      await s.save('asignacion', null, { personaId: id, hotelId, puesto, departamento: '', desde, hasta: '' });
    };
    await per('per_marta', 'Marta Soler', 'hot_1', 'Directora de hotel', F.marta);
    await per('per_lola', 'Lola Gil', 'hot_1', 'Jefa de cocina', F.lola, { clave: true });
    await per('per_nil', 'Nil Soto', 'hot_1', 'F&B manager', F.nil);
    await per('per_rita', 'Rita Font', 'hot_1', 'Gobernanta', F.rita);
    await per('per_oscar', 'Òscar Prat', 'hot_1', 'Jefe de mantenimiento', F.oscar);
    await per('per_pere', 'Pere Camps', 'hot_1', 'Jefe de sala', F.pere, { clave: true });
    await per('per_xavi', 'Xavi Ros', 'hot_1', 'Jefe de bares', F.xavi);
    await s.save('persona', 'per_jordi', { nombre: 'Jordi Puig', contacto: '', contexto: '' });
    await s.save('asignacion', null, { personaId: 'per_jordi', hotelId: 'hot_1', puesto: 'Recepcionista', departamento: '', desde: F.jordiA, hasta: F.jordiAfin });
    await s.save('asignacion', null, { personaId: 'per_jordi', hotelId: 'hot_1', puesto: 'Jefe de recepción', departamento: '', desde: F.jordiB, hasta: '' });
    await per('per_carla', 'Carla Vidal', 'hot_2', 'Chief engineer', F.carla);
    const carga = ['Ana Bosch', 'Biel Roca', 'Cesc Vila', 'Dolors Pi', 'Enric Mas', 'Fina Coll', 'Gerard Sala', 'Helena Riba', 'Isaac Font', 'Joana Serra'];
    for (const [k, n] of carga.entries()) await per(`per_c${k}`, n, 'hot_2', 'Jefe de turno', k < 5 ? F.cargaA : F.cargaB);
    const int = (id, fecha, hotelId, personaIds, termometro = '', extra = {}) =>
      s.save('interaccion', id, { fecha, hora: '10:00', hotelId, personaIds, tipo: 'Individual', titulo: '', registradoPor: 'Ana', termometro, ...extra });
    await int('i_marta', F.d35, 'hot_1', ['per_marta'], 'bien');
    await int('i_lola1', F.d50, 'hot_1', ['per_lola'], 'bien');
    await int('i_lola2', F.d10, 'hot_1', ['per_lola'], 'preocupa');
    await int('i_lola3', F.d2, 'hot_1', ['per_lola'], ''); // sin marcar: sigue valiendo «Necesita apoyo»
    await int('i_rita', F.d10, 'hot_1', ['per_rita']);
    await int('i_oscar', F.d30, 'hot_1', ['per_oscar']);
    await int('i_jordi', F.d40, 'hot_1', ['per_jordi'], 'regular', { tipo: 'Briefing', titulo: 'Previsión de ocupación' });
    await int('i_pere', F.d100, 'hot_1', ['per_pere']);
    await int('i_xavi', F.d120, 'hot_1', ['per_xavi']);
    await int('i_carla', F.d5, 'hot_2', ['per_carla'], 'preocupa', { titulo: 'Plan de mantenimiento' });
    await s.save('nota', null, { interaccionId: 'i_lola2', texto: 'Hablamos de la carta de invierno y de los turnos de verano para el equipo de cocina, que van muy justos de gente.', registradoPor: 'Ana' });
    await s.save('nota', null, { interaccionId: 'i_carla', texto: 'Turnos de noche del equipo técnico.', registradoPor: 'Ana' });
    await s.save('tarea', 't_jordi', { interaccionId: 'i_jordi', descripcion: 'Revisar turnos de recepción', fechaPrevista: F.t5, estado: 'pendiente', fechaFin: '', registradoPor: 'Ana' });
    await s.save('tarea', 't_sin', { interaccionId: 'i_jordi', descripcion: 'Sin fecha todavía', fechaPrevista: '', estado: 'pendiente', fechaFin: '', registradoPor: 'Ana' });
  }, F);

const elegirHotel = (page, id) => page.evaluate(async (id) => (await import('./js/contexto.js')).elegirHotel(id), id);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);
  await bienvenida(page);
  await sembrar(page);
  await page.reload();
  await page.waitForSelector('.per-row');

  // ── Núcleo ────────────────────────────────────────────────────────────────
  const n = await q(page, async () => {
    const c = await import('./js/core/consultas.js');
    const r = c.radarPersonas('hot_1');
    const sem = c.semanaDe();
    return {
      lola: c.termometroDe('per_lola')?.valor,
      lolaDias: c.termometroDe('per_lola')?.dias,
      rita: c.termometroDe('per_rita'),
      preoTodos: c.preocupan(null).map((x) => x.persona.id),
      preoAlfa: c.preocupan('hot_1').map((x) => x.persona.id),
      termoAlfa: c.termometroHotel('hot_1'),
      hitos: ['per_nil', 'per_rita', 'per_oscar', 'per_jordi', 'per_c5'].map((id) => `${id}:${c.hitoNuevo(id)?.hito || '-'}`).join(' '),
      enPuestoNil: c.diasEnPuesto('per_nil')?.dias,
      toca: r.toca.map((x) => x.persona.id),
      nuevos: r.nuevos,
      nunca: r.nunca,
      aniv: c.aniversarios(sem.lunes, sem.domingo).map((a) => `${a.persona.data.nombre}:${a.anios}`).sort(),
      jordiDesde: c.enHotelDesde('per_jordi', 'hot_1'),
      carga: c.fechasDeCarga().map((f) => `${f.fecha}:${f.personas}`).sort(),
      lunes: sem.lunes,
      domingo: sem.domingo,
    };
  });
  ok(n.lola === 'preocupa' && n.lolaDias === 10, `Termómetro: manda lo último marcado (Necesita apoyo, hace 10 días), aunque haya otra interacción después sin marcar (${n.lola}, ${n.lolaDias})`);
  ok(n.rita === null, 'Sin nada marcado: sin termómetro');
  ok(n.preoTodos.join() === 'per_carla,per_lola', `«Necesitan apoyo» con Todos: Carla (5 días) y Lola (10) (${n.preoTodos})`);
  ok(n.preoAlfa.join() === 'per_lola', `Con Hotel Alfa, solo Lola (${n.preoAlfa})`);
  ok(n.termoAlfa.bien === 1 && n.termoAlfa.regular === 1 && n.termoAlfa.preocupa === 1, `Qué necesitan en el hotel: 1 en orden · 1 a seguir de cerca · 1 necesita apoyo (${JSON.stringify(n.termoAlfa)})`);
  ok(n.hitos === 'per_nil:30 per_rita:- per_oscar:60 per_jordi:- per_c5:-', `Primeros 90 días: Nil día 30, Rita ya vista, Òscar día 60, Jordi (cambio de puesto hace un año) y los de carga, nada (${n.hitos})`);
  ok(n.enPuestoNil === 32, `Días en el puesto: 32 (${n.enPuestoNil})`);
  ok(n.toca[0] === 'per_marta' && n.toca[1] === 'per_pere' && n.toca[2] === 'per_xavi', `Orden: dirección, la persona clave (100 días) antes que quien lleva más (120), y luego el resto (${n.toca.join(', ')})`);
  ok(n.toca.includes('per_nil') && n.toca.includes('per_oscar') && n.toca.indexOf('per_nil') > 2 && n.nuevos === 2, `Los dos en sus primeros 90 días, después (${n.nuevos})`);
  ok(n.nunca === 0, `Nil (sin contacto) cuenta como «Día 30», no como «nunca» (${n.nunca})`);
  ok(n.aniv.join() === 'Jordi Puig:5,Lola Gil:4', `Aniversarios de la semana: Lola 4 años y Jordi 5 (con su cambio de puesto dentro del hotel); los de la fecha de carga, no (${n.aniv})`);
  ok(n.jordiDesde === F.jordiA, `En el hotel desde su primer puesto (${n.jordiDesde})`);
  ok(n.carga.join() === [`${F.cargaA}:5`, `${F.cargaB}:5`].sort().join(), `Fechas de carga: las dos que comparten 5 personas (${n.carga})`);
  const dl = new Date(`${n.lunes}T12:00:00`).getDay();
  const dd = new Date(`${n.domingo}T12:00:00`).getDay();
  ok(dl === 1 && dd === 0 && n.lunes <= F.hoy && F.hoy <= n.domingo, `La semana va de lunes a domingo (${n.lunes} – ${n.domingo})`);

  // ── Personas con Todos ────────────────────────────────────────────────────
  const preo = limpio(await page.textContent('.per-lado .preocupan'));
  ok(preo.startsWith('Necesitan apoyo · 2'), `Bloque «Necesitan apoyo · 2» (${preo.slice(0, 60)})`);
  const lado = await page.$$eval('.per-lado > section', (xs) => xs.map((x) => x.getAttribute('aria-label') || x.className));
  ok(/^hoy$/i.test(lado[0]) && /apoyo/i.test(lado[1]), `«Hoy» arriba del todo; «Necesitan apoyo», encima de «Sin contacto reciente» (${lado.join(' | ')})`);
  const nilRadar = limpio(await page.textContent('.per-lado [data-per="per_nil"]'));
  ok(nilRadar.includes('Día 30'), `Nil sale con «Día 30» (${nilRadar})`);
  const hoyTxt = await page.$$eval('.per-lado .hoy-per .hoy-fila', (xs) => xs.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
  ok(hoyTxt.some((t) => t.includes('Lola Gil') && t.includes('4 años en Hotel Alfa') && t.includes('hoy')), `«Hoy»: Lola, 4 años en Hotel Alfa (${hoyTxt.join(' | ')})`);
  const anivTxt = await page.$$eval('.per-lado .aniv .rad-row', (xs) => xs.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
  ok(hoyTxt.length === 2 && anivTxt.length === 0, `Los dos aniversarios son hoy: salen en «Hoy» y no se repiten en «Esta semana» (${anivTxt.join(' | ')})`);
  ok(await page.isVisible('.per-list [data-per="per_lola"] .estrella'), 'Lola (clave) con ★ en el directorio');
  ok(!(await page.isVisible('.per-list [data-per="per_rita"] .estrella')), 'Rita, sin estrella');
  const cols = await page.evaluate(() => {
    const l = document.querySelector('.per-lado').getBoundingClientRect();
    const d = document.querySelector('.per-list').getBoundingClientRect();
    return l.left > d.right - 1;
  });
  ok(cols, 'En pantalla ancha, los tres bloques a la derecha del directorio');
  await shot(page, 'seg-todos');
  await page.fill('#per-q', 'lola');
  ok(!(await page.isVisible('.per-lado')), 'Al buscar, los bloques de la derecha se apartan');
  await page.fill('#per-q', '');
  await page.locator('#per-q').blur();

  // ── Personas con un hotel ─────────────────────────────────────────────────
  await elegirHotel(page, 'hot_1');
  await page.waitForSelector('.preocupan .sub');
  ok(limpio(await page.textContent('.preocupan .sub')) === '1 en orden · 1 a seguir de cerca · 1 necesita apoyo', `Con el hotel: qué necesitan, junto a «Necesitan apoyo» (${limpio(await page.textContent('.preocupan .sub'))})`);
  const chips = await page.$$eval('.toca .toca-chip', (xs) => xs.map((x) => `${x.dataset.per}:${x.innerText.replace(/\s+/g, ' ').trim()}:${x.classList.contains('nuevo') ? 'n' : ''}:${x.querySelector('.estrella') ? '★' : ''}`));
  ok(chips.some((c) => c.startsWith('per_nil:') && c.includes('Día 30') && c.includes(':n:')), `«A quién te toca ver»: Nil, «Día 30» (${chips.join(' | ')})`);
  ok(chips.some((c) => c.startsWith('per_oscar:') && c.includes('Día 60')), 'Òscar, «Día 60»');
  ok(chips.some((c) => c.startsWith('per_pere:') && c.endsWith('★')), 'Pere, con ★');
  await shot(page, 'seg-hotel');
  // La bolita del semáforo en el avatar de cada persona (lo último marcado)
  const bol = await q(page, async () => {
    const c = await import('./js/core/consultas.js');
    const filas = [...document.querySelectorAll('#view [data-per]')].filter((x) => x.querySelector('.av'));
    const mal = filas.filter((x) => {
      const t = c.termometroDe(x.dataset.per);
      const b = x.querySelector('.av-sem .bolita');
      return t ? !b?.classList.contains(`t-${t.valor}`) : !!b;
    });
    return { filas: filas.length, con: filas.filter((x) => x.querySelector('.bolita')).length, mal: mal.length, lola: document.querySelector('#view .per-row[data-per="per_lola"] .bolita')?.getAttribute('aria-label') };
  });
  ok(bol.filas > 5 && bol.con > 0 && bol.con < bol.filas && bol.mal === 0, `Bolita del semáforo en el avatar: solo quien tiene algo marcado, con su color (${bol.con} de ${bol.filas})`);
  ok(bol.lola === '¿Qué necesita?: Necesita apoyo, hace 10 días', `Y dice qué es al leerla (${bol.lola})`);
  // Sin «Necesita apoyo» pero con valores: una línea con lo que necesitan
  await q(page, async () => (await import('./js/core/store.js')).save('interaccion', 'i_lola4', { fecha: (await import('./js/ui.js')).hoyISO(), hora: '09:00', hotelId: 'hot_1', personaIds: ['per_lola'], tipo: 'Individual', titulo: '', registradoPor: 'Ana', termometro: 'bien' }));
  await page.waitForSelector('.termo-hotel');
  ok(!(await page.isVisible('.preocupan')) && limpio(await page.textContent('.termo-hotel')).includes('2 en orden · 1 a seguir de cerca'), `Nadie necesita apoyo: «Qué necesitan: 2 en orden · 1 a seguir de cerca» (${limpio(await page.textContent('.termo-hotel'))})`);
  await q(page, async () => (await import('./js/core/store.js')).remove('i_lola4'));
  await page.waitForSelector('.preocupan');

  // ── Ficha ─────────────────────────────────────────────────────────────────
  const abrirFicha = async (id) => {
    await q(page, async (id) => (await import('./js/views/personas.js')).openPersona(id), id);
    await page.waitForSelector('#dlg-per[open] .per-id-tx h2');
  };
  const cerrar = async (sel) => {
    await page.click(`${sel} .dlg-head [data-close]`);
    await page.waitForSelector(sel, { state: 'detached' });
  };
  await abrirFicha('per_lola');
  ok(await page.isVisible('#dlg-per .per-id-tx h2 .estrella'), 'Ficha: ★ junto al nombre');
  ok(limpio(await page.textContent('#dlg-per .per-aniv')) === 'Hoy cumple 4 años en Hotel Alfa', `Ficha: «Hoy cumple 4 años en Hotel Alfa» (${limpio(await page.textContent('#dlg-per .per-aniv'))})`);
  const pill = limpio(await page.textContent('#dlg-per .termo.estado').catch(() => ''));
  ok(/^(Necesita apoyo|Todo en orden) · hace/.test(pill) || /^Todo en orden · /.test(pill), `Ficha: qué necesita, con cuándo se marcó (${pill})`);
  ok((await page.locator('#dlg-per .termo.tx').count()) >= 1, 'En sus interacciones, lo que marcaste en cada una');
  await shot(page, 'seg-ficha');
  await cerrar('#dlg-per');
  await abrirFicha('per_nil');
  ok(limpio(await page.textContent('#dlg-per .per-id-tx')).includes('día 32 de 90'), 'Nil: «día 32 de 90»');
  await cerrar('#dlg-per');
  await abrirFicha('per_xavi');
  await page.click('#dlg-per [data-per-editar]');
  await page.check('#pf-clave');
  ok(limpio(await page.$eval('#pf-clave', (x) => x.closest('label').textContent)) === 'Persona clave', 'La casilla dice solo «Persona clave»');
  await hasta(page, async () => (await import('./js/core/store.js')).get('per_xavi').data.clave === true);
  ok(limpio(await page.textContent('.toast')).includes('Marcada como persona clave'), 'Casilla «Persona clave»: se guarda y lo dice');
  await page.uncheck('#pf-clave');
  await hasta(page, async () => (await import('./js/core/store.js')).get('per_xavi').data.clave === false);
  ok(true, 'Y se desmarca');
  await page.click('#dlg-per [data-per-hecho]');
  await cerrar('#dlg-per');

  // ── Formulario de interacción: «¿Cómo lo ves?» ───────────────────────────
  await q(page, async () => (await import('./js/views/interacciones.js')).openNuevaInteraccion({ hotelId: 'hot_1' }));
  await page.waitForSelector('#dlg-nueva-int[open]');
  ok(await page.locator('#ni-termo').isHidden(), 'Sin nadie elegido: no sale «¿Qué necesita?»');
  await page.click('#ni-personas input[value="per_nil"]');
  await page.waitForSelector('#ni-termo:not([hidden])');
  ok(true, 'Con una persona: sale');
  ok(await q(page, () => !!(document.querySelector('#dlg-nueva-int #ni-termo').compareDocumentPosition(document.querySelector('#dlg-nueva-int .ni-quien')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'Encima de «Con quién» (sin tener que bajar por la lista)');
  const labels = await page.$$eval('#ni-termo label', (xs) => xs.map((x) => x.innerText.trim()));
  ok(labels.join('|') === 'Todo en orden|Seguir de cerca|Necesita apoyo', `Tres opciones, sin ninguna marcada (${labels.join(', ')})`);
  ok((await page.locator('#ni-termo input:checked').count()) === 0, 'Nada marcado de entrada');
  await page.click('#ni-termo label.t-preocupa');
  ok(await page.isChecked('#ni-termo input[value="preocupa"]'), 'Se marca «Necesita apoyo»');
  await page.click('#ni-termo label.t-preocupa');
  ok(!(await page.isChecked('#ni-termo input[value="preocupa"]')), 'Tocándolo otra vez, se desmarca (es opcional)');
  await page.click('#ni-termo label.t-regular');
  if (await page.isVisible('#dlg-nueva-int [data-ni-otra]')) await page.click('#dlg-nueva-int [data-ni-otra]');
  await page.click('#ni-personas input[value="per_rita"]');
  await hasta(page, () => document.querySelector('#ni-termo-opt').textContent.includes('para las 2 personas'));
  ok((await page.isVisible('#ni-termo')) && (await page.isChecked('#ni-termo input[value="regular"]')), 'Con dos personas también sale, dice que vale para las dos y sigue lo marcado');
  await page.click('#dlg-nueva-int [data-ni-quitar="per_rita"]');
  await hasta(page, () => document.querySelector('#ni-termo-opt').textContent === '(opcional)');
  ok(await page.isChecked('#ni-termo input[value="regular"]'), 'Al volver a una, sigue lo marcado');
  await shot(page, 'seg-nueva');
  await page.click('#dlg-nueva-int .ni-pie button[type=submit]');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });
  const nueva = await q(page, async () => {
    const c = await import('./js/core/consultas.js');
    const i = c.interaccionesDe({ personaId: 'per_nil' })[0];
    return { id: i?.id, t: i?.data.termometro, hito: c.hitoNuevo('per_nil') };
  });
  ok(nueva.t === 'regular', `Se guarda «Seguir de cerca» en la interacción (${nueva.t})`);
  ok(nueva.hito === null, 'Y Nil deja de salir como «Día 30»');
  // Con dos personas, vale para las dos
  await q(page, async () => (await import('./js/views/interacciones.js')).openNuevaInteraccion({ hotelId: 'hot_1', personaId: 'per_rita' }));
  await page.waitForSelector('#dlg-nueva-int[open] #ni-termo:not([hidden])');
  await page.click('#ni-termo label.t-bien');
  await page.click('#dlg-nueva-int [data-ni-otra]');
  await page.click('#ni-personas input[value="per_oscar"]');
  await page.click('#dlg-nueva-int .ni-pie button[type=submit]');
  await page.waitForSelector('#dlg-nueva-int', { state: 'detached' });
  const dos = await q(page, async () => {
    const c = await import('./js/core/consultas.js');
    return { t: c.interaccionesDe({ personaId: 'per_oscar' })[0].data.termometro, rita: c.termometroDe('per_rita')?.valor, oscar: c.termometroDe('per_oscar')?.valor };
  });
  ok(dos.t === 'bien' && dos.rita === 'bien' && dos.oscar === 'bien', `Con dos personas, se guarda y vale para las dos (${JSON.stringify(dos)})`);
  // Detalle y edición
  await q(page, async (id) => (await import('./js/views/interacciones.js')).abrirInteraccion(id), nueva.id);
  await page.waitForSelector('#view .det-tags .termo');
  ok(limpio(await page.textContent('#view .det-tags .termo')) === 'Seguir de cerca', 'En el detalle, la etiqueta «Seguir de cerca»');
  const enLista = await q(page, (id) => document.querySelector(`.int-item[data-int="${id}"] .l1 .termo.t-regular`)?.textContent.trim(), nueva.id);
  ok(enLista === 'Seguir de cerca', `Y en la lista de Interacciones, con su punto de color en la primera línea (${enLista})`);
  const cuadra = await q(page, async () => {
    const { get } = await import('./js/core/store.js');
    const xs = [...document.querySelectorAll('.int-item[data-int]')];
    return xs.length > 1 && xs.every((x) => !!x.querySelector('.l1 .termo') === !!get(x.dataset.int)?.data.termometro) && xs.some((x) => !x.querySelector('.l1 .termo'));
  });
  ok(cuadra, 'Solo en las que tienen algo marcado');
  await page.click('#view [data-int-edit]');
  await page.waitForSelector('#dlg-editar-int[open]');
  ok((await page.isVisible('#dlg-editar-int #ni-termo')) && (await page.isChecked('#dlg-editar-int #ni-termo input[value="regular"]')), 'Al editar, sale con lo marcado');
  ok(await q(page, () => !!(document.querySelector('#dlg-editar-int #ni-termo').compareDocumentPosition(document.querySelector('#dlg-editar-int .ni-quien')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'Al editar, también encima de «Con quién»');
  await page.click('#dlg-editar-int #ni-termo label.t-preocupa');
  await hasta(page, async (id) => (await import('./js/core/store.js')).get(id).data.termometro === 'preocupa', nueva.id);
  ok(true, 'Y se cambia (se guarda solo)');
  await page.click('#dlg-editar-int .dlg-head [data-close]');
  await page.waitForSelector('#dlg-editar-int', { state: 'detached' });

  // ── Buscador de Interacciones ─────────────────────────────────────────────
  await page.goto(`${BASE}#interacciones`);
  await page.waitForSelector('#int-q');
  await page.fill('#int-q', 'TÚRNOS');
  await page.waitForSelector('.int-busq');
  const res = await page.$$eval('#int-res .int-item', (xs) => xs.map((x) => x.dataset.int));
  ok(res.join() === 'i_lola2,i_jordi', `«TÚRNOS» en Hotel Alfa, sin mirar tildes ni mayúsculas: la nota de Lola y la tarea de Jordi (${res})`);
  ok(limpio(await page.textContent('.int-busq')) === '2 resultados en Hotel Alfa · Buscar en todos los hoteles', `Dice cuántos y dónde (${limpio(await page.textContent('.int-busq'))})`);
  const l4 = await page.$$eval('#int-res .l4', (xs) => xs.map((x) => x.innerHTML));
  ok(l4.some((h) => h.startsWith('<b>Nota:</b>') && h.includes('<mark>turnos</mark>')) && l4.some((h) => h.startsWith('<b>Tarea:</b>') && h.includes('<mark>turnos</mark>')), 'Enseña el trozo de la nota o la tarea, con lo buscado resaltado');
  await shot(page, 'seg-buscar');
  await page.click('[data-busq-todos="1"]');
  const res2 = await page.$$eval('#int-res .int-item', (xs) => xs.map((x) => x.dataset.int));
  ok(res2.length === 3 && res2.includes('i_carla'), `«Buscar en todos los hoteles»: también la de Hotel Beta (${res2})`);
  ok(limpio(await page.textContent('#int-res [data-int="i_carla"] .l3')).startsWith('Hotel Beta'), 'Y cada una dice de qué hotel es');
  await page.fill('#int-q', 'ocupacion');
  const l2 = await page.$eval('#int-res .int-item .l2', (x) => x.innerHTML);
  ok(l2 === 'Previsión de <mark>ocupación</mark>', `En el asunto, resaltado aunque lleve tilde (${l2})`);
  await page.fill('#int-q', 'lola cocina');
  ok((await page.locator('#int-res .int-item').count()) >= 1 && (await page.$$eval('#int-res .int-item', (xs) => xs.every((x) => /lola/i.test(x.innerText)))), 'Varias palabras: tienen que estar todas');
  await page.fill('#int-q', 'zzz');
  ok(limpio(await page.textContent('.int-busq')).startsWith('Nada coincide con «zzz»'), 'Sin resultados, lo dice');
  await page.click('[data-busq-todos="0"]');
  ok(limpio(await page.textContent('.int-busq')).includes('en Hotel Alfa'), '«Solo en Hotel Alfa» vuelve al hotel');
  await page.fill('#int-q', '');
  ok((await page.locator('.int-busq').count()) === 0, 'Sin texto, la lista de siempre');

  // ── Añadir a Outlook ──────────────────────────────────────────────────────
  await q(page, async () => (await import('./js/views/comun.js')).openTarea('t_sin'));
  await page.waitForSelector('#dlg-tarea[open]');
  await page.click('#dlg-tarea [data-outlook]');
  ok(limpio(await page.textContent('#tr-err')) === 'Pon una fecha prevista para añadirla a Outlook.', 'Sin fecha prevista: pide ponerla');
  await page.click('#dlg-tarea [data-close]');
  await page.waitForSelector('#dlg-tarea', { state: 'detached' });
  await q(page, async () => (await import('./js/views/comun.js')).openTarea('t_jordi'));
  await page.waitForSelector('#dlg-tarea[open]');
  const [dlIcs] = await Promise.all([page.waitForEvent('download'), page.click('#dlg-tarea [data-outlook]')]);
  ok(dlIcs.suggestedFilename() === 'Revisar turnos de recepcion.ics', `Ordenador: se descarga el .ics con el nombre de la tarea (${dlIcs.suggestedFilename()})`);
  const ics = fs.readFileSync(await dlIcs.path(), 'utf8');
  const lin = ics.split('\r\n');
  const ymd = iso(5).replace(/-/g, '');
  ok(lin.includes(`DTSTART:${ymd}T090000`) && lin.includes(`DTEND:${ymd}T091500`), 'El día previsto a las 9:00, 15 minutos');
  ok(lin.includes('SUMMARY:Revisar turnos de recepción') && lin.includes('TRIGGER:-PT15M'), 'Título = la tarea, con aviso 15 minutos antes');
  const desc = ics.replace(/\r\n /g, '').split('\r\n').find((l) => l.startsWith('DESCRIPTION:Hotel'));
  ok(desc?.includes('Hotel: Hotel Alfa\\nCon: Jordi Puig (Jefe de recepción)\\nDe: Previsión de ocupación'), `Descripción: hotel, con quién y de qué interacción (${desc?.slice(0, 120)})`);
  ok(/BEGIN:VCALENDAR\r\n/.test(ics) && ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75), 'Formato iCalendar: CRLF y líneas de 75 octetos como mucho');
  await page.click('#dlg-tarea [data-close]');
  await page.waitForSelector('#dlg-tarea', { state: 'detached' });

  // ── Ajustes → Datos: fechas de carga ──────────────────────────────────────
  await q(page, async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'info' }));
  await page.waitForSelector('#dlg-ajustes[open] .aj-fechas-carga');
  const av = limpio(await page.textContent('.aj-fechas-carga'));
  ok(av.includes('Fechas «Desde» de una carga') && (av.match(/5 personas/g) || []).length === 2 && av.includes('columna «Desde»'), `Ajustes → Datos avisa de las 2 fechas de carga y cómo arreglarlo (${av.slice(0, 110)}…)`);
  await shot(page, 'seg-datos');

  // ── Excel: columna «Clave» ────────────────────────────────────────────────
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-ajustes', { state: 'detached' });
  await q(page, async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'carga' }));
  await page.waitForSelector('#dlg-ajustes[open] #aj-carga');
  const dlP = await descargarCon(page, '#aj-carga [data-plantilla="personas"]');
  const plantilla = path.join(TMP, dlP.suggestedFilename());
  await dlP.saveAs(plantilla);
  const pl = await q(
    page,
    async ([b64, nombre]) => {
      const X = await import('./js/core/xlsx.js');
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const l = await X.leerLibro(await (async () => { const O = await import('./js/core/office-cifrado.js'); return O.esOfficeCifrado(u8) ? (await O.descifrarOffice(u8, 'contraseña de prueba')).buffer : u8.buffer; })(), nombre);
      const h = l.hojas.find((x) => x.nombre === 'Personas');
      const cab = h.filas[0].map((x) => x?.v);
      const k = cab.indexOf('Clave');
      return { cab, claves: h.filas.slice(1).map((f) => `${f[1]?.v}:${f[k]?.v}`) };
    },
    [fs.readFileSync(plantilla).toString('base64'), path.basename(plantilla)],
  );
  ok(pl.cab.includes('Clave'), `Plantilla de personas con columna «Clave» (${pl.cab.join(', ')})`);
  ok(pl.claves.includes('Lola Gil:Sí') && pl.claves.includes('Rita Font:No'), 'Y cada persona con Sí o No');
  const csv = ['ID app;Nombre;Clave', 'per_rita;Rita Font;Sí', 'per_lola;Lola Gil;No', 'per_pere;Pere Camps;', 'per_xavi;Xavi Ros;Quizá'].join('\r\n');
  const archivo = path.join(TMP, 'personas.csv');
  fs.writeFileSync(archivo, csv, 'utf8');
  await page.setInputFiles('#aj-carga [data-carga-archivo]', archivo);
  await page.waitForSelector('#dlg-carga[open]');
  const prev = limpio(await page.locator('#dlg-carga [data-hoja="personas"]').innerText());
  ok(prev.includes('Clave: pon Sí o No (no se ha cambiado).'), 'Un valor que no se entiende: aviso y no se cambia');
  await page.click('#dlg-carga [data-aplicar]');
  await page.waitForSelector('#dlg-carga', { state: 'detached' });
  await page.waitForTimeout(200);
  const claves = await q(page, async () => {
    const s = await import('./js/core/store.js');
    return ['per_rita', 'per_lola', 'per_pere', 'per_xavi'].map((id) => `${id}:${!!s.get(id).data.clave}`).join(' ');
  });
  ok(claves === 'per_rita:true per_lola:false per_pere:true per_xavi:false', `Excel: Rita pasa a clave, Lola deja de serlo, Pere (vacía) sigue, Xavi (no se entiende) sigue igual (${claves})`);
  if (await page.locator('#dlg-ajustes[open]').count()) {
    await page.keyboard.press('Escape');
    await page.waitForSelector('#dlg-ajustes', { state: 'detached' });
  }
  await ctx.close();

  // ── Móvil: Outlook con dos vías y atajos del icono ────────────────────────
  const m = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true });
  const mp = await m.newPage();
  watchErrors(mp, errors);
  await mp.goto(BASE);
  await bienvenida(mp);
  await sembrar(mp);
  await elegirHotel(mp, 'hot_1');
  await mp.reload();
  await mp.waitForSelector('.toca');
  await shot(mp, 'seg-movil-hotel');
  await q(mp, async () => (await import('./js/views/comun.js')).openTarea('t_jordi'));
  await mp.waitForSelector('#dlg-tarea[open]');
  await mp.click('#dlg-tarea [data-outlook]');
  await mp.waitForSelector('#dlg-outlook[open]');
  ok((await mp.isVisible('#dlg-outlook [data-ics]')) && (await mp.isVisible('#dlg-outlook [data-web]')), 'Móvil: elegir entre el .ics y Outlook web');
  const href = await mp.getAttribute('#dlg-outlook [data-web]', 'href');
  const u = new URL(href);
  ok(u.host === 'outlook.office.com' && u.searchParams.get('subject') === 'Revisar turnos de recepción' && /T09:00:00[+-]\d\d:\d\d$/.test(u.searchParams.get('startdt')) && /T09:15:00/.test(u.searchParams.get('enddt')), `Outlook web con el evento relleno, a las 9:00 con su zona (${u.searchParams.get('startdt')})`);
  ok(u.searchParams.get('body').startsWith('Hotel: Hotel Alfa\nCon: Jordi Puig'), 'Y la descripción');
  await shot(mp, 'seg-movil-outlook');
  const [dlM] = await Promise.all([mp.waitForEvent('download'), mp.click('#dlg-outlook [data-ics]')]);
  ok(dlM.suggestedFilename().endsWith('.ics'), 'El .ics también se puede descargar en el móvil');
  await mp.waitForSelector('#dlg-outlook', { state: 'detached' });
  await mp.click('#dlg-tarea [data-close]');
  await mp.waitForSelector('#dlg-tarea', { state: 'detached' });

  const man = await (await mp.request.get(new URL('manifest.webmanifest', BASE).href)).json();
  ok(man.shortcuts?.map((s) => `${s.name}=${s.url}`).join(' | ') === 'Nueva interacción=./?atajo=interaccion | Registrar visita=./?atajo=visita | Reportes=./?atajo=reportes', `Atajos del icono en el manifiesto (${man.shortcuts?.map((s) => s.name).join(', ')})`);
  await mp.goto(`${BASE}?atajo=interaccion`);
  await mp.waitForSelector('#dlg-nueva-int[open]');
  ok(!mp.url().includes('atajo'), 'Atajo «Nueva interacción»: abre la pantalla y se quita de la dirección');
  await mp.goto(`${BASE}?atajo=visita`);
  await hasta(mp, async () => (await import('./js/core/consultas.js')).ultimaVisita('hot_1').dias === 0);
  ok(limpio(await mp.textContent('.toast')).includes('Visita a Hotel Alfa registrada'), 'Atajo «Registrar visita» con el hotel elegido: la registra (y se puede deshacer)');
  await mp.goto(`${BASE}?atajo=visita`);
  await mp.waitForSelector('.toast');
  ok(limpio(await mp.textContent('.toast')).includes('ya está registrada'), 'Otra vez el mismo día: dice que ya está');
  await elegirHotel(mp, null);
  await mp.goto(`${BASE}?atajo=visita`);
  await mp.waitForSelector('#dlg-elegir[open]');
  ok(true, 'Sin hotel elegido: abre la lista para elegirlo');
  await m.close();

  ok(errors.length === 0, `Sin errores en la consola${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
