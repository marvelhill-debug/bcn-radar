// Indicadores.
//  · Pestaña Indicadores con «Todos» los hoteles: una tarjeta por indicador con el total de Barcelona,
//    el objetivo, su evolución mes a mes y el detalle de cada hotel.
//  · Pestaña Indicadores con un hotel: solo ese hotel, comparado con el mes anterior, el total BCN y el objetivo.
//  · Arriba eliges «Visibles» (los que marcas en el catálogo) o «Todos» los indicadores.
//  · Con un hotel elegido, una barrita arriba de la pestaña: cada indicador visible en una tesela, con las
//    tres comparaciones; tocar una baja hasta su detalle.
//  · Catálogo: todos los indicadores; cuáles se ven, cómo se acumulan, si es mejor que suban o bajen,
//    el objetivo (común para todos los hoteles) y la definición.

import * as I from '../core/indicadores.js';
import { hoteles } from '../core/consultas.js';
import { esCentro } from '../core/schema.js';
import { hotelActual, elegirHotel } from '../contexto.js';
import { esc, icon, dialog, plural } from '../ui.js';
import { grafico, pintarGraficos } from './grafico.js';
import { openAjustes } from './ajustes.js';
import { menosMovimiento } from '../theme.js';

const EXPLICA = {
  suma: 'En el acumulado se suman los meses.',
  media: 'En el acumulado, media de los meses.',
  ultimo: 'En el acumulado, dato de cierre: el del último mes.',
  ratio: 'En el acumulado se recalcula con el coste social y el presupuesto acumulados.',
};
const MEJOR = { baja: 'mejor si baja', sube: 'mejor si sube', '': 'informativo' };
const UNIDAD = { n: 'número', '%': '%', '€': '€', días: 'días', pts: 'puntos' };

// ── Piezas ──────────────────────────────────────────────────────────────────

/** Una diferencia con su flecha (o ✓ / ✗ frente al objetivo) y el color de si es buena o mala. */
function delta(code, d, j, que, { objetivo = false, corto = false } = {}) {
  if (d == null) return `<span class="dl nada">—${que ? `<small>${esc(que)}</small>` : ''}</span>`;
  const ic = objetivo ? (j === 'bien' ? 'check' : j === 'mal' ? 'close' : '') : d > 0 ? 'up' : d < 0 ? 'down' : '';
  const estado = j || 'neutro';
  const leer = objetivo ? (j === 'bien' ? 'cumple el objetivo' : j === 'mal' ? 'no cumple el objetivo' : '') : j === 'bien' ? 'mejor' : j === 'mal' ? 'peor' : '';
  return `<span class="dl ${estado}"${leer ? ` title="${leer}"` : ''}>${ic ? icon(ic, 14) : ''}${esc(I.fmtDelta(code, d))}${
    que ? `<small>${esc(que)}</small>` : ''
  }${leer && !corto ? `<span class="sr"> (${leer})</span>` : ''}</span>`;
}

function estadoPeriodo(p) {
  const info = I.infoPeriodo(p);
  if (!info) return '';
  if (info.cierre) return '<span class="ind-estado cierre">Cierre de mes</span>';
  const f = info.fechaCorte ? ` · datos a ${Number(info.fechaCorte.slice(8, 10))} ${I.nombreMes(info.fechaCorte.slice(0, 7))}` : '';
  return `<span class="ind-estado prov">Provisional${esc(f)}</span>`;
}

function seg(nombre, attr, opciones, actual, etiqueta) {
  return `<div class="seg seg-sm" role="radiogroup" aria-label="${esc(etiqueta)}">${opciones
    .map(([v, t]) => `<label><input type="radio" name="${nombre}" value="${v}" ${attr} ${actual === v ? 'checked' : ''}><span>${esc(t)}</span></label>`)
    .join('')}</div>`;
}
const segModo = (nombre) =>
  seg(nombre, 'data-ind-modo', [['mes', 'Mes'], ['acum', 'Acumulado']], I.modo(), 'Dato del mes o acumulado del año');
/** En la pestaña, en pantallas estrechas «Acum.» para que el mes, Mes/Acumulado y el menú quepan en una fila. */
const segModoPestana = () =>
  `<div class="seg seg-sm" role="radiogroup" aria-label="Dato del mes o acumulado del año">${[['mes', 'Mes', 'Mes'], ['acum', 'Acumulado', 'Acum.']]
    .map(([v, t, c]) => `<label title="${esc(t)}"><input type="radio" name="ind-modo" value="${v}" data-ind-modo ${I.modo() === v ? 'checked' : ''}><span><b class="largo-xs">${esc(t)}</b><b class="corto-xs" aria-hidden="true">${esc(c)}</b></span></label>`)
    .join('')}</div>`;

const queMes = (p) => `vs ${I.nombreMes(I.mover(p, -1))}`;

function cabecera(i) {
  return `<header class="ind-head">
    <h2>${esc(i.nombre)}</h2>
    <span class="ind-mejor">${i.mejor ? icon(i.mejor === 'baja' ? 'down' : 'up', 13) : ''}${esc(MEJOR[i.mejor] || '')}</span>
    <button class="icon-btn sm" data-ind-info aria-expanded="false" aria-label="Qué mide ${esc(i.nombre)}">${icon('info', 18)}</button>
  </header>
  <p class="ind-def" hidden>${esc(i.def)} ${esc(EXPLICA[i.acumula] || '')}${
    I.comparaConBcn(i) ? '' : ' Es una suma: el total BCN no se compara con un hotel.'
  }</p>`;
}

function cfgGrafico(i, hotelId, p, nombreHotel) {
  const s = I.series(hotelId, i.code, p);
  const fmt = (v) => I.fmt(i.code, v);
  const series = [{ nombre: hotelId ? nombreHotel : 'Total BCN', valores: s.valor, tipo: 'principal' }];
  if (s.bcn) {
    const fin = s.bcn[s.bcn.length - 1];
    series.push({ nombre: 'Total BCN', valores: s.bcn, tipo: 'contexto', fin: fin == null ? '' : `BCN ${fmt(fin)}` });
  }
  if (s.objetivo.some((v) => v != null)) {
    const fin = s.objetivo[s.objetivo.length - 1];
    series.push({ nombre: 'Objetivo', valores: s.objetivo, tipo: 'objetivo', fin: fin == null ? '' : `Obj. ${fmt(fin)}` });
  }
  return grafico({
    meses: s.periodos.map(I.nombreMes),
    titulos: s.periodos.map(I.nombrePeriodo),
    series,
    fmt,
    fmtEje: (v) => I.fmtEje(i.code, v),
    enteros: ['n', 'días', 'pts'].includes(i.unidad),
    provisional: s.periodos.map((q) => I.infoPeriodo(q)?.cierre === false),
    titulo: `${i.nombre}, ${I.modo() === 'acum' ? 'acumulado del año' : 'mes a mes'}${hotelId ? `, ${nombreHotel}` : ', total de Barcelona'}`,
  });
}

// ── Pestaña Indicadores ─────────────────────────────────────────────────────

/** El menú de opciones se cierra al tocar fuera (un solo oyente para toda la app). */
let menusEscuchados = false;
function cerrarMenusFuera() {
  if (menusEscuchados) return;
  menusEscuchados = true;
  document.addEventListener('pointerdown', (e) => document.querySelectorAll('details.ind-mas[open]').forEach((d) => !d.contains(e.target) && (d.open = false)));
}

export function renderIndicadores(el) {
  const h = hotelActual();
  const p = I.periodoActual();
  const ps = I.periodos();

  if (!p) {
    el.innerHTML = `
      <div class="view-head"><h1>Indicadores</h1>
        <button class="btn ghost sm head-action" data-catalogo>${icon('list', 18)}Catálogo</button></div>
      <section class="empty">
        ${icon('chart', 32)}
        <p>Todavía no hay datos. Cada mes se carga un dato por hotel e indicador desde Excel (provisional o de cierre), y el total de Barcelona con el código BCN. Mientras, en el catálogo eliges qué indicadores ver y sus objetivos.</p>
        <div class="row-btns"><button class="btn primary" data-carga-excel>${icon('upload', 18)}Carga desde Excel</button></div>
      </section>`;
    el.onclick = (e) => {
      if (e.target.closest('[data-catalogo]')) openCatalogo();
      else if (e.target.closest('[data-carga-excel]')) openAjustes({ seccion: 'carga' });
    };
    return;
  }

  const inds = I.enPestana();
  const nVis = I.visibles().length;
  const nTodos = I.catalogo().length;
  const sinBcn = !h && !I.catalogo().some((i) => I.bcn(i.code, p, 'mes') != null);

  const filtros = `<div class="ind-filtros">
      <div class="mes-step" role="group" aria-label="Mes">
        <button class="icon-btn" data-mes="-1" aria-label="Mes anterior" ${p === ps[0] ? 'disabled' : ''}>${icon('back', 18)}</button>
        <strong>${esc(I.nombrePeriodo(p))}</strong>
        <button class="icon-btn" data-mes="1" aria-label="Mes siguiente" ${p === ps[ps.length - 1] ? 'disabled' : ''}>${icon('next', 18)}</button>
      </div>
      ${segModoPestana()}
      <details class="ind-mas${I.ver() === 'todos' ? ' activo' : ''}">
        <summary class="btn ghost sm" aria-label="Más opciones: qué indicadores ver y el catálogo">${icon('sliders', 18)}<span class="ind-mas-t">${I.ver() === 'todos' ? `Todos · ${nTodos}` : 'Opciones'}</span></summary>
        <div class="ind-mas-panel">
          <p>Qué indicadores ver</p>
          ${seg('ind-ver', 'data-ind-ver', [['visibles', `Visibles · ${nVis}`], ['todos', `Todos · ${nTodos}`]], I.ver(), 'Indicadores visibles o todos')}
          <button class="btn ghost sm" data-catalogo>${icon('list', 18)}Catálogo: cuáles se ven y sus objetivos</button>
        </div>
      </details>
    </div>`;

  const nH = hoteles().length;
  // Lo que no tiene ningún dato en el mes (ni de un hotel ni el total) no ocupa una tarjeta: va en una línea al final.
  const vacio = (i) =>
    h ? I.series(h.id, i.code, p).valor.every((v) => v == null) : I.comparar(null, i.code, p).v == null && hoteles().every((x) => I.comparar(x.id, i.code, p).v == null);
  const vacios = inds.filter(vacio);
  const llenos = inds.filter((i) => !vacios.includes(i));
  el.innerHTML = `
    <div class="view-head"><h1>Indicadores</h1>
      <span class="sub">${h ? esc(h.data.nombre) : `Total BCN · ${plural(nH, 'hotel', 'hoteles')}`} · ${
        I.modo() === 'acum' ? `acumulado de ene a ${esc(I.nombreMes(p))}` : 'dato del mes'
      }${estadoPeriodo(p) ? ` · ${estadoPeriodo(p)}` : ''}</span></div>
    ${filtros}
    ${h ? barraIndicadores(h, p) : ''}
    ${
      sinBcn
        ? `<div class="aviso-bcn" role="note">${icon('info', 20)}<p><b>Falta el total BCN de ${esc(I.nombrePeriodo(p))}.</b> Sin él no hay total ni evolución de Barcelona. Se carga en el Excel como un hotel más, con el código BCN.</p><button class="btn ghost sm" type="button" data-carga-excel>${icon('upload', 18)}Cargar</button></div>`
        : ''
    }
    ${
      h
        ? `<div class="g-leyenda" aria-hidden="true"><span><i class="g-mu principal"></i>${esc(h.data.nombre)}</span><span><i class="g-mu contexto"></i>Total BCN</span><span><i class="g-mu objetivo"></i>Objetivo</span></div>`
        : ''
    }
    <div class="ind-grid${h ? ' uno' : ''}">
      ${llenos.map((i) => (h ? tarjetaHotel(i, h, p) : tarjetaTodos(i, p))).join('')}
    </div>
    ${
      vacios.length
        ? `<section class="ind-vacios" aria-label="Indicadores sin datos">
            <h2>Sin datos en ${esc(I.nombrePeriodo(p))}${h ? ` en ${esc(h.data.nombre)}` : ''}</h2>
            <p>${vacios.map((i) => `<span class="chip" data-ind-vacio="${esc(i.code)}">${esc(i.nombre)}</span>`).join('')}</p>
          </section>`
        : ''
    }
    ${inds.length ? '' : '<p class="hint">No hay ningún indicador visible. Márcalos en el catálogo o elige «Todos».</p>'}`;

  pintarGraficos(el);

  const mas = el.querySelector('.ind-mas');
  cerrarMenusFuera();

  el.onclick = (e) => {
    if (e.target.closest('[data-catalogo]')) {
      if (mas) mas.open = false;
      return openCatalogo();
    }
    if (e.target.closest('[data-carga-excel]')) return openAjustes({ seccion: 'carga' });
    const ir = e.target.closest('[data-ind-ir]');
    if (ir) return irAlIndicador(el, ir.dataset.indIr);
    const mes = e.target.closest('[data-mes]');
    if (mes) return I.setVista({ periodo: I.mover(p, Number(mes.dataset.mes)) });
    const info = e.target.closest('[data-ind-info]');
    if (info) {
      const def = info.closest('.ind-card').querySelector('.ind-def');
      def.hidden = !def.hidden;
      info.setAttribute('aria-expanded', String(!def.hidden));
      return;
    }
    const hb = e.target.closest('[data-hotel]');
    if (hb) elegirHotel(hb.dataset.hotel);
  };
  el.onchange = (e) => {
    if (e.target.matches('[data-ind-modo]')) I.setVista({ modo: e.target.value });
    if (e.target.matches('[data-ind-ver]')) I.setVista({ ver: e.target.value });
  };
}

/**
 * La evolución del total BCN, compacta: una línea con bolitas (la última, el mes elegido, más grande) y el objetivo
 * como raya. Cada bolita, verde si ese mes cumplió el objetivo y terracota si no. Sin dato, la línea se corta.
 */
function evolucion(i, p) {
  const s = I.series(null, i.code, p);
  const vs = s.valor;
  if (!vs.some((v) => v != null)) return '';
  const o = [...s.objetivo].reverse().find((v) => v != null) ?? null;
  const dom = [...vs, o].filter((v) => v != null);
  let lo = Math.min(...dom);
  let hi = Math.max(...dom);
  if (hi === lo) [lo, hi] = [lo - 1, hi + 1];
  const pad = (hi - lo) * 0.12;
  const y = (v) => 100 - ((v - lo + pad) / (hi - lo + 2 * pad)) * 100;
  const N = vs.length;
  const x = (k) => (N === 1 ? 50 : (k / (N - 1)) * 100);
  const fin = N - 1;
  // Tramos seguidos con dato (un mes sin dato corta la línea)
  const tramos = [];
  vs.forEach((v, k) => {
    if (v == null) return;
    const t = tramos.at(-1);
    if (t && t.at(-1)[0] === k - 1) t.push([k, v]);
    else tramos.push([[k, v]]);
  });
  const lineas = tramos
    .filter((t) => t.length > 1)
    .map((t) => `<polyline points="${t.map(([k, v]) => `${x(k).toFixed(2)},${y(v).toFixed(2)}`).join(' ')}"/>`)
    .join('');
  const bolas = vs
    .map((v, k) => {
      if (v == null) return '';
      const ok = !i.mejor || s.objetivo[k] == null ? '' : I.juicio(i.code, v - s.objetivo[k]) === 'mal' ? 'no-cumple' : 'cumple';
      const t = `${I.nombrePeriodo(s.periodos[k])}: ${I.fmt(i.code, v)}${ok === 'cumple' ? ' · cumple el objetivo' : ok === 'no-cumple' ? ' · no cumple el objetivo' : ''}`;
      return `<i class="${[k === fin ? 'ult' : '', ok].filter(Boolean).join(' ')}" style="left:${x(k).toFixed(2)}%;top:${y(v).toFixed(2)}%" title="${esc(t)}"></i>`;
    })
    .join('');
  const con = vs.map((v, k) => [v, k]).filter(([v]) => v != null);
  const leer = `Evolución del total BCN: ${con.map(([v, k]) => `${I.nombrePeriodo(s.periodos[k])} ${I.fmt(i.code, v)}`).join(', ')}${o != null ? `; objetivo ${I.fmt(i.code, o)}` : ''}`;
  return `<div class="ie" role="img" aria-label="${esc(leer)}">
    <div class="ie-l">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${o != null ? `<line class="ie-obj" x1="0" x2="100" y1="${y(o).toFixed(2)}" y2="${y(o).toFixed(2)}"/>` : ''}${lineas}</svg>
      ${bolas}
    </div>
    <div class="ie-m" aria-hidden="true"><span>${esc(I.nombreMes(s.periodos[0]))}</span><span>${esc(I.nombreMes(s.periodos[fin]))}</span></div>
  </div>`;
}

/** Escala común de las barras de una tarjeta: del menor al mayor valor (con el cero, el objetivo y el total dentro). */
function escalaBarras(xs) {
  const vs = xs.filter((v) => v != null);
  const lo = Math.min(0, ...vs);
  const hi = Math.max(0, ...vs);
  const r = hi - lo || 1;
  return (v) => ((v - lo) / (r * 1.04)) * 100;
}

/**
 * Con «Todos»: el total de Barcelona en grande (con el mes anterior y el objetivo) y su evolución en barritas, y
 * cada hotel en una línea con su barra sobre la misma escala: verde si cumple el objetivo, terracota si no; con el
 * objetivo y el total como marcas.
 */
function tarjetaTodos(i, p) {
  const c = I.comparar(null, i.code, p);
  const obj = I.objetivo(i.code, p);
  const compara = I.comparaConBcn(i);
  const filas = hoteles().map((h) => ({ h, x: I.comparar(h.id, i.code, p) }));
  const con = filas.filter((f) => f.x.v != null);
  // El centro de operaciones sin dato no se nombra (no siempre carga indicadores); un hotel sin dato, sí.
  const sin = filas.filter((f) => f.x.v == null && !esCentro(f.h));
  const bcnLinea = compara && c.v != null ? c.v : null;
  const x = escalaBarras([...con.map((f) => f.x.v), obj, bcnLinea]);
  const cero = x(0);
  const conObj = con.filter((f) => f.x.objetivo != null && f.x.jObj);
  const cumplen = conObj.filter((f) => f.x.jObj === 'bien').length;

  const chipObj =
    obj == null
      ? ''
      : c.objetivo == null
        ? `<span class="dl nada ih-chip">Objetivo ${esc(I.fmt(i.code, obj))} por hotel</span>`
        : `<span class="dl ih-chip ${c.jObj || 'neutro'}"${c.jObj ? ` title="${c.jObj === 'bien' ? 'El total cumple el objetivo' : 'El total no cumple el objetivo'}"` : ''}>${
            c.jObj === 'bien' ? icon('check', 14) : c.jObj === 'mal' ? icon('close', 14) : ''
          }Objetivo ${esc(I.fmt(i.code, obj))}<span class="sr"> (${c.jObj === 'bien' ? 'el total lo cumple' : c.jObj === 'mal' ? 'el total no lo cumple' : ''}; ${esc(I.fmtDelta(i.code, c.dObj))})</span></span>`;

  const fila = ({ h, x: v }) => {
    const estado = v.objetivo == null || !v.jObj ? 'neutro' : v.jObj === 'bien' ? 'cumple' : 'no-cumple';
    const a = Math.min(cero, x(v.v));
    const w = Math.abs(x(v.v) - cero);
    const leer = [
      `${h.data.nombre}: ${I.fmt(i.code, v.v)}`,
      v.dMes == null ? '' : `${I.fmtDelta(i.code, v.dMes)} ${queMes(p)}`,
      estado === 'cumple' ? `cumple el objetivo (${I.fmtDelta(i.code, v.dObj)})` : estado === 'no-cumple' ? `no cumple el objetivo (${I.fmtDelta(i.code, v.dObj)})` : '',
    ].filter(Boolean);
    return `<button class="ih-fila ${estado}" type="button" data-hotel="${esc(h.id)}" title="Ver ${esc(h.data.nombre)}" aria-label="${esc(leer.join(', '))}">
      <span class="ih-n">${esc(h.data.nombre)}</span>
      <span class="ih-pista" aria-hidden="true"><i class="ih-bar" style="left:${a.toFixed(1)}%;width:${Math.max(w, 1.2).toFixed(1)}%"></i>${
        obj != null ? `<i class="ih-m obj" style="left:${x(obj).toFixed(1)}%"></i>` : ''
      }${bcnLinea != null ? `<i class="ih-m bcn" style="left:${x(bcnLinea).toFixed(1)}%"></i>` : ''}</span>
      <span class="ih-v">${estado === 'cumple' ? icon('check', 13) : estado === 'no-cumple' ? icon('close', 13) : ''}${esc(I.fmt(i.code, v.v))}</span>
      ${delta(i.code, v.dMes, v.jMes, '', { corto: true })}
    </button>`;
  };

  return `<article class="card ind-card ih" data-ind="${esc(i.code)}">
    ${cabecera(i)}
    <div class="ih-hero">
      <div class="ih-total">
        <span class="lbl">Total BCN</span>
        ${c.v == null ? '<strong class="sin">sin cargar</strong>' : `<strong>${esc(I.fmt(i.code, c.v))}</strong>`}
      </div>
      ${evolucion(i, p)}
      <div class="ih-chips">
        ${c.v == null ? '' : `<span class="ih-chip-w">${delta(i.code, c.dMes, c.jMes, queMes(p))}</span>`}
        ${chipObj}
      </div>
    </div>
    ${
      con.length
        ? `<section class="ih-hoteles" aria-label="Por hotel">
            <div class="ih-cab"><h3>Por hotel</h3>${
              conObj.length ? `<span class="ih-cumplen ${cumplen === conObj.length ? 'todos' : cumplen ? '' : 'ninguno'}">${cumplen} de ${conObj.length} en objetivo</span>` : ''
            }</div>
            <div class="ih-filas">${con.map(fila).join('')}</div>
            ${
              obj != null || bcnLinea != null
                ? `<div class="ih-ley" aria-hidden="true">${obj != null ? `<span><i class="ih-m obj"></i>Objetivo ${esc(I.fmt(i.code, obj))}</span>` : ''}${
                    bcnLinea != null ? `<span><i class="ih-m bcn"></i>Total BCN ${esc(I.fmt(i.code, bcnLinea))}</span>` : ''
                  }</div>`
                : ''
            }
          </section>`
        : ''
    }
    ${sin.length ? `<p class="ih-sin">Sin dato en ${esc(I.nombreMes(p))}: ${sin.map((f) => esc(f.h.data.nombre)).join(', ')}</p>` : ''}
  </article>`;
}

/** Con un hotel: solo ese hotel. */
function tarjetaHotel(i, h, p) {
  const c = I.comparar(h.id, i.code, p);
  return `<article class="card ind-card" data-ind="${esc(i.code)}">
    ${cabecera(i)}
    <div class="ind-uno">
      <strong class="big">${esc(I.fmt(i.code, c.v))}</strong>
      <div class="dls">
        ${delta(i.code, c.dMes, c.jMes, queMes(p))}
        ${I.comparaConBcn(i) ? delta(i.code, c.dBcn, c.jBcn, 'vs BCN') : ''}
        ${c.objetivo == null ? '' : delta(i.code, c.dObj, c.jObj, 'vs obj.', { objetivo: true })}
      </div>
    </div>
    ${cfgGrafico(i, h.id, p, h.data.nombre)}
  </article>`;
}

/** Desde la barrita: baja hasta ese indicador y lo resalta un momento. */
function irAlIndicador(el, code) {
  const card = el.querySelector(`.ind-card[data-ind="${CSS.escape(code)}"]`);
  if (!card) return;
  card.classList.remove('destello');
  card.scrollIntoView({ block: 'start', behavior: menosMovimiento() ? 'auto' : 'smooth' });
  requestAnimationFrame(() => card.classList.add('destello'));
}

// ── Barrita del hotel (arriba de la pestaña, con un hotel elegido) ──────────

/** Resumen de un vistazo: cada indicador visible con su valor y sus tres comparaciones. */
function barraIndicadores(h, p) {
  const inds = I.visibles();
  if (!inds.length) return '';
  const cols = inds.length <= 6 ? inds.length : Math.ceil(inds.length / 2);
  const teselas = inds
    .map((i) => {
      const c = I.comparar(h.id, i.code, p);
      return `<button class="kpi-t" type="button" data-ind-ir="${esc(i.code)}" title="${esc(i.nombre)}: ir al detalle">
        <span class="lbl">${esc(i.corto || i.nombre)}</span>
        <strong>${esc(I.fmt(i.code, c.v))}</strong>
        <span class="dls">
          ${delta(i.code, c.dMes, c.jMes, I.nombreMes(I.mover(p, -1)))}
          ${I.comparaConBcn(i) ? delta(i.code, c.dBcn, c.jBcn, 'BCN') : ''}
          ${c.objetivo == null ? '<span class="dl nada">—<small>obj.</small></span>' : delta(i.code, c.dObj, c.jObj, 'obj.', { objetivo: true })}
        </span>
      </button>`;
    })
    .join('');
  return `<section class="card ind-barra" aria-label="Resumen de ${esc(h.data.nombre)}">
    <div class="kpi-fila" style="--cols:${cols}" data-scroll="kpis">${teselas}</div>
  </section>`;
}

// ── Catálogo ────────────────────────────────────────────────────────────────

const numero = (v) => (v == null ? '' : String(v).replace('.', ','));
function leerNumero(txt) {
  const t = String(txt).trim().replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}
const textoObjetivo = (acumula) => (acumula === 'suma' ? 'Objetivo mensual' : 'Objetivo');

export function openCatalogo() {
  const filas = I.catalogo()
    .map((i) => {
      const k = esc(i.code);
      const unidad = i.unidad === 'n' ? '' : i.unidad;
      const acumulado =
        i.acumula === 'ratio'
          ? '<span class="cat-fijo">Se recalcula con coste y presupuesto</span>'
          : seg(`cat-${k}-acum`, 'data-cat-acum', Object.entries(I.ACUMULA), i.acumula, `Cómo se acumula ${i.nombre}`);
      return `<li class="cat-row" data-cat="${k}">
        <label class="check cat-vis"><input type="checkbox" data-cat-visible ${i.visible ? 'checked' : ''} aria-label="${esc(i.nombre)} visible">
          <span><strong>${esc(i.nombre)}</strong><small>${esc(UNIDAD[i.unidad] || i.unidad)}${I.comparaConBcn(i) ? '' : ' · total BCN = suma'}</small></span></label>
        <div class="cat-campos">
          <div class="cat-campo"><span class="lbl">Acumulado</span>${acumulado}</div>
          <div class="cat-campo"><span class="lbl">Mejor si</span>${seg(
            `cat-${k}-mejor`,
            'data-cat-mejor',
            [['baja', 'Baja'], ['sube', 'Sube'], ['', 'Da igual']],
            i.mejor,
            `Mejor si ${i.nombre}`,
          )}</div>
          <div class="cat-campo"><label class="lbl" for="cat-${k}-obj" data-cat-obj-lbl>${textoObjetivo(i.acumula)}</label>
            <span class="con-unidad"><input id="cat-${k}-obj" class="input" inputmode="decimal" autocomplete="off" data-cat-obj value="${esc(numero(i.objetivo))}" placeholder="—">${
              unidad ? `<span>${esc(unidad)}</span>` : '<span></span>'
            }</span></div>
        </div>
        <div class="cat-def"><label class="sr" for="cat-${k}-def">Definición de ${esc(i.nombre)}</label>
          <textarea id="cat-${k}-def" class="input area" rows="1" data-cat-def placeholder="Definición">${esc(i.def)}</textarea></div>
        <p class="error" data-cat-err hidden></p>
      </li>`;
    })
    .join('');
  const d = dialog(
    'dlg-catalogo',
    `<div class="dlg-head"><h2>Catálogo de indicadores</h2><span class="saved" id="cat-st" aria-live="polite"></span>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button></div>
    <div class="dlg-body cat-body">
      <p class="hint">Marca los <strong>visibles</strong>: salen en la ficha del hotel y en «Visibles»; en «Todos» salen todos. <strong>Acumulado</strong>: si los meses se suman, se hace la media o vale el dato de cierre (el del último mes). El objetivo es común para todos los hoteles. Todo se guarda solo y viaja al sincronizar.</p>
      <ul class="cat-list">${filas}</ul>
    </div>`,
  );
  d.classList.add('full');
  // La definición ocupa las líneas que necesita, ni una más.
  const ajustarAlto = (t) => {
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  };
  d.querySelectorAll('[data-cat-def]').forEach(ajustarAlto);
  d.addEventListener('input', (e) => e.target.matches('[data-cat-def]') && ajustarAlto(e.target));
  const st = d.querySelector('#cat-st');
  const guardado = (pr) =>
    pr.then(
      () => {
        st.textContent = 'Guardado';
        st.dataset.state = 'saved';
      },
      () => {
        st.textContent = 'No se ha podido guardar';
        st.dataset.state = 'error';
      },
    );
  d.addEventListener('change', (e) => {
    const row = e.target.closest('[data-cat]');
    if (!row) return;
    const code = row.dataset.cat;
    const err = row.querySelector('[data-cat-err]');
    err.hidden = true;
    if (e.target.matches('[data-cat-visible]')) return guardado(I.ajustar(code, { visible: e.target.checked }));
    if (e.target.matches('[data-cat-mejor]')) return guardado(I.ajustar(code, { mejor: e.target.value }));
    if (e.target.matches('[data-cat-acum]')) {
      row.querySelector('[data-cat-obj-lbl]').textContent = textoObjetivo(e.target.value);
      return guardado(I.ajustar(code, { acumula: e.target.value }));
    }
    // Vacía, vuelve la definición de serie.
    if (e.target.matches('[data-cat-def]')) return guardado(I.ajustar(code, { definicion: e.target.value.trim() || null }));
    if (e.target.matches('[data-cat-obj]')) {
      const n = leerNumero(e.target.value);
      if (Number.isNaN(n)) {
        err.textContent = 'El objetivo tiene que ser un número (por ejemplo, 4,5).';
        err.hidden = false;
        return;
      }
      e.target.value = numero(n);
      return guardado(I.ajustar(code, { objetivo: n }));
    }
  });
  return d;
}
