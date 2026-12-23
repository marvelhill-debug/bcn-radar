// Reportes (icono de arriba, junto a la ruedecita): resumen de un hotel, actividad semanal y actividad mensual.
// Vista previa con el periodo (flechas), el ámbito (un hotel o todos), «Imprimir o PDF», «Copiar texto» y, en el
// móvil, «Compartir». «Configurar» enseña las secciones de cada reporte para marcarlas (viajan al sincronizar).

import { getMeta, subscribe } from '../core/store.js';
import { hoteles } from '../core/consultas.js';
import { hotelActualId } from '../contexto.js';
import {
  REPORTES, SECCIONES, PRIVADAS, configReporte, ponerSeccion, reporteDeSerie, esDeSerie, periodo, moverPeriodo,
  reporte, textoReporte, mesDe,
} from '../core/reportes.js';
import { esc, icon, logo, dialog, toast, hoyISO, fmtFecha } from '../ui.js';
import { esEscritorio } from './comun.js';
import { esCentro } from '../core/schema.js';

const LS_TIPO = 'bcn-rep-tipo';
const LS_HOTEL = 'bcn-rep-hotel';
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

/** Abre los reportes. `tipo`: 'hotel', 'semanal' o 'mensual' (si no, el último que viste; de serie, el semanal). */
export function openReportes({ tipo } = {}) {
  const ctx = hotelActualId();
  const st = {
    tipo: REPORTES.some(([k]) => k === tipo) ? tipo : REPORTES.some(([k]) => k === ls.get(LS_TIPO)) ? ls.get(LS_TIPO) : 'semanal',
    semana: hoyISO(),
    mes: mesDe(),
    hotelId: ctx || ls.get(LS_HOTEL) || null, // el del resumen de hotel
    ambito: ctx || '', // el de la actividad: '' = todos los hoteles
    config: false,
  };
  const d = dialog(
    'dlg-reportes',
    `<div class="dlg-head rep-head">
      <h2>${icon('report', 22)}Reportes</h2>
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

  const ref = () => (st.tipo === 'semanal' ? st.semana : st.mes);
  const hotelDelResumen = () => {
    const hs = hoteles();
    // Sin hotel elegido, el primero que se visita (el centro de operaciones, solo si no hay otro).
    if (!hs.some((h) => h.id === st.hotelId)) st.hotelId = (hs.find((h) => !esCentro(h)) || hs[0])?.id || null;
    return st.hotelId;
  };
  const modelo = () => reporte(st.tipo, { ref: ref(), hotelId: st.tipo === 'hotel' ? hotelDelResumen() : st.ambito || null });

  const pintar = () => {
    d.querySelectorAll('input[name="rep-tipo"]').forEach((r) => (r.checked = r.value === st.tipo));
    const per = periodo(st.tipo, ref());
    $('#rep-periodo').textContent = per.etiqueta;
    $('[data-rep-mover="1"]').disabled = per.actual || per.futuro;
    // Ámbito: en el resumen, qué hotel; en la actividad, todos o uno.
    const hs = hoteles();
    const sel = $('#rep-ambito');
    const esHotel = st.tipo === 'hotel';
    $('#rep-ambito-l').textContent = esHotel ? 'Hotel' : 'Hoteles';
    const valor = esHotel ? hotelDelResumen() || '' : st.ambito;
    sel.innerHTML = (esHotel ? '' : '<option value="">Todos los hoteles</option>') + hs.map((h) => `<option value="${esc(h.id)}">${esc(h.data.nombre)}</option>`).join('');
    sel.value = valor;
    sel.disabled = esHotel && !hs.length;
    pintarConfig();
    pintarDoc();
  };

  const pintarDoc = () => {
    const doc = $('#rep-doc');
    if (st.tipo === 'hotel' && !hotelDelResumen()) {
      doc.innerHTML = `<p class="rep-nada">Añade un hotel para ver su resumen.</p>`;
      return;
    }
    doc.innerHTML = htmlReporte(modelo(), getMeta('author') || '');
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
      if (st.tipo === 'hotel') {
        st.hotelId = t.value;
        ls.set(LS_HOTEL, t.value);
      } else st.ambito = t.value;
      pintarDoc();
    } else if (t.dataset.repSec) {
      await ponerSeccion(st.tipo, t.dataset.repSec, t.checked);
    }
  });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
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
    else if (b.hasAttribute('data-rep-compartir')) compartir(modelo());
  });

  pintar();
  // Si cambian los datos (o la configuración llega de otro dispositivo), la vista previa se pone al día.
  const parar = subscribe((x) => {
    if (x.meta || x.ui) return;
    const foco = document.activeElement?.dataset?.repSec;
    pintar();
    if (foco) d.querySelector(`[data-rep-sec="${foco}"]`)?.focus();
  });
  d.addEventListener('close', parar);
  return d;
}

// ── Página ──────────────────────────────────────────────────────────────────

const celda = (c) => (typeof c === 'object' && c ? `<td class="${esc(c.cls || '')}">${esc(c.v)}</td>` : `<td>${esc(c ?? '')}</td>`);

function htmlBloque(b) {
  switch (b.t) {
    case 'sub':
      return `<h4>${esc(b.txt)}</h4>`;
    case 'nada':
      return `<p class="rep-nada">${esc(b.txt)}</p>`;
    case 'nota':
      return `<p class="rep-nota">${esc(b.txt)}</p>`;
    case 'kv':
      return `<dl class="rep-kv">${b.items.map(([k, v]) => `<div><dt>${esc(k)}</dt> <dd>${esc(v)}</dd></div> `).join('')}</dl>`;
    case 'cifras':
      return `<div class="rep-cifras">${b.items
        .map((x) => `<div class="rep-cifra"><b>${esc(x.v)}</b> <span>${esc(x.l)}</span>${x.d ? ` <small class="d s${x.d.signo}">${esc(`${x.d.txt} ${x.d.vs}`)}</small>` : ''}</div> `)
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
      return '';
  }
}

/** El reporte como página (la vista previa y lo que se imprime). */
export function htmlReporte(m, firma = '') {
  const cuerpo = m.secciones.length
    ? m.secciones
        .map(
          (s) => `<section class="rep-sec" data-sec="${esc(s.id)}">
            <h3>${esc(s.titulo)}${s.privado ? ' <span class="rep-priv">Solo para ti</span>' : ''}</h3>
            ${s.bloques.map(htmlBloque).join('\n')}
          </section>`,
        )
        .join('')
    : '<p class="rep-nada">No hay ninguna sección marcada. Elígelas en «Configurar».</p>';
  return `<header class="rep-doc-head">
      <div class="rep-marca">${logo(18)}<span>BCN Radar</span></div>
      <h1>${esc(m.titulo)}</h1>
      <p class="rep-sub">${esc(m.sub)}</p>
    </header>
    ${cuerpo}
    <footer class="rep-pie">BCN Radar · ${esc(fmtFecha(hoyISO()))}${firma ? ` · ${esc(firma)}` : ''}</footer>`;
}

// ── Imprimir, copiar y compartir ────────────────────────────────────────────

/**
 * Imprimir (o guardar como PDF desde el diálogo de imprimir): la página del reporte va a una capa propia y el resto
 * de la app se esconde al imprimir. El título del documento es el nombre que propone el PDF.
 */
function imprimir(m) {
  let raiz = document.getElementById('print-root');
  if (!raiz) {
    raiz = document.createElement('div');
    raiz.id = 'print-root';
    document.body.append(raiz);
  }
  raiz.innerHTML = `<article class="rep-doc impreso">${htmlReporte(m, getMeta('author') || '')}</article>`;
  const titulo = document.title;
  document.title = `BCN Radar · ${m.titulo} · ${m.periodo.etiqueta}`;
  document.documentElement.classList.add('imprimiendo');
  const fin = () => {
    document.documentElement.classList.remove('imprimiendo');
    document.title = titulo;
    raiz.innerHTML = '';
    removeEventListener('afterprint', fin);
  };
  addEventListener('afterprint', fin);
  try {
    window.print();
  } catch {
    fin();
  }
}

async function copiar(m) {
  const texto = textoReporte(m, { autor: getMeta('author') || '' });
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
  toast('Copiado: pégalo en un correo o en Teams');
}

async function compartir(m) {
  try {
    await navigator.share({ title: `${m.titulo} · ${m.periodo.etiqueta}`, text: textoReporte(m, { autor: getMeta('author') || '' }) });
  } catch (e) {
    if (e?.name !== 'AbortError') toast('No se ha podido compartir. Prueba con «Copiar texto».', { kind: 'error' });
  }
}
