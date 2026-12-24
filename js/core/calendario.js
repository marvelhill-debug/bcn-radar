// «Añadir a Outlook»: una tarea como evento de calendario, a las 9:00 de su fecha prevista, 15 minutos y
// con aviso 15 minutos antes. En el ordenador se descarga un .ics (Outlook lo abre y lo guarda); en el
// móvil se ofrece el .ics o abrir Outlook en la web con el evento ya relleno.
// La hora va «flotante» (sin zona) en el .ics: Outlook la pone a las 9:00 de donde estés. En el enlace
// web se manda con la diferencia horaria de ese día, que si no Outlook la puede tomar como UTC.

export const HORA_EVENTO = '09:00';
export const DURACION_MIN = 15;
export const AVISO_MIN = 15;

const dos = (n) => String(n).padStart(2, '0');

/** Inicio y fin del evento como Date locales: fecha ISO (AAAA-MM-DD) a las 9:00 y 15 minutos después. */
function horas(fechaISO) {
  const [y, m, d] = fechaISO.split('-').map(Number);
  const [hh, mm] = HORA_EVENTO.split(':').map(Number);
  const ini = new Date(y, m - 1, d, hh, mm, 0);
  return { ini, fin: new Date(ini.getTime() + DURACION_MIN * 60000) };
}

const local = (f) => `${f.getFullYear()}${dos(f.getMonth() + 1)}${dos(f.getDate())}T${dos(f.getHours())}${dos(f.getMinutes())}00`;
const utc = (f) => f.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Texto de iCalendar: barra, punto y coma, coma y saltos de línea escapados. */
const txt = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Líneas de más de 75 octetos, partidas como pide iCalendar (la continuación empieza con un espacio). */
function plegar(linea) {
  const enc = new TextEncoder();
  if (enc.encode(linea).length <= 75) return linea;
  const out = [];
  let cur = '';
  for (const ch of linea) {
    const max = out.length ? 74 : 75;
    if (enc.encode(cur + ch).length > max) {
      out.push(cur);
      cur = '';
    }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/**
 * El .ics de una tarea. `ev`: { uid, titulo, descripcion, fecha (AAAA-MM-DD) }.
 * `ahora` solo para las pruebas (sello DTSTAMP).
 */
export function icsEvento({ uid, titulo, descripcion = '', fecha }, ahora = new Date()) {
  const { ini, fin } = horas(fecha);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BCN Radar//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@bcn-radar`,
    `DTSTAMP:${utc(ahora)}`,
    `DTSTART:${local(ini)}`,
    `DTEND:${local(fin)}`,
    `SUMMARY:${txt(titulo)}`,
    ...(descripcion ? [`DESCRIPTION:${txt(descripcion)}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${txt(titulo)}`,
    `TRIGGER:-PT${AVISO_MIN}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .map(plegar)
    .join('\r\n')
    .concat('\r\n');
}

/**
 * Un .ics con varios eventos que se repiten cada año (cumpleaños y aniversarios), a las 9:00, 15 minutos, con aviso a
 * esa hora. `evs`: [{ uid, titulo, descripcion, fecha (la próxima vez, AAAA-MM-DD), finDeFebrero }]. El 29 de febrero
 * se repite el último día de febrero (el 28 si el año no es bisiesto).
 */
export function icsAnual(evs, ahora = new Date()) {
  const lineas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BCN Radar//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Cumpleaños y aniversarios'];
  evs.forEach((ev) => {
    const { ini, fin } = horas(ev.fecha);
    lineas.push(
      'BEGIN:VEVENT',
      `UID:${ev.uid}@bcn-radar`,
      `DTSTAMP:${utc(ahora)}`,
      `DTSTART:${local(ini)}`,
      `DTEND:${local(fin)}`,
      ev.finDeFebrero ? 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1' : 'RRULE:FREQ=YEARLY',
      `SUMMARY:${txt(ev.titulo)}`,
      ...(ev.descripcion ? [`DESCRIPTION:${txt(ev.descripcion)}`] : []),
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${txt(ev.titulo)}`,
      'TRIGGER:-PT0M',
      'END:VALARM',
      'END:VEVENT',
    );
  });
  lineas.push('END:VCALENDAR');
  return lineas.map(plegar).join('\r\n').concat('\r\n');
}

/** Fecha y hora con la diferencia horaria local de ese día: 2026-03-02T09:00:00+01:00. */
function conZona(f) {
  const off = -f.getTimezoneOffset();
  const s = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}T${dos(f.getHours())}:${dos(f.getMinutes())}:00${s}${dos(Math.floor(a / 60))}:${dos(a % 60)}`;
}

/** Enlace de Outlook en la web (cuenta del trabajo) con el evento relleno, listo para guardar. */
export function enlaceOutlook({ titulo, descripcion = '', fecha }) {
  const { ini, fin } = horas(fecha);
  const q = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: titulo,
    body: descripcion,
    startdt: conZona(ini),
    enddt: conZona(fin),
  });
  return `https://outlook.office.com/calendar/0/deeplink/compose?${q.toString().replace(/\+/g, '%20')}`;
}

/**
 * Nombre de archivo a partir del título, sin tildes ni símbolos (algunos navegadores descartan el nombre si los
 * lleva): «Revisar turnos de recepcion.ics».
 */
export function nombreIcs(titulo) {
  const limpio = String(titulo || 'Tarea')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]+/g, '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return `${limpio || 'Tarea'}.ics`;
}
