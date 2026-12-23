// Reportes (v0.13.0): resumen de hotel, actividad semanal y mensual, con su configuración (que viaja al
// sincronizar), periodo con flechas, ámbito, imprimir o PDF, copiar texto, compartir en el móvil y atajo del icono.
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
    const per = async (id, nombre, hotelId, puesto, desde, extra = {}) => {
      await s.save('persona', id, { nombre, contacto: '', contexto: '', ...extra });
      await s.save('asignacion', null, { personaId: id, hotelId, puesto, departamento: '', desde, hasta: '' });
    };
    await per('per_m', 'Marta Soler', 'hot_1', 'Directora de hotel', F.marta);
    await per('per_l', 'Lola Gil', 'hot_1', 'JEFA DE COCINA', F.lola, { clave: true });
    await per('per_n', 'Nil Soto', 'hot_1', 'F&B manager', F.nil);
    await per('per_j', 'Jordi Puig', 'hot_1', 'Jefe de recepción', F.jordi);
    await per('per_c', 'Carla Vidal', 'hot_2', 'Chief engineer', F.carla, { clave: true });
    await per('per_x', 'Xavi Ros', 'hot_2', 'Jefe de sala', F.xavi, { clave: true });
    await per('per_r', 'Rita Font', 'hot_2', 'Revenue manager', F.rita);
    await per('per_e', 'Eva Ruiz', 'hot_9', 'Directora general', F.eva);
    const int = (id, fecha, hotelId, personaIds, tipo = 'Individual', titulo = '', termometro = '') =>
      s.save('interaccion', id, { fecha, hora: '10:00', hotelId, personaIds, tipo, titulo, registradoPor: 'Ana', termometro });
    // Esta semana (el lunes nunca es futuro) y la anterior
    await int('v_w', F.LUNES, 'hot_1', [], 'Visita');
    await int('v_lw', F.LUNES_ANT, 'hot_2', [], 'Visita');
    await int('i_w1', F.LUNES, 'hot_1', ['per_l'], 'Individual', 'Turnos de cocina', 'preocupa');
    await int('i_w2', F.LUNES, 'hot_1', ['per_m', 'per_n'], 'Briefing', 'Previsión de ocupación');
    await int('i_w3', F.LUNES, 'hot_9', ['per_e'], 'Otro', 'Comité de dirección');
    await int('i_lw', F.LUNES_ANT, 'hot_2', ['per_c'], 'Individual', 'Plan de mantenimiento');
    await int('i_old', F.jordiVisto, 'hot_1', ['per_j'], 'Individual');
    await int('i_fut', F.manana, 'hot_2', ['per_x'], 'Individual', 'Cosa de mañana');
    // El mes del reporte mensual (M2) y su anterior (M3)
    await int('vm1', `${F.M2}-03`, 'hot_1', [], 'Visita');
    await int('vm2', `${F.M2}-20`, 'hot_1', [], 'Visita');
    await int('vm3', `${F.M2}-25`, 'hot_2', [], 'Visita');
    await int('im1', `${F.M2}-03`, 'hot_1', ['per_l'], 'Individual', 'Revisión de turnos');
    await int('im2', `${F.M2}-03`, 'hot_1', ['per_m'], 'Briefing');
    await int('im3', `${F.M2}-12`, 'hot_2', ['per_c'], 'Individual', 'Seguimiento de obra');
    await int('im4', `${F.M3}-05`, 'hot_1', ['per_l'], 'Individual');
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
      cfg: r.configReporte('hotel'),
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
  ok(
    n.cfg.cabecera && n.cfg.indicadores && n.cfg.pendiente && n.cfg.actividad && n.cfg.personas && !n.cfg.clave && !n.cfg.notas && !n.cfg.termometro,
    'Resumen de hotel de serie: cabecera, indicadores, pendiente, actividad y personas (clave, notas y termómetro, no)',
  );
  ok(n.cfgM.comparacion && n.cfgM.cobertura && n.cfgM.indicadores && !n.cfgM.claveSin && !n.cfgM.preocupan && !n.cfgM.interacciones, 'Mensual de serie: comparación, cobertura e indicadores (clave sin contacto, preocupan e interacciones, no)');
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
  ok(!(await sec(page, 'interacciones')) && !(await sec(page, 'preocupan')), 'La lista de interacciones y «Te preocupan» no salen de serie');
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
  await shot(page, 'rep-mensual');

  // ── Resumen de hotel ──────────────────────────────────────────────────────
  await tipo(page, 'hotel');
  ok((await page.inputValue('#rep-ambito')) === 'hot_1', 'Resumen de hotel sin hotel elegido: el primero que se visita (no el centro)');
  ok((await doc(page)).includes(`Resumen de Hotel Alfa ${nombreMes(M2)}`), 'Mensual y hotel comparten el mes: al cambiar de uno a otro, se queda');
  await hasta(page, () => document.querySelector('#rep-doc [data-sec="indicadores"] table'));
  const ih = await page.$$eval('#rep-doc [data-sec="indicadores"] tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim()).join('|')));
  ok(ih[0] === 'Indicador|Valor|Objetivo|Mes anterior|Total BCN' && ih.some((r) => /^Absentismo\|4,6 %\|4,5 %\|4,0 %\|4,9 %$/.test(r)), `Indicadores de un hotel: valor, objetivo, mes anterior y total BCN (${ih.join(' / ')})`);
  ok((await page.$$eval('#rep-doc [data-sec="indicadores"] td.mal', (xs) => xs.length)) === 1, 'El valor que no llega al objetivo, en rojo');
  await page.selectOption('#rep-ambito', 'hot_9');
  await hasta(page, () => document.querySelector('#rep-doc h1').textContent.includes('Oficina Central'));
  const cc9 = await sec(page, 'cabecera');
  ok(cc9.startsWith('Centro de operaciones') && cc9.includes('Dirige el centro Eva Ruiz') && !cc9.includes('Última visita') && !(await sec(page, 'actividad')).includes('Visitas'), 'Centro de operaciones: sin visitas');
  await page.selectOption('#rep-ambito', 'hot_1');
  await hasta(page, () => document.querySelector('#rep-doc h1').textContent.includes('Hotel Alfa'));
  await page.click('[data-rep-mover="1"]');
  await page.click('[data-rep-mover="1"]');
  await hasta(page, () => document.querySelector('#rep-doc .rep-sub').textContent.includes('en curso'));
  ok(await page.isDisabled('[data-rep-mover="1"]'), 'El mes en curso, sin ir al siguiente');
  ok((await doc(page)).includes('Resumen de Hotel Alfa') && (await doc(page)).includes('· en curso'), 'Título con el hotel y el mes en curso');
  const cab = await sec(page, 'cabecera');
  ok(cab.includes('Dirige Marta Soler') && cab.includes('Última visita') && cab.includes('Visitas en el mes') && cab.includes('Personas 4'), `Cabecera: quién lo dirige, última visita y visitas del mes (${cab})`);
  const pen = await sec(page, 'pendiente');
  ok(pen.startsWith('Lo pendiente · 3') && pen.includes('Pedir refuerzo para cocina') && pen.includes('Revisar turnos de recepción'), 'Lo pendiente del hotel');
  ok((await page.$$eval('#rep-doc [data-sec="pendiente"] li.mal .t', (xs) => xs.map((x) => x.textContent))).includes('Pedir refuerzo para cocina'), 'Las vencidas, en rojo');
  const act = await sec(page, 'actividad');
  ok(['Visitas', 'Individual', 'Briefing', 'Grupal', 'Personas vistas'].every((l) => act.includes(l)) && / de 4 Personas vistas$/.test(act), `Actividad: visitas, interacciones por tipo y «N de 4» personas vistas (${act})`);
  const pe = await sec(page, 'personas');
  ok(pe.includes('A quién te toca ver') && pe.includes('Jordi Puig Jefe de recepción · hace 170 días'), 'Personas: a quién te toca ver, con su puesto');
  ok(/Primeros 90 días · 1 Nil Soto F&B manager · día \d+ de 90/.test(pe) && pe.includes('Aniversarios del mes'), `Primeros 90 días y aniversarios del mes (${pe})`);
  ok(!(await sec(page, 'indicadores')).includes('Absentismo'), 'Indicadores del mes en curso: sin datos, lo dice');
  // La configuración, en el mes del reporte mensual (sus notas)
  await page.click('[data-rep-mover="-1"]');
  await page.click('[data-rep-mover="-1"]');
  await hasta(page, () => !document.querySelector('#rep-doc .rep-sub').textContent.includes('en curso'));

  // ── Configurar ────────────────────────────────────────────────────────────
  await page.click('[data-rep-config]');
  await page.waitForSelector('#rep-config:not([hidden])');
  const checks = await page.$$eval('#rep-config [data-rep-sec]', (xs) => xs.map((x) => `${x.dataset.repSec}=${x.checked ? 1 : 0}`).join(' '));
  ok(checks === 'cabecera=1 indicadores=1 pendiente=1 actividad=1 personas=1 clave=0 notas=0 termometro=0', `Configurar: las secciones del resumen con sus casillas (${checks})`);
  ok(limpio(await page.textContent('#rep-config')).includes('Termómetro y «Te preocupan» Solo para ti') && (await page.isDisabled('[data-rep-serie]')), 'El termómetro va marcado «Solo para ti»; «Volver a lo de serie», apagado');
  await shot(page, 'rep-config');
  await page.click('#rep-config [data-rep-sec="clave"]');
  await page.waitForSelector('#rep-doc [data-sec="clave"]');
  const cl = await sec(page, 'clave');
  ok(cl.startsWith('Personas clave · 1') && cl.includes('Lola Gil ★') && cl.includes('Jefa de cocina') && cl.includes('último contacto'), `Personas clave con su último contacto (${cl})`);
  ok((await q(page, async () => (await import('./js/core/store.js')).get('rep_hotel')?.data)).s_clave === true, 'Se guarda en su registro (rep_hotel)');
  ok((await q(page, () => document.activeElement?.dataset?.repSec)) === 'clave', 'La casilla no pierde el foco al repintar');
  await page.click('#rep-config [data-rep-sec="notas"]');
  await page.waitForSelector('#rep-doc [data-sec="notas"]');
  ok((await sec(page, 'notas')).includes('Turnos de verano muy justos en cocina.'), 'Notas del mes');
  await page.click('#rep-config [data-rep-sec="termometro"]');
  await page.waitForSelector('#rep-doc [data-sec="termometro"]');
  const te = await sec(page, 'termometro');
  ok(te.startsWith('Termómetro Solo para ti') && te.includes('1 te preocupa') && te.includes('Te preocupan · 1') && te.includes('Lola Gil'), 'Termómetro y «Te preocupan», marcado «Solo para ti»');
  await page.click('#rep-config [data-rep-sec="indicadores"]');
  await hasta(page, () => !document.querySelector('#rep-doc [data-sec="indicadores"]'));
  ok(true, 'Quitar una sección de serie la quita del reporte');
  ok(!(await page.isDisabled('[data-rep-serie]')), '«Volver a lo de serie», ya disponible');
  const txt = await q(page, async () => {
    const r = await import('./js/core/reportes.js');
    return r.textoReporte(r.reporte('hotel', { hotelId: 'hot_1' }), { autor: 'Ana' });
  });
  ok(txt.includes('TERMÓMETRO (solo para ti)') && txt.includes('· Lola Gil ★ — Jefa de cocina'), 'En el texto, el termómetro también va marcado');
  // La configuración de un reporte no toca la de otro
  ok(JSON.stringify(await q(page, async () => (await import('./js/core/reportes.js')).configReporte('semanal'))) === JSON.stringify({ cifras: true, visitas: true, hoteles: true, tareas: true, viene: true, interacciones: false, preocupan: false }), 'Cada reporte tiene su configuración');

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
  const cfgB = await q(pb, async () => (await import('./js/core/reportes.js')).configReporte('hotel'));
  ok(cfgB.clave && cfgB.notas && cfgB.termometro && !cfgB.indicadores && cfgB.cabecera, 'La configuración viaja al sincronizar');
  // Cada dispositivo cambia una casilla distinta: se juntan sin conflicto
  await q(page, async () => (await import('./js/core/reportes.js')).ponerSeccion('hotel', 'notas', false));
  await q(pb, async () => (await import('./js/core/reportes.js')).ponerSeccion('hotel', 'personas', false));
  const archivo2 = await q(page, async () => {
    const s = await import('./js/core/sync.js');
    const f = await s.crearExportacion();
    await s.marcarExportado(f, s.nombreArchivo(f)); // como al exportar de verdad
    return s.textoArchivo(f);
  });
  const r2 = await imp(pb, archivo2);
  const cfgB2 = await q(pb, async () => (await import('./js/core/reportes.js')).configReporte('hotel'));
  ok(r2.conflictos === 0 && !cfgB2.notas && !cfgB2.personas && cfgB2.clave, `Dos casillas cambiadas en dos dispositivos: se juntan, sin conflicto (${JSON.stringify(r2)})`);
  // La misma casilla en los dos: conflicto con nombres que se entienden
  await q(page, async () => (await import('./js/core/reportes.js')).ponerSeccion('hotel', 'cabecera', false));
  await q(pb, async () => (await import('./js/core/reportes.js')).ponerSeccion('hotel', 'cabecera', true));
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
  ok(conf.includes('Reporte hotel') && conf.includes('Cabecera: quién lo dirige, última visita y visitas del mes') && conf.includes('Sí') && conf.includes('No'), 'El conflicto dice qué reporte y qué sección, con Sí y No');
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
  await hasta(page, () => !document.querySelector('#rep-doc [data-sec="termometro"]') && document.querySelector('#rep-doc [data-sec="indicadores"]'));
  ok(JSON.stringify(await q(page, async () => (await import('./js/core/store.js')).get('rep_hotel')?.data)) === '{"reporte":"hotel"}', '«Volver a lo de serie»: quita lo cambiado y el reporte vuelve a ser el de serie');
  ok((await page.isDisabled('[data-rep-serie]')) && (await page.isChecked('#rep-config [data-rep-sec="indicadores"]')), 'Y las casillas, como de serie');
  await page.click('[data-rep-hecho]');
  ok(await page.isHidden('#rep-config'), '«Hecho» cierra la configuración');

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
  await tipo(page, 'hotel');
  ok((await page.inputValue('#rep-ambito')) === 'hot_2' && (await doc(page)).includes('Resumen de Hotel Beta'), 'Y el resumen de hotel, también');
  await page.click('#dlg-reportes .dlg-head [data-close]');
  await elegirHotel(page, null);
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
  await tipo(mp, 'hotel');
  await mp.click('[data-rep-mover="-1"]');
  await mp.click('[data-rep-mover="-1"]');
  await hasta(mp, () => document.querySelector('#rep-doc [data-sec="indicadores"] table'));
  const tablaM = await q(mp, () => [...document.querySelectorAll('#rep-doc .rep-tabla-w')].map((x) => x.scrollWidth - x.clientWidth));
  ok(tablaM.length && tablaM.every((d) => d <= 1), `La tabla de indicadores (cinco columnas) cabe sin desplazarse de lado (${tablaM})`);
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
