// Reportes (v0.14.0): situación a hoy, actividad semanal y mensual y género, con su configuración (que viaja al
// sincronizar), el ánimo como sección «Solo para ti», periodo con flechas, ámbito, imprimir o PDF, copiar texto,
// compartir en el móvil y atajo del icono.
// Uso: node tests/reportes.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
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
async function bienvenida(page, disp = 'Pruebas') {
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', 'Ana');
  await page.fill('#bv-disp', disp);
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
}
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
async function hasta(page, fn, arg) {
  for (let i = 0; i < 160; i++) {
    if (await page.evaluate(fn, arg)) return true;
    await page.waitForTimeout(50);
  }
  throw new Error(`Tiempo agotado esperando: ${fn}`);
}
const q = (page, fn, arg) => page.evaluate(fn, arg);

// ── Fechas (todo relativo a hoy, para que valga cualquier día) ──────────────
const loc = (d) => d.toLocaleDateString('sv-SE');
const parse = (s) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
const mas = (s, n) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return loc(d);
};
const menosAnios = (s, n) => `${Number(s.slice(0, 4)) - n}${s.slice(4)}`;
const HOY = loc(new Date());
const LUNES = mas(HOY, -((parse(HOY).getDay() + 6) % 7));
const LUNES_ANT = mas(LUNES, -7);
const LUNES_PROX = mas(LUNES, 7);
const mesRel = (n) => {
  const d = parse(HOY);
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  return loc(d).slice(0, 7);
};
const M1 = mesRel(-1); // el mes siguiente al del reporte mensual: «lo que viene»
const M2 = mesRel(-2); // el mes del reporte mensual (entero en el pasado, sin las cosas de las últimas semanas)
const M3 = mesRel(-3); // su mes anterior (la comparación)
const ultimoDia = (mes) => new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate();
const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (mes) => `${MESES[Number(mes.slice(5)) - 1].replace(/^./, (c) => c.toUpperCase())} ${mes.slice(0, 4)}`;
const neutro = (anios) => menosAnios(mas(HOY, -150), anios); // un «desde» cuyo aniversario no cae ni este mes ni el que viene

// Nombres inventados.
// Hotel Alfa (foco): Marta (dirección), Lola (clave, me preocupa), Nil (llega al día 30 la semana próxima) y Jordi
// (sin contacto desde hace 170 días). Hotel Beta: Carla (clave, aniversario la semana próxima), Xavi (clave, nunca
// visto, aniversario el mes después del reporte mensual) y Rita (día 60 ese mismo mes). Oficina Central (centro): Eva.
// Género: Marta, Lola y Carla, mujeres; Nil, Jordi y Xavi, hombres; Rita y Eva, sin indicar.
// Ánimo: Lola, bien (M3) → regular (M2) → me preocupa (esta semana); Marta, regular (M2) → bien (esta semana).
const F = {
  HOY, LUNES, LUNES_ANT, LUNES_PROX, M1, M2, M3,
  marta: neutro(7), lola: neutro(4), jordi: neutro(5), eva: neutro(8), carlaFake: neutro(2),
  nil: mas(mas(LUNES_PROX, 1), -30),
  carla: menosAnios(mas(LUNES_PROX, 3), 3),
  xavi: menosAnios(`${M1}-20`, 2),
  rita: mas(`${M1}-10`, -60),
  jordiVisto: mas(HOY, -170),
  manana: mas(HOY, 1),
  vencida: mas(HOY, -5),
  proxMie: mas(LUNES_PROX, 2),
};

const sembrar = (page) =>
  page.evaluate(async (F) => {
    const s = await import('./js/core/store.js');
    await s.save('hotel', 'hot_1', { codigo: '101', nombre: 'Hotel Alfa', marca: '', foco: true, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_2', { codigo: '202', nombre: 'Hotel Beta', marca: '', foco: false, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_9', { codigo: '900', nombre: 'Oficina Central', marca: '', tipo: 'centro', foco: false, contexto: '', ubicacion: null });
    const per = async (id, nombre, hotelId, puesto, desde, extra = {}, departamento = '') => {
      await s.save('persona', id, { nombre, contacto: '', contexto: '', ...extra });
      await s.save('asignacion', null, { personaId: id, hotelId, puesto, departamento, desde, hasta: '' });
    };
    await per('per_m', 'Marta Soler', 'hot_1', 'Directora de hotel', F.marta, { genero: 'mujer' });
    await per('per_l', 'Lola Gil', 'hot_1', 'JEFA DE COCINA', F.lola, { clave: true, genero: 'mujer' }, 'Cocina');
    await per('per_n', 'Nil Soto', 'hot_1', 'F&B manager', F.nil, { genero: 'hombre' }, 'Alimentos y bebidas');
    await per('per_j', 'Jordi Puig', 'hot_1', 'Jefe de recepción', F.jordi, { genero: 'hombre' }, 'Recepción');
    await per('per_c', 'Carla Vidal', 'hot_2', 'Chief engineer', F.carla, { clave: true, genero: 'mujer' }, 'mantenimiento');
    await per('per_x', 'Xavi Ros', 'hot_2', 'Jefe de sala', F.xavi, { clave: true, genero: 'hombre' }, 'ALIMENTOS Y BEBIDAS');
    await per('per_r', 'Rita Font', 'hot_2', 'Revenue manager', F.rita, {}, 'Revenue');
    await per('per_e', 'Eva Ruiz', 'hot_9', 'Directora general', F.eva);
    const int = (id, fecha, hotelId, personaIds, tipo = 'Individual', titulo = '', termometro = '') =>
      s.save('interaccion', id, { fecha, hora: '10:00', hotelId, personaIds, tipo, titulo, registradoPor: 'Ana', termometro });
    // Esta semana (el lunes nunca es futuro) y la anterior
    await int('v_w', F.LUNES, 'hot_1', [], 'Visita');
    await int('v_lw', F.LUNES_ANT, 'hot_2', [], 'Visita');
    await int('i_w1', F.LUNES, 'hot_1', ['per_l'], 'Individual', 'Turnos de cocina', 'preocupa');
    await int('i_w2', F.LUNES, 'hot_1', ['per_m', 'per_n'], 'Briefing', 'Previsión de ocupación', 'bien');
    await int('i_w3', F.LUNES, 'hot_9', ['per_e'], 'Otro', 'Comité de dirección');
    await int('i_lw', F.LUNES_ANT, 'hot_2', ['per_c'], 'Individual', 'Plan de mantenimiento');
    await int('i_old', F.jordiVisto, 'hot_1', ['per_j'], 'Individual');
    await int('i_fut', F.manana, 'hot_2', ['per_x'], 'Individual', 'Cosa de mañana');
    // El mes del reporte mensual (M2) y su anterior (M3)
    await int('vm1', `${F.M2}-03`, 'hot_1', [], 'Visita');
    await int('vm2', `${F.M2}-20`, 'hot_1', [], 'Visita');
    await int('vm3', `${F.M2}-25`, 'hot_2', [], 'Visita');
    await int('im1', `${F.M2}-03`, 'hot_1', ['per_l'], 'Individual', 'Revisión de turnos', 'regular');
    await int('im2', `${F.M2}-03`, 'hot_1', ['per_m'], 'Briefing', '', 'regular');
    await int('im3', `${F.M2}-12`, 'hot_2', ['per_c'], 'Individual', 'Seguimiento de obra');
    await int('im4', `${F.M3}-05`, 'hot_1', ['per_l'], 'Individual', '', 'bien');
    await s.save('nota', null, { interaccionId: 'im1', texto: 'Turnos de verano muy justos en cocina.', registradoPor: 'Ana' });
    const tarea = (id, interaccionId, descripcion, fechaPrevista, estado = 'pendiente', fechaFin = '') =>
      s.save('tarea', id, { interaccionId, descripcion, fechaPrevista, estado, fechaFin, registradoPor: 'Ana' });
    await tarea('t_v', 'i_w1', 'Pedir refuerzo para cocina', F.vencida);
    await tarea('t_next', 'i_w2', 'Revisar turnos de recepción', F.proxMie);
    await tarea('t_c1', 'i_w3', 'Enviar plan de formación', F.LUNES, 'completada', F.LUNES);
    await tarea('t_c2', 'im3', 'Cerrar presupuesto de obra', `${F.M2}-10`, 'completada', `${F.M2}-15`);
    await tarea('t_nm', 'im1', 'Preparar evaluación anual', `${F.M1}-15`);
    // Indicadores de M2 (cierre) y M3
    const D = { hot_1: { absentismo: [4.0, 4.6] }, hot_2: { absentismo: [5.2, 5.0] }, bcn: { absentismo: [4.7, 4.9] } };
    for (const [h, inds] of Object.entries(D))
      for (const [indicador, [a, b]] of Object.entries(inds)) {
        await s.save('indicador', null, { hotelId: h, indicador, periodo: F.M3, valor: a, cierre: true, fechaCorte: '' });
        await s.save('indicador', null, { hotelId: h, indicador, periodo: F.M2, valor: b, cierre: true, fechaCorte: '' });
      }
    const I = await import('./js/core/indicadores.js');
    await I.ajustar('absentismo', { objetivo: 4.5 });
  }, F);

const elegirHotel = (page, id) => page.evaluate(async (id) => (await import('./js/contexto.js')).elegirHotel(id), id);
const doc = (page) => page.textContent('#rep-doc').then(limpio);
const sec = (page, id) => page.$eval(`#rep-doc [data-sec="${id}"]`, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);
const tipo = async (page, t) => {
  await page.click(`#dlg-reportes .rep-tipos input[value="${t}"]`, { force: true });
  await hasta(page, (t) => document.querySelector('#rep-doc h1')?.textContent && document.querySelector(`#dlg-reportes input[value="${t}"]`).checked, t);
};
const cifra = (page, l) =>
  page.$$eval('#rep-doc [data-sec="cifras"] .rep-cifra', (xs, l) => {
    const x = xs.find((c) => c.querySelector('span').textContent === l);
    return x ? { v: x.querySelector('b').textContent, d: x.querySelector('.d')?.textContent || '' } : null;
  }, l);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(BASE);
  await bienvenida(page);
  await sembrar(page);
  await page.reload();
  await page.waitForSelector('.per-row');

  // ── Núcleo ────────────────────────────────────────────────────────────────
  const n = await q(page, async (F) => {
    const r = await import('./js/core/reportes.js');
    const sem = r.periodo('semanal', F.HOY);
    const mes = r.periodo('mensual', F.M2);
    return {
      sem, mes,
      prev: r.moverPeriodo('semanal', F.HOY, -1),
      mesPrev: r.moverPeriodo('mensual', F.M2, -1),
      cfg: r.configReporte('hoy'),
      hoy: r.periodo('hoy'),
      hoyMover: r.moverPeriodo('hoy', F.HOY, -1),
      cfgM: r.configReporte('mensual'),
      cifSem: r.cifras(sem.desde, sem.hasta),
      cifM2: r.cifras(mes.desde, mes.hasta),
      cifM3: r.cifras(`${F.M3}-01`, `${F.M3}-28`),
      cobAlfa: r.cobertura('hot_1', mes.desde, mes.hasta),
      cobBeta: r.cobertura('hot_2', mes.desde, mes.hasta),
      cobCentro: r.cobertura('hot_9', mes.desde, mes.hasta),
      maxSin: r.maxSinVisita('hot_1', mes.desde, mes.hasta),
      etiq: r.periodo('semanal', '2026-12-30').etiqueta,
      etiq2: r.periodo('semanal', '2026-12-23').etiqueta,
      nombreSec: r.nombreSeccion('mensual', 'cobertura'),
    };
  }, F);
  ok(n.sem.desde === LUNES && n.sem.hasta === mas(LUNES, 6) && n.sem.actual && !n.sem.futuro, `Semanal: de lunes a domingo, la de hoy (${n.sem.etiqueta})`);
  ok(n.prev === LUNES_ANT && n.mesPrev === M3, 'Las flechas mueven una semana o un mes');
  ok(n.etiq === 'Semana del 28 dic 2026 al 3 ene 2027' && n.etiq2 === 'Semana del 21 al 27 dic 2026', 'Etiqueta de la semana, también entre dos años');
  ok(n.mes.desde === `${M2}-01` && n.mes.hasta === `${M2}-${ultimoDia(M2)}` && !n.mes.actual, 'Mensual: del día 1 al último del mes');
  ok(JSON.stringify(n.cfg) === JSON.stringify({ situacion: true, animo: true, personas: true, pendiente: true, indicadores: true, anio: true }), `A hoy de serie: todo (${JSON.stringify(n.cfg)})`);
  ok(n.cfgM.comparacion && n.cfgM.cobertura && n.cfgM.indicadores && n.cfgM.animo && !n.cfgM.claveSin && !n.cfgM.interacciones, 'Mensual de serie: comparación, cobertura, indicadores y ánimo (clave sin contacto e interacciones, no)');
  ok(n.hoy.desde === `${HOY.slice(0, 4)}-01-01` && n.hoy.hasta === HOY && n.hoy.actual && /^A \d{1,2} \S+ \d{4}$/.test(n.hoy.etiqueta) && n.hoyMover === HOY, `A hoy: hoy (y el año, del 1 de enero), sin moverse (${n.hoy.etiqueta})`);
  ok(JSON.stringify(n.cifSem) === JSON.stringify({ visitas: 1, interacciones: 3, personas: 4 }), `Cifras de la semana: 1 visita, 3 interacciones, 4 personas; lo de mañana no cuenta (${JSON.stringify(n.cifSem)})`);
  ok(JSON.stringify(n.cifM2) === JSON.stringify({ visitas: 3, interacciones: 3, personas: 3 }), `Cifras de un mes pasado (${JSON.stringify(n.cifM2)})`);
  ok(n.cifM3.visitas === 0 && n.cifM3.interacciones === 1 && n.cifM3.personas === 1, 'Y las de su mes anterior');
  ok(n.cobAlfa.total === 4 && n.cobAlfa.dentro === 2 && n.cobAlfa.pct === 50, `Cobertura: personas vistas dentro de su umbral a fin de mes (${n.cobAlfa.dentro} de ${n.cobAlfa.total})`);
  ok(n.cobBeta.dentro === 1 && n.cobBeta.total === 3 && n.cobBeta.maxSinVisita === ultimoDia(M2) - 25, `Hotel Beta: 1 de 3 y ${n.cobBeta.maxSinVisita} días seguidos sin visita (de su única visita a fin de mes)`);
  ok(n.maxSin === 16 && n.cobAlfa.maxSinVisita === 16, `Máximo de días seguidos sin visita: 16 (entre el 3 y el 20; antes de la primera visita no cuenta) (${n.maxSin})`);
  ok(n.cobCentro.maxSinVisita === null && n.cobCentro.total === 1, 'El centro de operaciones no se visita');
  ok(n.nombreSec.startsWith('Cobertura'), 'Nombre de cada sección para «Configurar» y la sincronización');

  // ── Botón y diálogo (escritorio) ──────────────────────────────────────────
  ok((await page.isVisible('.top .rep-btn')) && (await page.isVisible('.top #me')) && (await page.isVisible('.top .rueda')), 'Escritorio: el icono de Reportes junto a la ruedecita, y la inicial se queda');
  const orden = await q(page, () => [...document.querySelector('.rep-btn').parentElement.children].map((e) => e.id || e.className.split(' ').pop()).join(' '));
  ok(/me rep-btn rueda$/.test(orden), `Orden: inicial, Reportes, ruedecita (${orden})`);
  await page.click('.top .rep-btn');
  await page.waitForSelector('#dlg-reportes[open] #rep-doc h1');
  ok((await q(page, () => document.querySelector('#dlg-reportes input[name=rep-tipo]:checked').value)) === 'semanal', 'Se abre en el semanal');
  ok(!(await page.isVisible('[data-rep-compartir]')), 'En el escritorio no hay «Compartir»');
  ok(!(await page.isVisible('#rep-config')), 'La configuración, escondida');
  ok(limpio(await page.textContent('#rep-periodo')) === n.sem.etiqueta && (await page.isDisabled('[data-rep-mover="1"]')), 'Periodo: la semana de hoy, y no se puede ir a la siguiente');
  ok((await page.inputValue('#rep-ambito')) === '', 'Sin hotel elegido: todos los hoteles');
  const d1 = await doc(page);
  ok(d1.includes('Actividad semanal') && d1.includes(`${n.sem.etiqueta} · en curso · Todos los hoteles`), 'Título y subtítulo: semana en curso y ámbito');
  const v = await cifra(page, 'Visitas');
  const it = await cifra(page, 'Interacciones');
  const pd = await cifra(page, 'Personas distintas');
  ok(v?.v === '1' && it?.v === '3' && pd?.v === '4' && !v.d, 'Cifras de la semana en la página (sin comparación en el semanal)');
  ok((await sec(page, 'cifras')).includes('Semana en curso: hasta hoy.'), 'Avisa de que la semana está en curso');
  const vis = await sec(page, 'visitas');
  ok(vis.startsWith('Visitas · 1') && vis.includes('Hotel Alfa'), `Visitas: qué hotel y qué día (${vis})`);
  const ph = await sec(page, 'hoteles');
  ok(
    ph.includes('Hotel Alfa 2 interacciones · 1 visita Viste a: Lola Gil, Marta Soler, Nil Soto') && ph.includes('Oficina Central 1 interacción Viste a: Eva Ruiz') && !ph.includes('Hotel Beta'),
    'Por hotel: interacciones, visitas y a quién viste (sin los hoteles sin actividad)',
  );
  const ta = await sec(page, 'tareas');
  ok(ta.includes('Cerradas · 1') && ta.includes('Enviar plan de formación') && ta.includes('Vencidas, a día de hoy · 2') && ta.includes('Pedir refuerzo para cocina'), 'Tareas: cerradas en la semana y vencidas a día de hoy');
  ok((await page.$$eval('#rep-doc [data-sec="tareas"] li.mal', (xs) => xs.length)) === 2, 'Las vencidas, en rojo');
  const vi = await sec(page, 'viene');
  ok(vi.startsWith('Lo que viene la semana próxima'), 'Lo que viene la semana próxima');
  ok(vi.includes('Revisar turnos de recepción'), 'Tareas que vencen la semana próxima');
  ok(vi.includes('Día 30 · Nil Soto'), 'Quién llega al día 30, 60 o 90');
  ok(vi.includes('Carla Vidal ★ · 3 años en Hotel Beta'), 'Aniversarios de la semana próxima');
  ok(!(await sec(page, 'interacciones')), 'La lista de interacciones no sale de serie');
  const an = await sec(page, 'animo');
  ok(an.startsWith('Ánimo Solo para ti') && an.includes('A hoy 2 bien · 0 regular · 1 me preocupa · 5 sin marcar'), `Ánimo (Solo para ti): cómo acaba la semana (${an})`);
  ok(/Empeoran · 1 Lola Gil ★ Jefa de cocina · Hotel Alfa · Regular → Me preocupa · \S+ \d+ \S+ Mejoran · 1 Marta Soler Directora de hotel · Hotel Alfa · Regular → Bien/.test(an), 'Quién empeora y quién mejora en la semana (Nil, marcado por primera vez y bien, no sale)');
  ok(an.includes('Te preocupan · 1 Lola Gil ★') && (await page.$$eval('#rep-doc [data-sec="animo"] li.mal', (xs) => xs.length)) === 2 && (await page.$$eval('#rep-doc [data-sec="animo"] li.ok', (xs) => xs.length)) === 1, 'Y quién te preocupa; empeora y preocupa, en rojo; mejora, en verde');
  ok(!d1.includes('Cosa de mañana') && limpio(await page.textContent('#rep-doc .rep-pie')).endsWith('· Ana'), 'Lo de mañana no sale; al pie, la fecha y quién lo genera');
  await shot(page, 'rep-semanal');

  // Ámbito: un hotel
  await page.selectOption('#rep-ambito', 'hot_1');
  await hasta(page, () => document.querySelector('#rep-doc .rep-sub').textContent.includes('Hotel Alfa'));
  ok((await cifra(page, 'Interacciones'))?.v === '2' && (await cifra(page, 'Personas distintas'))?.v === '3', 'Con un hotel, solo lo suyo');
  ok(!(await sec(page, 'hoteles')).includes('Oficina Central') && (await sec(page, 'tareas')).includes('Vencidas, a día de hoy · 2'), 'Por hotel y tareas, solo de ese hotel');
  await page.selectOption('#rep-ambito', '');

  // Semana anterior
  await page.click('[data-rep-mover="-1"]');
  await hasta(page, (e) => document.querySelector('#rep-periodo').textContent !== e, n.sem.etiqueta);
  ok(!(await page.isDisabled('[data-rep-mover="1"]')), 'En la semana anterior ya se puede volver a la siguiente');
  ok((await cifra(page, 'Visitas'))?.v === '1' && (await cifra(page, 'Interacciones'))?.v === '1' && (await sec(page, 'visitas')).includes('Hotel Beta'), 'La semana anterior: su visita y su interacción');
  ok(!(await doc(page)).includes('en curso'), 'Una semana pasada no está «en curso»');
  await page.click('[data-rep-mover="1"]');
  await hasta(page, (e) => document.querySelector('#rep-periodo').textContent === e, n.sem.etiqueta);

  // Se pone al día solo
  await q(page, async (F) => (await import('./js/core/store.js')).save('interaccion', 'i_nueva', { fecha: F.LUNES, hora: '12:00', hotelId: 'hot_2', personaIds: ['per_x'], tipo: 'Individual', titulo: 'Una más', registradoPor: 'Ana' }), F);
  await hasta(page, () => [...document.querySelectorAll('#rep-doc .rep-cifra')].some((c) => c.querySelector('span').textContent === 'Interacciones' && c.querySelector('b').textContent === '4'));
  ok(true, 'Si cambian los datos con el reporte abierto, la vista previa se pone al día');
  await q(page, async () => (await import('./js/core/store.js')).remove('i_nueva'));
  await hasta(page, () => [...document.querySelectorAll('#rep-doc .rep-cifra')].some((c) => c.querySelector('span').textContent === 'Interacciones' && c.querySelector('b').textContent === '3'));

  // ── Mensual (un mes pasado, con comparación) ──────────────────────────────
  await tipo(page, 'mensual');
  ok((await page.isDisabled('[data-rep-mover="1"]')) && limpio(await page.textContent('#rep-periodo')).length > 0, 'Mensual: el mes de hoy, sin ir al siguiente');
  await page.click('[data-rep-mover="-1"]');
  await page.click('[data-rep-mover="-1"]');
  await hasta(page, (m) => document.querySelector('#rep-doc .rep-sub').textContent.toLowerCase().includes(m), ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(M2.slice(5)) - 1]);
  const vsM3 = `vs ${MESES_C[Number(M3.slice(5)) - 1]}`;
  const cv = await cifra(page, 'Visitas');
  const ci = await cifra(page, 'Interacciones');
  const cp = await cifra(page, 'Personas distintas');
  ok(cv?.v === '3' && cv.d === `▲ 3 ${vsM3}` && ci?.v === '3' && ci.d === `▲ 2 ${vsM3}` && cp?.d === `▲ 2 ${vsM3}`, `Comparación con el mes anterior (▲▼) (${cv?.d} · ${ci?.d} · ${cp?.d})`);
  const cifL = await page.$$eval('#rep-doc .rep-cifra', (xs) => xs.length);
  ok(cifL === 3 && !(await cifra(page, 'Tareas creadas')) && !(await cifra(page, 'Tareas cerradas')), `Cifras: solo visitas, interacciones y personas, sin tareas creadas ni cerradas (${cifL})`);
  const cob = await page.$$eval('#rep-doc [data-sec="cobertura"] tbody tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim()).join('|')));
  ok(cob[0] === 'Oficina Central|0 %|0 de 1|no se visita', `Cobertura del centro: sin visitas que contar (${cob[0]})`);
  ok(cob[1] === 'Hotel Alfa|50 %|2 de 4|16 días' && cob[2] === `Hotel Beta|33 %|1 de 3|${ultimoDia(M2) - 25} días`, `Cobertura por hotel: % a tiempo y máximo sin visita (${cob.slice(1).join(' / ')})`);
  ok((await page.$$eval('#rep-doc [data-sec="cobertura"] td.mal', (xs) => xs.map((x) => x.textContent))).join('|') === '0 %|16 días|33 %', 'En rojo: menos del 50 % y más de 15 días sin visita');
  const ind = await page.$$eval('#rep-doc [data-sec="indicadores"] tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim()).join('|')));
  ok(ind[0] === 'Indicador|Total BCN|Objetivo|Mes anterior' && ind.some((r) => r.startsWith('Absentismo|4,9') && r.includes('|4,5') && r.endsWith('|4,7 %')), `Indicadores del mes: total BCN frente al objetivo (${ind.join(' / ')})`);
  ok((await sec(page, 'indicadores')).includes('Cierre de mes.'), 'Dice si es cierre o provisional');
  const vm = await sec(page, 'viene');
  const mesM1 = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(M1.slice(5)) - 1];
  ok(vm.startsWith(`Lo que viene en ${mesM1}`) && vm.includes('Preparar evaluación anual') && vm.includes('Día 60 · Rita Font') && vm.includes('Xavi Ros ★ · 2 años en Hotel Beta'), 'Lo que viene el mes próximo: tareas, días 30/60/90 y aniversarios');
  ok((await sec(page, 'tareas')).includes('Cerrar presupuesto de obra'), 'Tareas cerradas en el mes');
  const anM = await page.$$eval('#rep-doc [data-sec="animo"] tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim()).join('|')));
  ok(
    anM.join(' / ') === 'Hotel|Bien|Regular|Me preocupa|Sin marcar / Oficina Central|0|0|0|1 / Hotel Alfa|0 ▼1|2 ▲2|0|2 / Hotel Beta|0|0|0|3 / Total BCN|0 ▼1|2 ▲2|0|6',
    `Ánimo del mes: el semáforo por hotel a fin de mes, con ▲▼ frente al mes anterior y total (${anM.join(' / ')})`,
  );
  ok((await page.$$eval('#rep-doc [data-sec="animo"] td.mal', (xs) => xs.length)) === 2, 'Menos «bien» que el mes anterior, en rojo');
  const anMt = await sec(page, 'animo');
  ok(/Empeoran · 1 Lola Gil ★ .*Bien → Regular .*Mejoran · 0 Nadie\. Te preocupan a \d+ \S+( \d{4})? · 0 Nadie\./.test(anMt), `En un mes pasado: quién empeora y quién te preocupaba al acabar el mes (${anMt})`);
  await shot(page, 'rep-mensual');

  // ── A hoy ─────────────────────────────────────────────────────────────────
  await tipo(page, 'hoy');
  ok((await page.inputValue('#rep-ambito')) === '' && limpio(await page.textContent('#rep-periodo')) === n.hoy.etiqueta, `A hoy: todos los hoteles y la fecha de hoy (${n.hoy.etiqueta})`);
  ok((await page.isHidden('[data-rep-mover="-1"]')) && (await page.isHidden('[data-rep-mover="1"]')), 'Sin flechas de periodo: es una foto de hoy');
  ok((await doc(page)).includes(`Situación a hoy ${n.hoy.etiqueta} · Todos los hoteles`), 'Título y subtítulo');
  const sit = await page.$$eval('#rep-doc [data-sec="situacion"] tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim()).join('|')));
  ok(sit[0] === 'Hotel|Última visita|Cobertura|Vencidas' && sit[1] === 'Oficina Central|no se visita|100 %|0', `Con todos: una fila por hotel (${sit.slice(0, 2).join(' / ')})`);
  ok(/^Hotel Alfa\|(hoy|ayer|hace \d días)\|75 %\|2$/.test(sit[2]) && /^Hotel Beta\|hace \d+ días\|33 %\|0$/.test(sit[3]), `Última visita, cobertura a hoy y tareas vencidas (${sit.slice(2).join(' / ')})`);
  ok((await page.$$eval('#rep-doc [data-sec="situacion"] td.mal', (xs) => xs.map((x) => x.textContent).join('|'))) === '2|33 %', 'En rojo: vencidas y cobertura por debajo del 50 %');
  const anH = await page.$$eval('#rep-doc [data-sec="animo"] tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim()).join('|')));
  ok(anH.includes('Hotel Alfa|2|0|1|1') && anH.includes('Total BCN|2|0|1|5') && (await sec(page, 'animo')).includes('Te preocupan · 1 Lola Gil'), `Ánimo: el semáforo de cada hotel y quién te preocupa (${anH.join(' / ')})`);
  const peT = await sec(page, 'personas');
  ok(peT.includes('Personas clave sin contacto · 1 Xavi Ros ★ Jefe de sala · Hotel Beta · sin contacto') && !/A quién te toca ver · \d+ .*Xavi Ros/.test(peT), `Personas clave sin contacto (y no se repiten en «A quién te toca ver») (${peT})`);
  ok(peT.includes('Aniversarios de los próximos 30 días · 1 Carla Vidal ★ Hotel Beta · 3 años'), 'Aniversarios de los próximos 30 días');
  ok((await sec(page, 'anio')).startsWith(`El año ${HOY.slice(0, 4)} hasta hoy`) && (await page.$$eval('#rep-doc [data-sec="anio"] .rep-cifra', (xs) => xs.length)) === 3, 'El año hasta hoy: visitas, interacciones y personas');
  const ib = await page.$$eval('#rep-doc [data-sec="indicadores"] tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim()).join('|')));
  ok(ib[0] === `Indicador|Total BCN · ${MESES_C[Number(M2.slice(5)) - 1]}|Objetivo|Año ${M2.slice(0, 4)}` && ib[1].startsWith('Absentismo|4,9 %|4,5 %|'), `Indicadores con todos: el total BCN del último mes cargado (${ib.join(' / ')})`);
  await shot(page, 'rep-hoy');

  await page.selectOption('#rep-ambito', 'hot_1');
  await hasta(page, () => document.querySelector('#rep-doc .rep-sub').textContent.includes('Hotel Alfa'));
  const cab = await sec(page, 'situacion');
  ok(cab.startsWith('El hotel') && cab.includes('Dirige Marta Soler') && /Última visita \d+ \S+ \((hoy|ayer|hace \d días)\)/.test(cab) && cab.includes('Cobertura a hoy 75 % · 3 de 4 vistas dentro de su umbral'), `Un hotel: quién lo dirige, última visita y cobertura a hoy (${cab})`);
  ok((await sec(page, 'animo')).includes('Lo último marcado 2 bien · 0 regular · 1 me preocupa · 1 sin marcar'), 'Ánimo del hotel');
  const pe = await sec(page, 'personas');
  ok(pe.includes('A quién te toca ver · 1 Jordi Puig Jefe de recepción · hace 170 días'), 'Personas: a quién te toca ver, con su puesto');
  ok(/Primeros 90 días · 1 Nil Soto F&B manager · día \d+ de 90/.test(pe) && pe.includes('Personas clave sin contacto · 0'), `Primeros 90 días (${pe})`);
  const pen = await sec(page, 'pendiente');
  ok(pen.startsWith('Lo pendiente · 3 (2 vencidas)') && pen.includes('Pedir refuerzo para cocina') && pen.includes('Revisar turnos de recepción'), `Lo pendiente del hotel (${pen})`);
  const penO = await page.$$eval('#rep-doc [data-sec="pendiente"] li', (xs) => xs.map((x) => x.className));
  ok(penO.join(' ') === 'mal mal ', 'Las vencidas, primero y en rojo');
  const ih = await page.$$eval('#rep-doc [data-sec="indicadores"] tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim()).join('|')));
  const anio = M3.slice(0, 4) === M2.slice(0, 4) ? '4,3 %' : '4,6 %';
  ok(ih[0] === `Indicador|Último · ${MESES_C[Number(M2.slice(5)) - 1]}|Objetivo|Total BCN|Año ${M2.slice(0, 4)}` && ih[1] === `Absentismo|4,6 %|4,5 %|4,9 %|${anio}`, `Indicadores de un hotel: último dato, objetivo, total BCN y el año (${ih.join(' / ')})`);
  ok((await page.$$eval('#rep-doc [data-sec="indicadores"] td.mal', (xs) => xs.length)) === 1 && (await sec(page, 'indicadores')).includes('(cierre de mes)'), 'El dato que no llega al objetivo, en rojo; y si es cierre o provisional');
  await page.selectOption('#rep-ambito', 'hot_9');
  await hasta(page, () => document.querySelector('#rep-doc .rep-sub').textContent.includes('Oficina Central'));
  const cc9 = await sec(page, 'situacion');
  ok(cc9.startsWith('Centro de operaciones') && cc9.includes('Dirige el centro Eva Ruiz') && !cc9.includes('Última visita'), 'Centro de operaciones: sin visitas');
  await page.selectOption('#rep-ambito', 'hot_1');
  await hasta(page, () => document.querySelector('#rep-doc .rep-sub').textContent.includes('Hotel Alfa'));

  // ── Configurar ────────────────────────────────────────────────────────────
  await page.click('[data-rep-config]');
  await page.waitForSelector('#rep-config:not([hidden])');
  const checks = await page.$$eval('#rep-config [data-rep-sec]', (xs) => xs.map((x) => `${x.dataset.repSec}=${x.checked ? 1 : 0}`).join(' '));
  ok(checks === 'situacion=1 animo=1 personas=1 pendiente=1 indicadores=1 anio=1', `Configurar: las secciones de «A hoy» con sus casillas (${checks})`);
  ok(limpio(await page.textContent('#rep-config')).includes('Ánimo: el semáforo y quién te preocupa Solo para ti') && (await page.isDisabled('[data-rep-serie]')), 'El ánimo va marcado «Solo para ti»; «Volver a lo de serie», apagado');
  ok(!(await page.$('#rep-objetivo')), 'El objetivo de género solo sale en el reporte de género');
  await shot(page, 'rep-config');
  const txt = await q(page, async () => {
    const r = await import('./js/core/reportes.js');
    return r.textoReporte(r.reporte('hoy', { hotelId: 'hot_1' }), { autor: 'Ana' });
  });
  ok(txt.includes('ÁNIMO (solo para ti)') && /· Lola Gil ★ — Jefa de cocina · marcado (hoy|ayer|hace \d días)/.test(txt), 'En el texto, el ánimo también va marcado');
  await page.click('#rep-config [data-rep-sec="animo"]');
  await hasta(page, () => !document.querySelector('#rep-doc [data-sec="animo"]'));
  ok((await q(page, async () => (await import('./js/core/store.js')).get('rep_hoy')?.data)).s_animo === false, 'Quitar una sección la quita del reporte y se guarda en su registro (rep_hoy)');
  ok((await q(page, () => document.activeElement?.dataset?.repSec)) === 'animo', 'La casilla no pierde el foco al repintar');
  await page.click('#rep-config [data-rep-sec="indicadores"]');
  await hasta(page, () => !document.querySelector('#rep-doc [data-sec="indicadores"]'));
  ok(!(await page.isDisabled('[data-rep-serie]')), '«Volver a lo de serie», ya disponible');
  // La configuración de un reporte no toca la de otro
  ok(JSON.stringify(await q(page, async () => (await import('./js/core/reportes.js')).configReporte('semanal'))) === JSON.stringify({ cifras: true, visitas: true, hoteles: true, tareas: true, animo: true, viene: true, interacciones: false }), 'Cada reporte tiene su configuración');

  // ── Sincronizar la configuración ──────────────────────────────────────────
  const archivo = await q(page, async () => {
    const s = await import('./js/core/sync.js');
    const f = await s.crearExportacion();
    await s.marcarExportado(f, s.nombreArchivo(f)); // como al exportar de verdad
    return s.textoArchivo(f);
  });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const pb = await ctxB.newPage();
  watchErrors(pb, errors);
  await pb.goto(BASE);
  await bienvenida(pb, 'Móvil');
  const imp = async (p, texto) =>
    p.evaluate(async (texto) => {
      const s = await import('./js/core/sync.js');
      const plan = await s.importar(s.leerArchivo(texto));
      return { nuevos: plan.nuevos, combinados: plan.combinados, aqui: plan.aqui, conflictos: plan.conflictos.length };
    }, texto);
  await imp(pb, archivo);
  const cfgB = await q(pb, async () => (await import('./js/core/reportes.js')).configReporte('hoy'));
  ok(!cfgB.animo && !cfgB.indicadores && cfgB.situacion && cfgB.personas, 'La configuración viaja al sincronizar');
  // Cada dispositivo cambia una casilla distinta: se juntan sin conflicto
  await q(page, async () => (await import('./js/core/reportes.js')).ponerSeccion('hoy', 'pendiente', false));
  await q(pb, async () => (await import('./js/core/reportes.js')).ponerSeccion('hoy', 'anio', false));
  const archivo2 = await q(page, async () => {
    const s = await import('./js/core/sync.js');
    const f = await s.crearExportacion();
    await s.marcarExportado(f, s.nombreArchivo(f)); // como al exportar de verdad
    return s.textoArchivo(f);
  });
  const r2 = await imp(pb, archivo2);
  const cfgB2 = await q(pb, async () => (await import('./js/core/reportes.js')).configReporte('hoy'));
  ok(r2.conflictos === 0 && !cfgB2.pendiente && !cfgB2.anio && !cfgB2.animo && cfgB2.personas, `Dos casillas cambiadas en dos dispositivos: se juntan, sin conflicto (${JSON.stringify(r2)})`);
  // La misma casilla en los dos: conflicto con nombres que se entienden
  await q(page, async () => (await import('./js/core/reportes.js')).ponerSeccion('hoy', 'situacion', false));
  await q(pb, async () => (await import('./js/core/reportes.js')).ponerSeccion('hoy', 'situacion', true));
  const archivo3 = await q(page, async () => {
    const s = await import('./js/core/sync.js');
    const f = await s.crearExportacion();
    await s.marcarExportado(f, s.nombreArchivo(f)); // como al exportar de verdad
    return s.textoArchivo(f);
  });
  const fc = await pb.evaluate(async (texto) => {
    const s = await import('./js/core/sync.js');
    return s.planificar(s.leerArchivo(texto).records).conflictos.map((c) => c.grupos || c.campos);
  }, archivo3);
  ok(fc.length === 1, `La misma casilla cambiada en los dos: un conflicto (${JSON.stringify(fc)})`);
  await pb.evaluate(async (texto) => (await import('./js/views/sincronizar.js')).prepararImportacion(texto, 'movil.json'), archivo3);
  await pb.waitForSelector('#dlg-importar[open]');
  const conf = limpio(await pb.textContent('#dlg-importar'));
  ok(conf.includes('Reporte a hoy') && conf.includes('El hotel: quién lo dirige, última visita y cobertura a hoy') && conf.includes('Sí') && conf.includes('No'), `El conflicto dice qué reporte y qué sección, con Sí y No`);
  await pb.close();
  await ctxB.close();
  // Un archivo de una versión más nueva (con tipos que esta no conoce)
  const err = await q(page, async () => {
    const s = await import('./js/core/sync.js');
    const ids = await import('./js/core/ids.js');
    const f = await s.crearExportacion();
    f.records.push({ id: 'fut_1', type: 'futuro', rev: '1-x', revs: ['1-x'], data: {}, createdAt: '' });
    f.count = f.records.length;
    f.checksum = ids.hash(ids.stableStringify(f.records));
    try {
      s.leerArchivo(JSON.stringify(f));
      return '';
    } catch (e) {
      return e.message;
    }
  });
  ok(err.includes('versión más nueva'), `Un tipo que no conoce: dice que el archivo viene de una versión más nueva (${err})`);

  // Volver a lo de serie
  await page.click('[data-rep-serie]');
  await hasta(page, () => document.querySelector('#rep-doc [data-sec="animo"]') && document.querySelector('#rep-doc [data-sec="indicadores"]'));
  ok(JSON.stringify(await q(page, async () => (await import('./js/core/store.js')).get('rep_hoy')?.data)) === '{"reporte":"hoy"}', '«Volver a lo de serie»: quita lo cambiado y el reporte vuelve a ser el de serie');
  ok((await page.isDisabled('[data-rep-serie]')) && (await page.isChecked('#rep-config [data-rep-sec="indicadores"]')), 'Y las casillas, como de serie');
  await page.click('[data-rep-hecho]');
  ok(await page.isHidden('#rep-config'), '«Hecho» cierra la configuración');

  // ── Género ────────────────────────────────────────────────────────────────
  await page.selectOption('#rep-ambito', '');
  await tipo(page, 'genero');
  ok((await page.isHidden('[data-rep-mover="-1"]')) && limpio(await page.textContent('#rep-periodo')) === n.hoy.etiqueta, 'Género: una foto de hoy, sin flechas');
  const tabla = (id, i = 0) => page.$$eval(`#rep-doc [data-sec="${id}"] table`, (ts, i) => [...ts[i].querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => c.textContent.trim()).join('|')), i);
  const gh = await tabla('hoteles');
  ok(
    gh.join(' / ') === 'Hotel|Mujeres|Hombres|Sin indicar|% mujeres / Oficina Central|0|0|1|— / Hotel Alfa|2|2|0|— / Hotel Beta|1|1|1|— / Total BCN|3|3|2|50 %',
    `Por hotel: mujeres, hombres, sin indicar y % de mujeres (sin % con menos de 5) (${gh.join(' / ')})`,
  );
  ok((await sec(page, 'hoteles')).includes('2 personas sin género indicado'), 'Avisa de cuántas personas no tienen el género puesto');
  const gn = await tabla('niveles');
  ok(gn.join(' / ') === 'Nivel|Mujeres|Hombres|% mujeres / Dirección de hotel|1|0|— / Jefaturas|2|3|40 %', `Por nivel: dirección y jefaturas (${gn.join(' / ')})`);
  const gd = await tabla('niveles', 1);
  ok(gd[1] === 'Alimentos y bebidas|0|2|—' && gd.includes('Mantenimiento|1|0|—') && gd.includes('Sin departamento|1|0|—') && gd.length === 7, `Por departamento (se juntan aunque estén escritos distinto) (${gd.join(' / ')})`);
  ok((await page.$$eval('#rep-doc [data-sec="niveles"] td.mal', (xs) => xs.length)) === 0 && (await sec(page, 'niveles')).includes('Objetivo: 40 % de mujeres'), 'Objetivo de serie: 40 % (el 40 % llega)');
  const ga = await tabla('atencion');
  ok(ga[0] === 'Género|Personas|Interacciones por persona (90 días)|Vistas a tiempo' && /^Mujer\|3\|[\d,]+\|3 de 3$/.test(ga[1]) && /^Hombre\|3\|[\d,]+\|1 de 3$/.test(ga[2]) && /^Sin indicar\|2\|[\d,]+\|1 de 2$/.test(ga[3]), `Tu atención por género: contacto y umbral (${ga.join(' / ')})`);
  const gs = await tabla('atencion', 1);
  ok(gs.join(' / ') === 'Género|Clave|Bien|Regular|Me preocupa / Mujer|2|1|0|1 / Hombre|1|1|0|0 / Sin indicar|0|0|0|0', `Y personas clave y semáforo por género (${gs.join(' / ')})`);
  ok((await sec(page, 'atencion')).startsWith('Tu atención por género Solo para ti'), 'Tu atención, «Solo para ti»');
  const gTodo = await doc(page);
  ok(!['Marta', 'Lola', 'Nil', 'Jordi', 'Carla', 'Xavi', 'Rita', 'Eva'].some((x) => gTodo.includes(x)), 'Sin ningún nombre: solo cifras');
  await shot(page, 'rep-genero');
  // El objetivo, en «Configurar»
  await page.click('[data-rep-config]');
  await page.waitForSelector('#rep-config:not([hidden]) #rep-objetivo');
  ok((await page.inputValue('#rep-objetivo')) === '40' && (await page.isDisabled('[data-rep-serie]')), 'Configurar: el objetivo, 40 % de serie');
  await page.fill('#rep-objetivo', '50');
  await page.press('#rep-objetivo', 'Tab');
  await hasta(page, () => document.querySelector('#rep-doc [data-sec="niveles"] td.mal'));
  ok((await page.$$eval('#rep-doc [data-sec="niveles"] td.mal', (xs) => xs.map((x) => x.textContent).join('|'))) === '40 %' && (await sec(page, 'niveles')).includes('Objetivo: 50 %'), 'Por debajo del objetivo, en rojo');
  ok((await q(page, async () => (await import('./js/core/store.js')).get('rep_genero')?.data.objetivo)) === 50 && !(await page.isDisabled('[data-rep-serie]')), 'El objetivo se guarda (y viaja al sincronizar)');
  await page.selectOption('#rep-ambito', 'hot_1');
  await hasta(page, () => document.querySelector('#rep-doc .rep-sub').textContent.includes('Hotel Alfa'));
  const gh1 = await tabla('hoteles');
  ok(gh1.join(' / ') === 'Hotel|Mujeres|Hombres|% mujeres / Hotel Alfa|2|2|—', `Con un hotel, solo el suyo (y sin «Sin indicar» si no hay) (${gh1.join(' / ')})`);
  await page.selectOption('#rep-ambito', '');
  await page.click('[data-rep-serie]');
  await hasta(page, () => !document.querySelector('#rep-doc [data-sec="niveles"] td.mal'));
  ok((await page.inputValue('#rep-objetivo')) === '40', '«Volver a lo de serie» deja el objetivo en 40 %');
  await page.click('[data-rep-hecho]');

  // ── Copiar e imprimir ─────────────────────────────────────────────────────
  await tipo(page, 'semanal');
  await q(page, () => {
    window.__copiado = null;
    navigator.clipboard.writeText = async (t) => {
      window.__copiado = t;
    };
  });
  await page.click('[data-rep-copiar]');
  await hasta(page, () => window.__copiado);
  const cop = await q(page, () => window.__copiado);
  const lin = cop.split('\n');
  ok(lin[0] === 'ACTIVIDAD SEMANAL' && lin[1] === `${n.sem.etiqueta} · en curso · Todos los hoteles` && lin.includes('CIFRAS') && lin.includes('· Visitas: 1') && lin.includes('· Interacciones: 3'), 'Copiar texto: título, periodo y cifras');
  ok(lin.includes('· Hotel Alfa — 2 interacciones · 1 visita') && lin.includes('  Viste a: Lola Gil, Marta Soler, Nil Soto') && lin.includes('Vencidas, a día de hoy · 2:'), 'Con las listas en líneas');
  ok(/^BCN Radar · .+ · Ana$/.test(lin.at(-1)), 'Y al final, la fecha y quién lo genera');
  await hasta(page, () => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Copiado')));
  ok(true, 'Avisa de que está copiado');

  await q(page, () => {
    window.__impreso = 0;
    window.print = () => window.__impreso++;
  });
  const tituloAntes = await page.title();
  await page.click('[data-rep-imprimir]');
  ok((await q(page, () => window.__impreso)) === 1, 'Imprimir o PDF abre el diálogo de imprimir');
  ok((await q(page, () => document.documentElement.classList.contains('imprimiendo') && document.querySelector('#print-root .rep-doc h1')?.textContent)) === 'Actividad semanal', 'La hoja del reporte va a su capa de impresión');
  ok((await page.title()).startsWith('BCN Radar · Actividad semanal · Semana del'), `El PDF propone un nombre con el reporte y el periodo (${await page.title()})`);
  await page.emulateMedia({ media: 'print' });
  const pr = await q(page, () => ({
    app: [...document.body.children].filter((e) => e.id !== 'print-root' && getComputedStyle(e).display !== 'none').map((e) => e.id || e.tagName),
    root: getComputedStyle(document.getElementById('print-root')).display,
    fondo: getComputedStyle(document.querySelector('#print-root .rep-doc')).backgroundColor,
  }));
  ok(pr.app.length === 0 && pr.root === 'block' && pr.fondo === 'rgb(255, 255, 255)', `Al imprimir solo sale la hoja, en blanco (${JSON.stringify(pr)})`);
  await shot(page, 'rep-impreso');
  await page.emulateMedia({ media: 'screen' });
  await q(page, () => dispatchEvent(new Event('afterprint')));
  ok((await q(page, () => !document.documentElement.classList.contains('imprimiendo') && document.getElementById('print-root').innerHTML === '')) && (await page.title()) === tituloAntes, 'Después de imprimir, todo vuelve a su sitio');
  ok(await page.isVisible('#dlg-reportes[open]'), 'Y el reporte sigue abierto');

  // Recuerda el último reporte y toma el hotel elegido
  await tipo(page, 'mensual');
  await page.click('#dlg-reportes .dlg-head [data-close]');
  await page.waitForSelector('#dlg-reportes', { state: 'detached' });
  await elegirHotel(page, 'hot_2');
  await page.click('.top .rep-btn');
  await page.waitForSelector('#dlg-reportes[open] #rep-doc h1');
  ok((await q(page, () => document.querySelector('#dlg-reportes input[name=rep-tipo]:checked').value)) === 'mensual', 'Recuerda el último reporte que viste');
  ok((await page.inputValue('#rep-ambito')) === 'hot_2' && (await doc(page)).includes('Hotel Beta'), 'Con un hotel elegido, el reporte es de ese hotel');
  await tipo(page, 'hoy');
  ok((await page.inputValue('#rep-ambito')) === 'hot_2' && (await doc(page)).includes('Situación a hoy') && (await doc(page)).includes('Hotel Beta'), 'Y «A hoy», también');
  await page.click('#dlg-reportes .dlg-head [data-close]');
  await page.waitForSelector('#dlg-reportes', { state: 'detached' });
  await elegirHotel(page, null);
  // Quien tenía guardado el resumen de hotel (antes de la 0.14) abre «A hoy»
  await q(page, () => localStorage.setItem('bcn-rep-tipo', 'hotel'));
  await page.click('.top .rep-btn');
  await page.waitForSelector('#dlg-reportes[open] #rep-doc h1');
  ok((await q(page, () => document.querySelector('#dlg-reportes input[name=rep-tipo]:checked').value)) === 'hoy', 'El antiguo resumen de hotel abre «A hoy»');
  await page.click('#dlg-reportes .dlg-head [data-close]');
  await ctx.close();

  // ── Móvil ─────────────────────────────────────────────────────────────────
  const m = await browser.newContext({ ...devices['Pixel 7'] });
  await m.addInitScript(() => {
    navigator.share = async (d) => {
      window.__compartido = d;
    };
  });
  const mp = await m.newPage();
  watchErrors(mp, errors);
  await mp.goto(BASE);
  await bienvenida(mp);
  await sembrar(mp);
  await mp.reload();
  await mp.waitForSelector('.per-row');
  ok((await mp.isHidden('.top #me')) && (await mp.isVisible('.top .rep-btn')), 'Móvil: la inicial deja su sitio al icono de Reportes');
  await mp.click('.top .rueda');
  await mp.waitForSelector('#dlg-ajustes[open]');
  await mp.click('#dlg-ajustes [data-aj-sec="general"]');
  ok((await mp.isVisible('#aj-inicial')) && limpio(await mp.textContent('#aj-inicial')) === 'A', 'Tu inicial, ahora en Ajustes → General');
  await mp.fill('#aj-autor', 'Bea');
  ok(limpio(await mp.textContent('#aj-inicial')) === 'B', 'Y cambia al escribir tu nombre');
  await mp.fill('#aj-autor', 'Ana');
  await mp.click('#dlg-ajustes .dlg-head [data-close]');
  await mp.waitForSelector('#dlg-ajustes', { state: 'detached' });
  await mp.click('.top .rep-btn');
  await mp.waitForSelector('#dlg-reportes[open] #rep-doc h1');
  const box = await mp.$eval('#dlg-reportes', (e) => [e.getBoundingClientRect().width, innerWidth]);
  ok(Math.abs(box[0] - box[1]) < 2, 'A pantalla completa');
  ok(await mp.isVisible('[data-rep-compartir]'), 'En el móvil, «Compartir»');
  await shot(mp, 'rep-movil');
  await mp.click('[data-rep-compartir]');
  await hasta(mp, () => window.__compartido);
  const sh = await q(mp, () => window.__compartido);
  ok(sh.title.startsWith('Actividad semanal · Semana del') && sh.text.startsWith('ACTIVIDAD SEMANAL'), 'Compartir manda el reporte en texto (a WhatsApp, correo…)');
  const sinDesborde = await q(mp, () => document.querySelector('#dlg-reportes .dlg-body').scrollWidth <= document.querySelector('#dlg-reportes .dlg-body').clientWidth + 1);
  ok(sinDesborde, 'Nada se sale de lado en el móvil');
  const pest = await q(mp, () => [...document.querySelectorAll('#dlg-reportes .rep-tipos label')].map((l) => Math.round(l.getBoundingClientRect().top)));
  ok(pest.length === 4 && new Set(pest).size === 1, `Las cuatro pestañas caben en una fila (${pest})`);
  for (const t of ['hoy', 'genero']) {
    await tipo(mp, t);
    if (t === 'hoy') {
      await mp.selectOption('#rep-ambito', 'hot_1');
      await hasta(mp, () => document.querySelector('#rep-doc [data-sec="indicadores"] table'));
    }
    const tablaM = await q(mp, () => [...document.querySelectorAll('#rep-doc .rep-tabla-w')].map((x) => x.scrollWidth - x.clientWidth));
    ok(tablaM.length && tablaM.every((d) => d <= 1), `${t === 'hoy' ? 'A hoy (indicadores, cinco columnas)' : 'Género'}: las tablas caben sin desplazarse de lado (${tablaM})`);
    if (t === 'hoy') await shot(mp, 'rep-hoy-movil');
  }
  await mp.selectOption('#rep-ambito', '');
  await tipo(mp, 'semanal');
  await mp.click('#dlg-reportes .dlg-head [data-close]');

  // Atajo del icono
  const man = await (await mp.request.get(new URL('manifest.webmanifest', BASE).href)).json();
  const at = man.shortcuts?.find((s) => s.url === './?atajo=reportes');
  ok(at?.name === 'Reportes', 'Atajo «Reportes» en el manifiesto');
  const ico = await mp.request.get(new URL(at?.icons?.[0]?.src || 'x', BASE).href);
  ok(ico.ok() && ico.headers()['content-type'] === 'image/png', 'Con su icono');
  await mp.goto(`${BASE}?atajo=reportes`);
  await mp.waitForSelector('#dlg-reportes[open] #rep-doc h1');
  ok(!mp.url().includes('atajo'), 'Atajo «Reportes»: los abre y se quita de la dirección');
  await m.close();

  ok(errors.length === 0, `Sin errores en la consola${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
