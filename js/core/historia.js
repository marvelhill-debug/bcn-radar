// Cómo hemos llegado aquí: de la 0.1 a la 1.0, con las fechas en que se publicó cada versión.
// Cada fila es una versión «grande» (0.x); entre medias hubo arreglos (0.x.1, 0.x.2…), que cuentan en VERSIONES.

export const HISTORIA = [
  { v: '0.1', f: '2026-12-19', t: 'Cimientos', d: 'App instalable que funciona sin conexión, temas claro y oscuro, guardado automático y los hoteles.' },
  { v: '0.2', f: '2026-12-19', t: 'El núcleo', d: 'El hotel en el que estás, las fichas, las personas con su historial y las interacciones con notas y tareas.' },
  { v: '0.3', f: '2026-12-19', t: 'Sincronización', d: 'Exportar e importar entre el móvil y el ordenador, conflictos legibles y copias de seguridad. Y fuera la Agenda: ya estaba Outlook.' },
  { v: '0.4', f: '2026-12-20', t: 'La identidad de cada hotel', d: 'Foto con encuadre, logo por marca y las personas de cada hotel.' },
  { v: '0.5', f: '2026-12-20', t: 'Indicadores', d: 'La barrita del hotel, el total BCN, el objetivo y el gráfico de 12 meses.' },
  { v: '0.6', f: '2026-12-20', t: 'Cargas desde Excel', d: 'Plantillas para descargar, vista previa y la carga de todo de una vez.' },
  { v: '0.7', f: '2026-12-21', t: 'El selector de hotel', d: 'El hotel se elige arriba, tres pestañas, borrar con «Deshacer» y «Empezar de cero».' },
  { v: '0.8', f: '2026-12-21', t: 'Varios hoteles por persona', d: 'Cluster managers y departamentos compartidos entre dos hoteles.' },
  { v: '0.9', f: '2026-12-22', t: 'Visitas al momento', d: 'Registrar la visita al llegar al hotel y la interacción en una sola pantalla.' },
  { v: '0.10', f: '2026-12-22', t: 'La ficha de la persona', d: 'Perfil, estado del contacto y línea de tiempo; tareas al momento, deslizar entre pestañas y la apariencia a tu gusto.' },
  { v: '0.11', f: '2026-12-23', t: 'Centro de operaciones', d: 'El tipo de hotel que no se visita y va siempre primero.' },
  { v: '0.12', f: '2026-12-23', t: 'Seguimiento de personas', d: '«¿Cómo lo ves?», primeros 90 días, aniversarios, persona clave y «Añadir a Outlook».' },
  { v: '0.13', f: '2026-12-23', t: 'Reportes', d: 'Semanal y mensual, para imprimir, copiar o compartir. Y el semáforo con varias personas.' },
  { v: '0.14', f: '2026-12-23', t: 'A hoy, ánimo y género', d: 'La foto de hoy, el ánimo en cada reporte y el reporte de género.' },
  { v: '0.15', f: '2026-12-23', t: 'Plantillas para editar', d: 'Bajarte tus datos en Excel, cambiarlos y volver a subirlos.' },
  { v: '0.16', f: '2026-12-23', t: 'Ánimo y género en gráficos', d: 'Índice de ánimo, bolitas, mapa de calor, pirámides y «Lo que dicen los datos».' },
  { v: '0.17', f: '2026-12-23', t: 'Los reportes, en gráficos', d: 'Tablero de hoteles, calendario del mes, tarjetas de indicadores y el titular del mes.' },
  { v: '1.0', f: '2026-12-23', t: 'La 1.0', d: 'Ya no está en construcción: es tu herramienta. Con su estreno, tu año en BCN Radar y esta historia.' },
];

/** Versiones publicadas hasta la 1.0, contando los arreglos de entre medias (0.1.0 … 0.17.0 y la 1.0.0). */
export const VERSIONES = 35;
/** Días de la primera a la 1.0. */
export const DIAS = 5;
