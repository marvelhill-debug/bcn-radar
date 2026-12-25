// Reportes (v0.17.0): situación a hoy, actividad semanal y mensual y género, con su configuración (que viaja al
// sincronizar), el ánimo como sección «Solo para ti» (índice, semáforo por hotel, bolitas, mapa de calor y frases),
// el género en gráficos, periodo con flechas, ámbito, imprimir o PDF, copiar texto (y el ánimo con bolitas),
// compartir en el móvil, atajo del icono y las reglas de «Lo que dicen los datos».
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
    // Lo marcado en M2 tiene que seguir valiendo la semana pasada: caducidad a 90 días (la de serie, 60, en privacidad.test.js).
    await s.setMeta('caducidadTermo', 90);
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
// El índice de ánimo de la sección: número, ▲▼ y si lleva la línea de 8 semanas.
const indice = (page) =>
  page.$eval('#rep-doc [data-sec="animo"] .rg-indice', (e) => ({
    v: e.querySelector('.rg-ind-n b').textContent,
    d: e.querySelector('.rg-delta')?.textContent.replace(/\s+/g, ' ').trim() || '',
    cls: e.querySelector('.rg-delta')?.className || '',
    linea: !!e.querySelector('svg.rg-linea polyline'),
  }));
const chips = (page) => page.$$eval('#rep-doc [data-sec="animo"] .rg-chip', (xs) => xs.map((x) => x.textContent.trim()).join(' · '));
// Filas de un gráfico: el nombre y lo que diga cada fila.
const semaforo = (page) =>
  page.$$eval('#rep-doc [data-sec="animo"] .rg-sem-f', (xs) => xs.map((x) => `${x.querySelector('.rg-n').textContent}|${x.querySelector('.rg-barra').getAttribute('aria-label')}|${x.querySelector('.rg-ix').textContent}`));
const barras = (page, id, i = 0) =>
  page.$$eval(`#rep-doc [data-sec="${id}"] .rg-b100`, (bs, i) => [...bs[i].querySelectorAll('.rg-b100-f')].map((f) => `${f.querySelector('.rg-n').textContent}|${f.querySelector('.rg-100').title || f.querySelector('.rg-100').textContent}|${f.querySelector('.rg-p').textContent}`), i);
const piramide = (page, id) =>
  page.$$eval(`#rep-doc [data-sec="${id}"] .rg-pir-f`, (xs) => xs.map((x) => [...x.children].map((c) => [...c.childNodes].map((n) => n.textContent.trim()).filter(Boolean).join(' ')).filter(Boolean).join('|')));
// Las filas de un gráfico (cada hijo, su texto; los vacíos fuera).
const filas = (page, sel) =>
  page.$$eval(sel, (xs) => xs.map((x) => [...x.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join('|')));
// Personas con bolita: iniciales, nombre, puesto y etiqueta.
const gente = (page, id, i = 0) =>
  page.$$eval(`#rep-doc [data-sec="${id}"] .rg-gente`, (gs, i) => [...(gs[i]?.querySelectorAll('li') || [])].map((li) => [...li.querySelectorAll('.rg-av, .rg-gt b, .rg-gt small, .rg-tag')].map((c) => c.textContent.trim()).join('|')), i);
const cifra = (page, l) =>
  page.$$eval('#rep-doc [data-sec="cifras"] .rep-cifra', (xs, l) => {
    const x = xs.find((c) => c.querySelector('span').textContent === l);
    return x ? { v: x.querySelector('b').textContent, d: x.querySelector('.d')?.textContent || '' } : null;
  }, l);

// Estas pruebas usan equipos de 1 a 4 personas: se baja el mínimo de grupo (en la app, 5; ver privacidad.test.js).
const equiposPequenos = (ctx) => ctx.addInitScript(() => (globalThis.__bcnMinGrupo = 1));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await equiposPequenos(ctx);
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
  const dS = await page.$$eval('#rep-doc [data-sec="cifras"] .rg-dia-c', (xs) => xs.map((x) => `${x.textContent}${x.querySelector('.rg-visita') ? '•' : ''}`));
  ok(dS.length === 7 && dS[0] === '3•', `Los 7 días de la semana: interacciones de cada día y el día con visita (${dS.join(' ')})`);
  const chT = await page.$$eval('#rep-doc [data-sec="cifras"] .rg-chip', (xs) => xs.map((x) => `${x.className.includes('no') ? '-' : '+'}${x.textContent.replace('Sin tocar: ', '')}`).join(' '));
  ok((await sec(page, 'cifras')).includes('Hoteles que has tocado · 2 de 3') && chT === '+Oficina Central +Hotel Alfa -Hotel Beta', `Y los hoteles que has tocado (los otros, tachados) (${chT})`);
  const vis = await sec(page, 'visitas');
  ok(vis.startsWith('Visitas · 1') && vis.includes('Hotel Alfa'), `Visitas: qué hotel y qué día (${vis})`);
  const ph = await page.$$eval('#rep-doc [data-sec="hoteles"] .rg-ph-f', (fs) =>
    fs.map((f) => [f.querySelector('.rg-gt b').textContent, f.querySelector('.rg-gt small').textContent, f.querySelector('.rg-pill')?.textContent || '', [...f.querySelectorAll('.rg-av')].map((a) => `${a.title}:${a.className.match(/b-(\w+)/)[1]}`).join(','), f.querySelector('.rg-lbl')?.textContent || ''].join('|')),
  );
  ok(
    ph.join(' / ') === 'Oficina Central|1 interacción||Eva Ruiz:sin| / Hotel Alfa|2 interacciones · 1 visita|Visita|Lola Gil ★:preocupa,Marta Soler:bien,Nil Soto:bien| / Hotel Beta|—|||sin tocar esta semana',
    `Por hotel: la visita y a quién viste, cada persona con el color de su semáforo; los que no, al final (${ph.join(' / ')})`,
  );
  const ta = await sec(page, 'tareas');
  ok(ta.includes('Hechas esta semana · 1') && ta.includes('Enviar plan de formación') && ta.includes('Vencidas, a día de hoy · 2') && ta.includes('Pedir refuerzo para cocina'), 'Tareas: hechas en la semana y vencidas a día de hoy');
  const ret = await page.$$eval('#rep-doc [data-sec="tareas"] .rg-ret-f', (xs) => xs.map((x) => `${x.querySelector('.rg-gt b').textContent}|${x.querySelector('.rg-ret-d').textContent}`));
  ok(ret.length === 2 && ret[0].startsWith('Preparar evaluación anual|') && ret[1] === `Pedir refuerzo para cocina|5 d`, `Las vencidas, la más vieja arriba, con sus días de retraso (${ret.join(' / ')})`);
  const vi = await sec(page, 'viene');
  ok(vi.startsWith('Lo que viene la semana próxima'), 'Lo que viene la semana próxima');
  ok(vi.includes('Revisar turnos de recepción'), 'Tareas que vencen la semana próxima');
  ok(vi.includes('Día 30 · Nil Soto'), 'Quién llega al día 30, 60 o 90');
  ok(vi.includes('Carla Vidal ★ · 3 años en Hotel Beta'), 'Aniversarios de la semana próxima');
  const ag = await page.$$eval('#rep-doc [data-sec="viene"] .rg-ag-d', (xs) => xs.map((x) => [...x.querySelectorAll('.rg-ag-i i')].map((i) => i.className).join('+') || '·'));
  ok(ag.join(' ') === '· hito tarea aniv · · ·', `Día a día: tareas ✓, días 30/60/90 🌱 y aniversarios 🎂 (${ag.join(' ')})`);
  const fsS = await q(page, async (h) => (await import('./js/core/reportes.js')).frasesSemana(h).map((x) => `${x.ic} ${x.b} ${x.txt}`.trim()), HOY);
  ok(fsS.includes('★ Viste a 1 de tus 3 personas clave. Fuera de su umbral: Xavi Ros.') && (await page.$$eval('#rep-doc [data-sec="datos"] .rg-frase', (xs) => xs.length)) === fsS.length, `Lo que dicen los datos de la semana (${fsS.join(' / ')})`);
  ok(!(await sec(page, 'interacciones')), 'La lista de interacciones no sale de serie');
  const an = await sec(page, 'animo');
  const iS = await indice(page);
  ok(an.startsWith('Qué necesita el equipo Solo para ti') && iS.v === '67' && iS.d === '▲ 17 vs semana anterior' && iS.cls.includes('ok'), `Qué necesita el equipo (Solo para ti): el índice al acabar la semana, con ▲▼ frente a la anterior (${JSON.stringify(iS)})`);
  ok(iS.linea, 'Y su línea de 8 semanas');
  const chS = await chips(page);
  ok(chS === '2 en orden · 0 a seguir de cerca · 1 necesita apoyo' && an.includes('38 % del equipo con semáforo · 3 de 8. El resto, sin marcar.'), `Con el reparto y cuánta gente tiene semáforo (${chS})`);
  ok(!(await page.$('#rep-doc [data-sec="animo"] .rg-sem, #rep-doc [data-sec="animo"] .rg-calor')), 'La semanal, compacta: sin semáforo por hotel ni mapa de calor');
  ok(!/Empeoran|Mejoran/.test(an), 'Sin listas de quién empeora o mejora');
  ok(an.includes('Necesitan apoyo · 1 Lola Gil ★') && (await page.$$eval('#rep-doc [data-sec="animo"] li.mal', (xs) => xs.length)) === 1, 'Y quién necesita apoyo, en rojo');
  ok(an.includes('Al copiar o imprimir, sin nombres: «1 persona necesita apoyo — 1 en Hotel Alfa»'), 'En pantalla avisa de que al copiar o imprimir no salen los nombres');
  ok(!d1.includes('Cosa de mañana') && /· Ana\s*Confidencial · datos personales$/.test(limpio(await page.textContent('#rep-doc .rep-pie'))), `Lo de mañana no sale; al pie, la fecha, quién lo genera y «Confidencial · datos personales» (${limpio(await page.textContent('#rep-doc .rep-pie'))})`);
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
  const tit = limpio(await page.textContent('#rep-doc [data-sec="cifras"] .rg-titular'));
  ok(tit === 'Un mes de 3 visitas y 3 interacciones con 3 personas distintas.', `El titular del mes, de reglas fijas (${tit})`);
  const mini = await page.$$eval('#rep-doc [data-sec="cifras"] .rep-cifra .rg-mini', (xs) => xs.map((x) => `${x.children.length}${x.lastElementChild.className}`));
  ok(mini.join() === '6ult,6ult,6ult', `Cada cifra, con sus 6 últimos meses (${mini})`);
  const cifL = await page.$$eval('#rep-doc .rep-cifra', (xs) => xs.length);
  ok(cifL === 3 && !(await cifra(page, 'Tareas creadas')) && !(await cifra(page, 'Tareas cerradas')), `Cifras: solo visitas, interacciones y personas, sin tareas creadas ni cerradas (${cifL})`);
  const calM = await page.$$eval('#rep-doc [data-sec="visitas"] .rg-cal-d', (xs) => ({ n: xs.length, vis: xs.filter((x) => x.classList.contains('con-visita')).map((x) => x.textContent).join(',') }));
  const mesC2 = MESES_C[Number(M2.slice(5)) - 1];
  const chV = await page.$$eval('#rep-doc [data-sec="visitas"] .rg-cal-h .rg-chip', (xs) => xs.map((x) => x.textContent.replace(/\s+/g, ' ').trim()).join(' / '));
  ok(calM.n === ultimoDia(M2) && calM.vis === '3,20,25' && chV === `Hotel Alfa 3 y 20 ${mesC2} / Hotel Beta 25 ${mesC2}`, `Visitas: el mes en un calendario y qué hotel qué día (${JSON.stringify(calM)} · ${chV})`);
  ok((await sec(page, 'visitas')).includes('Del 4 al 19, 16 días seguidos sin visitas.'), 'Y la racha más larga sin visitas');
  const cob = await filas(page, '#rep-doc [data-sec="cobertura"] .rg-cob-f:not(.rg-tab-cab)');
  ok(cob.join(' / ') === `Oficina Central|0 %|— / Hotel Beta|33 %|${ultimoDia(M2) - 25} d / Hotel Alfa|50 %|16 d`, `Cobertura por hotel: % a tiempo (lo peor arriba) y máximo de días sin visita; el centro, sin visitas que contar (${cob.join(' / ')})`);
  const cobMal = await page.$$eval('#rep-doc [data-sec="cobertura"] .mal', (xs) => xs.map((x) => x.textContent || 'barra').join('|'));
  ok(cobMal === 'barra|0 %|barra|33 %|16 d', `En rojo: menos del 50 % y más de 15 días sin visita (${cobMal})`);
  const kM = await filas(page, '#rep-doc [data-sec="indicadores"] .rg-kpi');
  ok(kM.length === 1 && kM[0] === `Absentismo|4,9 %|▲ 0,2 pp vs ${MESES_C[Number(M3.slice(5)) - 1]} · ✗ obj. 4,5 %`, `Indicadores del mes: una tarjeta por indicador, con ▲▼ y el objetivo (${kM.join(' / ')})`);
  ok((await page.$$eval('#rep-doc [data-sec="indicadores"] .rg-kpi-l line.obj', (xs) => xs.length)) === 1 && (await page.$$eval('#rep-doc [data-sec="indicadores"] .rg-kpi-l circle.ult.b-preocupa', (xs) => xs.length)) === 1, 'Con su línea de 12 meses, el objetivo discontinuo y el punto en rojo si no cumple');
  ok((await sec(page, 'indicadores')).includes('Cierre de mes.'), 'Dice si es cierre o provisional');
  const vm = await sec(page, 'viene');
  const mesM1 = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(M1.slice(5)) - 1];
  ok(vm.startsWith(`Lo que viene en ${mesM1}`) && vm.includes('Preparar evaluación anual') && vm.includes('Día 60 · Rita Font') && vm.includes('Xavi Ros ★ · 2 años en Hotel Beta'), 'Lo que viene el mes próximo: tareas, días 30/60/90 y aniversarios');
  ok((await sec(page, 'tareas')).includes('Cerrar presupuesto de obra'), 'Tareas cerradas en el mes');
  const iM = await indice(page);
  ok(iM.v === '50' && iM.d === `▼ 50 vs fin de ${MESES_C[Number(M3.slice(5)) - 1]}` && iM.cls.includes('mal'), `Ánimo del mes: el índice a fin de mes, en rojo si baja frente al mes anterior (${JSON.stringify(iM)})`);
  const smM = await semaforo(page);
  ok(
    smM.join(' / ') === 'Hotel Alfa|0 en orden · 2 a seguir de cerca · 0 necesitan apoyo · 2 sin marcar|50 / Hotel Beta|0 en orden · 0 a seguir de cerca · 0 necesitan apoyo · 3 sin marcar|— / Oficina Central|0 en orden · 0 a seguir de cerca · 0 necesitan apoyo · 1 sin marcar|—',
    `El semáforo de cada hotel a fin de mes, lo que más preocupa arriba (${smM.join(' / ')})`,
  );
  const cal = await page.$$eval('#rep-doc [data-sec="animo"] .rg-calor', (cs) => cs.map((c) => ({ cab: c.querySelectorAll('.rg-cal-s').length, n: [...c.querySelectorAll('.rg-n')].map((x) => x.textContent), ult: [...c.querySelectorAll('.rg-cal-c')].at(-1)?.textContent, cls: [...c.querySelectorAll('.rg-cal-c')].at(-1)?.className })));
  ok(cal.length === 1 && cal[0].cab === 8 && cal[0].n.join() === 'Hotel Alfa' && cal[0].ult === '50' && cal[0].cls.includes('c-regular'), `8 semanas, hotel a hotel: un mapa de calor (solo los hoteles con semáforos) (${JSON.stringify(cal)})`);
  const anMt = await sec(page, 'animo');
  ok(!/Empeoran|Mejoran/.test(anMt) && /Necesitan apoyo a \d+ \S+( \d{4})? · 0 Nadie\./.test(anMt), `En un mes pasado: quién necesitaba apoyo al acabar el mes, sin empeoran ni mejoran (${anMt})`);
  await shot(page, 'rep-mensual');

  // ── A hoy ─────────────────────────────────────────────────────────────────
  await tipo(page, 'hoy');
  ok((await page.inputValue('#rep-ambito')) === '' && limpio(await page.textContent('#rep-periodo')) === n.hoy.etiqueta, `A hoy: todos los hoteles y la fecha de hoy (${n.hoy.etiqueta})`);
  ok((await page.isHidden('[data-rep-mover="-1"]')) && (await page.isHidden('[data-rep-mover="1"]')), 'Sin flechas de periodo: es una foto de hoy');
  ok((await doc(page)).includes(`Situación a hoy ${n.hoy.etiqueta} · Todos los hoteles`), 'Título y subtítulo');
  const sit = await filas(page, '#rep-doc [data-sec="situacion"] .rg-tab-f');
  ok(sit.length === 3 && sit[2] === 'Oficina Central|no se visita|100|0', `Con todos, el tablero: una fila por hotel; el centro, que no se visita, al final (${sit.join(' / ')})`);
  ok(/^Hotel Beta\|([7-9]|1[0-3])\|33\|0$/.test(sit[0]) && /^Hotel Alfa\|[0-6]\|75\|2$/.test(sit[1]), `Lo más urgente arriba: días sin visita, cobertura a hoy y vencidas (${sit.slice(0, 2).join(' / ')})`);
  const sitMal = await page.$$eval('#rep-doc [data-sec="situacion"] .rg-tab-f .mal', (xs) => xs.map((x) => x.textContent).join('|'));
  ok(sitMal === '33|2', `En rojo: cobertura por debajo del 50 % y vencidas (${sitMal})`);
  const iH = await indice(page);
  ok(iH.v === '67' && iH.d === `▲ 17 vs fin de ${MESES_C[Number(M1.slice(5)) - 1]}`, `Ánimo a hoy: el índice frente a fin del mes pasado (${JSON.stringify(iH)})`);
  const smH = await semaforo(page);
  ok(smH[0] === 'Hotel Alfa|2 en orden · 0 a seguir de cerca · 1 necesita apoyo · 1 sin marcar|67' && smH.length === 3, `Con todos, el semáforo por hotel (${smH.join(' / ')})`);
  const mos = await page.$$eval('#rep-doc [data-sec="animo"] .rg-mos-f', (fs) => fs.map((f) => `${f.querySelector('.rg-n').textContent}: ${[...f.querySelectorAll('.rg-dots i')].map((i) => i.className).join(' ')}`));
  ok(mos[0] === 'Hotel Alfa: b-preocupa clave b-bien b-bien nuevo b-sin' && mos.length === 3, `El equipo en bolitas: una por persona, con la persona clave y quien está en sus 90 días (${mos.join(' / ')})`);
  ok((await page.getAttribute('#rep-doc [data-sec="animo"] .rg-dots i.clave', 'title')) === 'Lola Gil ★ · Necesita apoyo', 'Cada bolita dice quién es al pasar por encima (en pantalla)');
  const txH = (await q(page, async () => {
    const r = await import('./js/core/reportes.js');
    return r.textoReporte(r.reporteHoy(null), { seccion: 'animo', autor: 'Ana' });
  })).split('\n');
  ok(txH[0] === 'QUÉ NECESITA EL EQUIPO · Situación a hoy' && txH.includes('Por hotel:') && txH.includes('· Hotel Alfa: 🔴🟢🟢⚪ (índice 67)') && txH.includes('· Hotel Beta: ⚪⚪⚪'), `En texto, el semáforo de cada hotel en bolitas (${txH.slice(0, 9).join(' | ')})`);
  ok(!txH.includes('El equipo:') && txH.includes('Lo que dicen los datos:') && txH.includes('Nada que destacar.'), 'Sin repetir las bolitas del equipo (ya van por hotel)');
  const anH = await sec(page, 'animo');
  ok(anH.includes('Lo que dicen los datos Nada que destacar.') && anH.includes('Necesitan apoyo · 1 Lola Gil'), `Lo que dicen los datos (aquí, nada) y quién necesita apoyo (${anH})`);
  const gC = await gente(page, 'personas', 0);
  const gT = await gente(page, 'personas', 1);
  ok(gC.join(' / ') === 'XR|Xavi Ros ★|Jefe de sala · Hotel Beta|nunca' && !gT.some((x) => x.includes('Xavi Ros')), `Personas clave sin contacto, con su bolita y el porqué (y no se repiten en «A quién te toca ver») (${gC.join(' / ')})`);
  ok(gT.includes('JP|Jordi Puig|Jefe de recepción · Hotel Alfa|170 días'), `A quién te toca ver (${gT.join(' / ')})`);
  const tiraA = await page.$$eval('#rep-doc [data-sec="personas"] .rg-tira i', (xs) => `${xs.length}|${xs.filter((x) => x.classList.contains('si')).length}|${xs[0].className}`);
  ok(tiraA === '31|1|hoy' && (await sec(page, 'personas')).includes('Aniversarios de los próximos 30 días · 1') && (await sec(page, 'personas')).includes('Carla Vidal ★ Hotel Beta · 3 años'), `Aniversarios de los próximos 30 días, en su tira (${tiraA})`);
  ok((await sec(page, 'anio')).startsWith(`El año ${HOY.slice(0, 4)} hasta hoy`) && (await page.$$eval('#rep-doc [data-sec="anio"] .rep-cifra', (xs) => xs.length)) === 3, 'El año hasta hoy: visitas, interacciones y personas');
  const mesesA = await page.$$eval('#rep-doc [data-sec="anio"] .rg-mes', (xs) => `${xs.length}|${xs.filter((x) => x.classList.contains('futuro')).length}`);
  ok(mesesA === `12|${12 - Number(HOY.slice(5, 7))}`, `Y mes a mes, en 12 barras (los que faltan, apagados) (${mesesA})`);
  const anioBcn = M3.slice(0, 4) === M2.slice(0, 4) ? '4,8 %' : '4,9 %';
  const kH = await filas(page, '#rep-doc [data-sec="indicadores"] .rg-kpi');
  ok(kH[0] === `Absentismo|4,9 %|✗ no cumple · obj. 4,5 %|año ${anioBcn}`, `Indicadores con todos: el total BCN del último mes cargado, en tarjetas (${kH.join(' / ')})`);
  ok((await page.$$eval('#rep-doc [data-sec="indicadores"] .rg-bala i.mal', (xs) => xs.length)) === 1 && (await sec(page, 'indicadores')).includes(`Último dato cargado: ${MESES[Number(M2.slice(5)) - 1]} ${M2.slice(0, 4)} (cierre de mes)`), 'Con la barra frente al objetivo y de qué mes es el dato');
  await shot(page, 'rep-hoy');

  await page.selectOption('#rep-ambito', 'hot_1');
  await hasta(page, () => document.querySelector('#rep-doc .rep-sub').textContent.includes('Hotel Alfa'));
  const cab = await sec(page, 'situacion');
  ok(cab.startsWith('El hotel') && cab.includes('Dirige Marta Soler') && /Última visita \d+ \S+ \((hoy|ayer|hace \d días)\)/.test(cab) && cab.includes('Cobertura a hoy 75 % · 3 de 4 vistas dentro de su umbral'), `Un hotel: quién lo dirige, última visita y cobertura a hoy (${cab})`);
  const chH1 = await chips(page);
  ok(chH1 === '2 en orden · 0 a seguir de cerca · 1 necesita apoyo' && (await sec(page, 'animo')).includes('75 % del equipo con semáforo · 3 de 4'), `Ánimo del hotel (${chH1})`);
  const mos1 = await page.$$eval('#rep-doc [data-sec="animo"] .rg-mos-f .rg-n', (xs) => xs.map((x) => x.textContent));
  ok(!(await page.$('#rep-doc [data-sec="animo"] .rg-sem')) && mos1.join() === 'Cocina,Alimentos y bebidas,Sin departamento,Recepción' && (await sec(page, 'animo')).includes('El equipo, por departamento'), `Con un hotel, sin semáforo por hotel y las bolitas por departamento (${mos1})`);
  const pe = await sec(page, 'personas');
  const toca1 = await page.$$eval('#rep-doc [data-sec="personas"] .rg-gente li', (xs) => xs.map((li) => [...li.querySelectorAll('.rg-av, .rg-gt b, .rg-gt small, .rg-tag')].map((c) => c.textContent.trim()).join('|')));
  ok(pe.includes('Personas clave sin contacto · 0 Ninguna: todas dentro de su umbral.') && toca1.join(' / ') === 'JP|Jordi Puig|Jefe de recepción|170 días', `Personas: ninguna clave fuera de umbral; a quién te toca ver, con su puesto y sus días (${toca1.join(' / ')})`);
  const pista1 = await page.$$eval('#rep-doc [data-sec="personas"] .rg-pista-f:not(.rg-pista-esc)', (xs) => xs.map((x) => `${x.querySelector('.rg-gt b').textContent}|${x.querySelector('.rg-pista-t i').style.left}|${x.querySelector('.rg-pista-d').textContent}`));
  ok(/^Nil Soto\|[\d.]+%\|día \d+$/.test(pista1.join(' / ')) && pe.includes('Primeros 90 días · 1'), `Primeros 90 días, cada uno en su pista (${pista1.join(' / ')})`);
  const pen = await sec(page, 'pendiente');
  ok(pen.startsWith('Lo pendiente · 3 (2 vencidas)') && pen.includes('Vencidas · 2') && pen.includes('Por vencer · 1 Revisar turnos de recepción'), `Lo pendiente del hotel: lo vencido y lo que está por vencer (${pen})`);
  const penR = await page.$$eval('#rep-doc [data-sec="pendiente"] .rg-ret-f .rg-gt b', (xs) => xs.map((x) => x.textContent).join(' / '));
  const tramos = await page.$$eval('#rep-doc [data-sec="pendiente"] .rg-tramos i', (xs) => xs.map((x) => Number(x.textContent)).reduce((a, b) => a + b, 0));
  ok(penR === 'Preparar evaluación anual / Pedir refuerzo para cocina' && tramos === 2, `Lo vencido por antigüedad, la más vieja arriba (${penR})`);
  const anio = M3.slice(0, 4) === M2.slice(0, 4) ? '4,3 %' : '4,6 %';
  const kH1 = await filas(page, '#rep-doc [data-sec="indicadores"] .rg-kpi');
  ok(kH1[0] === `Absentismo|4,6 %|✗ no cumple · obj. 4,5 %|BCN 4,9 % · año ${anio}`, `Indicadores de un hotel: último dato, objetivo, total BCN y el año (${kH1.join(' / ')})`);
  ok((await page.$$eval('#rep-doc [data-sec="indicadores"] .rg-kpi-s .mal', (xs) => xs.length)) === 1 && (await sec(page, 'indicadores')).includes('(cierre de mes)'), 'El dato que no llega al objetivo, en rojo; y si es cierre o provisional');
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
  ok(limpio(await page.textContent('#rep-config')).includes('Qué necesita el equipo: el índice, el equipo en bolitas (con todos, el semáforo por hotel), lo que dicen los datos y quién necesita apoyo Solo para ti') && (await page.isDisabled('[data-rep-serie]')), 'El ánimo va marcado «Solo para ti»; «Volver a lo de serie», apagado');
  ok(!(await page.$('#rep-objetivo')), 'El objetivo de género solo sale en el reporte de género');
  await shot(page, 'rep-config');
  const txt = await q(page, async () => {
    const r = await import('./js/core/reportes.js');
    return r.textoReporte(r.reporte('hoy', { hotelId: 'hot_1' }), { autor: 'Ana' });
  });
  ok(txt.includes('QUÉ NECESITA EL EQUIPO (solo para ti)') && txt.includes('1 persona necesita apoyo') && !txt.includes('Lola Gil'), 'En el texto, «Qué necesita el equipo» también va marcado, y sin nombres');
  ok(txt.trim().endsWith('Confidencial · datos personales'), 'Y acaba con «Confidencial · datos personales»');
  await page.click('#rep-config [data-rep-sec="animo"]');
  await hasta(page, () => !document.querySelector('#rep-doc [data-sec="animo"]'));
  ok((await q(page, async () => (await import('./js/core/store.js')).get('rep_hoy')?.data)).s_animo === false, 'Quitar una sección la quita del reporte y se guarda en su registro (rep_hoy)');
  ok((await q(page, () => document.activeElement?.dataset?.repSec)) === 'animo', 'La casilla no pierde el foco al repintar');
  await page.click('#rep-config [data-rep-sec="indicadores"]');
  await hasta(page, () => !document.querySelector('#rep-doc [data-sec="indicadores"]'));
  ok(!(await page.isDisabled('[data-rep-serie]')), '«Volver a lo de serie», ya disponible');
  // La configuración de un reporte no toca la de otro
  ok(JSON.stringify(await q(page, async () => (await import('./js/core/reportes.js')).configReporte('semanal'))) === JSON.stringify({ cifras: true, visitas: true, hoteles: true, tareas: true, animo: true, viene: true, datos: true, interacciones: false }), 'Cada reporte tiene su configuración');

  // ── Sincronizar la configuración ──────────────────────────────────────────
  const archivo = await q(page, async () => {
    const s = await import('./js/core/sync.js');
    const f = await s.crearExportacion();
    await s.marcarExportado(f, s.nombreArchivo(f)); // como al exportar de verdad
    return s.textoArchivo(f);
  });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await equiposPequenos(ctxB);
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
  const gn0 = await sec(page, 'numero');
  const gNum = await page.$eval('#rep-doc [data-sec="numero"] .rg-num-v b', (e) => e.textContent);
  ok(gNum === '50' && gn0.includes('3 mujeres · 3 hombres') && gn0.includes('objetivo 40 % · lo cumples ✓'), `El número: % de mujeres frente al objetivo (${gn0})`);
  ok(gn0.includes('2 personas sin género indicado (no cuentan en el %)') && (await page.isVisible('#rep-doc [data-sec="numero"] .rg-100 .obj')), 'Con su barra, la marca del objetivo y cuántas personas no tienen el género puesto');
  const gn = await piramide(page, 'niveles');
  ok(gn.join(' / ') === '1|Dirección de hotel —|0 / 2|Jefaturas 40 %|3', `Pirámide por nivel: mujeres a la izquierda, hombres a la derecha (${gn.join(' / ')})`);
  ok(!(await page.$('#rep-doc [data-sec="niveles"] .rg-embudo')), 'Sin el embudo si la dirección no llega a 5 personas');
  const gd = await barras(page, 'niveles');
  ok(gd[0] === 'Alimentos y bebidas|solo 2 con género|—' && gd.includes('Mantenimiento|solo 1 con género|—') && gd.includes('Revenue|sin género indicado|—') && gd.length === 6, `Departamentos (se juntan aunque estén escritos distinto; sin % con menos de 5) (${gd.join(' / ')})`);
  ok((await page.$$eval('#rep-doc [data-sec="niveles"] small.mal', (xs) => xs.length)) === 0 && (await sec(page, 'niveles')).includes('Objetivo: 40 %'), 'Objetivo de serie: 40 % (el 40 % llega)');
  const gt = await piramide(page, 'antiguedad');
  ok(gt.join(' / ') === '0|10 o más —|0 / 1|5 a 10 —|1 / 1|3 a 5 —|0 / 1|1 a 3 —|1 / 0|Menos de 1 —|1', `Pirámide por años en el puesto (${gt.join(' / ')})`);
  const gh = await barras(page, 'hoteles');
  ok(
    gh.join(' / ') === 'Total BCN|3 mujeres · 3 hombres|50 % / Oficina Central|sin género indicado|— / Hotel Alfa|solo 4 con género|— / Hotel Beta|solo 2 con género|—',
    `Por hotel: el total arriba y cada hotel, con la marca del objetivo (${gh.join(' / ')})`,
  );
  ok((await page.$$eval('#rep-doc [data-sec="hoteles"] .rg-b100-f.total .obj', (xs) => xs.length)) === 1, 'La marca del objetivo en cada barra');
  const ga = await page.$$eval('#rep-doc [data-sec="atencion"] .rg-esp-f', (xs) => xs.map((x) => [...x.querySelectorAll('.rg-pir-v')].map((v) => v.textContent).join('|')));
  const gaL = await page.$$eval('#rep-doc [data-sec="atencion"] .rg-esp-l', (xs) => xs.map((x) => x.textContent).join(' / '));
  ok(gaL === 'Interacciones por persona (90 días) / Vistas a tiempo / Necesitan apoyo' && /^[\d,]+\|[\d,]+$/.test(ga[0]) && ga[1] === '3 de 3|1 de 3' && ga[2] === '1|0', `Tu atención por género, en espejo: contacto, umbral y quién necesita apoyo (${ga.join(' / ')})`);
  ok((await sec(page, 'atencion')).startsWith('Tu atención por género Solo para ti') && (await sec(page, 'atencion')).includes('3 mujeres · 3 hombres'), 'Tu atención, «Solo para ti»');
  const gf = await page.$$eval('#rep-doc [data-sec="datos"] .rg-frase', (xs) => xs.map((x) => `${x.querySelector('.rg-ic').textContent} ${x.querySelector('p').textContent.replace(/\s+/g, ' ').trim()}`));
  ok(gf.length === 1 && gf[0].startsWith('❔ 2 personas sin género indicado:'), `Lo que dicen los datos: solo lo que tiene gente suficiente (${gf.join(' / ')})`);
  const gTodo = await doc(page);
  ok(!['Marta', 'Lola', 'Nil', 'Jordi', 'Carla', 'Xavi', 'Rita', 'Eva'].some((x) => gTodo.includes(x)), 'Sin ningún nombre: solo cifras');
  await shot(page, 'rep-genero');
  // El objetivo, en «Configurar»
  await page.click('[data-rep-config]');
  await page.waitForSelector('#rep-config:not([hidden]) #rep-objetivo');
  ok((await page.inputValue('#rep-objetivo')) === '40' && (await page.isDisabled('[data-rep-serie]')), 'Configurar: el objetivo, 40 % de serie');
  await page.fill('#rep-objetivo', '50');
  await page.press('#rep-objetivo', 'Tab');
  await hasta(page, () => document.querySelector('#rep-doc [data-sec="niveles"] small.mal'));
  ok((await page.$$eval('#rep-doc [data-sec="niveles"] small.mal', (xs) => xs.map((x) => x.textContent).join('|'))) === '40 %' && (await sec(page, 'niveles')).includes('Objetivo: 50 %'), 'Por debajo del objetivo, en rojo');
  ok((await page.getAttribute('#rep-doc [data-sec="numero"] .rg-100 .obj', 'style')).includes('left:50%'), 'Y la marca del objetivo se mueve');
  ok((await q(page, async () => (await import('./js/core/store.js')).get('rep_genero')?.data.objetivo)) === 50 && !(await page.isDisabled('[data-rep-serie]')), 'El objetivo se guarda (y viaja al sincronizar)');
  await page.selectOption('#rep-ambito', 'hot_1');
  await hasta(page, () => document.querySelector('#rep-doc .rep-sub').textContent.includes('Hotel Alfa'));
  const gh1 = await barras(page, 'hoteles');
  ok(gh1.join(' / ') === 'Hotel Alfa|solo 4 con género|—', `Con un hotel, solo el suyo, sin total (${gh1.join(' / ')})`);
  await page.selectOption('#rep-ambito', '');
  await page.click('[data-rep-serie]');
  await hasta(page, () => !document.querySelector('#rep-doc [data-sec="niveles"] small.mal'));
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
  ok(lin.includes('· Hotel Alfa — 2 interacciones · 1 visita') && lin.includes('  Viste a: Lola Gil ★, Marta Soler, Nil Soto') && lin.includes('· Hotel Beta — sin tocar esta semana') && lin.includes('Vencidas, a día de hoy · 2:'), 'Con las listas en líneas');
  ok(/^BCN Radar 1\.\d+ · .+ · Ana$/.test(lin.at(-2)) && lin.at(-1) === 'Confidencial · datos personales', 'Y al final, la fecha, quién lo genera y «Confidencial · datos personales»');
  await hasta(page, () => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Copiado')));
  ok(true, 'Avisa de que está copiado');
  ok((await page.$$eval('#rep-doc [data-rep-copiar-sec]', (xs) => xs.map((x) => x.dataset.repCopiarSec).join())) === 'animo', 'Un botón «Copiar» en la sección de ánimo');
  await q(page, () => (window.__copiado = null));
  await page.click('#rep-doc [data-rep-copiar-sec="animo"]');
  await hasta(page, () => window.__copiado);
  const ca = (await q(page, () => window.__copiado)).split('\n');
  ok(ca[0] === 'QUÉ NECESITA EL EQUIPO · Actividad semanal' && ca.includes('· Índice del equipo: 67/100 (▲17 vs semana anterior)') && ca.includes('  🟢 2 en orden · 🟡 0 a seguir de cerca · 🔴 1 necesita apoyo · ⚪ 5 sin marcar'), `«Copiar» en «Qué necesita el equipo»: solo esa sección, con bolitas (${ca.slice(0, 5).join(' | ')})`);
  ok(ca.some((l) => l.includes('1 persona necesita apoyo')) && !ca.some((l) => l.includes('Lola Gil')) && !ca.includes('CIFRAS') && ca.at(-1) === 'Confidencial · datos personales' && /^BCN Radar 1\.\d+ · .+ · Ana$/.test(ca.at(-2)), `Cuánta gente necesita apoyo, sin nombres ni el resto del reporte, y el pie confidencial (${ca.slice(-4).join(' | ')})`);
  await hasta(page, () => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Copiado con bolitas')));
  ok(true, 'Avisa: «Copiado con bolitas», para pegarlo en WhatsApp o en Teams');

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
  const prA = await q(page, () => ({
    boton: !!document.querySelector('#print-root .rep-copiar-sec'),
    indice: !!document.querySelector('#print-root .rg-indice'),
    color: getComputedStyle(document.querySelector('#print-root .rg-chip i.b-bien')).backgroundColor,
    exacto: getComputedStyle(document.querySelector('#print-root .rep-doc')).printColorAdjust,
  }));
  ok(!prA.boton && prA.indice && prA.color === 'rgb(62, 138, 82)' && prA.exacto === 'exact', `Y los gráficos salen con sus colores, sin el botón de copiar (${JSON.stringify(prA)})`);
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
  // Logo de la marca (1.4): con un hotel de una marca con logo, arriba a la derecha; también al imprimir.
  const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  ok((await page.locator('#rep-doc .rep-logo').count()) === 0, 'Sin marca, sin logo en el reporte');
  await q(page, async (logo) => {
    const s = await import('./js/core/store.js');
    await s.save('marca', 'mar_uno', { nombre: 'Marca Uno', logo });
    await s.save('hotel', 'hot_2', { ...s.get('hot_2').data, marca: 'Marca Uno' });
  }, LOGO);
  await page.waitForSelector('#rep-doc .rep-doc-head.con-logo .rep-logo img');
  const lg = await q(page, () => {
    const img = document.querySelector('#rep-doc .rep-logo img');
    const r = img.closest('.rep-logo').getBoundingClientRect();
    const t = document.querySelector('#rep-doc .rep-doc-head h1').getBoundingClientRect();
    return { src: img.getAttribute('src').slice(0, 22), alt: img.alt, fondo: getComputedStyle(img.parentElement).backgroundColor, derecha: r.left > t.left + 100, borde: getComputedStyle(img.parentElement).borderTopWidth };
  });
  ok(lg.src === 'data:image/png;base64,' && lg.alt === 'Logo de Marca Uno' && lg.fondo === 'rgb(255, 255, 255)' && lg.derecha && lg.borde === '0px', `Con su marca, el logo en su placa blanca, sin borde, a la derecha del título (${JSON.stringify(lg)})`);
  await page.click('[data-rep-imprimir]');
  ok((await q(page, () => document.querySelector('#print-root .rep-doc-head .rep-logo img')?.alt)) === 'Logo de Marca Uno', 'Y en lo que se imprime (o se guarda en PDF)');
  await q(page, () => dispatchEvent(new Event('afterprint')));
  await tipo(page, 'semanal');
  ok((await page.locator('#rep-doc .rep-logo').count()) === 1, 'En el semanal de ese hotel, también');
  await page.selectOption('#rep-ambito', '');
  await page.waitForFunction(() => document.querySelector('#rep-doc .rep-sub')?.textContent.includes('Todos'));
  ok((await page.locator('#rep-doc .rep-logo').count()) === 0, 'Con todos los hoteles, sin logo');
  await page.selectOption('#rep-ambito', 'hot_1');
  await page.waitForFunction(() => document.querySelector('#rep-doc .rep-sub')?.textContent.includes('Hotel Alfa'));
  ok((await page.locator('#rep-doc .rep-logo').count()) === 0, 'Con un hotel sin marca, tampoco');
  const txtL = await q(page, async () => {
    const R = await import('./js/core/reportes.js');
    return R.textoReporte(R.reporte('hoy', { hotelId: 'hot_2' }));
  });
  ok(!txtL.includes('data:image'), 'El texto copiado sigue siendo solo texto');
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
  await equiposPequenos(m);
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
  const NOMBRE_T = { hoy: 'A hoy', semanal: 'Semanal', mensual: 'Mensual', genero: 'Género' };
  for (const t of ['semanal', 'mensual', 'hoy', 'genero']) {
    await tipo(mp, t);
    if (t === 'mensual') {
      await mp.click('[data-rep-mover="-1"]');
      await mp.click('[data-rep-mover="-1"]');
      await hasta(mp, () => document.querySelector('#rep-doc .rg-mesc'));
    }
    if (t === 'hoy') {
      await mp.selectOption('#rep-ambito', 'hot_1');
      await hasta(mp, () => document.querySelector('#rep-doc [data-sec="indicadores"] .rg-kpi'));
    }
    const tablaM = await q(mp, () => [...document.querySelectorAll('#rep-doc .rep-tabla-w')].map((x) => x.scrollWidth - x.clientWidth));
    ok(tablaM.every((d) => d <= 1), `${NOMBRE_T[t]}: si hay tablas, caben sin desplazarse de lado (${tablaM})`);
    const graf = await q(mp, () => {
      const doc = document.querySelector('#rep-doc').getBoundingClientRect();
      const xs = [...document.querySelectorAll('#rep-doc [class^="rg-"], #rep-doc [class*=" rg-"]')];
      return { n: xs.length, fuera: xs.filter((x) => x.getBoundingClientRect().right > doc.right + 1).map((x) => x.className).slice(0, 5), body: document.querySelector('#dlg-reportes .dlg-body').scrollWidth - document.querySelector('#dlg-reportes .dlg-body').clientWidth };
    });
    ok(graf.n > 20 && !graf.fuera.length && graf.body <= 1, `${NOMBRE_T[t]}: los gráficos caben en el móvil (${JSON.stringify(graf)})`);
    if (t === 'genero') await shot(mp, 'rep-genero-movil');
    if (t === 'hoy') await shot(mp, 'rep-hoy-movil');
    if (t === 'mensual') await shot(mp, 'rep-mensual-movil');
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

  // ── Lo que dicen los datos: las reglas, con datos a propósito (cada una en su navegador limpio) ──────
  const limpioCtx = async (semilla, arg) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await equiposPequenos(c);
    const p = await c.newPage();
    watchErrors(p, errors);
    await p.goto(BASE);
    await bienvenida(p);
    await p.evaluate(semilla, arg);
    await p.reload();
    await p.waitForSelector('.per-row');
    return { c, p };
  };
  const D = { d20: mas(HOY, -20), d16: mas(HOY, -16), d5: mas(HOY, -5), d100: mas(HOY, -100), d55: mas(HOY, -55), d10: mas(HOY, -10), anios3: menosAnios(mas(HOY, -40), 3), altas: [1, 2, 3, 4, 5].map((k) => mas(HOY, -100 - 9 * k)) };
  const ra = await limpioCtx(async (D) => {
    const s = await import('./js/core/store.js');
    await s.save('hotel', 'hot_u', { codigo: '1', nombre: 'Hotel Uno', marca: '', foco: false, contexto: '', ubicacion: null });
    await s.save('hotel', 'hot_d', { codigo: '2', nombre: 'Hotel Dos', marca: '', foco: false, contexto: '', ubicacion: null });
    const per = async (id, nombre, hotelId, departamento, extra = {}) => {
      await s.save('persona', id, { nombre, contacto: '', contexto: '', ...extra });
      await s.save('asignacion', null, { personaId: id, hotelId, puesto: 'Jefe de equipo', departamento, desde: D.anios3, hasta: '' });
    };
    const termo = (pid, fecha, termometro) => s.save('interaccion', null, { fecha, hora: '10:00', hotelId: 'hot_u', personaIds: [pid], tipo: 'Individual', titulo: '', registradoPor: 'Ana', termometro });
    await per('u1', 'Ana Uno', 'hot_u', 'Pisos', { clave: true });
    await per('u2', 'Bea Uno', 'hot_u', 'Pisos');
    await per('u3', 'Ciro Uno', 'hot_u', 'Pisos');
    await per('u4', 'Dani Uno', 'hot_u', 'Pisos');
    await per('u5', 'Eli Uno', 'hot_u', 'Cocina');
    await per('u6', 'Fran Uno', 'hot_u', 'Cocina');
    for (let k = 1; k <= 5; k++) await per(`d${k}`, `Persona Dos ${k}`, 'hot_d', 'Recepción');
    await termo('u1', D.d20, 'preocupa');
    await termo('u2', D.d16, 'preocupa');
    await termo('u3', D.d5, 'regular');
    await termo('u4', D.d5, 'bien');
    await termo('u5', D.d55, 'bien'); // caduca dentro de 5 días (vale 60)
  }, D);
  const fa = await q(ra.p, async () => {
    const r = await import('./js/core/reportes.js');
    return { todos: r.frasesAnimo(null), uno: r.frasesAnimo('hot_u') };
  });
  const fTxt = (x) => `${x.ic} ${x.b}${x.txt ? ` ${x.txt}` : ''}`;
  ok(
    fa.todos.map(fTxt).join(' / ') ===
      '⏳ Ana Uno lleva 20 días con «Necesita apoyo» y no has vuelto a hablar desde entonces (y 1 persona más). / 🔥 Hotel Uno concentra 2 de las 2 personas que necesitan apoyo. / 👀 Hotel Dos: 5 personas y ninguna con semáforo. No sabes cómo están. / 🧩 Pisos es el departamento más tocado: 3 de 4 necesitan seguimiento o apoyo. / 🕰️ 1 marca caduca en los próximos 7 días: si sigue haciendo falta, vuelve a marcarla en la próxima interacción.',
    `Ánimo: cada regla habla solo si hay algo que decir, por orden de importancia (${fa.todos.map(fTxt).join(' / ')})`,
  );
  ok(fa.todos[0].cls === 'mal' && fa.todos[0].acc === 'Te toca: es persona clave.', 'Con lo que te toca hacer si es persona clave');
  ok(fa.uno.map((x) => x.ic).join('') === '⏳🧩🕰️', `Con un hotel, sin las reglas de comparar hoteles (${fa.uno.map((x) => x.ic).join('')})`);
  await ra.p.click('.top .rep-btn');
  await ra.p.waitForSelector('#dlg-reportes[open] #rep-doc h1');
  await tipo(ra.p, 'hoy');
  const fv = await ra.p.$$eval('#rep-doc [data-sec="animo"] .rg-frase', (xs) => xs.map((x) => `${x.className}|${x.querySelector('.rg-acc')?.textContent || ''}`));
  ok(fv.length === 5 && fv[0] === 'rg-frase mal|Te toca: es persona clave.', `En el reporte, como tarjetas (${fv.join(' / ')})`);
  await ra.c.close();

  const rg = await limpioCtx(async (D) => {
    const s = await import('./js/core/store.js');
    const hs = ['Alfa', 'Beta', 'Gamma', 'Delta', 'Épsilon', 'Zeta'];
    for (const [k, n] of hs.entries()) await s.save('hotel', `h${k}`, { codigo: String(k + 1), nombre: `Hotel ${n}`, marca: '', foco: false, contexto: '', ubicacion: null });
    const per = async (id, hotelId, puesto, departamento, genero, desde = D.anios3) => {
      await s.save('persona', id, { nombre: `Persona ${id}`, contacto: '', contexto: '', genero });
      await s.save('asignacion', null, { personaId: id, hotelId, puesto, departamento, desde, hasta: '' });
    };
    const charla = (pid) => s.save('interaccion', null, { fecha: D.d10, hora: '10:00', hotelId: 'h0', personaIds: [pid], tipo: 'Individual', titulo: '', registradoPor: 'Ana', termometro: '' });
    for (const k of hs.keys()) await per(`dir${k}`, `h${k}`, 'Director de hotel', '', k ? 'hombre' : 'mujer');
    // Fechas de alta distintas: si cinco o más comparten fecha, la app la toma como fecha de carga masiva.
    for (let k = 1; k <= 5; k++) await per(`pis${k}`, 'h0', 'Gobernanta', 'Pisos', 'mujer', D.altas[k - 1]);
    for (let k = 1; k <= 5; k++) await per(`man${k}`, 'h0', 'Jefe de mantenimiento', 'Mantenimiento', 'hombre');
    await per('rec1', 'h1', 'Jefe de recepción', 'Recepción', '');
    for (const pid of ['dir0', 'pis1', 'pis2', 'pis3', 'pis4', 'pis5']) {
      await charla(pid);
      await charla(pid);
    }
  }, D);
  const fg = await q(rg.p, async () => {
    const r = await import('./js/core/reportes.js');
    return r.reporteGenero(null).secciones.find((x) => x.id === 'datos').bloques[0].items;
  });
  const fgT = fg.map(fTxt);
  ok(fg.map((x) => x.ic).join('') === '🪜🏨🧩🌱👀❔', `Género: las seis reglas, como mucho seis frases (${fgT.join(' / ')})`);
  ok(fgT[0] === '🪜 Techo de cristal: las mujeres son el 50 % de las jefaturas, pero el 17 % de la dirección.', `Techo de cristal (${fgT[0]})`);
  ok(fgT[1].startsWith('🏨 5 hoteles sin ninguna mujer en la dirección:') && fgT[2] === '🧩 Departamentos muy segregados: Pisos (100 %), casi todo mujeres; Mantenimiento (0 %), casi todo hombres.', `Hoteles sin mujeres en la dirección y departamentos segregados (${fgT[1]} / ${fgT[2]})`);
  ok(fgT[3] === '🌱 Vas hacia el objetivo: de quien empezó en su puesto en los últimos 12 meses, el 100 % son mujeres.' && fgT[4] === '👀 Ves menos a los hombres: 0 interacciones por persona frente a 2 (un 100 % menos).' && fgT[5].startsWith('❔ 1 persona sin género indicado:'), `Altas, tu atención y quién no tiene el género (${fgT.slice(3).join(' / ')})`);
  ok(!fgT.join(' ').includes('Persona '), 'Sin ningún nombre');
  await rg.c.close();

  // Lo que dicen los datos de la semana: cada regla, con su umbral (semana anterior, ya cerrada)
  const W = { L: LUNES_ANT, dias: Object.fromEntries([-70, -21, -14, -7, -4, 0, 1, 2, 3, 4].map((k) => [k, mas(LUNES_ANT, k)])), anios3: D.anios3, venc: [mas(HOY, -2), mas(HOY, -10), mas(HOY, -40)] };
  const rs = await limpioCtx(async (W) => {
    const s = await import('./js/core/store.js');
    W.d = (k) => W.dias[k];
    const hs = [['hot_u', 'Hotel Uno'], ['hot_d', 'Hotel Dos'], ['hot_t', 'Hotel Tres'], ['hot_c', 'Hotel Cuatro']];
    for (const [id, nombre] of hs) await s.save('hotel', id, { codigo: id, nombre, marca: '', foco: false, contexto: '', ubicacion: null });
    const per = async (id, nombre, hotelId, extra = {}) => {
      await s.save('persona', id, { nombre, contacto: '', contexto: '', ...extra });
      await s.save('asignacion', null, { personaId: id, hotelId, puesto: 'Jefe de equipo', departamento: '', desde: W.anios3, hasta: '' });
    };
    const int = (fecha, hotelId, personaIds, tipo = 'Individual') => s.save('interaccion', null, { fecha, hora: '10:00', hotelId, personaIds, tipo, titulo: '', registradoPor: 'Ana', termometro: '' });
    await per('u1', 'Ana Uno', 'hot_u', { clave: true });
    for (const k of [2, 3, 4, 5]) await per(`u${k}`, `Persona Uno ${k}`, 'hot_u');
    await per('d1', 'Persona Dos 1', 'hot_d');
    await per('d2', 'Persona Dos 2', 'hot_d');
    await per('t1', 'Tere Tres', 'hot_t', { clave: true });
    await per('c1', 'Persona Cuatro', 'hot_c');
    // La semana: visita a Uno y a Cuatro; 6 conversaciones (4 en Uno), 6 personas distintas
    await int(W.d(1), 'hot_u', [], 'Visita');
    await int(W.d(2), 'hot_c', [], 'Visita');
    for (const k of [1, 2, 3, 4]) await int(W.d(k - 1), 'hot_u', [`u${k}`]);
    await int(W.d(3), 'hot_d', ['d1']);
    await int(W.d(4), 'hot_d', ['d2']);
    // Dos: visita 10 días antes del fin de la semana (dentro de los 15); Tres: nunca
    await int(W.d(-4), 'hot_d', [], 'Visita');
    // Las 3 semanas de antes, una persona cada una
    for (const k of [1, 2, 3]) await int(W.d(-7 * k), 'hot_u', ['u5']);
    // Tres tareas vencidas, una de hace más de 30 días
    await s.save('interaccion', 'i_tar', { fecha: W.d(-70), hora: '09:00', hotelId: 'hot_u', personaIds: [], tipo: 'Briefing', titulo: '', registradoPor: 'Ana', termometro: '' });
    for (const [k, f] of W.venc.entries()) await s.save('tarea', null, { interaccionId: 'i_tar', descripcion: `Tarea ${k + 1}`, fechaPrevista: f, estado: 'pendiente', fechaFin: '', registradoPor: 'Ana' });
  }, W);
  const fsem = await q(rs.p, async (W) => {
    const r = await import('./js/core/reportes.js');
    return { todos: r.frasesSemana(W.L), uno: r.frasesSemana(W.L, 'hot_u') };
  }, W);
  const fsemT = fsem.todos.map(fTxt);
  ok(
    fsemT.join(' / ') ===
      [
        '👣 Hotel Tres: ninguna visita registrada. Esta semana tampoco.',
        '🎯 El 67 % de la semana, en Hotel Uno (4 de 6 interacciones).',
        '★ Viste a 1 de tus 2 personas clave. Fuera de su umbral: Tere Tres.',
        '📈 Tu mejor semana en 2 meses: 6 personas distintas (la media, 1).',
        '⏰ Se te acumulan 3 tareas vencidas (1 de hace más de 30 días).',
      ].join(' / '),
    `Frases de la semana: hoteles lejos, concentración, personas clave, tu mejor semana y vencidas (${fsemT.join(' / ')})`,
  );
  ok(
    fsem.uno.map(fTxt).join(' / ') === '📈 Tu mejor semana en 2 meses: 4 personas distintas (la media, 1). / ⏰ Se te acumulan 3 tareas vencidas (1 de hace más de 30 días).',
    `Con un hotel, solo lo de ese hotel (y con una sola persona clave, nada de clave) (${fsem.uno.map(fTxt).join(' / ')})`,
  );
  await rs.c.close();

  // Lo que dicen los datos del mes, y el titular (un mes ya cerrado: M2)
  const MM = { m: M2, m1: M3, m2: mesRel(-4), m3: mesRel(-5), anios3: D.anios3, vacio: mesRel(-8) };
  const rm = await limpioCtx(async (MM) => {
    const s = await import('./js/core/store.js');
    const hs = [['hot_u', 'Hotel Uno'], ['hot_d', 'Hotel Dos'], ['hot_t', 'Hotel Tres'], ['hot_c', 'Hotel Cuatro'], ['hot_5', 'Hotel Cinco']];
    for (const [id, nombre] of hs) {
      await s.save('hotel', id, { codigo: id, nombre, marca: '', foco: false, contexto: '', ubicacion: null });
      await s.save('persona', `p_${id}`, { nombre: `Persona de ${nombre}`, contacto: '', contexto: '', clave: false });
      await s.save('asignacion', null, { personaId: `p_${id}`, hotelId: id, puesto: 'Jefe de equipo', departamento: '', desde: MM.anios3, hasta: '' });
    }
    const int = (fecha, hotelId, personaIds, tipo = 'Individual') => s.save('interaccion', null, { fecha, hora: '10:00', hotelId, personaIds, tipo, titulo: '', registradoPor: 'Ana', termometro: '' });
    // El mes: 7 visitas (Uno 3, Dos 2, Tres 1, Cuatro 1; Cinco, ninguna) y una conversación en cada hotel menos Cinco
    const vis = [['hot_u', 2], ['hot_u', 9], ['hot_u', 16], ['hot_d', 4], ['hot_d', 18], ['hot_t', 11], ['hot_c', 23]];
    for (const [h, d] of vis) await int(`${MM.m}-${String(d).padStart(2, '0')}`, h, [], 'Visita');
    for (const [k, h] of ['hot_u', 'hot_d', 'hot_t', 'hot_c'].entries()) await int(`${MM.m}-${String(5 + k).padStart(2, '0')}`, h, [`p_${h}`]);
    // El mes anterior: 5 visitas (para el +40 %) y una persona; y otra persona en cada uno de los dos de antes
    for (const d of [3, 6, 9, 12, 15]) await int(`${MM.m1}-${String(d).padStart(2, '0')}`, 'hot_u', [], 'Visita');
    for (const m of [MM.m1, MM.m2, MM.m3]) await int(`${m}-20`, 'hot_u', ['p_hot_u']);
    // Absentismo: Uno empeora 3 meses seguidos; el total BCN, el mejor del año
    const vals = { hot_u: [4.0, 4.3, 4.6], bcn: [5.0, 4.8, 4.4] };
    for (const [h, xs] of Object.entries(vals))
      for (const [k, per] of [MM.m2, MM.m1, MM.m].entries()) await s.save('indicador', null, { hotelId: h, indicador: 'absentismo', periodo: per, valor: xs[k], cierre: true, fechaCorte: '' });
    await (await import('./js/core/indicadores.js')).ajustar('absentismo', { objetivo: 4.5 });
  }, MM);
  const fm = await q(rm.p, async (MM) => {
    const r = await import('./js/core/reportes.js');
    const tit = (ref, h = null) => r.reporteActividad('mensual', ref, h).secciones.find((x) => x.id === 'cifras').bloques.find((b) => b.t === 'titular').partes.map((x) => x.txt).join('');
    return { todos: r.frasesMes(MM.m), tit: tit(MM.m), titUno: tit(MM.m, 'hot_u'), titVacio: tit(MM.vacio) };
  }, MM);
  const fmT = fm.todos.map(fTxt);
  const mejorAnio = Number(M2.slice(5)) >= 3 && mesRel(-4).slice(0, 4) === M2.slice(0, 4);
  const esperadoMes = [
    '🏨 Hotel Cinco: 0 visitas en el mes y cobertura del 0 %.',
    '⚖️ El 71 % de tus visitas, a 2 hoteles (Hotel Uno y Hotel Dos).',
    '📉 Absentismo en Hotel Uno: 3 meses seguidos empeorando (4,0 % → 4,3 % → 4,6 %).',
    ...(mejorAnio ? ['✅ Absentismo: el mejor dato del año (4,4 %, objetivo 4,5 %).'] : []),
    '🏆 Tu mes con más personas distintas de los últimos 6: 4 (antes, como mucho 1).',
    '🎯 1 hotel por debajo del 50 % de cobertura: Hotel Cinco.',
  ].slice(0, 5);
  ok(fmT.join(' / ') === esperadoMes.join(' / '), `Frases del mes: sin visita, concentración, 3 meses empeorando, mejor del año, récord de personas y cobertura; como mucho 5 (${fmT.join(' / ')})`);
  ok(fm.tit === 'Un mes de mucha calle: +40 % de visitas, pero Hotel Cinco se queda sin verte.', `El titular: lo más llamativo del mes (${fm.tit})`);
  ok(fm.titUno === 'Un mes de más despacho: −40 % de visitas.', `Con un hotel, su propio titular y sin hablar de los otros (${fm.titUno})`);
  ok(fm.titVacio === 'Un mes sin actividad registrada.', `Y un mes sin nada, dicho tal cual (${fm.titVacio})`);
  await rm.c.close();

  ok(errors.length === 0, `Sin errores en la consola${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
