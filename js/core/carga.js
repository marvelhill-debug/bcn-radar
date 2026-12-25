// Carga masiva desde Excel: plantillas descargables y lectura con vista previa.
//
// Tipos (una hoja cada uno): marcas, hoteles, personas, catálogo de indicadores, datos de indicadores
// e interacciones (con su hoja de tareas). Se pueden juntar varios en un mismo archivo: cada hoja se
// reconoce por su nombre (o, si no, por sus columnas). Reglas comunes:
//   · nunca borra nada: una celda vacía deja como está lo que hubiera;
//   · subir dos veces el mismo archivo no duplica: lo que ya está igual sale «sin cambios»;
//   · antes de guardar nada enseña qué entra y qué no, y por qué. Al aplicar: copia de seguridad,
//     todo de una vez (o nada) y queda anotado en Importaciones.
//
// La lectura es una simulación: cada hoja ve lo que crearon las anteriores (una persona puede ir a
// un hotel que se da de alta en el mismo archivo). Orden: marcas → hoteles → catálogo → personas →
// interacciones → tareas → datos de indicadores.

import { list, get, getMeta, preparar, commit, nowISO } from './store.js';
import { copia, podarCopias } from './sync.js';
import { flushAll } from './autosave.js';
import { newId, codeId, slug, sameContent } from './ids.js';
import { hotelId as idHotel, marcaId, CODIGO_HOTEL, TIPOS_INTERACCION, TIPOS_ANTIGUOS, tipoInteraccion, BCN, TIPO_CENTRO, NOMBRE_CENTRO, esCentro, GENEROS, nombreGenero, TERMOMETRO, TIPO_VISITA, PIE_CONFIDENCIAL } from './schema.js';
import { catalogo, ACUMULA, UNIDADES, acumulaDefecto, nombrePeriodo } from './indicadores.js';
import { hoteles as listaHoteles, marcasConHoteles, asignacionesActuales, asignacionesDe, interaccionesDe, notasDe, tareasDe } from './consultas.js';
import { escribirXlsx, leerLibro, fechaDeSerie, ESTILO } from './xlsx.js';
import { hoyISO, fmtFecha } from '../ui.js';

export { leerLibro };

const MAL = Symbol('mal'); // una celda con algo que no se entiende

// ── Texto ───────────────────────────────────────────────────────────────────

const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
/** Para comparar títulos de columna y opciones: sin tildes, sin lo que va entre paréntesis ni signos. */
const clave = (s) =>
  norm(s)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9%€]+/g, ' ')
    .trim();

// ── Columnas de cada hoja ───────────────────────────────────────────────────

const SI_NO = ['Sí', 'No'];
const ESTADOS_IND = ['Provisional', 'Cierre'];
const ESTADOS_TAREA = ['Pendiente', 'Completada'];
const MEJOR = { baja: 'Baja', sube: 'Sube', '': 'Da igual' };

/** clave · titulo · alias · oblig ('Sí' | 'Para dar de alta' | '') · info (la app no la lee) · gris · formato · lista · ancho · ayuda · ejemplo */
const C = (clave, titulo, o = {}) => ({ clave, titulo, alias: [], oblig: '', ancho: 14, ayuda: '', ejemplo: '', ...o });

export const HOJAS = {
  marcas: {
    titulo: 'Marcas',
    hoja: 'Marcas',
    nombres: ['marcas', 'marca'],
    columnas: [C('nombre', 'Nombre', { alias: ['marca'], oblig: 'Sí', ancho: 30, ayuda: 'El nombre de la marca. Solo se crean las que falten.', ejemplo: 'Marca Ejemplo' })],
    notas: [
      'Los logos se suben en la app (Ajustes → General → Marcas): en Excel no van bien las imágenes.',
      'Las marcas también se crean solas al escribirlas en la hoja Hoteles.',
    ],
  },
  hoteles: {
    titulo: 'Hoteles',
    hoja: 'Hoteles',
    nombres: ['hoteles', 'hotel'],
    columnas: [
      C('codigo', 'Código', { alias: ['codigo hotel', 'codigo del hotel', 'cod hotel', 'cod'], oblig: 'Sí', ancho: 10, ayuda: 'El número de código del hotel, solo cifras. Si ya lo tienes, se actualiza; si no, se da de alta.', ejemplo: '1234' }),
      C('nombre', 'Nombre', { alias: ['hotel', 'nombre del hotel', 'nombre hotel'], oblig: 'Para dar de alta', ancho: 32, ayuda: 'El nombre del hotel.', ejemplo: 'Hotel Ejemplo' }),
      C('marca', 'Marca', { ancho: 20, ayuda: 'Si no existe, se crea. El logo se sube en la app.', ejemplo: 'Marca Ejemplo' }),
      C('tipo', 'Tipo', { lista: ['Hotel', NOMBRE_CENTRO], ancho: 22, ayuda: `Hotel o ${NOMBRE_CENTRO}. El centro no se visita ni tiene ubicación y sale siempre el primero. Vacío: Hotel (o el que ya tenía).`, ejemplo: 'Hotel' }),
      C('foco', 'Foco', { lista: SI_NO, ancho: 8, ayuda: 'Sí o No. Los hoteles foco salen los primeros (un centro de operaciones ya lo es siempre).', ejemplo: 'Sí' }),
      C('latitud', 'Latitud', { alias: ['lat'], ancho: 12, ayuda: 'Opcional, junto con la longitud: sirve para «Cómo llegar» y para saber en qué hotel estás.', ejemplo: '41,3874' }),
      C('longitud', 'Longitud', { alias: ['lon', 'lng'], ancho: 12, ayuda: 'Opcional, junto con la latitud.', ejemplo: '2,1686' }),
    ],
    notas: ['La foto del hotel no va por Excel: se sube en la app, en «Editar».', 'BCN no es un hotel: el total de Barcelona solo se carga en la hoja de datos de indicadores.'],
  },
  personas: {
    titulo: 'Personas',
    hoja: 'Personas',
    nombres: ['personas', 'persona'],
    columnas: [
      C('id', 'ID app', { alias: ['id', 'id de la app'], gris: true, formato: 'texto', ancho: 16, ayuda: 'No lo toques: identifica a cada persona aunque le cambies el nombre. En las personas nuevas, déjalo vacío.', ejemplo: '(lo pone la app)' }),
      C('nombre', 'Nombre', { alias: ['nombre y apellidos', 'persona'], oblig: 'Sí', ancho: 28, ayuda: 'Nombre y apellidos.', ejemplo: 'Laura Ejemplo' }),
      C('hotel', 'Código hotel', { alias: ['codigo', 'codigo del hotel', 'cod hotel'], oblig: 'Para dar de alta', ancho: 12, ayuda: 'El número del hotel en el que está.', ejemplo: '1234' }),
      C('hotelNombre', 'Hotel', { info: true, ancho: 26, ayuda: 'Solo para que te orientes: la app no la lee.', ejemplo: 'Hotel Ejemplo' }),
      C('puesto', 'Puesto', { oblig: 'Para dar de alta', ancho: 26, ayuda: 'Si pone «Director/a de hotel», «Director/a general», «Director/a de cluster» o «Cluster general manager», cuenta como la dirección del hotel (aviso a los 30 días sin contacto).', ejemplo: 'Jefa de Recepción' }),
      C('departamento', 'Departamento', { ancho: 18, ejemplo: 'Recepción' }),
      C('desde', 'Desde', { formato: 'fecha', ancho: 12, ayuda: 'Desde cuándo está en ese hotel y puesto (cuenta para los primeros 90 días y los aniversarios). Vacía: hoy.', ejemplo: '01/03/2025' }),
      C('contacto', 'Contacto', { alias: ['email', 'correo', 'telefono'], ancho: 26, ayuda: 'Email o teléfono.', ejemplo: 'laura@ejemplo.com' }),
      C('clave', 'Clave', { alias: ['persona clave'], lista: SI_NO, ancho: 8, ayuda: 'Sí o No: persona clave (sale con ★ y antes en «A quién te toca ver»). Vacía: no se cambia.', ejemplo: 'No' }),
      C('genero', 'Género', { alias: ['genero', 'sexo'], lista: GENEROS.map(([, l]) => l), ancho: 10, ayuda: 'Mujer, Hombre u Otro (para el reporte de género). Vacía: no se cambia.', ejemplo: 'Mujer' }),
      C('nacimiento', 'Fecha de nacimiento', { alias: ['nacimiento', 'fecha nacimiento', 'f nacimiento', 'fecha de nac', 'cumpleanos', 'cumple'], formato: 'texto', ancho: 14, ayuda: 'Para su cumpleaños: sale en Personas ese día, en su ficha y en los reportes. Solo día y mes (dd/mm): si pones el año, no se guarda. Vacía: no se cambia.', ejemplo: '15/06' }),
      C('antiguedad', 'Antigüedad en la compañía', { alias: ['antiguedad', 'fecha de antiguedad', 'fecha antiguedad', 'antiguedad compania', 'en la compania desde', 'alta en la compania', 'fecha de alta en la empresa', 'antiguedad en la empresa', 'incorporacion a la compania'], formato: 'fecha', ancho: 16, ayuda: 'Desde cuándo está en la compañía (sus aniversarios en la compañía salen en Personas ese día). Distinta de «Desde», que es la del hotel y el puesto. Vacía: no se cambia.', ejemplo: '01/04/2012' }),
      C('contexto', 'Para recordar', { alias: ['contexto', 'observaciones', 'a recordar'], ancho: 40, ayuda: 'Lo que conviene recordar de esta persona (sale en su ficha). Vacía: no se cambia.', ejemplo: 'Viene de otro hotel de la cadena' }),
      C('salida', 'Fecha de salida', { alias: ['salida', 'hasta', 'fecha salida', 'baja'], formato: 'fecha', ancho: 14, ayuda: 'Cierra su puesto en el hotel de esa fila y la persona pasa a «Antes en este hotel». Nunca se borra a nadie.', ejemplo: '' }),
    ],
    notas: [
      'Una fila por persona y hotel. Si alguien lleva varios hoteles (un cluster, o un departamento en otro hotel), pon una fila por cada hotel, con el mismo ID app: son varios puestos a la vez.',
      'Si alguien está en un solo hotel y le cambias el hotel o el puesto, se cierra el anterior (queda en su historial) y empieza el nuevo en la fecha «Desde».',
      'Con varios hoteles, cada fila cambia solo el puesto de su hotel. Para sumarle un hotel, pon también las filas de los hoteles en los que ya está; para que deje uno, pon «Fecha de salida» en esa fila.',
      'Una persona sin ID app se reconoce por el nombre: si ya hay alguien que se llama igual, se actualiza esa persona.',
    ],
  },
  catalogo: {
    titulo: 'Catálogo de indicadores',
    hoja: 'Catálogo',
    nombres: ['catalogo', 'catalogo de indicadores', 'catalogo indicadores'],
    columnas: [
      C('codigo', 'Código', { alias: ['codigo indicador', 'cod'], gris: true, oblig: 'Sí', ancho: 20, ayuda: 'Identifica el indicador: no lo cambies. Un código nuevo da de alta un indicador.', ejemplo: 'horas_formacion' }),
      C('nombre', 'Indicador', { alias: ['nombre'], oblig: 'Para dar de alta', ancho: 30, ayuda: 'El nombre. Solo cuenta al dar de alta un indicador (o para renombrar los tuyos).', ejemplo: 'Horas de formación' }),
      C('unidad', 'Unidad', { lista: UNIDADES, oblig: 'Para dar de alta', ancho: 9, ayuda: '%, n (personas o casos), días, pts (puntos) o €. No se cambia una vez creado.', ejemplo: 'n' }),
      C('visible', 'Visible', { lista: SI_NO, ancho: 9, ayuda: 'Sí: sale en la ficha del hotel y en «Visibles».', ejemplo: 'Sí' }),
      C('acumulado', 'Acumulado', { lista: Object.values(ACUMULA), ancho: 16, ayuda: 'Cómo se calcula el acumulado del año: se suman los meses, la media de los meses o el dato del último mes. La desviación siempre se recalcula.', ejemplo: 'Se suman' }),
      C('mejor', 'Mejor si', { lista: Object.values(MEJOR), ancho: 10, ayuda: 'Baja, Sube o Da igual: decide el verde y el rojo.', ejemplo: 'Sube' }),
      C('objetivo', 'Objetivo', { ancho: 10, ayuda: 'Común para todos los hoteles. En los que se suman, el objetivo de un mes. Un guion (-) lo quita.', ejemplo: '4,5' }),
      C('definicion', 'Definición', { alias: ['descripcion'], ancho: 70, ayuda: 'Vacía: se queda como está. Un guion (-) vuelve a la de serie.', ejemplo: 'Horas de formación ÷ plantilla media.' }),
    ],
    notas: ['Los indicadores no se borran: para que no salgan, pon Visible = No.'],
  },
  indicadores: {
    titulo: 'Datos de indicadores',
    hoja: 'Indicadores',
    nombres: ['indicadores', 'datos de indicadores', 'datos indicadores', 'datos'],
    columnas: [
      C('codigo', 'Código hotel', { alias: ['codigo', 'codigo del hotel', 'cod hotel'], oblig: 'Sí', ancho: 12, ayuda: 'El número del hotel, o BCN para el total de Barcelona.', ejemplo: '1234' }),
      C('hotelNombre', 'Hotel', { info: true, ancho: 26, ayuda: 'Solo para que te orientes: la app no la lee.', ejemplo: 'Hotel Ejemplo' }),
      C('mes', 'Mes', { alias: ['periodo'], oblig: 'Sí', formato: 'texto', ancho: 10, ayuda: 'El mes del dato: 2026-12, o cualquier fecha de ese mes.', ejemplo: '2026-12' }),
      C('estado', 'Estado', { lista: ESTADOS_IND, ancho: 12, ayuda: 'Provisional (acumulado hasta la fecha de corte) o Cierre (el mes cerrado). Vacío: provisional.', ejemplo: 'Provisional' }),
      C('corte', 'Fecha de corte', { alias: ['corte', 'fecha corte', 'a fecha'], formato: 'fecha', ancho: 14, ayuda: 'Hasta qué día llega un dato provisional. Vacía: hoy (o el último día del mes, si es un cierre).', ejemplo: '15/12/2026' }),
    ],
    notas: [
      'Una fila por hotel y mes. El total de Barcelona va en su propia fila, con el código BCN.',
      'Porcentajes: 4,5, «4,5 %» o 0,045 con formato de porcentaje entran siempre como 4,5 %.',
      'La desviación no se carga: la calcula la app con el coste social y el presupuesto.',
      'Un cierre sustituye al provisional. Un provisional no cambia un mes ya cerrado, ni un corte más antiguo al que ya hay. Lo sustituido queda en el historial.',
    ],
  },
  interacciones: {
    titulo: 'Interacciones',
    hoja: 'Interacciones',
    nombres: ['interacciones', 'interaccion'],
    columnas: [
      C('id', 'ID app', { alias: ['id', 'id de la app'], gris: true, formato: 'texto', ancho: 16, ayuda: 'No lo toques: identifica cada interacción para sobrescribir lo que cambies. En las nuevas, déjalo vacío.', ejemplo: '(lo pone la app)' }),
      C('ref', 'Ref', { alias: ['referencia', 'ref interaccion'], ancho: 7, ayuda: 'Un número cualquiera (1, 2, 3…) para enlazar sus tareas en la hoja Tareas. Solo hace falta si lleva tareas.', ejemplo: '1' }),
      C('fecha', 'Fecha', { oblig: 'Sí', formato: 'fecha', ancho: 12, ejemplo: '18/12/2026' }),
      C('hora', 'Hora', { formato: 'texto', ancho: 8, ayuda: 'Opcional.', ejemplo: '10:30' }),
      C('hotel', 'Código hotel', { alias: ['codigo', 'codigo del hotel', 'cod hotel'], oblig: 'Sí', ancho: 12, ejemplo: '1234' }),
      C('tipo', 'Tipo', { lista: TIPOS_INTERACCION, oblig: 'Sí', ancho: 14, ayuda: `${TIPOS_INTERACCION.join(', ')}. También vale lo de antes: One-to-one, Llamada y Videollamada entran como Individual; Reunión y Otro, como Grupal.`, ejemplo: 'Individual' }),
      C('titulo', 'Asunto', { alias: ['titulo', 'tema'], ancho: 30, ayuda: 'Opcional.', ejemplo: 'Revisión de plantilla' }),
      C('personas', 'Personas', { ancho: 34, ayuda: 'Nombres separados por punto y coma (;), escritos tal como están en Personas. Una visita no lleva personas.', ejemplo: 'Laura Ejemplo; Marc Ejemplo' }),
      C('termometro', '¿Qué necesita?', { alias: ['que necesita', 'como lo ves', 'termometro', 'semaforo', 'estado de animo', 'animo'], lista: TERMOMETRO.map(([, l]) => l), ancho: 16, ayuda: 'Opcional: Todo en orden, Seguir de cerca o Necesita apoyo. Vale para todas sus personas. Una visita no lo lleva.', ejemplo: 'Todo en orden' }),
      C('nota', 'Lo importante', { alias: ['nota', 'notas'], ancho: 50, ayuda: 'La nota de la interacción.', ejemplo: 'Quiere reforzar el turno de noche.' }),
      C('por', 'Registrado por', { alias: ['registrada por', 'autor'], ancho: 16, ayuda: 'Vacío: tu nombre.', ejemplo: '' }),
    ],
    notas: [
      'Con la plantilla con tus datos, cada interacción lleva su ID app: cambia lo que quieras y, al subirla, se sobrescribe. Sin ID app, es una nueva.',
      'Un guion (-) vacía el asunto, las personas o «¿Qué necesita?». Una celda vacía deja lo que hubiera.',
      'Una interacción con la misma fecha, hora, hotel, tipo y asunto que otra que ya tienes no se duplica.',
      'Una visita es solo estar en el hotel: sin personas ni «¿Qué necesita?» (si los pones, se carga sin ellos) y una por hotel y día.',
    ],
  },
  tareas: {
    titulo: 'Tareas',
    hoja: 'Tareas',
    nombres: ['tareas', 'tarea'],
    columnas: [
      C('id', 'ID app', { alias: ['id', 'id de la app'], gris: true, formato: 'texto', ancho: 16, ayuda: 'No lo toques: identifica cada tarea para sobrescribir lo que cambies. En las nuevas, déjalo vacío.', ejemplo: '(lo pone la app)' }),
      C('ref', 'Ref interacción', { alias: ['ref', 'referencia', 'ref interaccion'], oblig: 'Para dar de alta', ancho: 10, ayuda: 'La Ref de su interacción en la hoja Interacciones.', ejemplo: '1' }),
      C('descripcion', 'Descripción', { alias: ['tarea', 'que hay que hacer'], oblig: 'Sí', ancho: 40, ejemplo: 'Mandar el plan de turnos' }),
      C('prevista', 'Fecha prevista', { alias: ['prevista', 'fecha limite', 'para'], formato: 'fecha', ancho: 14, ejemplo: '15/01/2027' }),
      C('estado', 'Estado', { lista: ESTADOS_TAREA, ancho: 12, ayuda: 'Vacío: pendiente (o completada, si pones fecha fin).', ejemplo: 'Pendiente' }),
      C('fin', 'Fecha fin', { alias: ['fecha de fin', 'completada el', 'fin'], formato: 'fecha', ancho: 12, ejemplo: '' }),
    ],
    notas: ['Con la plantilla con tus datos, cada tarea lleva su ID app: cambia la descripción, las fechas o el estado y, al subirla, se sobrescribe. Un guion (-) vacía la fecha prevista.'],
  },
};

/** Orden en que se lee un archivo con varias hojas. */
const ORDEN = ['marcas', 'hoteles', 'catalogo', 'personas', 'interacciones', 'tareas', 'indicadores'];

/** Plantillas que se descargan (cada una con sus hojas y la de instrucciones). */
export const PLANTILLAS = [
  { clave: 'hoteles', titulo: 'Hoteles', hojas: ['hoteles'] },
  { clave: 'personas', titulo: 'Personas', hojas: ['personas'] },
  { clave: 'marcas', titulo: 'Marcas', hojas: ['marcas'] },
  { clave: 'catalogo', titulo: 'Catálogo de indicadores', hojas: ['catalogo'] },
  { clave: 'indicadores', titulo: 'Datos de indicadores', hojas: ['indicadores'] },
  { clave: 'interacciones', titulo: 'Interacciones', hojas: ['interacciones', 'tareas'] },
  { clave: 'todo', titulo: 'Todo en un archivo', hojas: ['hoteles', 'personas', 'marcas', 'catalogo', 'indicadores', 'interacciones', 'tareas'] },
];

/** Indicadores que se cargan (todos menos los que se recalculan), con los que se dan de alta en el mismo archivo. */
function indicadoresCargables(ctx) {
  const cat = catalogo().filter((i) => i.acumula !== 'ratio');
  if (ctx) {
    const hay = new Set(cat.map((i) => i.code));
    ctx.cambios.forEach((c) => {
      if (c.type === 'catalogo' && c.data.propio && !hay.has(c.data.indicador)) {
        cat.push({ code: c.data.indicador, nombre: c.data.nombre, corto: c.data.corto || c.data.nombre, unidad: c.data.unidad, def: c.data.definicion || '' });
      }
    });
  }
  return cat;
}

function columnasDe(k, ctx = null) {
  const h = HOJAS[k];
  if (k !== 'indicadores') return h.columnas;
  return [
    ...h.columnas,
    ...indicadoresCargables(ctx).map((i) =>
      C(`ind:${i.code}`, `${i.corto} (${i.unidad})`, {
        alias: [i.nombre, i.code, i.corto],
        ancho: Math.max(12, i.corto.length + 6),
        ayuda: [i.nombre, i.def].filter(Boolean).join('. '),
        ejemplo: { '%': '1,8', n: '3', días: '21', pts: '15', '€': '412.300' }[i.unidad] || '',
        indicador: i,
      }),
    ),
  ];
}

// ── Celdas ──────────────────────────────────────────────────────────────────

const fechaTexto = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function texto(c) {
  if (!c) return '';
  if (c.t === 's') return c.v.trim();
  if (c.t === 'b') return c.v ? 'Sí' : 'No';
  if (c.t === 'e') return '';
  if (c.f === 'fecha') return fechaTexto(fechaDeSerie(c.v).fecha);
  if (c.f === 'hora') return fechaDeSerie(c.v).hora;
  return String(Math.round(c.v * 1e9) / 1e9);
}
const codigo = (c) => texto(c).replace(/\s+/g, '');

/** Número: celda numérica o texto a la española (4,5 · 412.300 · 4,5 % · 412.300 €). null si está vacía. */
function numero(c, { pct = false, miles = false } = {}) {
  if (!c) return null;
  if (c.t === 'n') return c.f === 'pct' && pct ? c.v * 100 : c.f === 'fecha' || c.f === 'hora' ? MAL : c.v;
  if (c.t !== 's') return MAL;
  let s = c.v.replace(/[\s\u00a0\u202f]/g, '').replace(/[−–]/g, '-').replace(/(€|eur|euros)$/i, '').replace(/%$/, '');
  if (!s) return null;
  if (s.includes('.') && s.includes(',')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(',', '.');
  else if (miles && /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : MAL;
}

function esFechaValida(y, m, d) {
  const x = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && y < 2200 && x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d;
}
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Fecha 'AAAA-MM-DD' (celda de fecha o texto dd/mm/aaaa), null si está vacía o MAL. */
function fecha(c) {
  if (!c) return null;
  if (c.t === 'n') return c.f === 'fecha' || (c.f === '' && c.v > 20000 && c.v < 80000) ? fechaDeSerie(c.v).fecha : MAL;
  if (c.t !== 's') return MAL;
  const s = c.v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(s);
  let y, mo, d;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:\s.*)?$/.exec(s))) [d, mo, y] = [+m[1], +m[2], m[3].length === 2 ? 2000 + +m[3] : +m[3]];
  else return MAL;
  return esFechaValida(y, mo, d) ? iso(y, mo, d) : MAL;
}

/** Solo día y mes ('--MM-DD'): 15/06 o 15-6 (para el cumpleaños sin año). null si no es eso. */
function diaMes(c) {
  if (!c || c.t !== 's') return null;
  const m = /^(\d{1,2})[-/.](\d{1,2})$/.exec(c.v.trim());
  if (!m) return null;
  const [d, mo] = [+m[1], +m[2]];
  return mo >= 1 && mo <= 12 && d >= 1 && esFechaValida(2024, mo, d) ? `--${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : MAL;
}

const MESES = {
  ene: 1, enero: 1, jan: 1, january: 1, feb: 2, febrero: 2, february: 2, mar: 3, marzo: 3, march: 3, abr: 4, abril: 4, apr: 4, april: 4,
  may: 5, mayo: 5, jun: 6, junio: 6, june: 6, jul: 7, julio: 7, july: 7, ago: 8, agosto: 8, aug: 8, august: 8,
  sep: 9, sept: 9, septiembre: 9, setiembre: 9, september: 9, oct: 10, octubre: 10, october: 10, nov: 11, noviembre: 11, november: 11,
  dic: 12, diciembre: 12, dec: 12, december: 12,
};

/** Mes 'AAAA-MM': 2026-12, 12/2026, dic 2026, diciembre de 2026 o una fecha de ese mes. */
function mes(c) {
  if (!c) return null;
  if (c.t === 'n') return c.f === 'fecha' || (c.f === '' && c.v > 20000 && c.v < 80000) ? fechaDeSerie(c.v).fecha.slice(0, 7) : MAL;
  const s = norm(texto(c));
  let m = /^(\d{4})[-/.](\d{1,2})$/.exec(s);
  if (m && +m[2] >= 1 && +m[2] <= 12) return iso(+m[1], +m[2], 1).slice(0, 7);
  m = /^(\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m && +m[1] >= 1 && +m[1] <= 12) return iso(+m[2], +m[1], 1).slice(0, 7);
  m = /^([a-z]+)\.?[\s\-/]*(?:de\s+)?(\d{4}|\d{2})$/.exec(s);
  if (m && MESES[m[1]]) return iso(m[2].length === 2 ? 2000 + +m[2] : +m[2], MESES[m[1]], 1).slice(0, 7);
  const f = fecha(c);
  return typeof f === 'string' ? f.slice(0, 7) : MAL;
}

/** Hora 'HH:MM', null si está vacía o MAL. */
function hora(c) {
  if (!c) return null;
  if (c.t === 'n') return c.f === 'hora' || (c.v >= 0 && c.v < 1) ? fechaDeSerie(c.v).hora : c.f === 'fecha' && c.v % 1 ? fechaDeSerie(c.v).hora : MAL;
  const m = /^(\d{1,2})[:.hH](\d{2})/.exec(texto(c));
  return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : MAL;
}

const SI = new Set(['si', 's', 'x', 'yes', 'y', '1', 'true', 'verdadero']);
const NO = new Set(['no', 'n', '0', 'false', 'falso']);
function siNo(c) {
  if (!c) return null;
  if (c.t === 'b') return c.v;
  const s = clave(texto(c));
  return SI.has(s) ? true : NO.has(s) ? false : MAL;
}

/** Una opción de una lista: { 'texto aceptado': valor }. null si está vacía, MAL si no está. */
function opcion(c, mapa) {
  const s = clave(texto(c));
  if (!s) return null;
  return Object.prototype.hasOwnProperty.call(mapa, s) ? mapa[s] : MAL;
}
// Género: lo de la lista y lo que se suele escribir (sin tildes ni mayúsculas).
// Lo de ahora y lo de antes de la 1.5 (Bien, Regular, Me preocupa), para los Excel viejos.
const OPC_TERMO = { 'todo en orden': 'bien', 'seguir de cerca': 'regular', 'necesita apoyo': 'preocupa', bien: 'bien', regular: 'regular', 'me preocupa': 'preocupa', preocupa: 'preocupa' };
const OPC_GENERO = { mujer: 'mujer', hombre: 'hombre', otro: 'otro', otra: 'otro', femenino: 'mujer', masculino: 'hombre', f: 'mujer', h: 'hombre', 'no binario': 'otro' };
const QUITAR = new Set(['-', '—', '–', 'sin objetivo', 'ninguno', 'ninguna']);
const esQuitar = (c) => c?.t === 's' && QUITAR.has(norm(c.v));

const redondear6 = (x) => Math.round(x * 1e6) / 1e6;
const ultimoDia = (p) => {
  const [y, m] = p.split('-').map(Number);
  return iso(y, m, new Date(Date.UTC(y, m, 0)).getUTCDate());
};

// ── Hojas: qué es cada una y dónde están sus columnas ───────────────────────

/** La fila de títulos (entre las 10 primeras): la que reconoce más columnas. → { fila, pos: Map(clave → índice), extra[] } */
function cabecera(filas, columnas) {
  const mapa = new Map();
  columnas.forEach((c) => [c.titulo, ...c.alias].forEach((a) => !mapa.has(clave(a)) && mapa.set(clave(a), c)));
  let mejor = null;
  for (let i = 0; i < Math.min(10, filas.length); i++) {
    const pos = new Map();
    const extra = [];
    (filas[i] || []).forEach((cel, j) => {
      const t = texto(cel);
      if (!t) return;
      const c = mapa.get(clave(t));
      if (c && !pos.has(c.clave)) pos.set(c.clave, j);
      else extra.push(t);
    });
    if (pos.size && (!mejor || pos.size > mejor.pos.size)) mejor = { fila: i, pos, extra };
  }
  return mejor;
}

function tipoDeHoja(h) {
  const n = clave(h.nombre);
  for (const k of ORDEN) if (HOJAS[k].nombres.includes(n)) return k;
  if (/^(instrucciones|listas|ejemplo)/.test(n)) return null;
  // Por sus columnas: la que reconoce más (al menos dos).
  let mejor = null;
  for (const k of ORDEN) {
    const cab = cabecera(h.filas, columnasDe(k));
    const cuantas = cab ? cab.pos.size : 0;
    if (cuantas >= 2 && (!mejor || cuantas > mejor.cuantas)) mejor = { k, cuantas };
  }
  return mejor?.k || null;
}

/** Filas con algún dato (sin contar las columnas informativas). → [{ n: fila en el Excel, c: { clave: celda } }] */
function filasDatos(h, cab, columnas) {
  const info = new Set(columnas.filter((c) => c.info).map((c) => c.clave));
  const out = [];
  for (let i = cab.fila + 1; i < h.filas.length; i++) {
    const f = h.filas[i] || [];
    const c = {};
    let alguna = false;
    for (const [k, j] of cab.pos) {
      c[k] = f[j] && texto(f[j]) !== '' ? f[j] : null; // una celda con solo espacios cuenta como vacía
      if (c[k] && !info.has(k)) alguna = true;
    }
    if (alguna) out.push({ n: i + 1, c });
  }
  return out;
}

/** Filas que se refieren a lo mismo: se rechazan todas. → Map(item → motivo) */
function repetidas(items, claveDe) {
  const grupos = new Map();
  items.forEach((x) => {
    const k = claveDe(x);
    if (k != null) grupos.set(k, [...(grupos.get(k) || []), x]);
  });
  const out = new Map();
  grupos.forEach((xs) => {
    if (xs.length < 2) return;
    const ns = xs.map((x) => x.r?.n ?? x.n);
    const lista = `${ns.slice(0, -1).join(', ')} y ${ns[ns.length - 1]}`;
    xs.forEach((x) => out.set(x, `Repetida en el archivo (filas ${lista}): no se carga ninguna.`));
  });
  return out;
}

// ── Contexto: los datos de la app más lo que va creando la carga ────────────

function contexto(archivo) {
  const cambios = new Map(); // id → { type, data }
  const tablas = new Map(); // type → Map(id → data)
  const tabla = (type) => {
    if (!tablas.has(type)) tablas.set(type, new Map(list(type).map((r) => [r.id, r.data])));
    return tablas.get(type);
  };
  const ver = (id) => (cambios.has(id) ? cambios.get(id).data : get(id)?.data || null);
  const tipoDe = (id) => (cambios.has(id) ? cambios.get(id).type : get(id)?.type || null);
  const poner = (type, id, data) => {
    cambios.set(id, { type, data });
    tabla(type).set(id, data);
    return id;
  };
  return {
    archivo,
    cambios,
    tabla,
    ver,
    tipoDe,
    poner,
    hoy: hoyISO(),
    autor: getMeta('author') || 'Sin nombre',
    refs: null,
    personasLlamadas: (nombre) => [...tabla('persona')].filter(([, d]) => norm(d.nombre) === norm(nombre)).map(([id]) => id),
    asignacionesDe: (pid) =>
      [...tabla('asignacion')]
        .filter(([, d]) => d.personaId === pid)
        .map(([id, data]) => ({ id, data }))
        .sort((a, b) => (b.data.desde || '').localeCompare(a.data.desde || '')),
  };
}

const igual = (a, b) => sameContent(a, b);

// ── Cada tipo ───────────────────────────────────────────────────────────────

function nuevaHoja(k, h) {
  return { clave: k, titulo: HOJAS[k].titulo, nombre: h.nombre, filas: [], avisos: [], n: { nuevos: 0, actualizados: 0, iguales: 0, rechazadas: 0 } };
}
const CUENTA = { nuevo: 'nuevos', actualizado: 'actualizados', igual: 'iguales', rechazada: 'rechazadas' };
function anotar(res, n, etiqueta, estado, motivo = '', avisos = []) {
  res.filas.push({ fila: n, etiqueta, estado, motivo, avisos });
  res.n[CUENTA[estado]]++;
}

/** Nombre de marca tal como ya lo tienes (sin tildes ni mayúsculas), o el que viene. */
function marcaCanonica(ctx, nombre) {
  const k = slug(nombre);
  if (!k) return '';
  for (const [, d] of ctx.tabla('marca')) if (slug(d.nombre) === k) return d.nombre;
  for (const [, d] of ctx.tabla('hotel')) if (slug(d.marca) === k) return d.marca.trim();
  return nombre.trim();
}

/** ¿Ya tienes esa marca (guardada o escrita en algún hotel)? */
const existeMarca = (ctx, nombre) =>
  [...ctx.tabla('marca').values()].some((d) => slug(d.nombre) === slug(nombre)) || [...ctx.tabla('hotel').values()].some((d) => slug(d.marca) === slug(nombre));

function cargarMarcas(h, cab, ctx, res) {
  const filas = filasDatos(h, cab, HOJAS.marcas.columnas).map((r) => ({ r, nombre: texto(r.c.nombre) }));
  const rep = repetidas(filas, (x) => slug(x.nombre) || null);
  for (const x of filas) {
    const et = x.nombre || 'Marca';
    if (!x.nombre) anotar(res, x.r.n, et, 'rechazada', 'Falta el nombre.');
    else if (rep.has(x)) anotar(res, x.r.n, et, 'rechazada', rep.get(x));
    else if (existeMarca(ctx, x.nombre)) anotar(res, x.r.n, et, 'igual');
    else {
      const id = marcaId(x.nombre);
      ctx.poner('marca', ctx.tipoDe(id) ? newId('mar') : id, { nombre: x.nombre.trim(), logo: null });
      anotar(res, x.r.n, et, 'nuevo');
    }
  }
}

function cargarHoteles(h, cab, ctx, res) {
  const filas = filasDatos(h, cab, HOJAS.hoteles.columnas).map((r) => ({ r, cod: codigo(r.c.codigo) }));
  const rep = repetidas(filas, (x) => (CODIGO_HOTEL.test(x.cod) ? idHotel(x.cod) : null));
  for (const x of filas) {
    const { r, cod } = x;
    const nombre = texto(r.c.nombre);
    const et = nombre ? `${nombre} (${cod || 'sin código'})` : cod ? `Hotel ${cod}` : 'Hotel';
    const no = (m) => anotar(res, r.n, et, 'rechazada', m);
    if (!cod) {
      no('Falta el código del hotel.');
      continue;
    }
    if (norm(cod) === 'bcn') {
      no('BCN es el total de Barcelona, no un hotel: sus datos van en la hoja de datos de indicadores.');
      continue;
    }
    if (!CODIGO_HOTEL.test(cod)) {
      no(`El código tiene que ser un número (solo cifras), no «${cod}».`);
      continue;
    }
    if (rep.has(x)) {
      no(rep.get(x));
      continue;
    }
    const avisos = [];
    const tipo = opcion(r.c.tipo, OPC_TIPO_HOTEL);
    if (tipo === MAL) avisos.push(`Tipo: pon Hotel o ${NOMBRE_CENTRO} (no se ha cambiado).`);
    const foco = siNo(r.c.foco);
    if (foco === MAL) avisos.push('Foco: pon Sí o No (no se ha cambiado).');
    let ubicacion;
    const lat = numero(r.c.latitud);
    const lon = numero(r.c.longitud);
    if (lat != null || lon != null) {
      if (typeof lat !== 'number' || typeof lon !== 'number' || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) {
        avisos.push('Latitud y longitud: hacen falta las dos y no se entienden (no se han cambiado).');
      } else ubicacion = { lat: redondear6(lat), lon: redondear6(lon) };
    }
    const marca = marcaCanonica(ctx, texto(r.c.marca));
    const id = idHotel(cod);
    const prev = ctx.ver(id);
    if (!prev) {
      if (!nombre) {
        no('Falta el nombre del hotel para darlo de alta.');
        continue;
      }
      ctx.poner('hotel', id, { codigo: cod, nombre, marca, tipo: tipo === TIPO_CENTRO ? TIPO_CENTRO : 'hotel', foco: foco === true, contexto: '', ubicacion: ubicacion || null });
      anotar(res, r.n, et, 'nuevo', '', avisos);
      continue;
    }
    const d = { ...prev };
    if (nombre) d.nombre = nombre;
    if (marca) d.marca = marca;
    if ((tipo === 'hotel' || tipo === TIPO_CENTRO) && (prev.tipo || 'hotel') !== tipo) d.tipo = tipo;
    if (typeof foco === 'boolean') d.foco = foco;
    if (ubicacion && (prev.ubicacion?.lat !== ubicacion.lat || prev.ubicacion?.lon !== ubicacion.lon)) d.ubicacion = ubicacion;
    if (igual(d, prev)) anotar(res, r.n, et, 'igual', '', avisos);
    else {
      ctx.poner('hotel', id, d);
      anotar(res, r.n, et, 'actualizado', '', avisos);
    }
  }
}

const OPC_TIPO_HOTEL = { hotel: 'hotel', 'centro de operaciones': TIPO_CENTRO, 'centro operaciones': TIPO_CENTRO, centro: TIPO_CENTRO };
const OPC_ACUMULA = { 'se suman': 'suma', 'se suma': 'suma', suma: 'suma', sumar: 'suma', media: 'media', promedio: 'media', 'dato de cierre': 'ultimo', cierre: 'ultimo', ultimo: 'ultimo', 'ultimo mes': 'ultimo', 'se recalcula': 'ratio', recalcula: 'ratio' };
const OPC_MEJOR = { baja: 'baja', bajar: 'baja', 'mejor si baja': 'baja', sube: 'sube', subir: 'sube', 'mejor si sube': 'sube', 'da igual': '', igual: '', indiferente: '', informativo: '' };
const OPC_UNIDAD = { '%': '%', porcentaje: '%', n: 'n', numero: 'n', personas: 'n', casos: 'n', dias: 'días', dia: 'días', pts: 'pts', puntos: 'pts', '€': '€', eur: '€', euros: '€' };
const codigoIndicador = (s) => norm(s).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

function cargarCatalogo(h, cab, ctx, res) {
  const actuales = new Map(catalogo().map((i) => [i.code, i]));
  const filas = filasDatos(h, cab, HOJAS.catalogo.columnas).map((r) => ({ r, code: codigoIndicador(texto(r.c.codigo)) }));
  const rep = repetidas(filas, (x) => x.code || null);
  for (const x of filas) {
    const { r, code } = x;
    const nombre = texto(r.c.nombre);
    const i = actuales.get(code);
    const et = i?.nombre || nombre || code || 'Indicador';
    const no = (m) => anotar(res, r.n, et, 'rechazada', m);
    if (!code) {
      no('Falta el código del indicador.');
      continue;
    }
    if (rep.has(x)) {
      no(rep.get(x));
      continue;
    }
    const avisos = [];
    const vis = siNo(r.c.visible);
    if (vis === MAL) avisos.push('Visible: pon Sí o No (no se ha cambiado).');
    const acum = opcion(r.c.acumulado, OPC_ACUMULA);
    if (acum === MAL) avisos.push('Acumulado: pon Se suman, Media o Dato de cierre (no se ha cambiado).');
    const mejor = opcion(r.c.mejor, OPC_MEJOR);
    if (mejor === MAL) avisos.push('Mejor si: pon Baja, Sube o Da igual (no se ha cambiado).');
    const unidad = opcion(r.c.unidad, OPC_UNIDAD);
    const unidadFinal = i?.unidad || (typeof unidad === 'string' ? unidad : null);
    let objetivo;
    if (esQuitar(r.c.objetivo)) objetivo = null;
    else {
      const o = numero(r.c.objetivo, { pct: unidadFinal === '%', miles: unidadFinal === '€' });
      if (o === MAL) avisos.push(`Objetivo: «${texto(r.c.objetivo)}» no es un número (no se ha cambiado).`);
      else if (o != null) objetivo = redondear6(o);
    }
    const defTxt = texto(r.c.definicion);
    const quitarDef = esQuitar(r.c.definicion);

    if (!i) {
      if (!nombre || typeof unidad !== 'string') {
        no(`«${texto(r.c.codigo)}» no es ningún indicador del catálogo. Para dar de alta uno nuevo, pon también su nombre (columna Indicador) y su unidad.`);
        continue;
      }
      ctx.poner('catalogo', `cat_${code}`, {
        indicador: code,
        nombre,
        corto: nombre,
        unidad,
        acumula: typeof acum === 'string' && acum !== 'ratio' ? acum : acumulaDefecto(unidad),
        mejor: typeof mejor === 'string' ? mejor : '',
        visible: typeof vis === 'boolean' ? vis : true,
        objetivo: typeof objetivo === 'number' ? objetivo : null,
        definicion: defTxt && !quitarDef ? defTxt : null,
        propio: true,
      });
      anotar(res, r.n, et, 'nuevo', '', avisos);
      continue;
    }
    const cambios = {};
    if (typeof unidad === 'string' && unidad !== i.unidad) avisos.push(`Unidad: la de un indicador que ya existe no se cambia (sigue en ${i.unidad}).`);
    if (i.propio && nombre && nombre !== i.nombre) Object.assign(cambios, { nombre, corto: nombre });
    if (typeof vis === 'boolean' && vis !== i.visible) cambios.visible = vis;
    if (typeof acum === 'string') {
      if (i.acumula === 'ratio') {
        if (acum !== 'ratio') avisos.push('Acumulado: la desviación siempre se recalcula con el coste y el presupuesto.');
      } else if (acum === 'ratio') avisos.push('Acumulado: «Se recalcula» solo vale para la desviación (no se ha cambiado).');
      else if (acum !== i.acumula) cambios.acumula = acum;
    }
    if (typeof mejor === 'string' && mejor !== i.mejor) cambios.mejor = mejor;
    if (objetivo === null && i.objetivo != null) cambios.objetivo = null;
    else if (typeof objetivo === 'number' && objetivo !== i.objetivo) cambios.objetivo = objetivo;
    const id = `cat_${code}`;
    const prev = ctx.ver(id) || { indicador: code };
    if (quitarDef) {
      if (prev.definicion != null) cambios.definicion = null;
    } else if (defTxt && defTxt !== i.def) cambios.definicion = defTxt;
    if (!Object.keys(cambios).length) anotar(res, r.n, et, 'igual', '', avisos);
    else {
      ctx.poner('catalogo', id, { ...prev, ...cambios, indicador: code });
      anotar(res, r.n, et, 'actualizado', '', avisos);
    }
  }
}

/** Hotel de una celda de código: { id } o { error }. Con bcn = true, acepta BCN (el total). */
function hotelDeCelda(ctx, c, { bcn = false } = {}) {
  const cod = codigo(c);
  if (!cod) return { error: bcn ? 'Falta el código del hotel (o BCN para el total de Barcelona).' : 'Falta el código del hotel.' };
  if (norm(cod) === 'bcn') return bcn ? { id: BCN, cod: 'BCN' } : { error: 'BCN es el total de Barcelona, no un hotel.' };
  const id = CODIGO_HOTEL.test(cod) ? idHotel(cod) : null;
  if (!id || ctx.tipoDe(id) !== 'hotel') return { error: `No hay ningún hotel con el código ${cod}.` };
  return { id, cod };
}

/** «A», «A y B», «A, B y C» */
const enLista = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0] || '');

/** Puestos abiertos de una persona (con los cambios de esta carga), uno por hotel. */
function hotelesAbiertos(ctx, pid) {
  return [...new Set(ctx.asignacionesDe(pid).filter((a) => !a.data.hasta).map((a) => a.data.hotelId))];
}

// Personas: una fila por persona y hotel. La misma persona en varias filas (mismo ID app o nombre) con hoteles
// distintos son varios puestos a la vez (un cluster, o un departamento en otro hotel).
//  · Una fila y como mucho un hotel: como siempre. Otro hotel u otro puesto cierra el anterior y abre el nuevo.
//  · Si no (varias filas, o ya está en varios hoteles): cada fila toca solo el puesto de su hotel; un hotel
//    nuevo se suma sin cerrar nada, y «Fecha de salida» cierra solo el de esa fila. Para sumarle un hotel
//    tienen que estar también las filas de todos los hoteles en los que está; si no, no se sabe si es un
//    cambio o uno más, y se rechaza. Así nunca se cierra un puesto que no tocaba.
function cargarPersonas(h, cab, ctx, res) {
  const filas = filasDatos(h, cab, HOJAS.personas.columnas).map((r) => {
    const idApp = texto(r.c.id);
    const nombre = texto(r.c.nombre);
    let x;
    if (idApp) {
      const ok = ctx.tipoDe(idApp) === 'persona';
      x = { r, idApp, nombre, pid: ok ? idApp : null, error: ok ? '' : `No hay nadie con el ID app «${idApp}». Si es una persona nueva, deja esa columna vacía.` };
    } else if (!nombre) x = { r, nombre, error: 'Falta el nombre.' };
    else {
      const ids = ctx.personasLlamadas(nombre);
      x = ids.length > 1 ? { r, nombre, error: `Hay ${ids.length} personas que se llaman «${nombre}»: pon su ID app (sale en la plantilla con tus datos).` } : { r, nombre, pid: ids[0] || null, error: '' };
    }
    x.hid = null;
    if (!x.error && codigo(r.c.hotel)) {
      const hh = hotelDeCelda(ctx, r.c.hotel);
      if (hh.error) x.error = hh.error;
      else x.hid = hh.id;
    }
    x.clave = x.pid || `nueva:${norm(x.nombre)}`;
    return x;
  });
  const rep = repetidas(filas, (x) => (x.error ? null : `${x.clave}|${x.hid || ''}`));

  // Por persona: sus filas con hotel, los hoteles en los que está antes de cargar y si va «por hoteles».
  const grupos = new Map();
  filas.forEach((x) => !x.error && !rep.has(x) && x.hid && grupos.set(x.clave, [...(grupos.get(x.clave) || []), x]));
  const porHoteles = new Set();
  const bloqueo = new Map();
  const nombreHotel = (id) => ctx.ver(id)?.nombre || 'un hotel borrado';
  const nombresHoteles = (ids) => enLista(ids.map(nombreHotel).sort((a, b) => a.localeCompare(b, 'es')));
  grupos.forEach((xs, k) => {
    const pid = xs[0].pid;
    const cur = pid ? hotelesAbiertos(ctx, pid) : [];
    if (xs.length < 2 && cur.length < 2) return;
    porHoteles.add(k);
    const enFilas = new Set(xs.map((x) => x.hid));
    const faltan = cur.filter((hid) => !enFilas.has(hid));
    if (faltan.length && xs.some((x) => !cur.includes(x.hid))) {
      bloqueo.set(k, `Está en ${nombresHoteles(cur)}: para sumarle otro hotel, pon también una fila por cada hotel en el que está (con «Fecha de salida» en el que deje).`);
    }
  });
  const nuevas = new Map(); // persona nueva con varias filas: la crea la primera

  for (const x of filas) {
    const { r } = x;
    const et = x.nombre || (x.pid && ctx.ver(x.pid)?.nombre) || 'Persona';
    const no = (m) => anotar(res, r.n, et, 'rechazada', m);
    if (x.error) {
      no(x.error);
      continue;
    }
    if (rep.has(x)) {
      no(rep.get(x).replace('Repetida en el archivo', 'Misma persona y mismo hotel repetidos en el archivo'));
      continue;
    }
    if (bloqueo.has(x.clave)) {
      no(bloqueo.get(x.clave));
      continue;
    }
    const hid = x.hid;
    const puesto = texto(r.c.puesto);
    const dep = texto(r.c.departamento);
    const quitaContacto = esQuitar(r.c.contacto);
    const contacto = quitaContacto ? '' : texto(r.c.contacto);
    const esClave = siNo(r.c.clave);
    const quitaGenero = esQuitar(r.c.genero);
    const genero = quitaGenero ? null : opcion(r.c.genero, OPC_GENERO);
    const avisoClave = [
      ...(esClave === MAL ? ['Clave: pon Sí o No (no se ha cambiado).'] : []),
      ...(genero === MAL ? [`Género: «${texto(r.c.genero)}» no vale; pon Mujer, Hombre u Otro (no se ha cambiado).`] : []),
    ];
    const conGenero = genero && genero !== MAL;
    // Fecha de nacimiento: solo día y mes, para el cumpleaños (15/06). De una fecha completa, el año no se guarda.
    // Si no vale, se avisa y no se cambia (como el género).
    const quitaNac = esQuitar(r.c.nacimiento);
    let nac = quitaNac ? null : diaMes(r.c.nacimiento) || fecha(r.c.nacimiento);
    if (nac === MAL) {
      avisoClave.push(`Fecha de nacimiento: «${texto(r.c.nacimiento)}» no es una fecha (usa dd/mm); no se ha cambiado.`);
      nac = null;
    } else if (nac) nac = `--${nac.slice(-5)}`;
    // Antigüedad en la compañía: igual, pero con año (de ella salen los años en la compañía).
    const quitaAnt = esQuitar(r.c.antiguedad);
    let ant = quitaAnt ? null : fecha(r.c.antiguedad);
    if (ant === MAL) {
      avisoClave.push(`Antigüedad: «${texto(r.c.antiguedad)}» no es una fecha (usa dd/mm/aaaa); no se ha cambiado.`);
      ant = null;
    } else if (ant && (ant > ctx.hoy || ant < '1900-01-01')) {
      avisoClave.push(`Antigüedad: ${fmtFecha(ant)} no puede ser; no se ha cambiado.`);
      ant = null;
    }
    const quitaRecordar = esQuitar(r.c.contexto);
    const recordar = quitaRecordar ? '' : texto(r.c.contexto);
    const desde = fecha(r.c.desde);
    const salida = fecha(r.c.salida);
    if (desde === MAL) {
      no(`Desde: «${texto(r.c.desde)}» no es una fecha (usa dd/mm/aaaa).`);
      continue;
    }
    if (salida === MAL) {
      no(`Fecha de salida: «${texto(r.c.salida)}» no es una fecha (usa dd/mm/aaaa).`);
      continue;
    }
    if (desde && salida && salida < desde) {
      no('La fecha de salida es anterior a «Desde».');
      continue;
    }

    if (!x.pid) {
      if (!hid) {
        no('Falta el código del hotel para darla de alta.');
        continue;
      }
      if (!puesto) {
        no('Falta el puesto para darla de alta.');
        continue;
      }
      let pid = nuevas.get(x.clave);
      if (!pid) {
        pid = ctx.poner('persona', newId('per'), { nombre: x.nombre, contacto, contexto: recordar, clave: esClave === true, genero: conGenero ? genero : '', nacimiento: nac || '', antiguedad: ant || '' });
        nuevas.set(x.clave, pid);
      } else {
        const dN = { ...ctx.ver(pid) };
        if (contacto) dN.contacto = contacto;
        if (typeof esClave === 'boolean') dN.clave = esClave;
        if (conGenero) dN.genero = genero;
        if (nac) dN.nacimiento = nac;
        if (ant) dN.antiguedad = ant;
        if (recordar) dN.contexto = recordar;
        if (!igual(dN, ctx.ver(pid))) ctx.poner('persona', pid, dN);
      }
      ctx.poner('asignacion', newId('asg'), { personaId: pid, hotelId: hid, puesto, departamento: dep, desde: desde || (salida ? '' : ctx.hoy), hasta: salida || '' });
      anotar(res, r.n, et, 'nuevo', '', avisoClave);
      continue;
    }

    const pid = x.pid;
    const prevP = ctx.ver(pid);
    const dP = { ...prevP };
    if (x.idApp && x.nombre && x.nombre !== prevP.nombre) dP.nombre = x.nombre;
    if ((contacto || quitaContacto) && contacto !== (prevP.contacto || '')) dP.contacto = contacto;
    if (typeof esClave === 'boolean' && esClave !== !!prevP.clave) dP.clave = esClave;
    if (conGenero && genero !== (prevP.genero || '')) dP.genero = genero;
    if (quitaGenero && prevP.genero) dP.genero = '';
    if (nac && nac !== (prevP.nacimiento || '')) dP.nacimiento = nac;
    if (quitaNac && prevP.nacimiento) dP.nacimiento = '';
    if (ant && ant !== (prevP.antiguedad || '')) dP.antiguedad = ant;
    if (quitaAnt && prevP.antiguedad) dP.antiguedad = '';
    if ((recordar || quitaRecordar) && recordar !== (prevP.contexto || '')) dP.contexto = recordar;
    const asgs = ctx.asignacionesDe(pid);
    const etapas = []; // [{ id | null, data }]
    let problema = '';
    let avisos = [...avisoClave];

    if (porHoteles.has(x.clave) || (!hid && hotelesAbiertos(ctx, pid).length > 1)) {
      // Varios hoteles: la fila toca solo el puesto de su hotel.
      const abiertas = asgs.filter((a) => !a.data.hasta && a.data.hotelId === hid);
      const cur = abiertas[0] || null;
      if (!hid) {
        if (puesto || dep || desde || salida) problema = `Está en ${nombresHoteles(hotelesAbiertos(ctx, pid))}: pon el código del hotel para saber qué puesto cambia.`;
      } else if (!cur) {
        const ref = asgs.find((a) => !a.data.hasta) || asgs[0] || null;
        etapas.push({ id: null, data: { personaId: pid, hotelId: hid, puesto: puesto || ref?.data.puesto || '', departamento: dep, desde: desde || (salida ? '' : ctx.hoy), hasta: salida || '' } });
      } else if (puesto && norm(puesto) !== norm(cur.data.puesto)) {
        const d = desde || ctx.hoy;
        if (cur.data.desde && d < cur.data.desde) problema = `«Desde» (${fmtFecha(d)}) es anterior al inicio de su puesto en ${nombreHotel(hid)} (${fmtFecha(cur.data.desde)}).`;
        else if (salida && salida < d) problema = 'La fecha de salida es anterior al inicio del puesto nuevo.';
        else {
          abiertas.forEach((a) => etapas.push({ id: a.id, data: { ...a.data, hasta: d } }));
          etapas.push({ id: null, data: { personaId: pid, hotelId: hid, puesto, departamento: dep || cur.data.departamento || '', desde: d, hasta: salida || '' } });
        }
      } else {
        const d = { ...cur.data };
        if (dep && dep !== (d.departamento || '')) d.departamento = dep;
        if (desde && desde !== d.desde) d.desde = desde;
        if (salida && salida !== d.hasta) d.hasta = salida;
        if (d.hasta && d.desde && d.hasta < d.desde) problema = 'La fecha de salida es anterior a «Desde».';
        else {
          if (!igual(d, cur.data)) etapas.push({ id: cur.id, data: d });
          if (salida) abiertas.slice(1).forEach((a) => etapas.push({ id: a.id, data: { ...a.data, hasta: salida } }));
        }
      }
    } else {
      // Un solo hotel: como siempre.
      const cur = asgs.find((a) => !a.data.hasta) || null;
      const ref = cur || asgs[0] || null;
      const cambia = !!(hid || puesto) && (!ref || (hid && hid !== ref.data.hotelId) || (puesto && norm(puesto) !== norm(ref.data.puesto)));
      if (cambia && cur) {
        const d = desde || ctx.hoy;
        if (cur.data.desde && d < cur.data.desde) problema = `«Desde» (${fmtFecha(d)}) es anterior al inicio de su puesto actual (${fmtFecha(cur.data.desde)}).`;
        else if (salida && salida < d) problema = 'La fecha de salida es anterior al inicio del puesto nuevo.';
        else {
          const mismoHotel = !hid || hid === cur.data.hotelId;
          etapas.push({ id: cur.id, data: { ...cur.data, hasta: d } });
          etapas.push({ id: null, data: { personaId: pid, hotelId: hid || cur.data.hotelId, puesto: puesto || cur.data.puesto, departamento: dep || (mismoHotel ? cur.data.departamento || '' : ''), desde: d, hasta: salida || '' } });
        }
      } else if (cambia) {
        const hotel = hid || ref?.data.hotelId;
        const d = desde || (salida ? '' : ctx.hoy);
        if (!hotel) problema = 'Falta el código del hotel.';
        else if (ref?.data.hasta && d && d < ref.data.hasta) problema = `«Desde» (${fmtFecha(d)}) es anterior a su última salida (${fmtFecha(ref.data.hasta)}).`;
        else etapas.push({ id: null, data: { personaId: pid, hotelId: hotel, puesto: puesto || ref?.data.puesto || '', departamento: dep, desde: d, hasta: salida || '' } });
      } else if (ref) {
        const d = { ...ref.data };
        if (dep && dep !== (d.departamento || '')) d.departamento = dep;
        if (desde && desde !== d.desde) d.desde = desde;
        if (salida && salida !== d.hasta) d.hasta = salida;
        if (d.hasta && d.desde && d.hasta < d.desde) problema = 'La fecha de salida es anterior a «Desde».';
        else if (!igual(d, ref.data)) etapas.push({ id: ref.id, data: d });
      }
      if (!ref && !cambia && (desde || salida || dep)) avisos = [...avisos, 'Sin hotel ni puesto no se pueden apuntar «Desde», el departamento ni la salida.'];
    }
    if (problema) {
      no(problema);
      continue;
    }
    const cambioPersona = !igual(dP, prevP);
    if (cambioPersona) ctx.poner('persona', pid, dP);
    etapas.forEach((e) => ctx.poner('asignacion', e.id || newId('asg'), e.data));
    anotar(res, r.n, et, cambioPersona || etapas.length ? 'actualizado' : 'igual', '', avisos);
  }
}

/** Persona por su nombre exacto (sin tildes ni mayúsculas): { id } o { error }. */
function personaLlamada(ctx, nombre) {
  const ids = ctx.personasLlamadas(nombre);
  if (!ids.length) return { error: `«${nombre}» no está en Personas.` };
  if (ids.length > 1) return { error: `Hay ${ids.length} personas que se llaman «${nombre}».` };
  return { id: ids[0] };
}

const claveInteraccion = (d) => [d.fecha, d.hora || '', d.hotelId || '', norm(tipoInteraccion(d.tipo)), norm(d.titulo)].join('|');
const OPC_TIPO = Object.fromEntries(
  [...TIPOS_INTERACCION.map((t) => [t, t]), ...Object.entries(TIPOS_ANTIGUOS)].flatMap(([t, nuevo]) => [[clave(t), nuevo], [clave(t).replace(/ /g, ''), nuevo]]),
);

/** Una celda de texto: null si está vacía (no se cambia), '' con un guion (se vacía) y si no, el texto. */
const celdaTexto = (c) => (esQuitar(c) ? '' : texto(c) || null);
const unirNotas = (intId) => notasDe(intId).map((n) => n.data.texto).join('\n\n');

function cargarInteracciones(h, cab, ctx, res) {
  const existentes = new Map([...ctx.tabla('interaccion')].map(([id, d]) => [claveInteraccion(d), id]));
  ctx.refs = new Map();
  const filas = filasDatos(h, cab, HOJAS.interacciones.columnas).map((r) => {
    const x = { r, ref: norm(texto(r.c.ref)), refTxt: texto(r.c.ref), avisos: [] };
    const idApp = texto(r.c.id);
    const prev = idApp && ctx.tipoDe(idApp) === 'interaccion' ? ctx.ver(idApp) : null;
    if (idApp && !prev) {
      x.error = `No hay ninguna interacción con el ID app «${idApp}». Si es una nueva, deja esa columna vacía.`;
      return x;
    }
    x.idApp = prev ? idApp : '';
    const f = fecha(r.c.fecha);
    const hr = hora(r.c.hora);
    const tipo = opcion(r.c.tipo, OPC_TIPO);
    const hh = hotelDeCelda(ctx, r.c.hotel);
    const asunto = celdaTexto(r.c.titulo);
    x.titulo = asunto ?? prev?.titulo ?? '';
    x.error =
      !f ? 'Falta la fecha.'
      : f === MAL ? `Fecha: «${texto(r.c.fecha)}» no es una fecha (usa dd/mm/aaaa).`
      : hr === MAL ? `Hora: «${texto(r.c.hora)}» no se entiende (usa 10:30).`
      : hh.error ? hh.error
      : !tipo ? 'Falta el tipo.'
      : tipo === MAL ? `Tipo: «${texto(r.c.tipo)}» no es ninguno de la lista (${TIPOS_INTERACCION.join(', ')}).`
      : '';
    if (x.error) return x;
    // Personas: vacía, las que ya tenía (en una nueva, ninguna); un guion, ninguna.
    let personaIds = prev ? [...(prev.personaIds || [])] : [];
    const quitarPersonas = esQuitar(r.c.personas);
    const nombres = quitarPersonas ? [] : texto(r.c.personas).split(/[;\n]+/).map((s) => s.trim()).filter(Boolean);
    if (quitarPersonas) personaIds = [];
    else if (nombres.length) {
      personaIds = [];
      for (const nombre of nombres) {
        const p = personaLlamada(ctx, nombre);
        if (p.error) {
          x.error = `${p.error} Corrige el nombre o dala de alta antes en Personas.`;
          return x;
        }
        if (!personaIds.includes(p.id)) personaIds.push(p.id);
      }
    }
    // ¿Qué necesita?: vacía, lo que tenía; un guion, nada.
    const termo = esQuitar(r.c.termometro) ? '' : opcion(r.c.termometro, OPC_TERMO);
    if (termo === MAL) x.avisos.push(`¿Qué necesita?: «${texto(r.c.termometro)}» no vale; pon Todo en orden, Seguir de cerca o Necesita apoyo (${prev ? 'no se ha cambiado' : 'se ha cargado sin él'}).`);
    let termometro = termo === '' ? '' : termo && termo !== MAL ? termo : prev?.termometro || '';
    const visita = tipo === TIPO_VISITA;
    if (visita) {
      // Una visita no lleva personas ni semáforo (una antigua que ya las tenía, si no se tocan, las conserva).
      if (nombres.length) x.avisos.push('Una visita no lleva personas: se ha cargado sin ellas (van en las interacciones de ese día).');
      if (termo && termo !== MAL) x.avisos.push('Una visita no lleva «¿Qué necesita?»: se ha cargado sin él.');
      if (!prev || nombres.length || tipoInteraccion(prev.tipo) !== TIPO_VISITA) personaIds = [];
      if (!prev || (termo && termo !== MAL) || tipoInteraccion(prev.tipo) !== TIPO_VISITA) termometro = '';
    } else if (!personaIds.length) termometro = '';
    const base = prev ? { ...prev } : {};
    x.data = {
      ...base, fecha: f, hora: hr || (prev && !texto(r.c.hora) ? prev.hora || '' : ''), hotelId: hh.id, personaIds, tipo, titulo: x.titulo,
      registradoPor: texto(r.c.por) || prev?.registradoPor || ctx.autor, termometro,
    };
    // Un tipo antiguo que ya tenía y que es el mismo de ahora no se cambia.
    if (prev && tipoInteraccion(prev.tipo) === tipo) x.data.tipo = prev.tipo;
    x.prev = prev;
    const nota = esQuitar(r.c.nota) ? null : texto(r.c.nota);
    x.nota = nota;
    x.clave = x.idApp || claveInteraccion(x.data);
    return x;
  });
  const rep = repetidas(filas, (x) => (x.error ? null : x.clave));
  const repRef = repetidas(filas, (x) => x.ref || null);
  // Una visita por hotel y día (las que ya tienes y las del archivo)
  const visitaDia = (d) => `${d.hotelId}|${d.fecha}`;
  const conVisita = new Map([...ctx.tabla('interaccion')].filter(([, d]) => tipoInteraccion(d.tipo) === TIPO_VISITA).map(([id, d]) => [visitaDia(d), id]));
  for (const x of filas) {
    const { r } = x;
    const hotel = x.data ? ctx.ver(x.data.hotelId)?.nombre : '';
    const et = [x.titulo || x.data?.tipo || 'Interacción', x.data ? fmtFecha(x.data.fecha) : '', hotel].filter(Boolean).join(' · ');
    const motivo = x.error || (repRef.has(x) ? `La Ref «${x.refTxt}» está repetida: cada interacción necesita la suya.` : '') || (rep.get(x) || '').replace(/^Repetida/, x.idApp ? 'ID app repetido' : 'Repetida');
    if (motivo) {
      if (x.ref) ctx.refs.set(x.ref, { estado: 'rechazada', fila: r.n });
      anotar(res, r.n, et, 'rechazada', motivo);
      continue;
    }
    const ya = x.idApp ? null : existentes.get(x.clave);
    if (ya) {
      if (x.ref) ctx.refs.set(x.ref, { estado: 'existe', id: ya, fila: r.n, por: ctx.ver(ya)?.registradoPor || ctx.autor });
      anotar(res, r.n, et, 'igual', '', ['Ya la tenías: no se toca.']);
      continue;
    }
    const otraVisita = x.data.tipo === TIPO_VISITA ? conVisita.get(visitaDia(x.data)) : null;
    if (otraVisita && otraVisita !== x.idApp) {
      if (x.ref) ctx.refs.set(x.ref, { estado: 'rechazada', fila: r.n });
      anotar(res, r.n, et, 'rechazada', 'Ese hotel ya tiene visita ese día: solo hay una por hotel y día.');
      continue;
    }
    if (x.idApp) {
      // Ya la tienes: se sobrescribe lo que cambie.
      const id = x.idApp;
      if (x.ref) ctx.refs.set(x.ref, { estado: 'existe', id, fila: r.n, por: x.data.registradoPor });
      const notas = notasDe(id);
      let cambiaNota = x.nota != null && x.nota !== '' && x.nota !== unirNotas(id);
      if (cambiaNota && notas.length > 1) {
        x.avisos.push('Tiene varias notas: cámbialas en la app (la nota no se ha cambiado).');
        cambiaNota = false;
      }
      const cambia = !igual(x.data, x.prev);
      if (!cambia && !cambiaNota) {
        anotar(res, r.n, et, 'igual', '', x.avisos);
        continue;
      }
      if (cambia) {
        ctx.poner('interaccion', id, x.data);
        if (x.prev.tipo === TIPO_VISITA || tipoInteraccion(x.prev.tipo) === TIPO_VISITA) conVisita.delete(visitaDia(x.prev));
        if (x.data.tipo === TIPO_VISITA) conVisita.set(visitaDia(x.data), id);
      }
      if (cambiaNota) {
        if (notas.length) ctx.poner('nota', notas[0].id, { ...notas[0].data, texto: x.nota });
        else ctx.poner('nota', newId('not'), { interaccionId: id, texto: x.nota, registradoPor: x.data.registradoPor });
      }
      anotar(res, r.n, et, 'actualizado', '', x.avisos);
      continue;
    }
    if (x.data.tipo === TIPO_VISITA) conVisita.set(visitaDia(x.data), 'nueva');
    const id = ctx.poner('interaccion', newId('int'), x.data);
    existentes.set(x.clave, id);
    if (x.nota) ctx.poner('nota', newId('not'), { interaccionId: id, texto: x.nota, registradoPor: x.data.registradoPor });
    if (x.ref) ctx.refs.set(x.ref, { estado: 'nueva', id, fila: r.n, por: x.data.registradoPor });
    anotar(res, r.n, et, 'nuevo', '', x.avisos);
  }
}

const OPC_ESTADO_TAREA = { pendiente: 'pendiente', abierta: 'pendiente', 'en curso': 'pendiente', completada: 'completada', completado: 'completada', hecha: 'completada', hecho: 'completada', cerrada: 'completada', finalizada: 'completada' };

function cargarTareas(h, cab, ctx, res) {
  const filas = filasDatos(h, cab, HOJAS.tareas.columnas).map((r) => {
    const x = { r, ref: norm(texto(r.c.ref)), refTxt: texto(r.c.ref), descripcion: texto(r.c.descripcion) };
    const idApp = texto(r.c.id);
    const prev = idApp && ctx.tipoDe(idApp) === 'tarea' ? ctx.ver(idApp) : null;
    const link = !prev && ctx.refs && x.ref ? ctx.refs.get(x.ref) : null;
    const prevista = esQuitar(r.c.prevista) ? '' : fecha(r.c.prevista);
    const fin = fecha(r.c.fin);
    const est = opcion(r.c.estado, OPC_ESTADO_TAREA);
    x.error =
      idApp && !prev ? `No hay ninguna tarea con el ID app «${idApp}». Si es una nueva, deja esa columna vacía.`
      : prev ? ''
      : !ctx.refs ? 'Las tareas van con su interacción: falta la hoja Interacciones en el archivo.'
      : !x.ref ? 'Falta la Ref de su interacción.'
      : !link ? `No hay ninguna interacción con Ref «${x.refTxt}» en la hoja Interacciones.`
      : link.estado === 'rechazada' ? `Su interacción (fila ${link.fila} de Interacciones) se ha rechazado.`
      : '';
    x.error =
      x.error ||
      (!x.descripcion && !prev ? 'Falta la descripción.'
      : prevista === MAL ? `Fecha prevista: «${texto(r.c.prevista)}» no es una fecha (usa dd/mm/aaaa).`
      : fin === MAL ? `Fecha fin: «${texto(r.c.fin)}» no es una fecha (usa dd/mm/aaaa).`
      : est === MAL ? 'Estado: pon Pendiente o Completada.'
      : '');
    if (x.error) return x;
    if (prev) {
      // Ya la tienes: se sobrescribe lo que cambie (lo vacío se queda como estaba).
      const estado = est || (fin ? 'completada' : prev.estado);
      x.idApp = idApp;
      x.prev = prev;
      x.descripcion = x.descripcion || prev.descripcion;
      x.data = {
        ...prev,
        descripcion: x.descripcion,
        fechaPrevista: prevista === '' ? '' : prevista || prev.fechaPrevista || '',
        estado,
        fechaFin: estado === 'completada' ? fin || prev.fechaFin || ctx.hoy : '',
      };
      return x;
    }
    const estado = est || (fin ? 'completada' : 'pendiente');
    x.link = link;
    x.data = {
      interaccionId: link.id,
      descripcion: x.descripcion,
      fechaPrevista: prevista || '',
      estado,
      fechaFin: estado === 'completada' ? fin || '' : '',
      registradoPor: link.por,
    };
    return x;
  });
  const rep = repetidas(filas, (x) => (x.error ? null : x.idApp || `${x.data.interaccionId}|${norm(x.descripcion)}`));
  for (const x of filas) {
    const et = x.descripcion || 'Tarea';
    const motivo = x.error || (rep.get(x) || '').replace(/^Repetida/, x.idApp ? 'ID app repetido' : 'Repetida');
    if (motivo) {
      anotar(res, x.r.n, et, 'rechazada', motivo);
      continue;
    }
    if (x.idApp) {
      if (igual(x.data, x.prev)) anotar(res, x.r.n, et, 'igual');
      else {
        ctx.poner('tarea', x.idApp, x.data);
        anotar(res, x.r.n, et, 'actualizado');
      }
      continue;
    }
    const ya = [...ctx.tabla('tarea').values()].some((d) => d.interaccionId === x.data.interaccionId && norm(d.descripcion) === norm(x.descripcion));
    if (ya) {
      anotar(res, x.r.n, et, 'igual', '', ['Su interacción ya tenía esta tarea: no se toca.']);
      continue;
    }
    ctx.poner('tarea', newId('tar'), x.data);
    anotar(res, x.r.n, et, 'nuevo');
  }
}

const OPC_ESTADO_IND = { provisional: false, avance: false, parcial: false, cierre: true, cerrado: true, 'cierre de mes': true, definitivo: true };
const DESVIACION = new Set(['desviacion', 'desviacion del coste social', 'desv coste social', 'desv'].map(clave));

/** ¿Es posible ese valor para ese indicador? Devuelve el motivo si no. */
function imposible(i, v) {
  if (i.unidad === '%' && (v < 0 || v > 100)) return 'un porcentaje va de 0 a 100';
  if (['n', 'días', '€'].includes(i.unidad) && v < 0) return 'no puede ser negativo';
  if (i.code === 'enps' && (v < -100 || v > 100)) return 'el eNPS va de −100 a +100';
  return '';
}

export const idIndicador = (hotelId, code, periodo) => codeId('ind', `${hotelId}-${code}-${periodo}`);

function cargarIndicadores(h, cab, ctx, res, columnas) {
  const cols = columnas.filter((c) => c.indicador && cab.pos.has(c.clave));
  if (!cols.length) res.avisos.push('No hay ninguna columna de indicador que se pueda cargar.');
  const existentes = new Map([...ctx.tabla('indicador')].map(([id, d]) => [`${d.hotelId}|${d.indicador}|${d.periodo}`, id]));
  const mesActual = ctx.hoy.slice(0, 7);
  const filas = filasDatos(h, cab, columnas)
    .filter((r) => cols.some((c) => texto(r.c[c.clave])) || texto(r.c.estado) || texto(r.c.corte))
    .map((r) => {
      const x = { r };
      const hh = hotelDeCelda(ctx, r.c.codigo, { bcn: true });
      const p = mes(r.c.mes);
      const est = opcion(r.c.estado, OPC_ESTADO_IND);
      const corte = fecha(r.c.corte);
      x.hotelId = hh.id;
      x.periodo = typeof p === 'string' ? p : null;
      x.error =
        hh.error ? hh.error
        : !p ? 'Falta el mes.'
        : p === MAL ? `Mes: «${texto(r.c.mes)}» no se entiende (escribe 2026-12 o una fecha de ese mes).`
        : p > mesActual ? `${nombrePeriodo(p)} es un mes futuro.`
        : est === MAL ? 'Estado: pon Provisional o Cierre.'
        : corte === MAL ? `Fecha de corte: «${texto(r.c.corte)}» no es una fecha (usa dd/mm/aaaa).`
        : corte && !corte.startsWith(p) ? `La fecha de corte (${fmtFecha(corte)}) no es de ${nombrePeriodo(p)}.`
        : corte && corte > ctx.hoy ? `La fecha de corte (${fmtFecha(corte)}) es futura.`
        : '';
      if (x.error) return x;
      x.cierre = est === true;
      const fin = ultimoDia(p);
      x.corte = corte || (x.cierre || fin < ctx.hoy ? fin : ctx.hoy);
      return x;
    });
  const rep = repetidas(filas, (x) => (x.error ? null : `${x.hotelId}|${x.periodo}`));
  for (const x of filas) {
    const { r } = x;
    const hotel = x.hotelId === BCN ? 'Total BCN' : x.hotelId ? ctx.ver(x.hotelId)?.nombre : codigo(r.c.codigo) || 'Hotel';
    const et = [hotel, x.periodo ? nombrePeriodo(x.periodo) : ''].filter(Boolean).join(' · ');
    const motivo = x.error || rep.get(x) || '';
    if (motivo) {
      anotar(res, r.n, et, 'rechazada', motivo);
      continue;
    }
    const avisos = [];
    const cuenta = { nuevo: 0, actualizado: 0, igual: 0 };
    const omitidos = [];
    for (const col of cols) {
      const i = col.indicador;
      const c = r.c[col.clave];
      if (!c) continue;
      let v = numero(c, { pct: i.unidad === '%', miles: ['€', 'n'].includes(i.unidad) });
      if (v == null) continue;
      if (v === MAL) {
        avisos.push(`${i.corto}: «${texto(c)}» no es un número (no se carga).`);
        continue;
      }
      v = redondear6(v);
      const no = imposible(i, v);
      if (no) {
        avisos.push(`${i.corto}: ${texto(c)} no puede ser (${no}); no se carga.`);
        continue;
      }
      const k = `${x.hotelId}|${i.code}|${x.periodo}`;
      const id = existentes.get(k) || idIndicador(x.hotelId, i.code, x.periodo);
      const prev = ctx.tipoDe(id) === 'indicador' ? ctx.ver(id) : null;
      const data = { hotelId: x.hotelId, indicador: i.code, periodo: x.periodo, valor: v, fechaCorte: x.corte, cierre: x.cierre, archivo: ctx.archivo, historial: [] };
      if (!prev) {
        ctx.poner('indicador', id, data);
        existentes.set(k, id);
        cuenta.nuevo++;
        continue;
      }
      // El mismo valor no cambia nada (salvo cerrar un provisional): así, subir la plantilla con tus datos sin
      // tocarla no mueve las fechas de corte de los indicadores que se cargaron otro día.
      if (prev.valor === v && (prev.cierre || !x.cierre)) {
        cuenta.igual++;
        continue;
      }
      if (prev.cierre && !x.cierre) {
        omitidos.push(`${i.corto}: el mes ya está cerrado; un provisional no lo cambia.`);
        continue;
      }
      if (!prev.cierre && !x.cierre && x.corte < (prev.fechaCorte || '')) {
        omitidos.push(`${i.corto}: ya hay un dato a ${fmtFecha(prev.fechaCorte)}, más reciente que este.`);
        continue;
      }
      const antes = { valor: prev.valor, fechaCorte: prev.fechaCorte || '', cierre: !!prev.cierre, archivo: prev.archivo || '' };
      ctx.poner('indicador', id, { ...data, historial: [antes, ...(prev.historial || [])].slice(0, 24) });
      cuenta.actualizado++;
    }
    const aplicados = cuenta.nuevo + cuenta.actualizado + cuenta.igual;
    if (!aplicados) {
      anotar(res, r.n, et, 'rechazada', omitidos[0] || avisos[0] || 'Ningún valor se puede cargar.', [...omitidos.slice(1), ...avisos.slice(omitidos.length ? 0 : 1)]);
      continue;
    }
    const estado = cuenta.actualizado ? 'actualizado' : cuenta.nuevo ? 'nuevo' : 'igual';
    anotar(res, r.n, et, estado, '', [...omitidos, ...avisos]);
  }
}

const CARGAR = { marcas: cargarMarcas, hoteles: cargarHoteles, catalogo: cargarCatalogo, personas: cargarPersonas, interacciones: cargarInteracciones, tareas: cargarTareas, indicadores: cargarIndicadores };

function procesar(k, h, ctx) {
  const res = nuevaHoja(k, h);
  const columnas = columnasDe(k, ctx);
  const cab = cabecera(h.filas, columnas);
  if (!cab) {
    res.error = 'No encuentro los títulos de las columnas. Usa los de la plantilla.';
    return res;
  }
  const faltan = columnas.filter((c) => c.oblig === 'Sí' && !cab.pos.has(c.clave)).map((c) => `«${c.titulo}»`);
  if (faltan.length) {
    res.error = `Falta la columna ${faltan.join(' y ')}. Usa los títulos de la plantilla.`;
    return res;
  }
  for (const t of cab.extra) {
    if (k === 'indicadores' && DESVIACION.has(clave(t))) res.avisos.push(`La columna «${t}» no se carga: la desviación la calcula la app con el coste social y el presupuesto.`);
    else res.avisos.push(`La columna «${t}» no es de la plantilla: no se carga.`);
  }
  CARGAR[k](h, cab, ctx, res, columnas);
  return res;
}

// ── Leer, simular y aplicar ─────────────────────────────────────────────────

/** Recorre el libro sobre un contexto: cada hoja ve lo que crearon las anteriores. */
function recorrer(libro, archivo, ctx) {
  const porTipo = new Map();
  const ignoradas = [];
  for (const h of libro.hojas) {
    if (!h.filas.some((f) => f.some(Boolean))) continue;
    const k = tipoDeHoja(h);
    if (!k) {
      if (!/^(instrucciones|listas|ejemplo)/.test(clave(h.nombre)) && !h.oculta) ignoradas.push(`«${h.nombre}»: no sé de qué es.`);
      continue;
    }
    if (porTipo.has(k)) {
      ignoradas.push(`«${h.nombre}»: ya hay otra hoja de ${HOJAS[k].titulo.toLowerCase()} («${porTipo.get(k).nombre}»).`);
      continue;
    }
    porTipo.set(k, h);
  }
  const hojas = ORDEN.filter((k) => porTipo.has(k))
    .map((k) => procesar(k, porTipo.get(k), ctx))
    .filter((h) => h.filas.length || h.error || h.avisos.length); // una hoja con solo los títulos no cuenta
  const total = { nuevos: 0, actualizados: 0, iguales: 0, rechazadas: 0 };
  hojas.forEach((h) => Object.keys(total).forEach((k) => (total[k] += h.n[k])));
  return { archivo, hojas, ignoradas, total, cambios: ctx.cambios.size };
}

/** Qué pasaría al cargar este libro (sin escribir nada). */
export const analizar = (libro, archivo = '') => recorrer(libro, archivo, contexto(archivo));

/** Aplica la carga de una vez: copia de seguridad, todos los registros y la anotación en Importaciones. */
export async function aplicar(libro, archivo = '') {
  await flushAll();
  // Se vuelve a calcular con los datos de este momento (por si algo cambió desde la vista previa).
  const ctx = contexto(archivo);
  const plan = recorrer(libro, archivo, ctx);
  const put = [];
  for (const [id, c] of ctx.cambios) {
    const rec = preparar(c.type, id, c.data, { origin: 'excel' });
    if (rec) put.push(rec);
  }
  if (!put.length) return { ...plan, escritos: 0 };
  const ahora = nowISO();
  const resultado = Object.fromEntries(plan.hojas.map((h) => [h.clave, h.n]));
  put.push(preparar('importacion', null, { archivo, fecha: ahora, tipo: 'excel', resultado, dispositivo: getMeta('device')?.name || '', autor: getMeta('author') || '' }, { origin: 'excel' }));
  await commit({ put, meta: { lastExcelAt: ahora }, backup: copia(`Antes de cargar ${archivo || 'un Excel'}`) });
  await podarCopias();
  return { ...plan, escritos: put.length - 1 };
}

/** Cargas de Excel hechas (en cualquier dispositivo), de la más reciente a la más antigua. */
export const cargasHechas = () =>
  list('importacion')
    .filter((r) => r.data.tipo === 'excel')
    .sort((a, b) => (b.data.fecha || '').localeCompare(a.data.fecha || ''));

// ── Plantillas ──────────────────────────────────────────────────────────────

const numCodigo = (cod) => (/^[1-9]\d{0,14}$/.test(String(cod)) ? Number(cod) : String(cod || ''));
/** Una fecha para el Excel; solo día y mes ('--MM-DD'), como texto «15/06». */
const fechaCelda = (iso) => (!iso ? null : iso.startsWith('--') ? `${iso.slice(5)}/${iso.slice(2, 4)}` : { v: iso, e: 'fecha' });
const siNoTxt = (b) => (b ? 'Sí' : 'No');

function filasDe(k) {
  const hoy = hoyISO();
  switch (k) {
    case 'hoteles':
      return listaHoteles().map((h) => [numCodigo(h.data.codigo), h.data.nombre, h.data.marca || '', esCentro(h) ? NOMBRE_CENTRO : 'Hotel', siNoTxt(h.data.foco), h.data.ubicacion?.lat ?? null, h.data.ubicacion?.lon ?? null]);
    case 'marcas':
      return marcasConHoteles().map((m) => [m.nombre]);
    case 'personas':
      return list('persona')
        .sort((a, b) => a.data.nombre.localeCompare(b.data.nombre, 'es', { sensitivity: 'base' }))
        .map((p) => {
          // Una fila por cada hotel en el que está; si no está en ninguno, la de su último puesto.
          const curs = asignacionesActuales(p.id);
          const refs = curs.length ? curs : [asignacionesDe(p.id)[0] || null];
          return refs.map((ref) => {
            const h = ref ? get(ref.data.hotelId) : null;
            return [p.id, p.data.nombre, h ? numCodigo(h.data.codigo) : '', h?.data.nombre || '', ref?.data.puesto || '', ref?.data.departamento || '', fechaCelda(ref?.data.desde), p.data.contacto || '', siNoTxt(p.data.clave), p.data.genero ? nombreGenero(p.data.genero) : '', fechaCelda(p.data.nacimiento), fechaCelda(p.data.antiguedad), p.data.contexto || '', fechaCelda(ref && !curs.length ? ref.data.hasta : '')];
          });
        })
        .flat();
    case 'catalogo':
      return catalogo().map((i) => [i.code, i.nombre, i.unidad, siNoTxt(i.visible), i.acumula === 'ratio' ? 'Se recalcula' : ACUMULA[i.acumula], MEJOR[i.mejor] ?? 'Da igual', i.objetivo ?? null, i.def || '']);
    case 'indicadores': {
      // Lo cargado: una fila por hotel (o BCN) y mes, con su estado y su corte; y el mes de ahora, para rellenar.
      const mesActual = hoy.slice(0, 7);
      const cols = columnasDe('indicadores').filter((c) => c.indicador);
      const hs = [...listaHoteles().map((h) => ({ id: h.id, cod: numCodigo(h.data.codigo), nombre: h.data.nombre })), { id: 'bcn', cod: 'BCN', nombre: 'Total Barcelona' }];
      const grupos = new Map(); // «hotel|mes» → { valores, cierre, corte }
      list('indicador').forEach((r) => {
        const d = r.data;
        if (!hs.some((h) => h.id === d.hotelId) || d.valor == null) return;
        const k = `${d.hotelId}|${d.periodo}`;
        if (!grupos.has(k)) grupos.set(k, { valores: new Map(), cierre: true, corte: '' });
        const g = grupos.get(k);
        g.valores.set(d.indicador, d.valor);
        // Si en un mes hay datos cerrados y provisionales, la fila va como provisional (lo cerrado no se toca).
        g.cierre = g.cierre && !!d.cierre;
        if ((d.fechaCorte || '') > g.corte) g.corte = d.fechaCorte || '';
      });
      const filas = [];
      const meses = [...new Set([...grupos.keys()].map((k) => k.split('|')[1]))].sort().reverse();
      if (!meses.includes(mesActual)) meses.unshift(mesActual);
      meses.forEach((m) =>
        hs.forEach((h) => {
          const g = grupos.get(`${h.id}|${m}`);
          if (!g && m !== mesActual) return;
          filas.push([h.cod, h.nombre, m, g ? (g.cierre ? 'Cierre' : 'Provisional') : '', g?.corte ? fechaCelda(g.corte) : null, ...cols.map((c) => g?.valores.get(c.indicador.code) ?? null)]);
        }),
      );
      return filas;
    }
    case 'interacciones':
      return interaccionesExportadas().map(({ i, ref }) => {
        const d = i.data;
        const h = get(d.hotelId);
        const visita = tipoInteraccion(d.tipo) === TIPO_VISITA;
        return [
          i.id, ref, fechaCelda(d.fecha), d.hora || null, numCodigo(h.data.codigo), tipoInteraccion(d.tipo), d.titulo || '',
          visita ? '' : (d.personaIds || []).map((id) => get(id)?.data.nombre).filter(Boolean).join('; '),
          !visita && d.termometro ? TERMOMETRO.find(([k]) => k === d.termometro)?.[1] || '' : '',
          unirNotas(i.id), d.registradoPor || '',
        ];
      });
    case 'tareas':
      return interaccionesExportadas().flatMap(({ i, ref }) =>
        tareasDe(i.id).map((t) => [t.id, ref, t.data.descripcion, fechaCelda(t.data.fechaPrevista), t.data.estado === 'completada' ? 'Completada' : 'Pendiente', fechaCelda(t.data.fechaFin)]),
      );
    default:
      return [];
  }
}

/** Las interacciones de la plantilla (las de los hoteles que tienes), de la más reciente a la más antigua, con su Ref. */
const interaccionesExportadas = () =>
  interaccionesDe()
    .filter((i) => get(i.data.hotelId)?.type === 'hotel')
    .map((i, n) => ({ i, ref: n + 1 }));

function hojaDatos(k, vacia = false) {
  const columnas = columnasDe(k);
  return {
    nombre: HOJAS[k].hoja,
    fijas: 1,
    columnas: columnas.map((c) => ({
      ancho: c.ancho,
      estilo: c.info || c.gris ? ESTILO.info : c.formato === 'fecha' ? ESTILO.fecha : c.formato === 'texto' ? ESTILO.texto : 0,
    })),
    filas: [columnas.map((c) => ({ v: c.titulo, e: c.info || c.gris ? 'cabInfo' : 'cab' })), ...(vacia ? [] : filasDe(k))],
    listas: columnas.map((c, j) => (c.lista ? { col: j, opciones: c.lista } : null)).filter(Boolean),
  };
}

const GENERALES = [
  'Súbela en BCN Radar: Ajustes (la ruedecita) → Cargas masivas → Subir Excel. Antes de guardar nada verás qué entra, qué no y por qué.',
  'Nunca se borra nada. Una celda vacía deja como está lo que ya hubiera.',
  'Con la plantilla con tus datos: cambia lo que quieras y súbela; lo que cambies se sobrescribe (cada fila se reconoce por su ID app o su código).',
  'Subir dos veces el mismo archivo no duplica nada: lo que ya está igual sale como «sin cambios».',
  'No cambies los títulos de las columnas. Las columnas en gris son para que te orientes: la app no las lee (salvo el ID app y el código del catálogo, que no se tocan).',
  'Fechas: dd/mm/aaaa (el cumpleaños, solo dd/mm: el año no se guarda). Casillas: Sí o No.',
  'Puedes juntar varias hojas en un mismo archivo: la app reconoce cada una por su nombre.',
];

function hojaInstrucciones(claves, conDatos = false) {
  const filas = [[{ v: 'BCN Radar · Cómo rellenar esta plantilla', e: 'titulo' }], conDatos ? [{ v: `${PIE_CONFIDENCIAL}: no lo reenvíes ni lo dejes sin contraseña. Cuando acabes de usarlo, bórralo.`, e: 'negrita' }] : []];
  if (conDatos) filas.push([]);
  GENERALES.forEach((t) => filas.push([`• ${t}`]));
  for (const k of claves) {
    filas.push([], [{ v: `Hoja «${HOJAS[k].hoja}»`, e: 'negrita' }]);
    filas.push(['Columna', 'Obligatoria', 'Qué va', 'Ejemplo'].map((v) => ({ v, e: 'cab' })));
    for (const c of columnasDe(k)) {
      filas.push([c.titulo, c.info ? 'No (informativa)' : c.oblig || 'No', { v: c.ayuda || '', e: 'envolver' }, c.ejemplo || '']);
    }
    HOJAS[k].notas.forEach((n) => filas.push([`• ${n}`]));
  }
  return { nombre: 'Instrucciones', columnas: [{ ancho: 26 }, { ancho: 17 }, { ancho: 72, estilo: ESTILO.envolver }, { ancho: 26 }], filas };
}

/**
 * La plantilla de un tipo → { nombre, datos: Uint8Array }. De serie, con tus datos de ahora (cada fila con su ID app
 * o su código: lo que cambies se sobrescribe al subirla); con `vacia`, solo los títulos de las columnas.
 */
export { PIE_CONFIDENCIAL };
export function plantilla(claveP, { vacia = false } = {}) {
  const p = PLANTILLAS.find((x) => x.clave === claveP);
  if (!p) throw new Error('Esa plantilla no existe.');
  // Con tus datos: «Confidencial · datos personales» al pie de cada hoja impresa y arriba de las instrucciones.
  const hojas = [...p.hojas.map((k) => hojaDatos(k, vacia)), hojaInstrucciones(p.hojas, !vacia)];
  if (!vacia) hojas.forEach((h) => (h.pie = PIE_CONFIDENCIAL));
  const datos = escribirXlsx(hojas);
  return { nombre: `bcn-radar_${claveP}${vacia ? '_vacia' : ''}_${hoyISO()}.xlsx`, datos };
}
