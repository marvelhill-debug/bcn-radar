// Avisos de cumpleaños, aniversarios y días 30/60/90.
//  · En la app, siempre: «Hoy» en Personas.
//  · Notificación del sistema (opcional, Ajustes → General), sin nombres: «Hoy: 1 cumpleaños y 2 aniversarios».
//    Sin servidor no se puede avisar a una hora fija: Chrome o Edge despiertan la app instalada más o menos una vez
//    al día (sincronización periódica) y el service worker mira, en lo que la app dejó preparado, si hoy hay algo.
//    La app lo prepara al abrirse y cada vez que cambian los datos (los próximos 60 días).
//  · Outlook: todos los cumpleaños y aniversarios como eventos que se repiten cada año, a las 9:00 con aviso.
//    Se recuerda en este dispositivo cuáles ya se han añadido, para que la siguiente vez vayan solo los nuevos.

import { getMeta, setMeta, subscribe, get } from '../core/store.js';
import { eventosPersonas, sumarDias, personasDe, hotelesDe, enHotelDesde, mismoDia } from '../core/consultas.js';
import { icsAnual } from '../core/calendario.js';
import { esc, icon, hoyISO, plural, toast, fmtFecha } from '../ui.js';

export const ETIQUETA = 'bcn-hoy';
const DIAS_PREPARADOS = 60;
const CADA = 12 * 60 * 60 * 1000; // Chrome no despierta la app más de una vez cada 12 horas, más o menos

const y = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0] || '');

/** El texto de la notificación de un día, sin nombres (sale en la pantalla de bloqueo). '' si no hay nada. */
export function textoAviso(xs) {
  const n = (t) => xs.filter((x) => x.tipo === t).length;
  const hitos = [...new Set(xs.filter((x) => x.tipo === 'hito').map((x) => x.hito))];
  const partes = [
    n('cumple') ? `${n('cumple')} cumpleaños` : '',
    n('aniv') + n('antig') ? plural(n('aniv') + n('antig'), 'aniversario', 'aniversarios') : '',
    n('hito') ? `${plural(n('hito'), 'incorporación', 'incorporaciones')} en su día ${hitos.length === 1 ? hitos[0] : '30, 60 o 90'}` : '',
  ].filter(Boolean);
  return partes.length ? `Hoy: ${y(partes)}.` : '';
}

/** Lo que el service worker leerá: { 'AAAA-MM-DD': texto } de hoy a 60 días. Solo con los avisos puestos. */
export async function prepararAvisos() {
  if (!getMeta('avisos')) return;
  const hoy = hoyISO();
  const porDia = {};
  eventosPersonas(hoy, sumarDias(hoy, DIAS_PREPARADOS)).forEach((x) => (porDia[x.fecha] ||= []).push(x));
  const dias = Object.fromEntries(Object.entries(porDia).map(([f, xs]) => [f, textoAviso(xs)]));
  if (JSON.stringify(dias) !== JSON.stringify(getMeta('avisosDias'))) await setMeta('avisosDias', dias);
}

/** Al arrancar: prepara los avisos y los vuelve a preparar cuando cambian los datos o vuelves a la app. */
export function iniciarAvisos() {
  prepararAvisos();
  let t;
  subscribe((d) => {
    if (!d.id && !d.remote && d.meta !== 'avisos') return;
    clearTimeout(t);
    t = setTimeout(prepararAvisos, 800);
  });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && prepararAvisos());
}

/** ¿Puede este navegador avisar con la app cerrada? → '' si sí; si no, por qué. */
async function sinAvisos() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'Este navegador no tiene notificaciones.';
  const reg = await navigator.serviceWorker.ready;
  if (!reg.periodicSync) return 'Este navegador no deja avisar con la app cerrada: hace falta Chrome o Edge con la app instalada (en iPhone no se puede).';
  return '';
}

/** Enciende o apaga los avisos. → { ok, msg } */
export async function ponerAvisos(si) {
  if (!si) {
    await setMeta('avisos', false);
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.periodicSync?.unregister(ETIQUETA);
    } catch {}
    return { ok: true, msg: 'Avisos apagados' };
  }
  const no = await sinAvisos();
  if (no) return { ok: false, msg: no };
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') return { ok: false, msg: 'Sin permiso para notificaciones: dáselo a BCN Radar en los ajustes del navegador o del móvil.' };
  const reg = await navigator.serviceWorker.ready;
  try {
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (st.state !== 'granted') return { ok: false, msg: 'Instala la app (menú del navegador → «Instalar» o «Añadir a pantalla de inicio») para que pueda avisarte con ella cerrada.' };
    await reg.periodicSync.register(ETIQUETA, { minInterval: CADA });
  } catch {
    return { ok: false, msg: 'El navegador no ha dejado programar el aviso. Prueba con la app instalada.' };
  }
  await setMeta('avisos', true);
  await prepararAvisos();
  return { ok: true, msg: 'Avisos puestos' };
}

// ── Outlook: cumpleaños y aniversarios cada año ─────────────────────────────

/** La próxima vez (hoy incluido) que toca el mismo día y mes, con al menos un año cumplido. */
function proxima(iso, hoy) {
  const desde = iso.startsWith('--') ? Number(hoy.slice(0, 4)) : Math.max(Number(hoy.slice(0, 4)), Number(iso.slice(0, 4)) + 1);
  for (let a = desde; ; a++) {
    const f = mismoDia(iso, a);
    if (f >= hoy) return f;
  }
}

/** Todos los cumpleaños y aniversarios de quien está ahora en algún hotel, como eventos anuales. */
export function eventosAnuales(hoy = hoyISO()) {
  const out = [];
  personasDe(null).forEach((p) => {
    const hs = hotelesDe(p.id);
    if (!hs.length) return;
    const nombres = hs.map((h) => get(h)?.data.nombre).filter(Boolean).join(', ');
    const n = p.data.nacimiento;
    if (n) out.push({ uid: `cumple-${p.id}`, firma: `cumple-${p.id}|${n.slice(-5)}`, titulo: `Cumpleaños de ${p.data.nombre}`, descripcion: `${nombres}\nDe BCN Radar`, fecha: proxima(n, hoy), finDeFebrero: n.slice(-5) === '02-29' });
    const ant = p.data.antiguedad;
    if (ant) out.push({ uid: `antig-${p.id}`, firma: `antig-${p.id}|${ant.slice(5)}`, titulo: `Aniversario de ${p.data.nombre} en la compañía`, descripcion: `En la compañía desde el ${fmtFecha(ant)}\n${nombres}\nDe BCN Radar`, fecha: proxima(ant, hoy), finDeFebrero: ant.slice(5) === '02-29' });
    hs.forEach((hid) => {
      const ini = enHotelDesde(p.id, hid);
      if (!ini || ini === ant) return; // entró en la compañía en este hotel: ya va el de la compañía
      const hotel = get(hid)?.data.nombre || 'el hotel';
      out.push({ uid: `aniv-${p.id}-${hid}`, firma: `aniv-${p.id}-${hid}|${ini.slice(5)}`, titulo: `Aniversario de ${p.data.nombre} en ${hotel}`, descripcion: `En ${hotel} desde el ${fmtFecha(ini)}\nDe BCN Radar`, fecha: proxima(ini, hoy), finDeFebrero: ini.slice(5) === '02-29' });
    });
  });
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Cuántos hay y cuántos no se han añadido todavía desde este dispositivo. */
export function resumenOutlook() {
  const ya = new Set(getMeta('outlookAnual') || []);
  const todos = eventosAnuales();
  return { todos, nuevos: todos.filter((e) => !ya.has(e.firma)) };
}

function descargar(texto, nombre) {
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Descarga el .ics (los nuevos, o todos) y los apunta como añadidos. */
export async function anadirAnualesAOutlook({ todos = false } = {}) {
  const r = resumenOutlook();
  const evs = todos ? r.todos : r.nuevos;
  if (!evs.length) return;
  descargar(icsAnual(evs), 'Cumpleanos y aniversarios.ics');
  await setMeta('outlookAnual', [...new Set([...(getMeta('outlookAnual') || []), ...evs.map((e) => e.firma)])]);
  toast(`${plural(evs.length, 'evento descargado', 'eventos descargados')}: ábrelo con Outlook para guardarlos (cada año, a las 9:00, con aviso).`);
}

// ── Ajustes → General ───────────────────────────────────────────────────────

const AYUDA = 'Sin nombres: «Hoy: 1 cumpleaños y 2 aniversarios». La hora la decide el móvil, más o menos una vez al día, y solo con la app instalada en Chrome o Edge.';
let mensaje = ''; // lo que pasó al tocar la casilla (se conserva al repintar)

export function pintarAvisos(el) {
  const on = !!getMeta('avisos');
  const { todos, nuevos } = resumenOutlook();
  const nC = todos.filter((e) => e.uid.startsWith('cumple-')).length;
  const nA = todos.length - nC;
  const boton = !todos.length
    ? '<p class="hint">Todavía no hay cumpleaños ni aniversarios que añadir: pon la fecha de nacimiento en la ficha de cada persona (o en el Excel de Personas).</p>'
    : nuevos.length === todos.length
      ? `<button class="btn ghost sm" type="button" data-av-outlook>${icon('calendar', 16)}Añadir a Outlook · ${todos.length}</button>`
      : nuevos.length
        ? `<button class="btn ghost sm" type="button" data-av-outlook>${icon('calendar', 16)}Añadir los nuevos · ${nuevos.length}</button><button class="link-btn" type="button" data-av-outlook-todos>o todos otra vez (${todos.length})</button>`
        : `<span class="hint">${icon('check', 16)} Todos añadidos a Outlook desde este dispositivo.</span><button class="link-btn" type="button" data-av-outlook-todos>Volver a descargarlos (${todos.length})</button>`;
  el.innerHTML = `
    <h3>${icon('bell', 18)}Cumpleaños y aniversarios</h3>
    <p class="hint">Salen siempre en Personas, en «Hoy», con los días 30, 60 y 90 de las incorporaciones (el viernes, también los del fin de semana).</p>
    <label class="check"><input type="checkbox" id="av-on" ${on ? 'checked' : ''}><span>Avisarme también con una notificación</span></label>
    <p class="hint${mensaje && !on ? ' av-no' : ''}" id="av-st" aria-live="polite">${esc(mensaje || AYUDA)}</p>
    <div class="av-outlook">
      <p class="hint">En Outlook, a la hora exacta: ${esc(plural(nC, 'cumpleaños', 'cumpleaños'))} y ${esc(plural(nA, 'aniversario', 'aniversarios'))} como eventos que se repiten cada año, a las 9:00 con aviso.</p>
      <div class="row-btns">${boton}</div>
    </div>`;
}

export function engancharAvisos(el) {
  el.addEventListener('change', async (e) => {
    if (e.target.id !== 'av-on') return;
    const caja = e.target;
    caja.disabled = true;
    const si = caja.checked;
    const r = await ponerAvisos(si);
    mensaje = !r.ok ? r.msg : si ? 'Avisos puestos: cuando haya algo, te llegará una notificación sin nombres (la hora la decide el móvil).' : 'Avisos apagados.';
    pintarAvisos(el);
  });
  el.addEventListener('click', async (e) => {
    const todos = !!e.target.closest('[data-av-outlook-todos]');
    if (!todos && !e.target.closest('[data-av-outlook]')) return;
    await anadirAnualesAOutlook({ todos });
    pintarAvisos(el);
  });
}
