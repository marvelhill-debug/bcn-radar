// Pestaña Personas.
//  · Con «Todos»: buscador, «Te preocupan», «Sin contacto reciente» (a quién llevas más tiempo sin ver),
//    los aniversarios de la semana y el directorio.
//  · Con un hotel elegido: «Te preocupan» (con el termómetro del hotel), «A quién te toca ver», los
//    aniversarios de la semana, la dirección del hotel destacada, los jefes de departamento y, plegado, quién
//    estuvo antes en el hotel.
//  · Las personas clave llevan ★; las que están en sus primeros 90 días salen con «Día 30», «Día 60» o «Día 90».
// El hotel de cada persona vive en sus asignaciones (desde/hasta): cambiar de hotel cierra la
// asignación actual y abre otra, así nunca se pierde por dónde ha pasado.

import { get, save, subscribe } from '../core/store.js';
import { personasDe, asignacionActual, asignacionesActuales, asignacionesDe, abiertasEn, hotelesDe, interaccionesDe, tareasConPersona, radarPersonas, ultimoContacto, umbralContacto, direccionDe, antesEn, tituloInteraccion, notasDe, tareasDe, termometroDe, preocupan, termometroHotel, semanaDe, diasEnPuesto, cumpleanos, edad, eventosPersonas, ventanaHoy, aniversariosTodos } from '../core/consultas.js';
import { UMBRAL_CONTACTO, UMBRAL_CONTACTO_DIRECCION, tipoInteraccion, esCentro, GENEROS } from '../core/schema.js';
import { hotelActual, hotelActualId } from '../contexto.js';
import { esc, icon, dialog, bindAutosave, confirmar, toast, vivo, fmtFecha, hoyISO, plural, parseISODate, diasDesdeHoy } from '../ui.js';
import { avatarPersona, puestoDe, lineaPuestos, opcionesHotel, filaTarea, clicTarea, filaRadar, hace, fmtPuesto, estrella, termo, etiquetaRadar, nombresDistintos } from './comun.js';
import { abrirInteraccion, openNuevaInteraccion } from './interacciones.js';
import { botonBorrar, borrarPersona } from './borrar.js';
import { abrirTodoDePersona, fmtNacimiento } from './acceso.js';
import { campoNacimiento, leerNacimiento } from './nacimiento.js';
import { revisionPendiente, fueraHaceMucho } from '../core/privacidad.js';

export function renderPersonas(el) {
  const ctx = hotelActual();
  if (ctx) renderHotel(el, ctx);
  else renderTodos(el);
  el.onclick = (e) => {
    if (e.target.closest('[data-per-nueva]')) return openNuevaPersona();
    if (e.target.closest('[data-per-revision]')) return import('./ajustes.js').then((m) => m.openAjustes({ seccion: 'privacidad' }));
    const t = e.target.closest('[data-radar]');
    if (t) return alternarRadar(el, t.dataset.radar);
    const r = e.target.closest('[data-per]');
    if (r) openPersona(r.dataset.per);
  };
}

const cabecera = (n, extra = '') => `
  <div class="view-head">
    <h1>Personas</h1>
    <span class="sub">${n ? plural(n, 'persona', 'personas') : ''}${extra}</span>
    <button class="btn ghost sm head-action" data-per-nueva>${icon('plus', 18)}Añadir persona</button>
  </div>`;

/** Revisión anual de privacidad: quien lleva más de 12 meses fuera de todos los hoteles (una vez al año). */
function seccionRevision() {
  if (!revisionPendiente()) return '';
  const n = fueraHaceMucho().length;
  return `<section class="per-revision" aria-label="Revisión anual de privacidad">
      ${icon('shield', 20)}<p><b>Revisión anual de privacidad.</b> ${n === 1 ? 'Una persona lleva' : `${n} personas llevan`} más de 12 meses fuera de todos los hoteles: decide si borras lo suyo.</p>
      <button class="btn ghost sm" type="button" data-per-revision>Revisar</button>
    </section>`;
}

const vacio = (ctx) => `<section class="empty">${icon('people', 32)}<p>${ctx ? `Nadie en ${esc(ctx.data.nombre)} todavía.` : 'Aún no hay personas.'} Añade a las personas con las que trabajas: su puesto, su hotel y, si cambian de hotel, el histórico.</p>
  <button class="btn primary" data-per-nueva>${icon('plus', 18)}Añadir persona</button></section>`;

// ── Con «Todos»: buscador, sin contacto reciente y directorio ────────────────

const normal = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let consulta = ''; // se conserva al repintar

function renderTodos(el) {
  const personas = personasDe(null);
  if (!personas.length) {
    el.innerHTML = cabecera(0) + vacio(null);
    return;
  }
  el.innerHTML = `${cabecera(personas.length)}
    <div class="per-layout${consulta ? ' buscando' : ''}">
      <label class="buscador">${icon('search', 18)}<span class="sr">Buscar personas</span>
        <input type="search" id="per-q" class="input" placeholder="Nombre, puesto u hotel" value="${esc(consulta)}" autocomplete="off" enterkeyhint="search">
      </label>
      <div class="per-lado">${seccionRevision()}${seccionHoy(null)}${seccionPreocupan(null)}${seccionRadar(null)}${seccionSemana(null)}</div>
      <div class="per-list">${personas.map((p) => filaPersona(p, {})).join('')}</div>
      <p class="hint per-nada" hidden></p>
    </div>`;
  const q = el.querySelector('#per-q');
  const filtrar = () => {
    consulta = q.value.trim();
    const t = normal(consulta);
    let n = 0;
    el.querySelectorAll('.per-list .per-row').forEach((r) => {
      const si = !t || r.dataset.q.includes(t);
      r.hidden = !si;
      n += si;
    });
    el.querySelector('.per-layout').classList.toggle('buscando', !!t);
    const nada = el.querySelector('.per-nada');
    nada.hidden = n > 0;
    nada.textContent = n ? '' : `Nadie coincide con «${consulta}».`;
  };
  q.oninput = filtrar;
  if (consulta) filtrar();
}

// ── Con un hotel elegido ────────────────────────────────────────────────────

function renderHotel(el, ctx) {
  const personas = personasDe(ctx.id);
  const antes = antesEn(ctx.id);
  if (!personas.length && !antes.length) {
    el.innerHTML = cabecera(0) + vacio(ctx);
    return;
  }
  const dir = direccionDe(ctx.id);
  const jefes = personas.filter((p) => !dir.includes(p));
  const { toca, nunca, fuera, nuevos } = radarPersonas(ctx.id);
  const nmsToca = nombresDistintos(toca.map((x) => x.persona));
  const t = termometroHotel(ctx.id);
  const hayPreocupan = t.preocupa > 0;
  el.innerHTML = `${cabecera(personas.length)}
    ${seccionHoy(ctx.id)}
    ${seccionPreocupan(ctx.id)}
    <section class="card sec toca" aria-label="A quién te toca ver">
      <div class="sec-head"><h2>A quién te toca ver</h2><span class="sub">${
        toca.length
          ? resumenRadar(fuera, nunca, nuevos)
          : 'Todo el mundo al día'
      }</span></div>
      ${
        toca.length
          ? `<div class="toca-row">${toca
              .map(
                (x) => `<button class="toca-chip${x.hito ? ' nuevo' : ''}" data-per="${esc(x.persona.id)}">${avatarPersona(x.persona)}<span class="nm">${esc(nmsToca.get(x.persona.id))}${estrella(x.persona)}</span><span class="dias late">${esc(etiquetaRadar(x, true))}</span></button>`,
              )
              .join('')}</div>`
          : ''
      }
      ${!hayPreocupan && (t.bien || t.regular) ? `<p class="hint termo-hotel">Qué necesitan: ${esc(textoTermometro(t))}</p>` : ''}
    </section>
    ${seccionSemana(ctx.id)}
    ${dir.map((p) => filaDireccion(p, ctx.id)).join('')}
    <div class="per-list">${jefes.map((p) => filaPersona(p, { hotelId: ctx.id, contacto: true })).join('')}</div>
    ${
      antes.length
        ? `<details class="antes"><summary>${icon('chevron', 16)}Antes en este hotel · ${antes.length}</summary>
            <div class="per-list">${antes.map(filaAntes).join('')}</div></details>`
        : ''
    }`;
}

/** Último contacto: «hace 12 días» en terracota si pasa de su umbral; «sin contacto» si nunca. */
function contactoDe(p) {
  const { dias } = ultimoContacto(p.id);
  const tarde = dias == null || dias > umbralContacto(p.id);
  return `<span class="dias${tarde ? ' late' : ''}">${dias == null ? 'sin contacto' : esc(hace(dias))}</span>`;
}

/** «· también en Hotel Beta»: los otros hoteles de alguien que está en varios. */
function tambienEn(p, hotelId) {
  const otros = hotelesDe(p.id).filter((h) => h !== hotelId).map((h) => get(h)?.data.nombre).filter(Boolean);
  return otros.length ? `también en ${otros.join(', ')}` : '';
}

function filaDireccion(p, hotelId) {
  const pend = tareasConPersona(p.id).length;
  const linea = [puestoDe(p.id, hotelId), tambienEn(p, hotelId)].filter(Boolean).join(' · ');
  return `<div class="per-row destacada">
    <button class="per-open" data-per="${esc(p.id)}">
      ${avatarPersona(p, 'lg')}
      <span class="per-main"><span class="etq">${esCentro(get(hotelId)) ? 'Dirección del centro' : 'Dirección del hotel'}</span><span class="nm">${esc(p.data.nombre)}${estrella(p)}</span><span class="m">${esc(linea)}</span></span>
      <span class="per-side">${contactoDe(p)}${pend ? `<span class="st open">${plural(pend, 'pendiente', 'pendientes')}</span>` : ''}</span>
    </button>
  </div>`;
}

function filaAntes({ persona: p, asg }) {
  const ahora = hotelesDe(p.id).map((h) => get(h)?.data.nombre).filter(Boolean);
  const linea = [fmtPuesto(asg.data.puesto), `hasta ${fmtFecha(asg.data.hasta)}`, ahora.length ? `ahora en ${ahora.join(', ')}` : 'ya no está en ningún hotel'];
  return `<button class="per-row" data-per="${esc(p.id)}">
    ${avatarPersona(p)}
    <span class="per-main"><span class="nm">${esc(p.data.nombre)}</span><span class="m">${esc(linea.filter(Boolean).join(' · '))}</span></span>
  </button>`;
}

// ── Sin contacto reciente ───────────────────────────────────────────────────

// Listas de «Sin contacto reciente» desplegadas («*» = con «Todos»). Se mantienen al repintar.
const MAX_RADAR = 5;
const desplegados = new Set();

const resumenRadar = (fuera, nunca, nuevos = 0) =>
  [
    fuera ? `${plural(fuera, 'pasa', 'pasan')} del umbral` : '',
    nuevos ? `${nuevos} en sus primeros 90 días` : '',
    nunca ? `${nunca} sin ninguna interacción` : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** «5 en orden · 2 a seguir de cerca · 1 necesita apoyo» */
const textoTermometro = (t) =>
  [t.bien ? `${t.bien} en orden` : '', t.regular ? `${t.regular} a seguir de cerca` : '', t.preocupa ? `${t.preocupa} ${t.preocupa === 1 ? 'necesita' : 'necesitan'} apoyo` : '']
    .filter(Boolean)
    .join(' · ');

/** «Necesitan apoyo»: quien tiene «Necesita apoyo» como lo último marcado (sin caducar). Con un hotel, también el resto. */
function seccionPreocupan(hotelId) {
  const xs = preocupan(hotelId);
  if (!xs.length) return '';
  const nms = nombresDistintos(xs.map((x) => x.persona));
  return `<section class="card sec preocupan" aria-label="Necesitan apoyo">
    <div class="sec-head"><h2>Necesitan apoyo · ${xs.length}</h2>${hotelId ? `<span class="sub">${esc(textoTermometro(termometroHotel(hotelId)))}</span>` : ''}</div>
    <div class="toca-row">${xs
      .map(
        ({ persona: p, dias }) =>
          `<button class="toca-chip" data-per="${esc(p.id)}">${avatarPersona(p)}<span class="nm">${esc(nms.get(p.id))}${estrella(p)}</span><span class="dias">${esc(hace(dias))}</span></button>`,
      )
      .join('')}</div>
  </section>`;
}

/** «hoy», «mañana», «ayer» o el día de la semana («jue»). */
function diaCorto(iso) {
  const n = diasDesdeHoy(iso);
  return n === 0 ? 'hoy' : n === 1 ? 'mañana' : n === -1 ? 'ayer' : parseISODate(iso).toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '');
}

/** «hoy», «mañana», «el domingo», «ayer», «el sábado»: para «Hoy», que el viernes y el lunes enseña el finde. */
function cuandoHoy(iso) {
  const n = diasDesdeHoy(iso);
  const dia = parseISODate(iso).toLocaleDateString('es-ES', { weekday: 'long' });
  return n === 0 ? 'hoy' : n === 1 ? 'mañana' : n === -1 ? 'ayer' : `el ${dia}`;
}

const ICONO_EVENTO = { cumple: 'cake', antig: 'medal', aniv: 'gift', hito: 'sprout' };

/** Qué pasa, en una línea: «Cumpleaños · 40 años», «14 años en la compañía», «5 años en Hotel Alfa», «Día 90 en Hotel Beta». */
function queEvento(x, hotelId) {
  if (x.tipo === 'cumple') return x.anios == null ? 'Cumpleaños' : `Cumpleaños · ${plural(x.anios, 'año', 'años')}`;
  if (x.tipo === 'antig') return `${plural(x.anios, 'año', 'años')} en la compañía`;
  const hotel = hotelId ? '' : get(x.hotelId)?.data.nombre || '';
  if (x.tipo === 'aniv') return `${plural(x.anios, 'año', 'años')} ${hotel ? `en ${hotel}` : 'en el hotel'}`;
  return `Día ${x.hito}${hotel ? ` en ${hotel}` : ' en su puesto'}`;
}

/** Felicitar: su correo con el asunto puesto, o su teléfono. Nada si no tiene ninguno. */
function enlaceFelicitar(x) {
  if (x.tipo === 'hito') return '';
  const { correo, tel } = enlacesContacto(x.persona.data.contacto);
  const asunto = x.tipo === 'cumple' ? '¡Feliz cumpleaños!' : '¡Feliz aniversario!';
  const nombre = x.persona.data.nombre;
  if (correo) return `<a class="btn ghost sm hoy-fel" href="mailto:${esc(correo)}?subject=${esc(encodeURIComponent(asunto))}" aria-label="Felicitar a ${esc(nombre)} por correo">${icon('mail', 16)}Felicitar</a>`;
  if (tel) return `<a class="btn ghost sm hoy-fel" href="tel:${esc(tel)}" aria-label="Felicitar a ${esc(nombre)}: llamar al ${esc(tel)}">${icon('phone', 16)}Felicitar</a>`;
  return '';
}

function filaEvento(x, hotelId) {
  const cuando = cuandoHoy(x.fecha);
  return `<div class="hoy-fila ev-${x.tipo}">
      <button class="rad-row" data-per="${esc(x.persona.id)}">
        ${avatarPersona(x.persona)}
        <span class="rad-main"><span class="nm">${esc(x.persona.data.nombre)}${estrella(x.persona)}</span><span class="m hoy-que">${icon(ICONO_EVENTO[x.tipo], 15)}${esc(queEvento(x, hotelId))}</span></span>
        <span class="dias${cuando === 'hoy' ? ' hoy' : diasDesdeHoy(x.fecha) < 0 ? ' paso' : ''}">${esc(cuando)}</span>
      </button>
      ${enlaceFelicitar(x)}
    </div>`;
}

/**
 * «Hoy»: cumpleaños, aniversarios en el hotel y días 30/60/90 de hoy. El viernes, también los del fin de semana;
 * el lunes, también los del fin de semana que acaba de pasar. Si no hay nada, no sale.
 */
function seccionHoy(hotelId) {
  const v = ventanaHoy();
  const xs = eventosPersonas(v.desde, v.hasta, hotelId);
  if (!xs.length) return '';
  const d = parseISODate(hoyISO());
  const fecha = `${d.toLocaleDateString('es-ES', { weekday: 'long' })} ${d.getDate()} ${d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}`;
  const sub = `${fecha}${v.extra === 'finde' ? ' · y el fin de semana' : v.extra === 'finde-pasado' ? ' · y el fin de semana pasado' : ''}`;
  return `<section class="card sec hoy-per" aria-label="Hoy">
    <div class="sec-head"><h2>Hoy</h2><span class="sub">${esc(sub)}</span></div>
    ${xs.map((x) => filaEvento(x, hotelId)).join('')}
  </section>`;
}

/** «Esta semana» (de lunes a domingo): cumpleaños y aniversarios que no salen ya en «Hoy». */
function seccionSemana(hotelId) {
  const { lunes, domingo } = semanaDe();
  const v = ventanaHoy();
  const xs = eventosPersonas(lunes, domingo, hotelId).filter((x) => x.tipo !== 'hito' && (x.fecha < v.desde || x.fecha > v.hasta));
  if (!xs.length) return '';
  return `<section class="card sec aniv" aria-label="Esta semana">
    <div class="sec-head"><h2>Esta semana</h2><span class="sub">cumpleaños y aniversarios</span></div>
    ${xs
      .map(
        (x) => `<button class="rad-row ev-${x.tipo}" data-per="${esc(x.persona.id)}">
          ${avatarPersona(x.persona)}
          <span class="rad-main"><span class="nm">${esc(x.persona.data.nombre)}${estrella(x.persona)}</span><span class="m hoy-que">${icon(ICONO_EVENTO[x.tipo], 15)}${esc(queEvento(x, hotelId))}</span></span>
          <span class="dias">${esc(diaCorto(x.fecha))}</span>
        </button>`,
      )
      .join('')}
  </section>`;
}

/** Solo quien pasa de su umbral o no tiene ninguna interacción: la dirección primero (ver radarPersonas). */
function seccionRadar(hotelId) {
  const { toca, fuera, nunca, nuevos } = radarPersonas(hotelId);
  if (!personasDe(hotelId).length) return '';
  const abierto = desplegados.has(hotelId || '*');
  const visibles = abierto ? toca : toca.slice(0, MAX_RADAR);
  return `<section class="card sec sec-radar" aria-label="Sin contacto reciente">
    <div class="sec-head"><h2>Sin contacto reciente</h2><span class="sub">${esc(resumenRadar(fuera, nunca, nuevos) || 'Todo el mundo al día')}</span></div>
    ${visibles.map((x) => filaRadar(x, { conHotel: !hotelId })).join('')}
    ${
      toca.length > MAX_RADAR
        ? `<button class="link-btn rad-mas" data-radar="${esc(hotelId || '*')}" aria-expanded="${abierto}">${abierto ? 'Ver menos' : `Ver todos (${toca.length})`}${icon('chevron', 16)}</button>`
        : ''
    }
    <p class="hint">Umbral: ${UMBRAL_CONTACTO} días sin contacto; ${UMBRAL_CONTACTO_DIRECCION} con la dirección del hotel.</p>
  </section>`;
}

/** Despliega o recoge «Sin contacto reciente» y vuelve a pintar la vista. */
function alternarRadar(el, clave) {
  if (desplegados.has(clave)) desplegados.delete(clave);
  else desplegados.add(clave);
  renderPersonas(el);
  el.querySelector(`[data-radar="${clave}"]`)?.focus({ preventScroll: true });
}

/** Fila del directorio. Con un hotel (`hotelId`): su puesto en ese hotel y, si está en más, dónde más. */
function filaPersona(p, { hotelId = null, contacto = false }) {
  const ultima = interaccionesDe({ personaId: p.id })[0];
  const pend = tareasConPersona(p.id).length;
  const linea = hotelId ? [puestoDe(p.id, hotelId), tambienEn(p, hotelId)].filter(Boolean).join(' · ') : lineaPuestos(p.id);
  const buscar = [p.data.nombre, lineaPuestos(p.id), ...asignacionesActuales(p.id).map((a) => a.data.departamento)].join(' ');
  return `<button class="per-row" data-per="${esc(p.id)}" data-q="${esc(normal(buscar))}">
    ${avatarPersona(p)}
    <span class="per-main"><span class="nm">${esc(p.data.nombre)}${estrella(p)}</span>${linea ? `<span class="m">${esc(linea)}</span>` : ''}</span>
    <span class="per-side">
      ${contacto ? contactoDe(p) : ultima ? `<span class="m">${esc(fmtFecha(ultima.data.fecha))}</span>` : ''}
      ${pend ? `<span class="st open">${plural(pend, 'pendiente', 'pendientes')}</span>` : ''}
    </span>
  </button>`;
}

// ── Alta ────────────────────────────────────────────────────────────────────

const camposPuesto = (v = {}) => `
  <div class="two">
    <div class="field"><label for="pp-puesto">Puesto</label><input id="pp-puesto" class="input" value="${esc(v.puesto)}" autocomplete="off" placeholder="Jefa de recepción"></div>
    <div class="field"><label for="pp-dep">Departamento</label><input id="pp-dep" class="input" value="${esc(v.departamento)}" autocomplete="off" placeholder="Recepción"></div>
  </div>`;

/** Opciones de género (para el reporte de género; vacío = sin indicar). */
const opcionesGenero = (v = '') =>
  `<option value="">Sin indicar</option>${GENEROS.map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}`;

export function openNuevaPersona({ hotelId = hotelActualId() } = {}) {
  const d = dialog(
    'dlg-nueva-per',
    `<div class="dlg-head">
      <h2>Nueva persona</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <form class="dlg-body" novalidate>
      <div class="field"><label for="pp-nombre">Nombre y apellidos</label><input id="pp-nombre" class="input" autocomplete="off" required></div>
      <div class="field"><label for="pp-hotel">Hotel</label><select id="pp-hotel" class="input">${opcionesHotel(hotelId, { vacia: 'Sin hotel' })}</select></div>
      ${camposPuesto()}
      <div class="field"><label for="pp-desde">En este hotel y puesto desde</label><input id="pp-desde" class="input" type="date" value="${hoyISO()}"></div>
      <div class="field"><label for="pp-contacto">Contacto <span class="opt">(opcional)</span></label><input id="pp-contacto" class="input" autocomplete="off" placeholder="Teléfono o correo"></div>
      <div class="field"><label for="pp-genero">Género <span class="opt">(opcional)</span></label><select id="pp-genero" class="input">${opcionesGenero('')}</select></div>
      <div class="field">${campoNacimiento('pp-nacimiento', '', '(opcional, para su cumpleaños)')}</div>
      <div class="field"><label for="pp-antiguedad">Antigüedad en la compañía <span class="opt">(opcional, desde cuándo está)</span></label><input id="pp-antiguedad" class="input" type="date" min="1900-01-01" max="${hoyISO()}"></div>
      <p class="error" id="pp-err" role="alert"></p>
      <button class="btn primary" type="submit">Añadir persona</button>
    </form>`,
  );
  const $ = (s) => d.querySelector(s);
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = $('#pp-nombre').value.trim().replace(/\s+/g, ' ');
    if (!nombre) {
      $('#pp-err').textContent = 'Falta el nombre.';
      return;
    }
    const { v: nacimiento, estado } = leerNacimiento($('#pp-nacimiento'));
    if (estado !== 'ok') {
      $('#pp-err').textContent = estado === 'medias' ? 'Elige el día y el mes del cumpleaños (o ninguno).' : 'Revisa la fecha de nacimiento.';
      return;
    }
    const antiguedad = $('#pp-antiguedad').value;
    if (antiguedad && (antiguedad > hoyISO() || antiguedad < '1900-01-01')) {
      $('#pp-err').textContent = 'Revisa la antigüedad en la compañía.';
      return;
    }
    const repetida = personasDe(null).find((p) => p.data.nombre.localeCompare(nombre, 'es', { sensitivity: 'base' }) === 0);
    if (repetida && !$('#pp-err').dataset.avisado) {
      $('#pp-err').textContent = `Ya tienes a ${repetida.data.nombre}. Si es otra persona con el mismo nombre, pulsa otra vez «Añadir persona».`;
      $('#pp-err').dataset.avisado = '1';
      return;
    }
    const p = await save('persona', null, { nombre, contacto: $('#pp-contacto').value.trim(), contexto: '', genero: $('#pp-genero').value, nacimiento, antiguedad });
    if ($('#pp-hotel').value) {
      await save('asignacion', null, {
        personaId: p.id,
        hotelId: $('#pp-hotel').value,
        puesto: $('#pp-puesto').value.trim(),
        departamento: $('#pp-dep').value.trim(),
        desde: $('#pp-desde').value || hoyISO(),
        hasta: '',
      });
    }
    d.close();
    toast("Persona añadida");
  });
  $('#pp-nombre').focus();
}

// ── Ficha ───────────────────────────────────────────────────────────────────

export function openPersona(id) {
  const p = get(id);
  if (!p) return;
  const d = dialog(
    'dlg-per',
    `<div class="dlg-head per-head">
      <button class="icon-btn" data-per-editar aria-label="Editar sus datos" aria-pressed="false" title="Editar">${icon('edit')}</button>
      ${botonBorrar('Borrar a esta persona')}
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body per">
      <section class="per-editar" id="pf-editar" hidden aria-label="Sus datos">
        <div class="field"><label for="pf-nombre">Nombre y apellidos</label><input id="pf-nombre" class="input" value="${esc(p.data.nombre)}" autocomplete="off"><span class="saved" id="pf-nombre-st" aria-live="polite"></span></div>
        <div class="field"><label for="pf-contacto">Contacto</label><input id="pf-contacto" class="input" value="${esc(p.data.contacto)}" autocomplete="off" placeholder="Teléfono o correo"><span class="saved" id="pf-contacto-st" aria-live="polite"></span></div>
        <div class="field"><label for="pf-genero">Género</label><select id="pf-genero" class="input">${opcionesGenero(p.data.genero)}</select><span class="saved" id="pf-genero-st" aria-live="polite"></span></div>
        <div class="field">${campoNacimiento('pf-nacimiento', p.data.nacimiento || '')}<span class="saved" id="pf-nacimiento-st" aria-live="polite"></span></div>
        <div class="field"><label for="pf-antiguedad">Antigüedad en la compañía</label><input id="pf-antiguedad" class="input" type="date" min="1900-01-01" max="${hoyISO()}" value="${esc(p.data.antiguedad || '')}"><span class="saved" id="pf-antiguedad-st" aria-live="polite"></span></div>
        <div class="field"><label for="pf-contexto">Para recordar</label><textarea id="pf-contexto" class="input area" rows="3" placeholder="Lo que conviene recordar de esta persona">${esc(p.data.contexto)}</textarea><span class="saved" id="pf-contexto-st" aria-live="polite"></span></div>
        <label class="check"><input type="checkbox" id="pf-clave" ${p.data.clave ? 'checked' : ''}><span>Persona clave</span></label>
        <div class="row-btns"><button class="btn primary sm" type="button" data-per-hecho>Hecho</button></div>
      </section>
      <div id="pf-vivo"></div>
    </div>`,
  );
  d.setAttribute('aria-labelledby', 'per-titulo');
  const $ = (s) => d.querySelector(s);
  const campo = (k) =>
    bindAutosave($(`#pf-${k}`), $(`#pf-${k}-st`), async (v) => {
      if (k === 'nombre' && !v) return;
      await save('persona', id, { ...get(id).data, [k]: v });
    });
  ['nombre', 'contacto', 'contexto'].forEach(campo);
  $('#pf-genero').addEventListener('change', async (e) => {
    await save('persona', id, { ...get(id).data, genero: e.target.value });
    $('#pf-genero-st').textContent = 'Guardado';
  });
  // Cumpleaños (día y mes, sin año) y antigüedad (sin fechas futuras); vacía, se quita.
  ['nacimiento', 'antiguedad'].forEach((k) =>
    $(`#pf-${k}`).addEventListener('change', async (e) => {
      // El cumpleaños son dos desplegables: se guarda cuando están los dos.
      const n = k === 'nacimiento' ? leerNacimiento($('#pf-nacimiento')) : { v: e.target.value, estado: 'ok' };
      const v = n.v;
      if (n.estado === 'medias') {
        $(`#pf-${k}-st`).textContent = 'Elige día y mes';
        return;
      }
      const d = get(id).data;
      const mal = n.estado === 'mal' || (k === 'antiguedad' && v && (v > hoyISO() || v < '1900-01-01'));
      if (mal) {
        $(`#pf-${k}-st`).textContent = 'Fecha no válida';
        return;
      }
      await save('persona', id, { ...d, [k]: v });
      $(`#pf-${k}-st`).textContent = 'Guardado';
    }),
  );
  $('#pf-clave').addEventListener('change', async (e) => {
    await save('persona', id, { ...get(id).data, clave: e.target.checked });
    toast(e.target.checked ? 'Marcada como persona clave' : 'Ya no es persona clave');
  });
  // Se abre para leer; el lápiz muestra sus datos para cambiarlos (se guardan solos).
  const editar = (si, foco = '#pf-nombre') => {
    $('#pf-editar').hidden = !si;
    d.classList.toggle('editando', si);
    $('[data-per-editar]').setAttribute('aria-pressed', String(si));
    if (si) $(foco).focus();
  };

  const vivoEl = $('#pf-vivo');
  const estado = { puestoAbierto: !asignacionesActuales(id).length, todas: false };
  const pintar = () => pintarFichaViva(vivoEl, id, estado);
  pintar();
  const stop = vivo(vivoEl, pintar, subscribe);
  d.addEventListener('close', stop);
  vivoEl.addEventListener('toggle', (e) => e.target.matches('.per-puesto') && (estado.puestoAbierto = e.target.open), true);
  d.addEventListener('click', async (e) => {
    if (e.target.closest('[data-per-editar]')) return editar(d.querySelector('#pf-editar').hidden);
    if (e.target.closest('[data-per-hecho]')) return editar(false);
    if (e.target.closest('[data-per-recordar]')) return editar(true, '#pf-contexto');
    if (e.target.closest('[data-per-acceso]')) return abrirTodoDePersona(id);
    if (e.target.closest('[data-per-todas]')) {
      estado.todas = true;
      return pintar();
    }
    if (clicTarea(e, { abrirInteraccion: (x) => (d.close(), abrirInteraccion(x)) })) return;
    const it = e.target.closest('[data-int]');
    if (it) {
      d.close();
      abrirInteraccion(it.dataset.int);
      return;
    }
    const cambiar = e.target.closest('[data-cambiar]');
    if (cambiar) return openCambioHotel(id, cambiar.dataset.cambiar || null);
    if (e.target.closest('[data-otro-hotel]')) return openCambioHotel(id, null);
    if (e.target.closest('[data-nueva-int]')) {
      d.close();
      // El hotel elegido arriba si es uno de los suyos; si no, el de su puesto más reciente.
      const suyos = hotelesDe(id);
      openNuevaInteraccion({ hotelId: suyos.includes(hotelActualId()) ? hotelActualId() : suyos[0] || hotelActualId(), personaId: id });
      return;
    }
    const salida = e.target.closest('[data-salida]');
    if (salida) {
      const hid = salida.dataset.salida;
      const nombreHotel = get(hid)?.data.nombre || 'el hotel';
      const otros = hotelesDe(id).filter((h) => h !== hid).map((h) => get(h)?.data.nombre).filter(Boolean);
      const texto = `Se cierra su puesto en ${nombreHotel} con fecha de hoy. El histórico se conserva.${otros.length ? ` Sigue en ${otros.join(', ')}.` : ''}`;
      if (await confirmar({ titulo: `¿${get(id).data.nombre} ya no está en ${nombreHotel}?`, texto, si: 'Sí, ya no está' })) {
        for (const a of abiertasEn(id, hid)) await save('asignacion', a.id, { ...a.data, hasta: hoyISO() });
        toast('Puesto cerrado');
      }
      return;
    }
    if (e.target.closest('[data-borrar]') && (await borrarPersona(id))) d.close();
  });
}

// ── Ficha de persona ────────────────────────────────────────────────────────
// Cabecera con lo importante (puesto, hotel, último contacto frente a su umbral y cómo contactarla), «Para
// recordar», lo pendiente a su cargo, sus interacciones en una línea de tiempo y, plegado, hotel y puesto.

/** Correo y teléfono que se puedan tocar, sacados del campo «Contacto» (texto libre). */
export function enlacesContacto(texto) {
  const t = String(texto || '');
  const correo = t.match(/[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]+/)?.[0] || '';
  const tel = t.replace(correo, '').match(/\+?\d[\d\s.-]{7,}\d/)?.[0].replace(/[\s.-]/g, '') || '';
  return { correo, tel };
}

const mesAnio = (iso) => parseISODate(iso).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }).replace('.', '');
const COLOR_TIPO = { Individual: 'ind', Briefing: 'brief', Grupal: 'otro', Visita: 'vis' };

function cabeceraPersona(p, actuales) {
  const id = p.id;
  const hotel = (a) => get(a.data.hotelId)?.data.nombre || 'Hotel eliminado';
  let l1;
  let l2;
  if (actuales.length === 1) {
    const a = actuales[0];
    l1 = [fmtPuesto(a.data.puesto), fmtPuesto(a.data.departamento)].filter(Boolean).join(' · ') || 'Sin puesto';
    const nuevo = diasEnPuesto(id);
    l2 = `${hotel(a)}${a.data.desde ? ` · desde ${mesAnio(a.data.desde)}` : ''}${nuevo && nuevo.asignacion.id === a.id && nuevo.dias <= 90 ? ` · día ${nuevo.dias} de 90` : ''}`;
  } else if (actuales.length) {
    l1 = [...new Set(actuales.map((a) => fmtPuesto(a.data.puesto)).filter(Boolean))].join(' / ') || 'Sin puesto';
    l2 = actuales.map(hotel).join(', ');
  } else {
    l1 = 'Ahora no está en ningún hotel';
    l2 = '';
  }
  const { dias } = ultimoContacto(id);
  const umbral = umbralContacto(id);
  const tono = !actuales.length ? 'neutro' : dias == null || dias > umbral ? 'tarde' : 'ok';
  const estado = dias == null ? 'Todavía sin ninguna interacción' : dias === 0 ? 'Último contacto hoy' : `Último contacto ${hace(dias)}`;
  const { correo, tel } = enlacesContacto(p.data.contacto);
  const otroContacto = !correo && !tel && p.data.contacto ? p.data.contacto : '';
  const t = termometroDe(id);
  const { lunes, domingo } = semanaDe();
  const hoy = hoyISO();
  const aniv = aniversariosTodos(lunes, domingo)
    .filter((x) => x.persona.id === id)
    .map((x) => {
      const que = `${plural(x.anios, 'año', 'años')} en ${x.tipo === 'antig' ? 'la compañía' : get(x.hotelId)?.data.nombre || 'el hotel'}`;
      const dia = parseISODate(x.fecha).toLocaleDateString('es-ES', { weekday: 'long' });
      return x.fecha === hoy ? `Hoy cumple ${que}` : x.fecha < hoy ? `Cumplió ${que} el ${dia}` : `Cumple ${que} el ${dia}`;
    });
  const cumple = cumpleanos(lunes, domingo)
    .filter((x) => x.persona.id === id)
    .map((x) => {
      const dia = parseISODate(x.fecha).toLocaleDateString('es-ES', { weekday: 'long' });
      if (x.anios == null) return x.fecha === hoy ? 'Hoy es su cumpleaños' : x.fecha < hoy ? `Fue su cumpleaños el ${dia}` : `Su cumpleaños es el ${dia}`;
      return x.fecha === hoy ? `Hoy es su cumpleaños: ${x.anios} años` : x.fecha < hoy ? `Cumplió ${x.anios} años el ${dia}` : `Cumple ${x.anios} años el ${dia}`;
    });
  const nac = p.data.nacimiento ? fmtNacimiento(p.data.nacimiento, { conAnio: false }) : '';
  const anios = p.data.antiguedad ? edad(p.data.antiguedad) : null;
  const antig = p.data.antiguedad ? `En la compañía desde ${mesAnio(p.data.antiguedad)} · ${anios >= 1 ? plural(anios, 'año', 'años') : 'menos de un año'}` : '';
  return `<section class="per-hero">
      <div class="per-id">
        ${avatarPersona(p, 'xl')}
        <div class="per-id-tx">
          <h2 id="per-titulo">${esc(p.data.nombre)}${estrella(p)}</h2>
          <div class="per-pu">${esc(l1)}</div>
          ${l2 ? `<div class="m">${esc(l2)}</div>` : ''}
          ${nac ? `<div class="m per-nac" title="Cumpleaños">${icon('cake', 14)}<span>${esc(nac)}</span></div>` : ''}
          ${antig ? `<div class="m per-nac per-antig" title="Antigüedad en la compañía: ${esc(fmtFecha(p.data.antiguedad))}">${icon('medal', 14)}<span>${esc(antig)}</span></div>` : ''}
          ${[...cumple, ...aniv].map((a) => `<div class="per-aniv">${esc(a)}</div>`).join('')}
        </div>
      </div>
      <div class="per-estado">
        <span class="estado ${tono}"><i aria-hidden="true"></i>${esc(estado)}</span>
        ${t ? termo(t.valor, hace(t.dias), 'estado') : ''}
        ${actuales.length ? `<span class="m" title="Días sin contacto a partir de los cuales sale en «A quién te toca ver»">umbral ${umbral}</span>` : ''}
      </div>
      <div class="per-acc">
        <button class="btn olive" data-nueva-int>${icon('plus', 18)}Interacción</button>
        ${correo ? `<a class="btn ghost" href="mailto:${esc(correo)}" title="${esc(correo)}" aria-label="Correo a ${esc(correo)}">${icon('mail', 18)}<span class="per-acc-tx">Correo</span></a>` : ''}
        ${tel ? `<a class="btn ghost" href="tel:${esc(tel)}" title="${esc(tel)}" aria-label="Llamar al ${esc(tel)}">${icon('phone', 18)}<span class="per-acc-tx">Llamar</span></a>` : ''}
      </div>
      ${otroContacto ? `<p class="m per-contacto">${esc(otroContacto)}</p>` : ''}
    </section>`;
}

/**
 * De qué fue, en una línea: el primer párrafo de la nota; sin nota, la primera tarea que salió de ella (y cuántas
 * más). Sin nada, nada.
 */
function resumenInt(i) {
  const nota = notasDe(i.id).map((n) => (n.data.texto || '').trim()).find(Boolean);
  if (nota) return { txt: nota.split(/\n+/)[0].trim() };
  const ts = tareasDe(i.id).filter((t) => (t.data.descripcion || '').trim());
  if (!ts.length) return null;
  return { tarea: true, txt: `Tarea: ${ts[0].data.descripcion.trim()}${ts.length > 1 ? ` (y ${plural(ts.length - 1, 'tarea más', 'tareas más')})` : ''}` };
}

function lineaTiempo(ints, todas) {
  const MAX = 8;
  const xs = todas ? ints : ints.slice(0, MAX);
  return `<div class="per-tl">
      ${xs
        .map((i) => {
          const tipo = tipoInteraccion(i.data.tipo);
          const resumen = resumenInt(i);
          return `<button class="mini-int tl-it ${COLOR_TIPO[tipo] || 'otro'}" data-int="${esc(i.id)}">
              <span>${esc(fmtFecha(i.data.fecha))} · ${esc(tipo)}${i.data.termometro ? ` · ${termo(i.data.termometro, '', 'tx')}` : ''}</span>
              <strong>${esc(tituloInteraccion(i))}</strong>
              ${resumen ? `<span class="tl-nota${resumen.tarea ? ' tl-tarea' : ''}">${esc(resumen.txt)}</span>` : ''}
            </button>`;
        })
        .join('')}
    </div>
    ${ints.length > xs.length ? `<button class="link-btn" data-per-todas>Ver las ${ints.length}</button>` : ''}`;
}

function pintarFichaViva(el, id, estado = { puestoAbierto: false, todas: false }) {
  const p = get(id);
  if (!p) return;
  const actuales = asignacionesActuales(id);
  const historial = asignacionesDe(id).filter((a) => a.data.hasta);
  const ints = interaccionesDe({ personaId: id });
  const tareas = tareasConPersona(id);
  const periodo = (a) => `${a.data.desde ? `desde ${fmtFecha(a.data.desde)}` : ''}${a.data.hasta ? ` hasta ${fmtFecha(a.data.hasta)}` : ''}`.trim();
  const varios = actuales.length > 1;
  el.innerHTML = `
    ${cabeceraPersona(p, actuales)}
    ${
      p.data.contexto
        ? `<section class="per-recordar"><span class="lbl-rec">Para recordar</span><p>${esc(p.data.contexto)}</p></section>`
        : '<button class="link-btn per-recordar-vacio" data-per-recordar>' + icon('plus', 16) + 'Añade lo que conviene recordar</button>'
    }
    ${tareas.length ? `<section class="block per-pend"><h3>Pendiente · ${tareas.length}</h3>${tareas.map((t) => filaTarea(t, { conHotel: true })).join('')}</section>` : ''}
    <section class="block per-ints">
      <div class="sec-head"><h3>Interacciones${ints.length ? ` · ${ints.length}` : ''}</h3><button class="link-btn" data-nueva-int>${icon('plus', 16)}Nueva</button></div>
      ${ints.length ? lineaTiempo(ints, estado.todas) : '<p class="hint">Todavía sin interacciones.</p>'}
    </section>
    <details class="per-puesto" ${estado.puestoAbierto ? 'open' : ''}>
      <summary><span class="per-puesto-t">${varios ? `Hoteles y puestos · ${actuales.length}` : 'Hotel y puesto'}</span><span class="m">${actuales.length ? 'Cambiar · Ya no está' : 'Asignar'}</span>${icon('chevron', 18)}</summary>
      <div class="block">
      ${
        actuales.length
          ? actuales
              .map(
                (a) => `<div class="puesto">
                  <strong>${esc(get(a.data.hotelId)?.data.nombre || 'Hotel eliminado')}</strong>
                  <span>${esc([fmtPuesto(a.data.puesto), fmtPuesto(a.data.departamento)].filter(Boolean).join(' · ') || 'Sin puesto')}</span>
                  <span class="m">${esc(periodo(a))}</span>
                  <span class="row-btns">
                    <button class="btn ghost sm" data-cambiar="${esc(a.id)}">${icon('swap', 16)}${varios ? 'Cambiar' : 'Cambiar de hotel o puesto'}</button>
                    <button class="btn ghost sm" data-salida="${esc(a.data.hotelId)}">${varios ? 'Ya no está aquí' : 'Ya no está'}</button>
                  </span>
                </div>`,
              )
              .join('')
          : '<p class="hint">Ahora mismo no está en ningún hotel.</p>'
      }
      <div class="row-btns">
        <button class="btn ghost sm" data-otro-hotel>${icon('plus', 16)}${actuales.length ? 'Añadir otro hotel' : 'Asignar a un hotel'}</button>
      </div>
      ${actuales.length === 1 ? '<p class="hint">¿Lleva también otro hotel (cluster) o un departamento en otro hotel? «Añadir otro hotel» lo suma sin cerrar este.</p>' : ''}
      ${
        historial.length
          ? `<div class="historial"><h4>Antes</h4>${historial
              .map((a) => `<div class="hist-row"><span>${esc(get(a.data.hotelId)?.data.nombre || 'Hotel eliminado')} · ${esc([fmtPuesto(a.data.puesto), fmtPuesto(a.data.departamento)].filter(Boolean).join(' · ') || 'Sin puesto')}</span><span class="m">${esc(periodo(a))}</span></div>`)
              .join('')}</div>`
          : ''
      }
      </div>
    </details>
    <button class="link-btn per-acceso" type="button" data-per-acceso>${icon('shield', 16)}Todo lo de esta persona</button>`;
}

/**
 * Cambio de hotel o de puesto (`asgId`: el puesto que cambia, que se cierra y deja paso al nuevo) o, sin
 * `asgId`, otro hotel más: se suma a los que ya tiene sin cerrar ninguno (cluster, o un departamento en otro hotel).
 */
function openCambioHotel(personaId, asgId = null) {
  const actual = asgId ? get(asgId) : null;
  const suyos = hotelesDe(personaId);
  const otros = suyos.filter((h) => h !== actual?.data.hotelId);
  const nombres = (hs) => hs.map((h) => get(h)?.data.nombre).filter(Boolean).join(', ');
  const titulo = actual ? 'Cambio de hotel o puesto' : suyos.length ? 'Añadir otro hotel' : 'Asignar a un hotel';
  const porDefecto = actual?.data.hotelId || (!suyos.includes(hotelActualId()) ? hotelActualId() : null);
  const d = dialog(
    'dlg-cambio',
    `<div class="dlg-head">
      <h2>${titulo}</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <form class="dlg-body" novalidate>
      <div class="field"><label for="pp-hotel">Hotel</label><select id="pp-hotel" class="input">${opcionesHotel(porDefecto, { vacia: 'Elige el hotel' })}</select></div>
      ${camposPuesto(actual?.data || (suyos.length ? { puesto: asignacionActual(personaId)?.data.puesto } : {}))}
      <div class="field"><label for="pp-desde">Desde</label><input id="pp-desde" class="input" type="date" value="${hoyISO()}"></div>
      ${
        actual
          ? `<p class="hint">Su puesto en ${esc(get(actual.data.hotelId)?.data.nombre || 'el hotel')} se cierra con esta fecha y queda en el histórico.${otros.length ? ` Sigue también en ${esc(nombres(otros))}.` : ''}</p>`
          : suyos.length
            ? `<p class="hint">Se suma a lo que ya lleva: sigue en ${esc(nombres(suyos))}.</p>`
            : ''
      }
      <p class="error" id="pp-err" role="alert"></p>
      <button class="btn primary" type="submit">${actual ? 'Guardar cambio' : suyos.length ? 'Añadir hotel' : 'Guardar'}</button>
    </form>`,
  );
  const $ = (s) => d.querySelector(s);
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const hotelId = $('#pp-hotel').value;
    const desde = $('#pp-desde').value || hoyISO();
    const err = !hotelId
      ? 'Elige el hotel.'
      : otros.includes(hotelId)
        ? `Ya está en ${get(hotelId)?.data.nombre}: cambia ese puesto desde su ficha.`
        : actual?.data.desde && desde < actual.data.desde
          ? `La fecha no puede ser anterior al inicio del puesto actual (${fmtFecha(actual.data.desde)}).`
          : '';
    $('#pp-err').textContent = err;
    if (err) return;
    if (actual) for (const a of abiertasEn(personaId, actual.data.hotelId)) await save('asignacion', a.id, { ...a.data, hasta: desde });
    await save('asignacion', null, { personaId, hotelId, puesto: $('#pp-puesto').value.trim(), departamento: $('#pp-dep').value.trim(), desde, hasta: '' });
    d.close();
    toast(actual ? 'Cambio guardado' : suyos.length ? `Ahora también en ${get(hotelId)?.data.nombre}` : 'Hotel asignado');
  });
}
