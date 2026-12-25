// Pruebas de la carga desde Excel: plantillas (descarga, con tus datos, ida y vuelta), lectura de
// archivos de openpyxl, de LibreOffice y CSV de Windows, vista previa con rechazos y avisos, aplicar,
// volver a subir sin duplicar, cambios de hotel y de estado de los indicadores, e indicadores sin
// conflictos al sincronizar. Uso:
//   python3 -m http.server 8765 --bind 127.0.0.1   (desde la carpeta del proyecto)
//   node tests/carga.test.js [carpeta-capturas]
// Los archivos de tests/fixtures se generan con tests/fixtures/generar-carga.py (datos ficticios).
const { chromium, devices } = require('playwright');
const path = require('path');
const { descargar: descargarCon, trasAbrir, leerArchivo } = require('./cifrado-ayuda');
const fs = require('fs');
const os = require('os');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/';
const SHOTS = process.argv[2] || null;
const FIX = path.join(__dirname, 'fixtures');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bcn-carga-'));

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) failures++;
};
const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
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

const ir = async (page, tab) => {
  await page.evaluate((t) => (location.hash = t), tab);
  await page.waitForTimeout(150);
};
const contar = (page) =>
  page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const out = {};
    for (const t of ['marca', 'hotel', 'persona', 'asignacion', 'interaccion', 'nota', 'tarea', 'indicador', 'catalogo', 'importacion']) out[t] = s.list(t).length;
    return out;
  });
const cuentas = (page, hoja) =>
  page.evaluate((hoja) => {
    const el = document.querySelector(`#dlg-carga [data-hoja="${hoja}"]`);
    if (!el) return null;
    const n = (cls) => Number(el.querySelector(`.cg-cuentas .${cls} b`)?.textContent || 0);
    return { nuevos: n('n-nuevo'), actualizados: n('n-cambia'), iguales: n('n-igual'), rechazadas: n('n-rech') };
  }, hoja);
const textoHoja = (page, hoja) => page.locator(`#dlg-carga [data-hoja="${hoja}"]`).innerText();
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function abrirCarga(page) {
  if (!(await page.locator('#dlg-ajustes[open]').count())) {
    await page.evaluate(async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'carga' }));
    await page.waitForSelector('#dlg-ajustes[open] #aj-carga');
  }
}
async function subir(page, archivo) {
  await abrirCarga(page);
  await page.setInputFiles('#aj-carga [data-carga-archivo]', archivo);
  await trasAbrir(page, '#dlg-carga[open], #dlg-aviso[open]');
}
async function aplicar(page) {
  await page.click('#dlg-carga [data-aplicar]');
  await page.waitForSelector('#dlg-carga', { state: 'detached' });
  await page.waitForTimeout(150);
}
const cerrarCarga = (page) => page.click('#dlg-carga [data-close]:not(.icon-btn)');

/** Descarga una plantilla desde Ajustes y la guarda. */
async function descargar(page, clave) {
  await abrirCarga(page);
  const dl = await descargarCon(page, `#aj-carga [data-plantilla="${clave}"]`);
  const destino = path.join(TMP, dl.suggestedFilename());
  await dl.saveAs(destino);
  return { destino, nombre: dl.suggestedFilename() };
}
/** Lee un archivo con el lector de la app (en el navegador). */
const leer = (page, archivo) =>
  page.evaluate(
    async ([b64, nombre]) => {
      const X = await import('./js/core/xlsx.js');
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const l = await X.leerLibro(await (async () => { const O = await import('./js/core/office-cifrado.js'); return O.esOfficeCifrado(u8) ? (await O.descifrarOffice(u8, 'contraseña de prueba')).buffer : u8.buffer; })(), nombre);
      return l.hojas.map((h) => ({ nombre: h.nombre, cab: (h.filas[0] || []).map((c) => c?.v ?? null), filas: h.filas.length, datos: h.filas.slice(1).map((f) => (f || []).map((c) => c?.v ?? null)) }));
    },
    [fs.readFileSync(archivo).toString('base64'), path.basename(archivo)],
  );

async function sinDesborde(page) {
  return page.evaluate(() => {
    const d = document.querySelector('#dlg-carga');
    return d && d.scrollWidth <= d.clientWidth + 1;
  });
}

(async () => {
  const browser = await chromium.launch();
  const errores = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  watchErrors(page, errores);
  await page.goto(BASE);
  await bienvenida(page);

  // ── Plantillas vacías y acceso desde la bienvenida (sin hoteles) ─────────
  await page.click('#vacia [data-carga-excel]');
  await page.waitForSelector('#dlg-ajustes[open] #aj-carga');
  ok((await page.locator('#aj-carga [data-plantilla]').count()) === 7, 'Sin hoteles → «Cargarlos desde Excel» abre Ajustes con las 7 plantillas');
  ok((await page.locator('#aj-carga h3').innerText()) === 'Carga desde Excel', 'Sección «Carga desde Excel»');
  await shot(page, 'carga-1-ajustes');

  const NOMBRES = {
    hoteles: ['Hoteles', 'Instrucciones'],
    personas: ['Personas', 'Instrucciones'],
    marcas: ['Marcas', 'Instrucciones'],
    catalogo: ['Catálogo', 'Instrucciones'],
    indicadores: ['Indicadores', 'Instrucciones'],
    interacciones: ['Interacciones', 'Tareas', 'Instrucciones'],
    todo: ['Hoteles', 'Personas', 'Marcas', 'Catálogo', 'Indicadores', 'Interacciones', 'Tareas', 'Instrucciones'],
  };
  const vacias = {};
  for (const [clave, hojas] of Object.entries(NOMBRES)) {
    const d = await descargar(page, clave);
    vacias[clave] = d;
    const l = await leer(page, d.destino);
    ok(/^bcn-radar_[a-z]+_\d{4}-\d{2}-\d{2}\.xlsx$/.test(d.nombre) && igual(l.map((h) => h.nombre), hojas), `Plantilla ${clave}: ${d.nombre} con hojas ${hojas.join(', ')}`);
    if (clave === 'catalogo') ok(l[0].filas === 12, 'La plantilla del catálogo trae los 11 indicadores de serie');
    if (clave === 'indicadores') {
      ok(igual(l[0].cab.slice(0, 5), ['Código hotel', 'Hotel', 'Mes', 'Estado', 'Fecha de corte']) && l[0].cab.includes('Rot. voluntaria (%)') && !l[0].cab.some((c) => /^Desv/.test(c)), 'Datos de indicadores: columnas fijas, una por indicador y sin la desviación');
      ok(l[0].filas === 2, 'Sin hoteles, la plantilla de datos trae solo la fila del total BCN');
    }
  }

  // ── Archivo completo (openpyxl): vista previa ─────────────────────────────
  await subir(page, path.join(FIX, 'carga-completa.xlsx'));
  ok(await page.locator('#dlg-carga[open]').count(), 'Al subir el Excel se abre la vista previa');
  ok(igual(await cuentas(page, 'marcas'), { nuevos: 2, actualizados: 0, iguales: 0, rechazadas: 0 }), 'Marcas: 2 nuevas');
  ok(igual(await cuentas(page, 'hoteles'), { nuevos: 3, actualizados: 0, iguales: 0, rechazadas: 3 }), 'Hoteles: 3 nuevos y 3 rechazados');
  let t = await textoHoja(page, 'hoteles');
  ok(t.includes('no «A12»') && (t.match(/Repetida en el archivo \(filas 6 y 7\)/g) || []).length === 2, 'Hoteles: código con letras y código repetido (se rechazan las dos filas)');
  ok(igual(await cuentas(page, 'catalogo'), { nuevos: 1, actualizados: 2, iguales: 1, rechazadas: 1 }), 'Catálogo: 1 indicador nuevo, 2 cambios, 1 igual y 1 rechazado');
  t = await textoHoja(page, 'catalogo');
  ok(t.includes('la desviación siempre se recalcula') && t.includes('«inventado» no es ningún indicador'), 'Catálogo: aviso de la desviación y código desconocido');
  ok(igual(await cuentas(page, 'personas'), { nuevos: 3, actualizados: 0, iguales: 0, rechazadas: 2 }), 'Personas: 3 nuevas y 2 rechazadas');
  t = await textoHoja(page, 'personas');
  ok(t.includes('No hay ningún hotel con el código 999') && t.includes('Falta el puesto'), 'Personas: hotel que no existe y falta el puesto');
  ok(igual(await cuentas(page, 'interacciones'), { nuevos: 2, actualizados: 0, iguales: 0, rechazadas: 2 }), 'Interacciones: 2 nuevas y 2 rechazadas');
  t = await textoHoja(page, 'interacciones');
  ok(t.includes('«Comida» no es ninguno de la lista') && t.includes('«Persona Desconocida» no está en Personas'), 'Interacciones: tipo fuera de lista y persona que no está');
  ok(igual(await cuentas(page, 'tareas'), { nuevos: 2, actualizados: 0, iguales: 0, rechazadas: 2 }), 'Tareas: 2 nuevas y 2 rechazadas');
  t = await textoHoja(page, 'tareas');
  ok(t.includes('Su interacción (fila 5 de Interacciones) se ha rechazado') && t.includes('Ref «9»'), 'Tareas: su interacción rechazada y Ref que no existe');
  ok(t.includes('La columna «Responsable» no es de la plantilla: no se carga'), 'Tareas: un Excel antiguo con «Responsable» se carga igual y avisa de que esa columna no');
  ok(igual(await cuentas(page, 'indicadores'), { nuevos: 4, actualizados: 0, iguales: 0, rechazadas: 5 }), 'Datos de indicadores: 4 filas nuevas y 5 rechazadas');
  t = await textoHoja(page, 'indicadores');
  ok(t.includes('La columna «Desv. coste social (%)» no se carga'), 'Indicadores: la columna de desviación no se carga y lo dice');
  ok(t.includes('un porcentaje va de 0 a 100') && t.includes('«x» no es un número'), 'Indicadores: valor imposible y texto que no es un número');
  ok(t.includes('ene 2030 es un mes futuro') && t.includes('No hay ningún hotel con el código 999') && (t.match(/Repetida en el archivo/g) || []).length === 2, 'Indicadores: mes futuro, hotel desconocido y hotel·mes repetido');
  ok(!(await page.locator('#dlg-carga [data-hoja="instrucciones"]').count()) && !(await page.locator('#dlg-carga .aviso:has-text("No se cargan estas hojas")').count()), 'La hoja Instrucciones se ignora sin avisar');
  ok(igual(await contar(page), { marca: 0, hotel: 0, persona: 0, asignacion: 0, interaccion: 0, nota: 0, tarea: 0, indicador: 0, catalogo: 0, importacion: 0 }), 'La vista previa no guarda nada');
  await shot(page, 'carga-2-vista-previa');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  ok(await sinDesborde(page), 'Vista previa en el móvil, sin desbordarse a lo ancho');
  await shot(page, 'carga-3-vista-previa-movil');
  await page.setViewportSize({ width: 1280, height: 900 });

  // ── Aplicar ───────────────────────────────────────────────────────────────
  await aplicar(page);
  const n1 = await contar(page);
  ok(igual(n1, { marca: 2, hotel: 3, persona: 3, asignacion: 3, interaccion: 2, nota: 1, tarea: 2, indicador: 20, catalogo: 3, importacion: 1 }), `Aplicado: ${JSON.stringify(n1)}`);
  const datos = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const C = await import('./js/core/consultas.js');
    const I = await import('./js/core/indicadores.js');
    const per = (n) => s.list('persona').find((p) => p.data.nombre === n);
    const ind = (h, c, p) => s.list('indicador').find((r) => r.data.hotelId === h && r.data.indicador === c && r.data.periodo === p)?.data;
    const int1 = s.list('interaccion').find((i) => i.data.titulo === 'Ronda de otoño');
    const int2 = s.list('interaccion').find((i) => i.data.registradoPor === 'Otra Persona');
    const tareas = s.list('tarea');
    const copias = await (await import('./js/core/sync.js')).listarCopias();
    return {
      beta: s.get('hot_202')?.data,
      alfa: s.get('hot_101')?.data,
      laura: C.asignacionActual(per('Laura Ejemplo').id)?.data,
      nuria: { actual: C.asignacionActual(per('Núria Ejemplo').id), todas: C.asignacionesDe(per('Núria Ejemplo').id).map((a) => a.data) },
      int1: { ...int1.data, personas: int1.data.personaIds.map((id) => s.get(id).data.nombre), nota: C.notasDe(int1.id)[0]?.data.texto },
      int2: int2?.data,
      tareas: tareas.map((x) => ({ d: x.data.descripcion, resp: 'responsable' in x.data || 'responsableId' in x.data, estado: x.data.estado, fin: x.data.fechaFin, prev: x.data.fechaPrevista })),
      abs: ind('hot_101', 'absentismo', '2026-10'),
      costeBeta: ind('hot_202', 'coste_social', '2026-11'),
      rotBeta: ind('hot_202', 'rot_voluntaria', '2026-11'),
      alfaNov: ind('hot_101', 'rot_voluntaria', '2026-11'),
      bcn: ind('bcn', 'vacantes', '2026-11'),
      horas: I.indicador('horas_formacion'),
      absCat: I.indicador('absentismo'),
      vacCat: I.indicador('vacantes'),
      origen: s.list('hotel')[0].origin,
      copia: copias[0]?.motivo,
      excelAt: !!s.getMeta('lastExcelAt'),
    };
  });
  ok(datos.alfa.marca === 'Alba' && datos.alfa.foco === true && datos.alfa.ubicacion?.lat === 41.3874 && datos.beta.marca === 'Costa' && datos.beta.foco === false, 'Hoteles: marca con la grafía que ya tenías («costa» → Costa), foco y ubicación');
  ok(datos.laura?.hotelId === 'hot_101' && datos.laura.puesto === 'Directora de hotel' && datos.laura.desde === '2025-01-01', 'Personas: hotel, puesto y «Desde» de una fecha de Excel');
  ok(!datos.nuria.actual && datos.nuria.todas[0]?.hasta === '2026-10-31' && datos.nuria.todas[0]?.desde === '', 'Personas: con fecha de salida queda en «Antes en este hotel», sin inventar «Desde»');
  ok(datos.int1.hora === '10:30' && datos.int1.fecha === '2026-11-20' && igual(datos.int1.personas, []) && datos.int1.nota === 'Todo en orden.' && datos.int1.registradoPor === 'Ana', 'Interacción: fecha, hora, nota y firmada por ti; una visita se carga sin personas (aunque el Excel las traiga)');
  ok(datos.int2?.fecha === '2026-12-05' && datos.int2.registradoPor === 'Otra Persona', 'Interacción: fecha escrita como texto y «Registrado por»');
  ok(datos.int2?.tipo === 'Individual', `El tipo antiguo «one-to-one» se acepta y se guarda como «Individual» (${datos.int2?.tipo})`);
  const tPlan = datos.tareas.find((x) => x.d === 'Mandar el plan de turnos');
  const tVac = datos.tareas.find((x) => x.d === 'Revisar vacantes');
  ok(tPlan && !tPlan.resp && !tVac?.resp && tPlan.estado === 'pendiente' && tPlan.prev === '2026-12-15' && tVac.estado === 'completada' && tVac.fin === '2026-11-30', 'Tareas: estado y fechas, sin responsable');
  ok(datos.abs?.valor === 5 && datos.abs.cierre === true && datos.abs.fechaCorte === '2026-10-31', 'Indicadores: 0,05 con formato de % entra como 5 %, cierre a fin de mes');
  ok(datos.costeBeta?.valor === 412300 && datos.rotBeta?.valor === 1.6, 'Indicadores: «412.300» y «1,6» escritos como texto');
  ok(datos.alfaNov?.valor === 0.8 && datos.alfaNov.cierre === false && datos.alfaNov.fechaCorte === '2026-11-15', 'Indicadores: provisional con su fecha de corte y el mes como fecha «nov-26»');
  ok(datos.bcn?.valor === 20, 'Indicadores: el total BCN entra con su código');
  ok(datos.horas?.propio && datos.horas.unidad === 'n' && datos.horas.acumula === 'suma' && datos.horas.mejor === 'sube' && datos.horas.objetivo === 10 && datos.horas.visible, 'Catálogo: «horas_formacion» da de alta un indicador propio');
  ok(datos.absCat.objetivo === 4.5 && datos.vacCat.visible === false && datos.vacCat.objetivo === 5, 'Catálogo: objetivo 4,5 % desde 0,045 con formato de % y vacantes ocultas');
  ok(datos.origen === 'excel' && /Antes de cargar carga-completa\.xlsx/.test(datos.copia || '') && datos.excelAt, 'Origen «excel», copia de seguridad previa y fecha de la última carga');
  await page.waitForSelector('#aj-carga .carga-hechas li');
  ok((await page.locator('#aj-carga .carga-hechas li').first().innerText()).includes('carga-completa.xlsx'), 'Ajustes: «Últimas cargas» muestra el archivo');

  // ── Volver a subir: nada nuevo ────────────────────────────────────────────
  await subir(page, path.join(FIX, 'carga-completa.xlsx'));
  ok((await page.locator('#dlg-carga .imp-nada').innerText()).startsWith('No hay nada que cambiar') && !(await page.locator('#dlg-carga [data-aplicar]').count()), 'Subir otra vez el mismo archivo: no hay nada que cambiar');
  {
    const ci = await cuentas(page, 'interacciones');
    const ct = await cuentas(page, 'tareas');
    ok(ci.iguales === 2 && ct.iguales === 2, `Interacciones y tareas ya cargadas salen «sin cambios» (${JSON.stringify([ci, ct])})`);
  }
  await cerrarCarga(page);
  await subir(page, path.join(FIX, 'carga-completa-libreoffice.xlsx'));
  ok((await page.locator('#dlg-carga .imp-nada').count()) === 1 && (await cuentas(page, 'indicadores')).iguales === 4, 'El mismo archivo guardado por LibreOffice se lee igual');
  await cerrarCarga(page);
  ok(igual(await contar(page), n1), 'Nada se ha duplicado');

  // ── Plantillas con tus datos: ida y vuelta ────────────────────────────────
  const todo = await descargar(page, 'todo');
  const lt = await leer(page, todo.destino);
  const hojaT = (n) => lt.find((h) => h.nombre === n);
  ok(hojaT('Hoteles').filas === 4 && hojaT('Personas').filas === 4 && hojaT('Marcas').filas === 3 && hojaT('Catálogo').filas === 13, 'La plantilla «todo» viene con tus hoteles, personas, marcas y catálogo (con el indicador propio)');
  {
    const ind = hojaT('Indicadores');
    const col = (t) => ind.cab.indexOf(t);
    const fila = (cod, mes) => ind.datos.find((f) => String(f[0]) === cod && f[2] === mes);
    const mesHoy = new Date().toISOString().slice(0, 7);
    const beta = fila('202', '2026-11');
    ok(ind.cab.includes('Horas de formación (n)') && ind.datos.filter((f) => f[2] === mesHoy).length === 4, 'Datos de indicadores: columna del indicador propio y el mes de ahora, una fila por hotel más BCN');
    ok(beta && beta[3] === 'Cierre' && beta[col('Coste social (€)')] === 412300 && beta[col('Rot. voluntaria (%)')] === 1.6 && fila('BCN', '2026-11')?.[col('Vacantes (n)')] === 20 && fila('101', '2026-10')?.[3] === 'Cierre', `Y lo que ya cargaste, con su estado: una fila por hotel y mes (${JSON.stringify(beta)})`);
    const ints = hojaT('Interacciones');
    const tars = hojaT('Tareas');
    const visita = ints.datos.find((f) => f[5] === 'Visita');
    ok(ints.cab[0] === 'ID app' && ints.datos.length === 2 && /^int_/.test(visita?.[0]) && visita[6] === 'Ronda de otoño' && visita[9] === 'Todo en orden.', 'Interacciones: salen las tuyas, con su ID app, asunto y lo importante');
    const tPlan = tars.datos.find((f) => f[2] === 'Mandar el plan de turnos');
    ok(tars.cab[0] === 'ID app' && tars.datos.length === 2 && /^tar_/.test(tPlan?.[0]) && tPlan[1] === visita[1] && tPlan[4] === 'Pendiente', 'Tareas: salen con su ID app y la Ref de su interacción');
  }
  await subir(page, todo.destino);
  ok((await page.locator('#dlg-carga .imp-nada').count()) === 1 && (await page.locator('#dlg-carga .cg-det.rech').count()) === 0, 'Subir la plantilla con tus datos sin tocarla: ni cambios ni rechazos');
  await cerrarCarga(page);

  // ── Cambios: de hotel, salida, cierre sobre provisional, corrección ───────
  await subir(page, path.join(FIX, 'carga-cambios.xlsx'));
  ok(igual(await cuentas(page, 'personas'), { nuevos: 0, actualizados: 2, iguales: 0, rechazadas: 0 }), 'Personas: cambio de hotel y fecha de salida');
  await aplicar(page);
  await subir(page, path.join(FIX, 'carga-indicadores.csv'));
  ok(igual(await cuentas(page, 'indicadores'), { nuevos: 0, actualizados: 2, iguales: 0, rechazadas: 1 }), 'CSV de Windows (con «;» y tildes): 2 actualizados y 1 rechazado');
  ok((await textoHoja(page, 'indicadores')).includes('el mes ya está cerrado; un provisional no lo cambia'), 'Un provisional no cambia un mes cerrado');
  await aplicar(page);
  const cambios = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const C = await import('./js/core/consultas.js');
    const per = (n) => s.list('persona').find((p) => p.data.nombre === n);
    const ind = (h, c, p) => s.list('indicador').find((r) => r.data.hotelId === h && r.data.indicador === c && r.data.periodo === p)?.data;
    const marc = per('Marc Ejemplo');
    return {
      marc: C.asignacionesDe(marc.id).map((a) => `${a.data.hotelId} ${a.data.desde}→${a.data.hasta}`),
      laura: { actual: !!C.asignacionActual(per('Laura Ejemplo').id), hasta: C.asignacionesDe(per('Laura Ejemplo').id)[0].data.hasta },
      alfaNov: ind('hot_101', 'rot_voluntaria', '2026-11'),
      alfaOct: ind('hot_101', 'rot_voluntaria', '2026-10'),
      betaNov: ind('hot_202', 'rot_voluntaria', '2026-11'),
      personas: s.list('persona').length,
    };
  });
  ok(igual(cambios.marc, ['hot_101 2026-12-01→', 'hot_202 2024-06-01→2026-12-01']) && cambios.personas === 3, 'Cambio de hotel: se cierra la etapa anterior y empieza la nueva, sin duplicar a la persona');
  ok(!cambios.laura.actual && cambios.laura.hasta === '2026-12-10', 'Fecha de salida: cierra su puesto sin borrarla');
  ok(cambios.alfaNov.valor === 0.9 && cambios.alfaNov.cierre && cambios.alfaNov.historial?.[0]?.valor === 0.8 && cambios.alfaNov.historial[0].cierre === false, 'Cierre sobre provisional: actualiza y el provisional pasa al historial');
  ok(cambios.alfaOct.valor === 1.3 && cambios.alfaOct.historial?.[0]?.valor === 1.2, 'Cierre sobre cierre: corrección, con el valor anterior en el historial');
  ok(cambios.betaNov.valor === 1.6 && cambios.betaNov.cierre, 'El mes cerrado de Beta no cambia');

  // ── Sincronizar: los datos de indicadores no dan conflicto ────────────────
  const sync = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const Y = await import('./js/core/sync.js');
    const L = s.list('indicador').find((r) => r.data.hotelId === 'bcn' && r.data.indicador === 'vacantes');
    const R = { ...structuredClone(L), rev: 'r-otro-dispositivo', revs: [...L.revs], updatedAt: new Date(Date.now() + 60000).toISOString(), data: { ...L.data, valor: 99, cierre: false, fechaCorte: '2026-11-25' } };
    const plan = Y.planificar([R]);
    const R2 = { ...R, rev: 'r-otro-2', data: { ...L.data, valor: 21, cierre: true, fechaCorte: '2026-11-30', archivo: 'otro.xlsx' } };
    const plan2 = Y.planificar([R2]);
    return { conflictos: plan.conflictos.length + plan2.conflictos.length, gana: plan.put[0].data.valor, hist: plan.put[0].data.historial.map((h) => h.valor), gana2: plan2.put[0].data.valor };
  });
  ok(sync.conflictos === 0 && sync.gana === 20 && sync.hist.includes(99), 'Sincronizar: un provisional de otro dispositivo no gana a un cierre y queda en el historial, sin conflicto');
  ok(sync.gana2 === 21, 'Sincronizar: entre dos cierres gana el último cargado');

  // ── En pantalla ───────────────────────────────────────────────────────────
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dlg-ajustes', { state: 'detached' });
  await page.evaluate(async () => (await import('./js/core/indicadores.js')).setVista({ periodo: '2026-11', modo: 'mes', ver: 'todos' }));
  await ir(page, '#indicadores');
  await page.waitForSelector('#view .ind-card');
  ok((await page.locator('#view .ind-card[data-ind="horas_formacion"]').count()) === 1, 'La pestaña Indicadores enseña el indicador propio');
  ok((await page.locator('#view .ind-card[data-ind="coste_social"] .ih-filas').innerText()).includes('412 k€'), 'Coste social de Beta: 412 k€');
  await shot(page, 'carga-4-indicadores');

  // ── Columnas de la 0.14: género, «Para recordar», «¿Cómo lo ves?» y visitas ─
  const perCsv = path.join(TMP, 'personas-014.csv');
  fs.writeFileSync(perCsv, 'Nombre;Código hotel;Puesto;Género;Para recordar\nMarc Ejemplo;;;Hombre;Le gusta el ciclismo\nNueva Ejemplo;101;Jefa de sala;femenino;\nOtra Ejemplo;101;Gobernanta;quizá;\n');
  await subir(page, perCsv);
  ok(igual(await cuentas(page, 'personas'), { nuevos: 2, actualizados: 1, iguales: 0, rechazadas: 0 }), 'Personas: género y «Para recordar» desde el Excel');
  ok((await textoHoja(page, 'personas')).includes('Género: «quizá» no vale; pon Mujer, Hombre u Otro (no se ha cambiado).'), 'Un género que no está en la lista avisa y no se pone (nunca se adivina)');
  await aplicar(page);
  const g = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const per = (n) => s.list('persona').find((p) => p.data.nombre === n)?.data;
    return { marc: per('Marc Ejemplo'), nueva: per('Nueva Ejemplo'), otra: per('Otra Ejemplo') };
  });
  ok(g.marc.genero === 'hombre' && g.marc.contexto === 'Le gusta el ciclismo' && g.nueva.genero === 'mujer' && g.otra.genero === '', `Se guardan (femenino → Mujer) (${g.marc.genero}, ${g.nueva.genero}, «${g.otra.genero}»)`);
  const tp = await descargar(page, 'personas');
  const lp = await leer(page, tp.destino);
  ok(lp[0].cab.includes('Género') && lp[0].cab.includes('Para recordar'), 'La plantilla de Personas trae «Género» y «Para recordar»');
  await subir(page, tp.destino);
  ok((await page.locator('#dlg-carga .imp-nada').count()) === 1, 'Y subirla sin tocarla no cambia nada');
  await cerrarCarga(page);
  const intCsv = path.join(TMP, 'interacciones-014.csv');
  fs.writeFileSync(
    intCsv,
    [
      'Fecha;Código hotel;Tipo;Asunto;Personas;¿Cómo lo ves?', // la columna de antes también vale
      '10/12/2026;101;Individual;Charla de turnos;Marc Ejemplo;Me preocupa',
      '11/12/2026;101;Grupal;Reunión de equipo;"Marc Ejemplo; nueva ejemplo";bien',
      '12/12/2026;101;Visita;Ronda;Marc Ejemplo;Regular',
      '12/12/2026;101;Visita;Otra ronda;;',
      '13/12/2026;101;Individual;Sin semáforo claro;Marc Ejemplo;Fatal',
    ].join('\n'),
  );
  await subir(page, intCsv);
  ok(igual(await cuentas(page, 'interacciones'), { nuevos: 4, actualizados: 0, iguales: 0, rechazadas: 1 }), 'Interacciones: 4 nuevas y 1 rechazada');
  t = await textoHoja(page, 'interacciones');
  ok(t.includes('Una visita no lleva personas: se ha cargado sin ellas') && t.includes('Una visita no lleva «¿Qué necesita?»: se ha cargado sin él.'), 'Una visita con personas o «¿Qué necesita?»: se carga sin ellos y lo dice');
  ok(t.includes('Ese hotel ya tiene visita ese día: solo hay una por hotel y día.'), 'Dos visitas al mismo hotel el mismo día: la segunda, no');
  ok(t.includes('¿Qué necesita?: «Fatal» no vale; pon Todo en orden, Seguir de cerca o Necesita apoyo'), 'Un «¿Qué necesita?» que no está en la lista: se carga sin él y avisa');
  await aplicar(page);
  const ti = await page.evaluate(async () => {
    const s = await import('./js/core/store.js');
    const it = (t) => s.list('interaccion').find((i) => i.data.titulo === t)?.data;
    return { a: it('Charla de turnos'), b: it('Reunión de equipo'), v: it('Ronda'), f: it('Sin semáforo claro') };
  });
  ok(ti.a.termometro === 'preocupa' && ti.b.termometro === 'bien' && ti.b.personaIds.length === 2, '«¿Cómo lo ves?» desde el Excel, para todas sus personas (nombres sin mirar mayúsculas)');
  ok(ti.v.personaIds.length === 0 && !ti.v.termometro && ti.f.termometro === '', 'La visita, sin personas ni semáforo; el que no vale, vacío');

  // ── 0.15: plantillas vacías o con tus datos, y editar desde el Excel ──────
  await abrirCarga(page);
  ok((await page.locator('#aj-carga input[name="carga-modo"]:checked').getAttribute('value')) === 'datos' && (await page.locator('#aj-carga .carga-modo-txt').innerText()).includes('se sobrescribe'), 'Plantillas: de serie «Con tus datos», y explica que lo que cambies se sobrescribe');
  await page.click('#aj-carga .carga-modo label:has-text("Vacías")');
  ok((await page.locator('#aj-carga .carga-modo-txt').innerText()).includes('Solo con los títulos'), '«Vacías»: solo los títulos de las columnas');
  const vac = await descargar(page, 'todo');
  const lv = await leer(page, vac.destino);
  ok(/_vacia_/.test(vac.nombre) && lv.filter((h) => h.nombre !== 'Instrucciones').every((h) => h.filas === 1) && lv.find((h) => h.nombre === 'Interacciones').cab[0] === 'ID app', `La vacía trae solo la cabecera de cada hoja (${vac.nombre})`);
  ok((await page.locator('#aj-carga input[name="carga-modo"]:checked').getAttribute('value')) === 'vacia', 'La elección se queda mientras no cierras la app');
  await page.click('#aj-carga .carga-modo label:has-text("Con tus datos")');
  const conDatos = await descargar(page, 'interacciones');
  ok(!/_vacia_/.test(conDatos.nombre), 'Y vuelta a «Con tus datos»');
  const li = await leer(page, conDatos.destino);
  const hI = li.find((h) => h.nombre === 'Interacciones');
  const hT = li.find((h) => h.nombre === 'Tareas');
  const ci = (t) => hI.cab.indexOf(t);
  const filaI = (asunto) => hI.datos.find((f) => f[ci('Asunto')] === asunto);
  const charla = filaI('Charla de turnos');
  const reunion = filaI('Reunión de equipo');
  const tPlan2 = hT.datos.find((f) => f[2] === 'Mandar el plan de turnos');
  ok(charla && charla[ci('¿Qué necesita?')] === 'Necesita apoyo' && /Marc Ejemplo/.test(reunion?.[ci('Personas')] || ''), 'La plantilla trae el semáforo y las personas de cada interacción');
  const csv = (filas) => filas.map((f) => f.map((v) => (v == null ? '' : /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(';')).join('\n');
  // Interacciones: cambiar asunto y semáforo, vaciar personas con «-» … y un ID que no existe
  const editI = path.join(TMP, 'interacciones-editadas.csv');
  fs.writeFileSync(
    editI,
    csv([
      ['ID app', 'Fecha', 'Código hotel', 'Tipo', 'Asunto', 'Personas', '¿Cómo lo ves?'],
      [charla[0], '10/12/2026', 101, 'Individual', 'Charla de turnos (revisada)', '', 'Bien'],
      [reunion[0], '11/12/2026', 101, 'Grupal', '', '-', ''],
      ['int_no-existe', '11/12/2026', 101, 'Grupal', 'Fantasma', '', ''],
    ]),
  );
  await subir(page, editI);
  ok(igual(await cuentas(page, 'interacciones'), { nuevos: 0, actualizados: 2, iguales: 0, rechazadas: 1 }), 'Interacciones con su ID app: se sobrescriben (2) y un ID que no existe, rechazado');
  ok((await textoHoja(page, 'interacciones')).includes('No hay ninguna interacción con el ID app «int_no-existe»'), 'El ID que no existe lo dice claro');
  await aplicar(page);
  const ei = await page.evaluate(async ([a, b]) => {
    const s = await import('./js/core/store.js');
    return { a: s.get(a).data, b: s.get(b).data, n: s.list('interaccion').length };
  }, [charla[0], reunion[0]]);
  ok(ei.a.titulo === 'Charla de turnos (revisada)' && ei.a.termometro === 'bien' && ei.a.personaIds.length === 1, 'Cambia el asunto y el semáforo; las personas, vacías, se quedan como estaban');
  ok(ei.b.titulo === 'Reunión de equipo' && ei.b.personaIds.length === 0 && ei.b.termometro === '', 'Un guion (-) vacía las personas (y sin personas no hay semáforo); el asunto vacío no se toca');
  // Tareas: completar una por su ID app, sin hoja de interacciones
  const editT = path.join(TMP, 'tareas-editadas.csv');
  fs.writeFileSync(editT, csv([['ID app', 'Descripción', 'Fecha prevista', 'Estado', 'Fecha fin'], [tPlan2[0], 'Mandar el plan de turnos de enero', '-', 'Completada', '20/12/2026']]));
  await subir(page, editT);
  ok(igual(await cuentas(page, 'tareas'), { nuevos: 0, actualizados: 1, iguales: 0, rechazadas: 0 }), 'Tareas con su ID app: se cambian sin necesitar la hoja de Interacciones');
  await aplicar(page);
  const et = await page.evaluate(async (id) => (await import('./js/core/store.js')).get(id).data, tPlan2[0]);
  ok(et.descripcion === 'Mandar el plan de turnos de enero' && et.estado === 'completada' && et.fechaFin === '2026-12-20' && et.fechaPrevista === '', `La tarea: descripción, completada con su fecha y la prevista vaciada con «-» (${JSON.stringify(et)})`);
  // Personas: un guion vacía «Para recordar»
  const editP = path.join(TMP, 'personas-editadas.csv');
  fs.writeFileSync(editP, 'Nombre;Para recordar;Género\nMarc Ejemplo;-;\n');
  await subir(page, editP);
  ok(igual(await cuentas(page, 'personas'), { nuevos: 0, actualizados: 1, iguales: 0, rechazadas: 0 }), 'Personas: un guion vacía «Para recordar»');
  await aplicar(page);
  const ep = await page.evaluate(async () => (await import('./js/core/store.js')).list('persona').find((p) => p.data.nombre === 'Marc Ejemplo').data);
  ok(ep.contexto === '' && ep.genero === 'hombre', 'Se vacía; el género, vacío, sigue como estaba');
  // La plantilla editada de verdad (xlsx): bajarla, subirla sin tocar → nada que cambiar
  const todo2 = await descargar(page, 'todo');
  await subir(page, todo2.destino);
  ok((await page.locator('#dlg-carga .imp-nada').count()) === 1 && (await page.locator('#dlg-carga .cg-det.rech').count()) === 0, 'La plantilla «todo» con interacciones y tareas: subirla sin tocar no cambia nada');
  await cerrarCarga(page);

  // ── Archivos que no se pueden leer ────────────────────────────────────────
  const viejo = path.join(TMP, 'viejo.xls');
  fs.writeFileSync(viejo, Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]));
  await subir(page, viejo);
  ok((await page.locator('#dlg-aviso[open]').innerText()).includes('Excel antiguo (.xls)'), 'Un .xls antiguo: mensaje claro y no se cambia nada');
  await page.click('#dlg-aviso [data-close]');
  const raro = path.join(TMP, 'notas.csv');
  fs.writeFileSync(raro, 'Lo que sea;Otra cosa\n1;2\n');
  await subir(page, raro);
  ok((await page.locator('#dlg-carga .alerta').innerText()).includes('No encuentro nada que cargar'), 'Un CSV que no es de ninguna plantilla: «No encuentro nada que cargar»');
  await cerrarCarga(page);

  // ── Móvil: la sección se ve entera ────────────────────────────────────────
  const movil = await browser.newContext({ ...devices['iPhone 13'] });
  const pm = await movil.newPage();
  watchErrors(pm, errores);
  await pm.goto(BASE);
  await bienvenida(pm, 'Ana', 'Móvil');
  await pm.evaluate(async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'carga' }));
  await pm.waitForSelector('#dlg-ajustes[open] #aj-carga');
  const anchoOk = await pm.evaluate(() => {
    const d = document.querySelector('#dlg-ajustes');
    return d.scrollWidth <= d.clientWidth + 1;
  });
  ok(anchoOk, 'Ajustes en el móvil: la sección de carga no se desborda');
  await pm.screenshot({ path: SHOTS ? path.join(SHOTS, 'carga-5-ajustes-movil.png') : path.join(TMP, 'x.png') });
  await movil.close();

  ok(!errores.length, `Sin errores en la consola${errores.length ? `: ${errores.join(' | ')}` : ''}`);
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(failures ? `\n${failures} fallo(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
