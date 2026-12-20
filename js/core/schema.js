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
  importacion: { prefix: 'imp', label: 'Importación',  plural: 'Importaciones' },
};

// Campos previstos por entidad (referencia para las fases 1 a 3).
//  marca        nombre, logo (imagen reducida, data URL)
//  hotel        codigo, nombre, marca (nombre de la marca), foco, contexto, ubicacion {lat, lon},
//               foto (imagen reducida, data URL), encuadre ('arriba' | 'centro' | 'abajo'),
//               direccion, telefono, estrellas, habitaciones
//  persona      nombre, contacto, contexto   (el hotel y el puesto van en asignacion)
//  asignacion   personaId, hotelId, puesto, departamento, desde, hasta (vacío = actual)
//  interaccion  fecha, hora, hotelId, personaIds[], tipo, titulo, registradoPor
//  nota         interaccionId, texto, registradoPor   (la fecha de registro es createdAt)
//  tarea        interaccionId, descripcion, registradoPor, responsable (texto), responsableId
//               (si es alguien de Personas), fechaPrevista, estado ('pendiente' | 'completada'), fechaFin
//  indicador    hotelId, indicador, periodo ('AAAA-MM'), valor, fechaCorte, cierre (bool),
//               importacionId, historial[] (valores anteriores del mismo mes)
//  importacion  archivo, fecha, tipo ('excel' | 'json'), resultado, dispositivo

// Tipos de interacción (el primero es el que se propone por defecto al crear una).
export const TIPOS_INTERACCION = ['Visita', 'Reunión', 'One-to-one', 'Llamada', 'Videollamada', 'Briefing', 'Otro'];

// Radar de contacto (inicio = pestaña Hoteles).
//  · Visita a un hotel: interacción de tipo «Visita» en ese hotel.
//  · Contacto con una persona: cualquier interacción en la que aparezca.
// Al pasar el umbral (más de N días), el hotel o la persona se marcan en terracota.
export const TIPO_VISITA = 'Visita';
export const UMBRAL_VISITA = 15;
export const UMBRAL_CONTACTO = 90;
export const UMBRAL_CONTACTO_DIRECCION = 30; // director/a del hotel

/** ¿El puesto es la dirección del hotel? Director/a, director/a de hotel o general, hotel manager o general manager. */
export function esDireccionHotel(puesto) {
  const p = String(puesto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.\s]+/g, ' ')
    .trim();
  return /^director(a|\/a)?( (de|del) hotel| general( (de|del) hotel)?)?$/.test(p) || /^(hotel|general) manager$/.test(p);
}

// Indicadores de RR. HH. Siempre mensuales: el dato puede ser provisional
// (acumulado a la fecha de corte) o de cierre de mes.
// `mejor`: hacia dónde es buena la evolución ('baja' | 'sube' | null).
export const INDICADORES = [
  { code: 'rot_voluntaria',   nombre: 'Rotación voluntaria',        unidad: '%',    mejor: 'baja' },
  { code: 'rot_involuntaria', nombre: 'Rotación involuntaria',      unidad: '%',    mejor: 'baja' },
  { code: 'absentismo',       nombre: 'Absentismo',                 unidad: '%',    mejor: 'baja' },
  { code: 'bajas_larga',      nombre: 'Bajas de larga duración',    unidad: 'n',    mejor: 'baja' },
  { code: 'vacantes',         nombre: 'Vacantes abiertas',          unidad: 'n',    mejor: 'baja' },
  { code: 'lead_time',        nombre: 'Tiempo medio de selección',  unidad: 'días', mejor: 'baja' },
  { code: 'cobertura_interna',nombre: 'Cobertura interna',          unidad: '%',    mejor: 'sube' },
  { code: 'enps',             nombre: 'eNPS',                       unidad: 'pts',  mejor: 'sube' },
  { code: 'coste_social',     nombre: 'Coste social',               unidad: '€',    mejor: null,
    def: 'Coste social real del mes (acumulado a la fecha de corte o de cierre).' },
  { code: 'desviacion',       nombre: 'Desviación del coste social',unidad: '%',    mejor: 'baja',
    def: '(Coste social real − presupuesto) ÷ presupuesto × 100. Positivo: por encima del presupuesto; negativo: por debajo.' },
];

// Los hoteles no están en el código: se dan de alta en la pestaña Hoteles (y, desde la fase 3,
// también desde Excel). Cada hotel se identifica por su número de código de hotel, solo cifras.
// El ID se deriva de ese número sin ceros a la izquierda (hot_<número>): así «0123» tecleado en la app
// y 123 leído de una celda numérica de Excel son el mismo hotel, en cualquier dispositivo.
export const CODIGO_HOTEL = /^\d{1,10}$/;

export const hotelId = (codigo) => codeId('hot', String(codigo).trim().replace(/^0+(?=\d)/, ''));

// La marca se identifica por su nombre (sin tildes ni mayúsculas): el logo se sube una vez por marca.
export const marcaId = (nombre) => (String(nombre || '').trim() ? codeId('mar', nombre) : null);
