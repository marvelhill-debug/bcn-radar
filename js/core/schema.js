// Modelo de datos de BCN Radar.
// Cada entidad es un tipo de registro. Las relaciones se hacen SIEMPRE por ID, nunca copiando datos.
//
//  marca ──< hotel                              (por el nombre de la marca: logo una vez por marca)
//  hotel ─┬─< asignacion >── persona          (histórico de hotel/puesto de cada persona)
//         ├─< interaccion >─< persona          (personaIds: varias personas por interacción)
//         │      ├─< nota    (Lo importante)
//         │      └─< tarea   (Lo pendiente)
//         └─< indicador                        (un valor por hotel · indicador · mes)
//  importacion                                 (registro de cada carga de Excel o JSON)

import { codeId } from './ids.js';

export const SCHEMA_VERSION = 1;

export const TYPES = {
  marca:       { prefix: 'mar', label: 'Marca',        plural: 'Marcas' },
  hotel:       { prefix: 'hot', label: 'Hotel',        plural: 'Hoteles' },
  persona:     { prefix: 'per', label: 'Persona',      plural: 'Personas' },
  asignacion:  { prefix: 'asg', label: 'Asignación',   plural: 'Asignaciones' },
  interaccion: { prefix: 'int', label: 'Interacción',  plural: 'Interacciones' },
  nota:        { prefix: 'not', label: 'Nota',         plural: 'Notas' },
  tarea:       { prefix: 'tar', label: 'Tarea',        plural: 'Tareas' },
  indicador:   { prefix: 'ind', label: 'Indicador',    plural: 'Indicadores' },
  catalogo:    { prefix: 'cat', label: 'Indicador del catálogo', plural: 'Catálogo de indicadores' },
  importacion: { prefix: 'imp', label: 'Importación',  plural: 'Importaciones' },
  reporte:     { prefix: 'rep', label: 'Configuración de reporte', plural: 'Configuración de reportes' },
};

// Campos previstos por entidad (referencia para las fases 1 a 3).
//  marca        nombre, logo (imagen reducida, data URL)
//  hotel        codigo, nombre, marca (nombre de la marca), tipo ('hotel' | 'centro'; vacío = hotel), foco,
//               contexto, ubicacion {lat, lon}, foto (imagen reducida, data URL), encuadre ('arriba' | 'centro' | 'abajo')
//  persona      nombre, contacto, contexto, clave (bool: persona clave), genero ('mujer' | 'hombre' | 'otro' | '':
//               sin indicar), nacimiento (AAAA-MM-DD, para su cumpleaños; vacío = sin dato), antiguedad
//               (AAAA-MM-DD: en la compañía desde; vacío = sin dato)
//               (el hotel y el puesto van en asignacion)
//  asignacion   personaId, hotelId, puesto, departamento, desde, hasta (vacío = actual)
//  interaccion  fecha, hora, hotelId, personaIds[], tipo, titulo, registradoPor, termometro ('bien' | 'regular' |
//               'preocupa' | ''; vale para todas las personas de la interacción)
//  nota         interaccionId, texto, registradoPor   (la fecha de registro es createdAt)
//  tarea        interaccionId, descripcion, registradoPor, fechaPrevista, estado ('pendiente' | 'completada'),
//               fechaFin (las anteriores a la 0.10 pueden traer responsable y responsableId: se conservan sin usarse)
//  indicador    hotelId, indicador, periodo ('AAAA-MM'), valor, fechaCorte, cierre (bool),
//               importacionId, historial[] (valores anteriores del mismo mes)
//  catalogo     indicador (código), visible, objetivo, mejor ('sube' | 'baja' | ''), definicion
//               (lo que cambias en el catálogo; lo demás sale de INDICADORES)
//  importacion  archivo, fecha, tipo ('excel' | 'json'), resultado, dispositivo
//  reporte      reporte ('hotel' | 'semanal' | 'mensual') y s_<sección>: true | false (qué secciones salen;
//               lo que no está, como viene de serie). Uno por reporte: rep_hotel, rep_semanal, rep_mensual

// Tipos de interacción. Al crear una se propone «Individual»: las visitas se registran con su propio botón.
export const TIPOS_INTERACCION = ['Individual', 'Briefing', 'Grupal', 'Visita'];
export const TIPO_POR_DEFECTO = 'Individual';
// Tipos de antes: lo ya grabado se ve con el tipo nuevo y el Excel los acepta. No se reescribe nada.
// Hasta la v0.8: One-to-one, Llamada, Videollamada y Reunión. Hasta la v0.13.5: Otro (ahora Grupal).
export const TIPOS_ANTIGUOS = { 'One-to-one': 'Individual', Llamada: 'Individual', Videollamada: 'Individual', Reunión: 'Grupal', Otro: 'Grupal' };
/** El tipo tal como se ve hoy (los antiguos, con su equivalente). */
export const tipoInteraccion = (t) => TIPOS_ANTIGUOS[t] || t || '';

// Género (para el reporte de género): se elige en la ficha o se carga desde Excel; nunca se deduce del nombre.
export const GENEROS = [['mujer', 'Mujer'], ['hombre', 'Hombre'], ['otro', 'Otro']];
export const nombreGenero = (v) => GENEROS.find(([k]) => k === v)?.[1] || 'Sin indicar';

// Termómetro: cómo ves a la persona (opcional). Con varias, vale para todas. Manda lo último marcado.
// «¿Qué necesita?» (antes «¿Cómo lo ves?»: Bien, Regular, Me preocupa). Las claves no cambian: lo ya marcado se lee igual.
export const TERMOMETRO = [['bien', 'Todo en orden'], ['regular', 'Seguir de cerca'], ['preocupa', 'Necesita apoyo']];
export const nombreTermometro = (v) => TERMOMETRO.find(([k]) => k === v)?.[1] || '';

// Lo que llevan al pie los reportes, el texto copiado, los documentos y el Excel «con tus datos».
export const PIE_CONFIDENCIAL = 'Confidencial · datos personales';

// Primeros 90 días en un puesto (también tras un cambio de puesto o de hotel): al llegar a estos días, si no has
// hablado con ella en los 15 anteriores, sale en «A quién te toca ver». Deja de salir 30 días después del último.
export const HITOS_NUEVO = [30, 60, 90];
export const MARGEN_HITO = 15;
export const FIN_NUEVO = 120;
// Una fecha «Desde» que comparten tantas personas viene de una carga masiva sin fecha (se puso la del día de la
// carga): no cuenta como entrada real ni para los primeros 90 días ni para los aniversarios.
export const MIN_FECHA_CARGA = 5;

// Tipos de hotel. Un «Centro de operaciones» funciona como un hotel (personas, interacciones, indicadores, Excel,
// sincronizar) salvo en que no se visita ni tiene ubicación y sale siempre el primero, sin marcarlo como foco.
export const TIPO_CENTRO = 'centro';
export const TIPOS_HOTEL = [['hotel', 'Hotel'], [TIPO_CENTRO, 'Centro de operaciones']];
export const NOMBRE_CENTRO = 'Centro de operaciones';
/** ¿Es un centro de operaciones? (acepta el registro o sus datos) */
export const esCentro = (h) => (h?.data ?? h)?.tipo === TIPO_CENTRO;

// Radar de contacto (días sin visita en el selector de hotel; «Sin contacto reciente» en Personas).
//  · Visita a un hotel: interacción de tipo «Visita» en ese hotel.
//  · Contacto con una persona: cualquier interacción en la que aparezca.
// Al pasar el umbral (más de N días), el hotel o la persona se marcan en terracota.
export const TIPO_VISITA = 'Visita';
export const UMBRAL_VISITA = 15;
export const UMBRAL_CONTACTO = 90;
export const UMBRAL_CONTACTO_DIRECCION = 30; // director/a del hotel (o de un cluster de hoteles)

/**
 * ¿El puesto es la dirección del hotel? Director/a, director/a de hotel o general, hotel manager, general manager
 * y, para quien dirige varios hoteles, director/a de cluster o cluster general manager. Un cluster de un
 * departamento («Cluster HR manager», «Cluster revenue manager»…) no es la dirección.
 */
export function esDireccionHotel(puesto) {
  const p = String(puesto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.\s]+/g, ' ')
    .trim();
  return /^director(a|\/a)?( (de|del) (hotel|cluster)| general( (de|del) hotel)?)?$/.test(p) || /^(hotel|general|cluster general) manager$/.test(p);
}

// Indicadores de RR. HH. Siempre mensuales: el dato puede ser provisional
// (acumulado a la fecha de corte) o de cierre de mes.
// Catálogo de indicadores (mensuales, por hotel). En la app se cambian: si se ven, el objetivo,
// si es mejor que suba o que baje y la definición. «acumula» dice cómo se calcula el acumulado del año:
//   suma   → se suman los meses (rotación, coste)               media → media de los meses con dato
//   ultimo → dato de cierre: el del último mes (una foto a fin de mes)  ratio → se recalcula con otros
// «corto»: el nombre en la barrita de la ficha. «visible»: si sale de serie (luego lo eliges en el catálogo).
// Todo esto (menos el código, el nombre y la unidad) se cambia en el catálogo.
export const INDICADORES = [
  { code: 'rot_voluntaria',    nombre: 'Rotación voluntaria', corto: 'Rot. voluntaria',
    unidad: '%', mejor: 'baja', acumula: 'suma',
    def: 'Bajas voluntarias del mes ÷ plantilla media del mes × 100.' },
  { code: 'rot_involuntaria',  nombre: 'Rotación involuntaria', corto: 'Rot. involuntaria',
    unidad: '%', mejor: 'baja', acumula: 'suma',
    def: 'Bajas no voluntarias del mes (despidos, fin de contrato) ÷ plantilla media del mes × 100.' },
  { code: 'absentismo',        nombre: 'Absentismo', corto: 'Absentismo',
    unidad: '%', mejor: 'baja', acumula: 'media',
    def: 'Horas de ausencia (incapacidad temporal, accidentes, permisos no retribuidos) ÷ horas teóricas × 100.' },
  { code: 'bajas_larga',       nombre: 'Bajas de larga duración', corto: 'Bajas > 30 días',
    unidad: 'n', mejor: 'baja', acumula: 'ultimo',
    def: 'Personas de baja desde hace más de 30 días, a final de mes.' },
  { code: 'vacantes',          nombre: 'Vacantes abiertas', corto: 'Vacantes',
    unidad: 'n', mejor: 'baja', acumula: 'ultimo',
    def: 'Puestos sin cubrir a final de mes.' },
  { code: 'lead_time',         nombre: 'Tiempo medio de selección', corto: 'Tiempo selección',
    unidad: 'días', mejor: 'baja', acumula: 'media',
    def: 'Días desde que se abre una vacante hasta que se cubre (media de las cubiertas en el mes).' },
  { code: 'cobertura_interna', nombre: 'Cobertura interna', corto: 'Cobertura interna',
    unidad: '%', mejor: 'sube', acumula: 'media',
    def: 'Vacantes cubiertas con personas de la compañía ÷ vacantes cubiertas × 100.' },
  { code: 'enps',              nombre: 'eNPS', corto: 'eNPS',
    unidad: 'pts', mejor: 'sube', acumula: 'ultimo',
    def: '% de promotores − % de detractores en la última encuesta (de −100 a +100).' },
  { code: 'coste_social',      nombre: 'Coste social', corto: 'Coste social',
    unidad: '€', mejor: '', acumula: 'suma',
    def: 'Coste de personal real del mes: salarios y Seguridad Social.' },
  { code: 'desviacion',        nombre: 'Desviación del coste social', corto: 'Desv. coste social',
    unidad: '%', mejor: 'baja', acumula: 'ratio',
    def: '(Coste social real − presupuesto) ÷ presupuesto × 100. Positivo: por encima del presupuesto; negativo: por debajo.' },
  { code: 'presupuesto',       nombre: 'Presupuesto de coste social', corto: 'Presupuesto',
    unidad: '€', mejor: '', acumula: 'suma', visible: false,
    def: 'Presupuesto de coste social del mes. Con él se calcula la desviación.' },
];

// El total de Barcelona se carga como un hotel más, con este código (en el Excel, «BCN»).
export const BCN = 'bcn';

// Los hoteles no están en el código: se dan de alta en la pestaña Hoteles (y, desde la fase 3,
// también desde Excel). Cada hotel se identifica por su número de código de hotel, solo cifras.
// El ID se deriva de ese número sin ceros a la izquierda (hot_<número>): así «0123» tecleado en la app
// y 123 leído de una celda numérica de Excel son el mismo hotel, en cualquier dispositivo.
export const CODIGO_HOTEL = /^\d{1,10}$/;

export const hotelId = (codigo) => codeId('hot', String(codigo).trim().replace(/^0+(?=\d)/, ''));

// La marca se identifica por su nombre (sin tildes ni mayúsculas): el logo se sube una vez por marca.
export const marcaId = (nombre) => (String(nombre || '').trim() ? codeId('mar', nombre) : null);

/**
 * Un puesto escrito todo en MAYÚSCULAS se ve en minúsculas, con la primera en mayúscula: «HOUSEKEEPING
 * MANAGER» → «Housekeeping manager». Las siglas sin vocales (RRHH, SSTT, HR, F&B) se quedan como están y
 * lo que ya tiene minúsculas no se toca. Solo cambia cómo se ve: el dato guardado sigue igual.
 */
export function fmtPuesto(s) {
  const t = (s || '').trim();
  if (!/\p{Lu}/u.test(t) || /\p{Ll}/u.test(t)) return t;
  const sigla = (w) => (w.match(/\p{L}/gu) || []).length > 1 && !/[AEIOUÁÉÍÓÚÜ]/u.test(w);
  const x = t.split(/(\s+)/).map((w) => (sigla(w) ? w : w.toLocaleLowerCase('es'))).join('');
  return x.charAt(0).toLocaleUpperCase('es') + x.slice(1);
}
