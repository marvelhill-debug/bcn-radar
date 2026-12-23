// Tu año en BCN Radar: el resumen de un año, como los resúmenes anuales de las apps de música, calculado en
// el dispositivo con tus datos (sin conexión: nada sale de la app). Cada dato sale solo si hay algo que contar;
// la vista decide qué pantallas enseña con lo que devuelve resumenAnio().

import { list, allRecords, get } from './store.js';
import { hoteles, tareasPendientes } from './consultas.js';
import { TIPO_VISITA, tipoInteraccion, esCentro } from './schema.js';
import { visibles, comparar, fmt, juicio } from './indicadores.js';
import { indiceEn } from './reportes.js';
import { distancia } from './ubicacion.js';
import { hoyISO, toISODate } from '../ui.js';

export const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const MESES_C = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
export const DIAS_L = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const DIAS_C = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** Con menos de esto en el año, el resumen no se abre solo (desde Reportes, sí). */
export const MIN_PARA_ABRIRSE = 10;

const esVisita = (i) => tipoInteraccion(i.data.tipo) === TIPO_VISITA;
const diaSemana = (iso) => (new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))).getDay() + 6) % 7;
/** Lo más alto de una lista de cuentas: [índice, valor] (con empate, el primero). */
const maximo = (xs) => xs.reduce((m, v, k) => (v > m[1] ? [k, v] : m), [-1, 0]);
const ubi = (hotelId) => {
  const u = get(hotelId)?.data.ubicacion;
  return u && Number.isFinite(u.lat) && Number.isFinite(u.lon) ? u : null;
};

/** Interacciones (visitas incluidas) de un año que ya han pasado. */
export function intsDelAnio(anio) {
  const hoy = hoyISO();
  return list('interaccion').filter((i) => i.data.fecha && i.data.fecha.startsWith(`${anio}-`) && i.data.fecha <= hoy);
}

/** Años con algo apuntado (y el actual), del más antiguo al más reciente. */
export function aniosConDatos() {
  const hoy = hoyISO();
  const ys = new Set(list('interaccion').filter((i) => i.data.fecha && i.data.fecha <= hoy).map((i) => Number(i.data.fecha.slice(0, 4))));
  ys.add(Number(hoy.slice(0, 4)));
  return [...ys].sort((a, b) => a - b);
}

/** El año que toca enseñar: en diciembre, el que acaba; el resto del año, el anterior (si tiene datos). */
export function anioPorDefecto() {
  const hoy = hoyISO();
  const y = Number(hoy.slice(0, 4));
  if (hoy.slice(5, 7) === '12') return y;
  return intsDelAnio(y - 1).length ? y - 1 : y;
}

/** Kilómetros (en línea recta) entre los hoteles visitados un mismo día, en el orden de sus horas. */
function kmDelAnio(visitas) {
  const porDia = new Map();
  visitas.forEach((v) => porDia.set(v.data.fecha, [...(porDia.get(v.data.fecha) || []), v]));
  let m = 0;
  let dias = 0;
  for (const vs of porDia.values()) {
    const ps = vs
      .sort((a, b) => (a.data.hora || '').localeCompare(b.data.hora || ''))
      .map((v) => ubi(v.data.hotelId))
      .filter(Boolean);
    let d = 0;
    for (let k = 1; k < ps.length; k++) d += distancia(ps[k - 1], ps[k]);
    if (d) dias++;
    m += d;
  }
  return { km: Math.round(m / 1000), dias };
}

/** El indicador (total BCN) que más ha mejorado en el año: del primer mes con dato al último. */
function indicadorEstrella(anio, mesFin) {
  let mejor = null;
  for (const i of visibles()) {
    if (!i.mejor) continue;
    const meses = Array.from({ length: mesFin }, (_, k) => `${anio}-${String(k + 1).padStart(2, '0')}`);
    const xs = meses.map((p) => ({ p, v: comparar(null, i.code, p, 'mes').v })).filter((x) => x.v != null);
    if (xs.length < 2) continue;
    const [a, b] = [xs[0], xs.at(-1)];
    const d = b.v - a.v;
    if (juicio(i.code, d) !== 'bien') continue;
    const rel = Math.abs(d) / (Math.abs(a.v) || 1);
    if (!mejor || rel > mejor.rel)
      mejor = { code: i.code, nombre: i.nombre, rel, desde: fmt(i.code, a.v), hasta: fmt(i.code, b.v), mesDesde: MESES_L[Number(a.p.slice(5, 7)) - 1], mesHasta: MESES_L[Number(b.p.slice(5, 7)) - 1], serie: xs.map((x) => x.v) };
  }
  return mejor;
}

/** El primer registro que creaste en la app (fecha local), si es de ese año. */
function empezaste(anio) {
  const ts = allRecords().map((r) => r.createdAt).filter(Boolean).sort();
  if (!ts.length) return null;
  const f = toISODate(new Date(ts[0]));
  return f.startsWith(`${anio}-`) ? f : null;
}

/**
 * Todo lo del año `anio`: cifras, por mes, por día de la semana y por hora, hoteles, kilómetros, personas,
 * tareas, ánimo y el indicador estrella. Lo de un año en curso, hasta hoy.
 */
export function resumenAnio(anio) {
  const hoy = hoyISO();
  const fin = `${anio}-12-31`;
  const hasta = fin < hoy ? fin : hoy;
  const enCurso = fin > hoy;
  const ints = intsDelAnio(anio);
  const visitas = ints.filter(esVisita);
  const conv = ints.filter((i) => !esVisita(i));
  const mesFin = Number(hasta.slice(5, 7));

  // Por mes, por día de la semana y por hora
  const porMes = Array.from({ length: 12 }, (_, k) => ({ visitas: 0, interacciones: 0, futuro: hasta < `${anio}-${String(k + 1).padStart(2, '0')}-01` }));
  ints.forEach((i) => porMes[Number(i.data.fecha.slice(5, 7)) - 1][esVisita(i) ? 'visitas' : 'interacciones']++);
  const totMes = porMes.map((m) => m.visitas + m.interacciones);
  const [mesTop, mesTopN] = maximo(totMes);
  const porDia = Array(7).fill(0);
  ints.forEach((i) => porDia[diaSemana(i.data.fecha)]++);
  const [diaTop, diaTopN] = maximo(porDia);
  const porHora = Array(24).fill(0);
  const conHora = ints.filter((i) => /^\d{2}:/.test(i.data.hora || ''));
  conHora.forEach((i) => porHora[Number(i.data.hora.slice(0, 2))]++);
  const [horaTop, horaTopN] = maximo(porHora);

  // Hoteles: visitas de cada uno
  const nVis = new Map();
  visitas.forEach((v) => nVis.set(v.data.hotelId, (nVis.get(v.data.hotelId) || 0) + 1));
  const visitables = hoteles().filter((h) => !esCentro(h));
  const porHotel = [...nVis]
    .filter(([id]) => get(id))
    .map(([id, n]) => ({ id, nombre: get(id).data.nombre, n }))
    .sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, 'es'));

  // Personas: con quién más hablaste
  const nPer = new Map();
  conv.forEach((i) => (i.data.personaIds || []).forEach((pid) => get(pid) && nPer.set(pid, (nPer.get(pid) || 0) + 1)));
  const personasTop = [...nPer]
    .map(([id, n]) => ({ id, nombre: get(id).data.nombre, clave: !!get(id).data.clave, n }))
    .sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, 'es'))
    .filter((x) => x.n >= 2)
    .slice(0, 3);

  // Tareas
  const hechas = list('tarea').filter((t) => t.data.estado === 'completada' && (t.data.fechaFin || '').startsWith(`${anio}-`) && t.data.fechaFin <= hasta).length;
  const pend = tareasPendientes();

  // Ánimo: semáforos marcados en el año y el índice, de tu primer mes con semáforo a hoy (o fin de año)
  const termos = ints.filter((i) => i.data.termometro);
  const semaforos = { bien: 0, regular: 0, preocupa: 0 };
  termos.forEach((i) => semaforos[i.data.termometro] != null && semaforos[i.data.termometro]++);
  const primerMes = termos.length ? termos.map((i) => i.data.fecha.slice(0, 7)).sort()[0] : null;
  const finPrimerMes = primerMes ? toISODate(new Date(Number(primerMes.slice(0, 4)), Number(primerMes.slice(5, 7)), 0)) : null;
  const animo = termos.length
    ? {
        semaforos,
        total: termos.length,
        indice: indiceEn(hasta),
        antes: finPrimerMes && finPrimerMes < hasta && primerMes !== hasta.slice(0, 7) ? { valor: indiceEn(finPrimerMes), mes: MESES_L[Number(primerMes.slice(5, 7)) - 1] } : null,
      }
    : null;

  const km = kmDelAnio(visitas);
  return {
    anio,
    enCurso,
    hasta,
    empezaste: empezaste(anio),
    primera: ints.map((i) => i.data.fecha).sort()[0] || null,
    total: ints.length,
    visitas: visitas.length,
    interacciones: conv.length,
    personas: nPer.size,
    dias: new Set(ints.map((i) => i.data.fecha)).size,
    hotelesVisitados: porHotel.length,
    hotelesVisitables: visitables.length,
    porMes,
    mesTop: mesTopN ? { mes: mesTop, nombre: MESES_L[mesTop], n: mesTopN } : null,
    porDia,
    diaTop: diaTopN ? { dia: diaTop, nombre: DIAS_L[diaTop], n: diaTopN, pct: Math.round((diaTopN / ints.length) * 100) } : null,
    porHora,
    horaTop: conHora.length >= 10 && horaTopN ? { hora: horaTop, n: horaTopN } : null,
    porHotel: porHotel.slice(0, 5),
    hotelTop: porHotel[0] || null,
    km: km.km >= 1 ? km : null,
    personasTop,
    tareas: { hechas, pendientes: pend.length, vencidas: pend.filter((t) => t.data.fechaPrevista && t.data.fechaPrevista < hoy).length },
    animo,
    indicador: indicadorEstrella(anio, mesFin),
    mesFin,
  };
}
