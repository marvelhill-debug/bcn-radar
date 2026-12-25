// Privacidad: lo que la app hace sola para guardar solo lo que hace falta (RGPD, art. 5).
//   · Las marcas de «¿Qué necesita?» de hace más de 12 meses se quitan de la interacción (la interacción se queda).
//   · Lo borrado no guarda su contenido (ver sinContenido en store.js): aquí se vacían los borrados de antes de la 1.5.
//   · Las copias de seguridad caducan a los 30 días (sync.js).
//   · La fecha de nacimiento, solo día y mes: si alguna trae el año (de antes de la 1.5 o de otro dispositivo), se quita.
// Se mira al abrir la app y, como mucho, una vez por hora al volver a ella.
import { list, cambiarVarios, allRecords, commit, conRastro, getMeta, deleteMeta } from './store.js';
import { podarCopias, limpiarCopias } from './sync.js';
import { asignacionesActuales, asignacionesDe, intsDePersona, sinAnio, quitarAnio } from './consultas.js';
import { hoyISO, parseISODate, toISODate } from '../ui.js';

/** Las marcas de «¿Qué necesita?» se quitan pasados estos días (12 meses). */
export const DIAS_PURGA_MARCAS = 365;

const restarDias = (iso, n) => {
  const d = parseISODate(iso);
  d.setDate(d.getDate() - n);
  return toISODate(d);
};

/** Interacciones con una marca de «¿Qué necesita?» de antes del límite (hoy − 12 meses). */
export function marcasViejas(hoy = hoyISO()) {
  const limite = restarDias(hoy, DIAS_PURGA_MARCAS);
  return list('interaccion').filter((i) => i.data.termometro && i.data.fecha && i.data.fecha < limite);
}

/** Quita las marcas de hace más de 12 meses. Devuelve cuántas ha quitado. */
export async function purgarMarcasViejas(hoy = hoyISO()) {
  const xs = marcasViejas(hoy);
  if (!xs.length) return 0;
  await cambiarVarios({ guardar: xs.map((i) => ({ type: 'interaccion', id: i.id, data: { ...i.data, termometro: '' } })) });
  return xs.length;
}

/** Los borrados de antes de la 1.5 aún guardan lo que se borró: se vacían (sin cambiar su versión). → cuántos */
export async function vaciarBorrados() {
  const xs = allRecords().filter(conRastro);
  if (xs.length) await commit({ put: xs });
  return xs.length;
}

// ── Fecha de nacimiento: solo día y mes ────────────────────────────────────

const conAnioNac = (d) => !!d?.nacimiento && !sinAnio(d.nacimiento);
const sinAnioNac = (d) => ({ ...d, nacimiento: quitarAnio(d.nacimiento) });
/** Un registro sin el año del nacimiento, también en su base (la última versión compartida). El mismo si no lo tiene. */
const registroSinAnio = (r) =>
  r?.type !== 'persona' || (!conAnioNac(r.data) && !conAnioNac(r.base?.data))
    ? r
    : { ...r, ...(conAnioNac(r.data) ? { data: sinAnioNac(r.data) } : {}), ...(conAnioNac(r.base?.data) ? { base: { ...r.base, data: sinAnioNac(r.base.data) } } : {}) };

/**
 * Quita el año a las fechas de nacimiento que lo tengan: en los datos (como un cambio, para que llegue a los otros
 * dispositivos), en lo último compartido que guarda cada registro y en las copias de seguridad. → cuántas personas
 */
export async function quitarAniosNacimiento() {
  const xs = list('persona').filter((p) => conAnioNac(p.data));
  if (xs.length) await cambiarVarios({ guardar: xs.map((p) => ({ type: 'persona', id: p.id, data: sinAnioNac(p.data) })) });
  const bases = allRecords().filter((r) => registroSinAnio(r) !== r);
  if (bases.length) await commit({ put: bases.map(registroSinAnio) });
  await limpiarCopias(registroSinAnio);
  if (getMeta('nacimientoModo') != null) await deleteMeta('nacimientoModo');
  return xs.length;
}

// ── Limpieza: quien ya no está ──────────────────────────────────────────────

/** Pasados estos días sin estar en ningún hotel (ni saber de ella), la app propone borrar lo de esa persona. */
export const DIAS_FUERA = 365;

/**
 * Personas que llevan más de 12 meses fuera de todos los hoteles: sin puesto abierto y sin nada suyo (fin de su
 * último puesto o última interacción; sin nada de eso, el alta) desde hace más de 12 meses. → [{ persona, desde }], lo más antiguo antes.
 */
export function fueraHaceMucho(hoy = hoyISO()) {
  const limite = restarDias(hoy, DIAS_FUERA);
  return list('persona')
    .filter((p) => !asignacionesActuales(p.id).length)
    .map((p) => {
      // Lo último suyo: el fin de su último puesto o su última interacción; sin nada de eso, cuándo se dio de alta.
      const fechas = [...asignacionesDe(p.id).map((a) => a.data.hasta || a.data.desde || ''), intsDePersona(p.id)[0]?.data.fecha || ''].filter(Boolean);
      return { persona: p, desde: fechas.sort().pop() || (p.createdAt || '').slice(0, 10) };
    })
    .filter((x) => x.desde && x.desde < limite)
    .sort((a, b) => a.desde.localeCompare(b.desde) || a.persona.data.nombre.localeCompare(b.persona.data.nombre, 'es'));
}

/** La revisión anual toca si hay a quien revisar y no la has hecho en los últimos 12 meses. */
export function revisionPendiente(hoy = hoyISO()) {
  const ult = getMeta('revisionPrivacidad');
  return (!ult || ult < restarDias(hoy, 365)) && fueraHaceMucho(hoy).length > 0;
}

// ── Datos delicados (RGPD, art. 9) ──────────────────────────────────────────
// Un aviso, no un bloqueo: si en una nota aparece algo de salud, afiliación sindical, religión, orientación sexual,
// origen étnico, ideas políticas o condenas, la app lo dice para que decidas si hace falta escribirlo.

const DELICADAS = [
  ['salud', /\b(enferm\w*|baja (medica|por enfermedad)|diagnostic\w*|depresi\w*|ansiedad|cancer|tumor\w*|embaraz\w*|aborto|medicaci\w*|medicamento\w*|psicolog\w*|psiquiatr\w*|terapia|discapacidad|minusval\w*|vih|sida|cirugia|operad[oa] de|lesion\w*|alcohol\w*|adiccion\w*|drogas?)\b/],
  ['afiliación sindical', /\b(sindica\w*|comite de empresa|delegad[oa] de personal|huelga)\b/],
  ['religión', /\b(religi\w*|musulman\w*|islam\w*|judi[oa]s?|catolic\w*|evangelic\w*|ramadan|mezquita|testigo de jehova)\b/],
  ['orientación sexual', /\b(gay|lesbiana|homosexual\w*|bisexual\w*|transexual\w*|orientacion sexual)\b/],
  ['origen étnico', /\b(etnia|etnico|raza|racial|gitan[oa]s?)\b/],
  ['ideas políticas', /\b(ideologia|partido politico|afiliad[oa] a)\b/],
  ['condenas', /\b(antecedentes penales|condenad[oa]|detenid[oa]|carcel|prision)\b/],
];
const normalizar = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Las categorías de datos delicados que parece tener un texto (vacío si ninguna). */
export function palabrasDelicadas(texto) {
  const t = normalizar(texto);
  return t.length < 3 ? [] : DELICADAS.filter(([, re]) => re.test(t)).map(([k]) => k);
}
export const avisoDelicadoActivo = () => getMeta('avisoDelicado') !== false;

let ultima = 0;
/** Lo que se hace solo. Con `siHaceFalta`, no más de una vez por hora. */
export async function mantenimiento({ siHaceFalta = false } = {}) {
  if (siHaceFalta && Date.now() - ultima < 36e5) return;
  ultima = Date.now();
  try {
    await vaciarBorrados();
    await purgarMarcasViejas();
    await quitarAniosNacimiento();
    await podarCopias();
  } catch (e) {
    console.warn('Mantenimiento de privacidad', e);
  }
}
