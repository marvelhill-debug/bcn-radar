// Reportes (icono de arriba, junto a la ruedecita): situación a hoy, actividad semanal, actividad mensual y género.
// Vista previa con el periodo (flechas; «A hoy» y «Género» son de hoy), el ámbito (un hotel o todos), «Imprimir o
// PDF», «Copiar texto» y, en el móvil, «Compartir». Con un hotel, el logo de su marca arriba a la derecha (también al
// imprimir o en PDF; el texto copiado no lleva imágenes). «Configurar» enseña las secciones de cada reporte para marcarlas
// (y, en el de género, el objetivo); viaja al sincronizar.

import { get, getMeta, subscribe } from '../core/store.js';
import { hoteles, marcaDe } from '../core/consultas.js';
import { esImagen } from '../core/imagenes.js';
import { hotelActualId } from '../contexto.js';
import {
  REPORTES, SECCIONES, PRIVADAS, SIN_PERIODO, configReporte, ponerSeccion, reporteDeSerie, esDeSerie, periodo, moverPeriodo,
  reporte, textoReporte, mesDe, objetivoGenero, ponerObjetivoGenero,
} from '../core/reportes.js';
import { esc, icon, logo, dialog, toast, hoyISO, fmtFecha, imprimirPagina } from '../ui.js';
import { esEscritorio } from './comun.js';
import { htmlGrafico, miniBarras } from './reportes-graficos.js';
import { openAnio } from './estreno.js';
import { anioPorDefecto } from '../core/anio.js';
import { VERSION_CORTA } from '../core/version.js';
import { PIE_CONFIDENCIAL } from '../core/schema.js';

const LS_TIPO = 'bcn-rep-tipo';
/** Lo que se guardó con otro nombre (el resumen de hotel es ahora «A hoy»). */
const ANTES = { hotel: 'hoy' };
const ls = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* sin localStorage */
    }
  },
};

/** Abre los reportes. `tipo`: 'hoy', 'semanal', 'mensual' o 'genero' (si no, el último que viste; de serie, el semanal). */
export function openReportes({ tipo } = {}) {
  const ctx = hotelActualId();
  const existe = (k) => REPORTES.some(([r]) => r === k);
  const guardado = ANTES[ls.get(LS_TIPO)] || ls.get(LS_TIPO);
  const st = {
    tipo: existe(tipo) ? tipo : existe(guardado) ? guardado : 'semanal',
    semana: hoyISO(),
    mes: mesDe(),
    ambito: ctx || '', // '' = todos los hoteles
    config: false,
  };
  const d = dialog(
    'dlg-reportes',
    `<div class="dlg-head rep-head">
      <h2>${icon('report', 22)}Reportes</h2>
      <button class="btn ghost sm rep-anio" type="button" data-rep-anio aria-label="Tu ${anioPorDefecto()} en BCN Radar">${icon('star', 18)}<span>Tu ${anioPorDefecto()}</span></button>
      <button class="btn ghost sm" type="button" data-rep-config aria-pressed="false">${icon('gear', 18)}Configurar</button>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body rep-body">
      <div class="seg rep-tipos" role="radiogroup" aria-label="Reporte">
        ${REPORTES.map(([k, l]) => `<label><input type="radio" name="rep-tipo" value="${k}"><span>${l}</span></label>`).join('')}
      </div>
      <div class="rep-barra">
        <div class="rep-periodo">
          <button class="icon-btn" type="button" data-rep-mover="-1" aria-label="Periodo anterior">${icon('back', 20)}</button>
          <span id="rep-periodo" aria-live="polite"></span>
          <button class="icon-btn" type="button" data-rep-mover="1" aria-label="Periodo siguiente">${icon('next', 20)}</button>
        </div>
        <label class="rep-ambito"><span class="sr" id="rep-ambito-l"></span><select id="rep-ambito" class="input"></select></label>
      </div>
      <div class="rep-acciones">
        <button class="btn olive sm" type="button" data-rep-imprimir>${icon('print', 18)}Imprimir o PDF</button>
        <button class="btn ghost sm" type="button" data-rep-copiar>${icon('copy', 18)}Copiar texto</button>
        <button class="btn ghost sm" type="button" data-rep-compartir hidden>${icon('share', 18)}Compartir</button>
      </div>
      <section class="rep-config card" id="rep-config" hidden aria-label="Qué sale en el reporte"></section>
      <article class="rep-doc" id="rep-doc" aria-label="Vista previa del reporte"></article>
    </div>`,
  );
  d.classList.add('full', 'reportes');
  const $ = (s) => d.querySelector(s);
  $('[data-rep-compartir]').hidden = !(navigator.share && !esEscritorio());

  const ref = () => (st.tipo === 'semanal' ? st.semana : st.tipo === 'mensual' ? st.mes : hoyISO());
  const modelo = () => reporte(st.tipo, { ref: ref(), hotelId: st.ambito || null });

  const pintar = () => {
    d.querySelectorAll('input[name="rep-tipo"]').forEach((r) => (r.checked = r.value === st.tipo));
    const per = periodo(st.tipo, ref());
    const fijo = SIN_PERIODO.has(st.tipo);
    $('#rep-periodo').textContent = per.etiqueta;
    d.querySelectorAll('[data-rep-mover]').forEach((b) => (b.hidden = fijo));
    $('[data-rep-mover="1"]').disabled = per.actual || per.futuro;
    // Ámbito: todos los hoteles o uno (si el que estaba ya no existe, todos).
    const hs = hoteles();
    if (st.ambito && !hs.some((h) => h.id === st.ambito)) st.ambito = '';
    const sel = $('#rep-ambito');
    $('#rep-ambito-l').textContent = 'Hoteles';
    sel.innerHTML = '<option value="">Todos los hoteles</option>' + hs.map((h) => `<option value="${esc(h.id)}">${esc(h.data.nombre)}</option>`).join('');
    sel.value = st.ambito;
    pintarConfig();
    pintarDoc();
  };

  const pintarDoc = () => {
    $('#rep-doc').innerHTML = htmlReporte(modelo(), getMeta('author') || '', { botones: true });
  };

  const pintarConfig = () => {
    const c = $('#rep-config');
    c.hidden = !st.config;
    $('[data-rep-config]').setAttribute('aria-pressed', String(st.config));
    if (!st.config) return;
    const cfg = configReporte(st.tipo);
    const nombre = REPORTES.find(([k]) => k === st.tipo)[1].toLowerCase();
    c.innerHTML = `
      <h3>Qué sale en el reporte ${esc(nombre)}</h3>
      <div class="rep-checks">${SECCIONES[st.tipo]
        .map(
          ([id, l]) =>
            `<label class="check"><input type="checkbox" data-rep-sec="${id}" ${cfg[id] ? 'checked' : ''}><span>${esc(l)}${PRIVADAS.has(id) ? ' <small class="rep-priv">Solo para ti</small>' : ''}</span></label>`,
        )
        .join('')}</div>
      ${
        st.tipo === 'genero'
          ? `<div class="field rep-obj"><label for="rep-objetivo">Objetivo de mujeres en dirección, jefaturas y cada departamento</label>
              <span class="rep-obj-in"><input id="rep-objetivo" class="input" type="number" inputmode="numeric" min="0" max="100" step="1" value="${objetivoGenero()}"><span>%</span></span></div>`
          : ''
      }
      <p class="hint">Se guarda solo y viaja a tus otros dispositivos al sincronizar.</p>
      <div class="row-btns">
        <button class="btn ghost sm" type="button" data-rep-serie ${esDeSerie(st.tipo) ? 'disabled' : ''}>Volver a lo de serie</button>
        <button class="btn primary sm" type="button" data-rep-hecho>Hecho</button>
      </div>`;
  };

  d.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.name === 'rep-tipo') {
      st.tipo = t.value;
      ls.set(LS_TIPO, st.tipo);
      pintar();
    } else if (t.id === 'rep-ambito') {
      st.ambito = t.value;
      pintarDoc();
    } else if (t.id === 'rep-objetivo') {
      if (t.value === '' || Number.isNaN(Number(t.value))) t.value = objetivoGenero();
      else await ponerObjetivoGenero(t.value);
    } else if (t.dataset.repSec) {
      await ponerSeccion(st.tipo, t.dataset.repSec, t.checked);
    }
  });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-rep-anio')) return openAnio();
    if (b.dataset.repMover) {
      const n = Number(b.dataset.repMover);
      const nuevo = moverPeriodo(st.tipo, ref(), n);
      if (st.tipo === 'semanal') st.semana = nuevo;
      else st.mes = nuevo;
      pintar();
    } else if (b.hasAttribute('data-rep-config')) {
      st.config = !st.config;
      pintarConfig();
      if (st.config) $('#rep-config').scrollIntoView({ block: 'nearest' });
    } else if (b.hasAttribute('data-rep-hecho')) {
      st.config = false;
      pintarConfig();
    } else if (b.hasAttribute('data-rep-serie')) {
      await reporteDeSerie(st.tipo);
      toast('Reporte como viene de serie');
    } else if (b.hasAttribute('data-rep-imprimir')) imprimir(modelo());
    else if (b.hasAttribute('data-rep-copiar')) copiar(modelo());
    else if (b.dataset.repCopiarSec) copiar(modelo(), b.dataset.repCopiarSec);
    else if (b.hasAttribute('data-rep-compartir')) compartir(modelo());
  });

  pintar();
  // Si cambian los datos (o la configuración llega de otro dispositivo), la vista previa se pone al día.
  const parar = subscribe((x) => {
    if (x.meta || x.ui) return;
    const foco = document.activeElement?.dataset?.repSec;
    const enObjetivo = document.activeElement?.id === 'rep-objetivo';
    pintar();
    if (foco) d.querySelector(`[data-rep-sec="${foco}"]`)?.focus();
    if (enObjetivo) d.querySelector('#rep-objetivo')?.focus();
  });
  d.addEventListener('close', parar);
  return d;
}

// ── Página ──────────────────────────────────────────────────────────────────

const celda = (c) => (typeof c === 'object' && c ? `<td class="${esc(c.cls || '')}">${esc(c.v)}</td>` : `<td>${esc(c ?? '')}</td>`);

/** En papel (imprimir o PDF), las bolitas de las personas no llevan el color de su semáforo. */
const sinColor = (b) => ({
  ...b,
  items: b.items?.map((x) => ({ ...x, v: '' })),
  filas: b.filas?.map((f) => (f.personas ? { ...f, personas: f.personas.map((p) => ({ ...p, v: '' })) } : f)),
});
/** Las frases de «Necesitan apoyo», sin nombres. */
const fraseAnon = (b) => ({ ...b, items: b.items.map((x) => (x.bAnon ? { ...x, b: x.bAnon, txt: x.txtAnon || '', acc: '' } : x)) });

/**
 * Un bloque. En papel, lo que lleva versión sin nombres (`anon`) sale así; en pantalla, sale con nombres y,
 * debajo, cómo saldrá al copiar o imprimir.
 */
function htmlBloque(b0, papel = false) {
  if (b0.anon) {
    if (papel) return htmlBloque1(b0.anon);
    const a = b0.anon.items?.[0];
    return `${htmlBloque1(b0)}<p class="rep-anon solo-pantalla">${icon('lock', 14)}<span>Al copiar o imprimir, sin nombres: «${esc(a ? `${a.txt}${a.meta ? ` — ${a.meta}` : ''}` : '')}»</span></p>`;
  }
  if (papel && (b0.t === 'gente' || b0.t === 'porhotel')) return htmlBloque1(sinColor(b0));
  if (papel && b0.t === 'frases') return htmlBloque1(fraseAnon(b0));
  return htmlBloque1(b0);
}

function htmlBloque1(b) {
  switch (b.t) {
    case 'sub':
      return `<h4>${esc(b.txt)}</h4>`;
    case 'nada':
      return `<p class="rep-nada">${esc(b.txt)}</p>`;
    case 'nota':
      return `<p class="rep-nota">${esc(b.txt)}</p>`;
    case 'kv':
      return `<dl class="rep-kv">${b.items.map(([k, v, cls]) => `<div><dt>${esc(k)}</dt> <dd${cls ? ` class="${esc(cls)}"` : ''}>${esc(v)}</dd></div> `).join('')}</dl>`;
    case 'cifras':
      return `<div class="rep-cifras">${b.items
        .map((x) => `<div class="rep-cifra"><b>${esc(x.v)}</b> <span>${esc(x.l)}</span>${x.d ? ` <small class="d s${x.d.signo}">${esc(`${x.d.txt} ${x.d.vs}`)}</small>` : ''}${x.serie ? miniBarras(x.serie) : ''}</div> `)
        .join('')}</div>`;
    case 'lista':
      return `<ul class="rep-lista">${b.items
        .map((x) => `<li class="${esc(x.cls || '')}"><span class="t">${esc(x.txt)}</span>${x.meta ? ` <span class="m">${esc(x.meta)}</span>` : ''}${x.sub ? ` <span class="s">${esc(x.sub)}</span>` : ''}</li> `)
        .join('')}</ul>`;
    case 'tabla':
      return `<div class="rep-tabla-w"><table class="rep-tabla${b.num ? ' num' : ''}"><thead><tr>${b.cab.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${b.filas
        .map((f) => `<tr><th scope="row">${esc(typeof f[0] === 'object' ? f[0].v : f[0])}</th>${f.slice(1).map(celda).join('')}</tr>`)
        .join('')}</tbody></table></div>`;
    default:
      return htmlGrafico(b) ?? '';
  }
}

/** Secciones que se pueden copiar solas (con bolitas de colores, para WhatsApp o Teams). */
const COPIABLES = new Set(['animo']);

/** Logo de la marca del hotel del reporte, en su placa blanca (con todos los hoteles, o sin logo, nada). */
function logoMarcaReporte(m) {
  const marca = m.hotelId ? marcaDe(get(m.hotelId)) : null;
  return esImagen(marca?.data.logo) ? `<span class="placa rep-logo"><img src="${esc(marca.data.logo)}" alt="Logo de ${esc(marca.data.nombre)}"></span>` : '';
}

/** El reporte como página (la vista previa y lo que se imprime). */
export function htmlReporte(m, firma = '', { botones = false, papel = false } = {}) {
  const cuerpo = m.secciones.length
    ? m.secciones
        .map(
          (s) => `<section class="rep-sec" data-sec="${esc(s.id)}">
            <h3>${esc(s.titulo)}${s.privado ? ' <span class="rep-priv">Solo para ti</span>' : ''}${
              botones && COPIABLES.has(s.id) ? `<button class="btn ghost xs rep-copiar-sec" type="button" data-rep-copiar-sec="${esc(s.id)}">${icon('copy', 16)}Copiar</button>` : ''
            }</h3>
            ${s.bloques.map((b) => htmlBloque(b, papel)).join('\n')}
          </section>`,
        )
        .join('')
    : '<p class="rep-nada">No hay ninguna sección marcada. Elígelas en «Configurar».</p>';
  const placa = logoMarcaReporte(m);
  return `<header class="rep-doc-head${placa ? ' con-logo' : ''}">
      <div class="rep-marca">${logo(18)}<span>BCN Radar</span></div>
      <h1>${esc(m.titulo)}</h1>
      <p class="rep-sub">${esc(m.sub)}</p>
      ${placa}
    </header>
    ${cuerpo}
    <footer class="rep-pie"><span>BCN Radar ${esc(VERSION_CORTA)} · ${esc(fmtFecha(hoyISO()))}${firma ? ` · ${esc(firma)}` : ''}</span><span class="rep-conf">${icon('lock', 13)}${esc(PIE_CONFIDENCIAL)}</span></footer>`;
}

// ── Imprimir, copiar y compartir ────────────────────────────────────────────

/**
 * Imprimir (o guardar como PDF desde el diálogo de imprimir): la página del reporte va a una capa propia y el resto
 * de la app se esconde al imprimir. El título del documento es el nombre que propone el PDF.
 */
function imprimir(m) {
  imprimirPagina(`<article class="rep-doc impreso">${htmlReporte(m, getMeta('author') || '', { papel: true })}</article>`, `BCN Radar · ${m.titulo} · ${m.periodo.etiqueta}`);
}

async function copiar(m, seccion = '') {
  const texto = textoReporte(m, { autor: getMeta('author') || '', seccion });
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: texto });
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0';
    document.getElementById('dlg-reportes')?.append(ta);
    ta.select();
    const ok = document.execCommand?.('copy');
    ta.remove();
    if (!ok) return toast('No se ha podido copiar. Prueba con «Imprimir o PDF».', { kind: 'error' });
  }
  toast(seccion ? 'Copiado con bolitas: pégalo en WhatsApp o en Teams' : 'Copiado: pégalo en un correo o en Teams');
}

async function compartir(m) {
  try {
    await navigator.share({ title: `${m.titulo} · ${m.periodo.etiqueta}`, text: textoReporte(m, { autor: getMeta('author') || '' }) });
  } catch (e) {
    if (e?.name !== 'AbortError') toast('No se ha podido compartir. Prueba con «Copiar texto».', { kind: 'error' });
  }
}
