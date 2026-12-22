// Gráfico de líneas con bolitas, mes a mes, en SVG y a la medida de su caja.
//  · Una serie principal (color de serie, con bolitas), una de contexto opcional (gris, sin bolitas)
//    y el objetivo como línea discontinua. Al final de cada línea, su valor.
//  · Al pasar el dedo o el ratón, una línea vertical y una etiqueta con los valores del mes.
//    Con el teclado: tabulador hasta el gráfico y flechas izquierda / derecha.
//  · Debajo va una tabla oculta con los mismos datos, para lectores de pantalla.
// Se pinta después de entrar en la página (hace falta saber el ancho) y se repinta si cambia de tamaño.

import { esc } from '../ui.js';

const ALTO = 120;
const ARRIBA = 10;
const ABAJO = 24; // meses
const FUENTE = '13px "DM Sans", system-ui, sans-serif';

const pendientes = new Map();
let n = 0;
let medidor = null;
const ancho = (t) => {
  medidor ||= document.createElement('canvas').getContext('2d');
  medidor.font = FUENTE;
  return medidor.measureText(t).width;
};

const ro =
  typeof ResizeObserver === 'function'
    ? new ResizeObserver((entradas) => {
        for (const { target: el } of entradas) {
          if (!el.isConnected) ro.unobserve(el);
          else if (el._graf && el.clientWidth !== el._ancho) dibujar(el);
        }
      })
    : null;

/**
 * Hueco para un gráfico. `cfg`:
 *   meses     ['nov', …]            etiquetas del eje
 *   titulos   ['nov 2026', …]       para la etiqueta flotante y la tabla
 *   series    [{ nombre, valores, tipo: 'principal' | 'contexto' | 'objetivo', fin }]
 *             (fin: texto al final de la línea; por defecto, el valor)
 *   fmt(v)    valor con unidad      fmtEje(v): número corto del eje
 *   enteros   el eje va de uno en uno como mínimo (personas, días, puntos)
 *   provisional [true|false, …]   los meses sin cerrar llevan la bolita hueca
 *   titulo    lo que dice el gráfico, para lectores de pantalla
 */
export function grafico(cfg) {
  const id = `g${++n}`;
  pendientes.set(id, cfg);
  const filas = cfg.titulos
    .map((t, i) => `<tr><th scope="row">${esc(t)}</th>${cfg.series.map((s) => `<td>${esc(s.valores[i] == null ? '—' : cfg.fmt(s.valores[i]))}</td>`).join('')}</tr>`)
    .join('');
  return `<figure class="graf-fig">
    <div class="graf" data-graf="${id}" tabindex="0" role="group" aria-label="${esc(cfg.titulo)}. Usa las flechas para recorrer los meses."></div>
    <div class="sr"><table><caption>${esc(cfg.titulo)}</caption><thead><tr><th scope="col">Mes</th>${cfg.series
      .map((s) => `<th scope="col">${esc(s.nombre)}</th>`)
      .join('')}</tr></thead><tbody>${filas}</tbody></table></div>
  </figure>`;
}

/** Pinta los gráficos que acaban de entrar en `root`. */
export function pintarGraficos(root) {
  root.querySelectorAll('[data-graf]').forEach((el) => {
    const cfg = pendientes.get(el.dataset.graf);
    if (!cfg) return;
    pendientes.delete(el.dataset.graf);
    el._graf = cfg;
    dibujar(el);
    ro?.observe(el);
    enganchar(el);
  });
  // Lo que no llegó a pintarse (la vista se repintó antes) no se queda en memoria.
  if (pendientes.size > 200) pendientes.clear();
}

// ── Escala ──────────────────────────────────────────────────────────────────

function pasoBonito(rango, marcas, enteros) {
  const bruto = rango / marcas;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const r = bruto / mag;
  const paso = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 && !(enteros && mag < 10) ? 2.5 : r <= 5 ? 5 : 10) * mag;
  return enteros ? Math.max(1, paso) : paso;
}

function escala(valores, enteros) {
  let min = Math.min(...valores);
  let max = Math.max(...valores);
  if (min === max) {
    const holgura = Math.abs(min) * 0.1 || 1;
    min -= holgura;
    max += holgura;
  }
  const paso = pasoBonito(max - min, 3, enteros);
  const lo = Math.floor(min / paso) * paso;
  const hi = Math.ceil(max / paso) * paso;
  const marcas = [];
  for (let v = lo; v <= hi + paso / 2; v += paso) marcas.push(Number(v.toFixed(10)));
  return { lo, hi, marcas };
}

// ── Dibujo ──────────────────────────────────────────────────────────────────

function dibujar(el) {
  const cfg = el._graf;
  const W = el.clientWidth;
  el._ancho = W;
  if (!W) return;
  const todos = cfg.series.flatMap((s) => s.valores).filter((v) => v != null);
  if (!todos.length) {
    el.innerHTML = `<p class="graf-vacio">Sin datos para dibujar.</p>`;
    return;
  }
  const { lo, hi, marcas } = escala(todos, cfg.enteros);
  const etqEje = marcas.map((v) => cfg.fmtEje(v));
  const izq = Math.ceil(Math.max(...etqEje.map(ancho))) + 8;

  // Etiquetas al final de cada línea (valor del último mes con dato).
  const finales = cfg.series
    .map((s) => {
      const i = ultimo(s.valores);
      return i < 0 ? null : { s, i, v: s.valores[i], texto: s.fin ?? cfg.fmt(s.valores[i]) };
    })
    .filter(Boolean);
  const der = Math.ceil(Math.max(0, ...finales.map((f) => ancho(f.texto)))) + 12;

  const N = cfg.meses.length;
  const x0 = izq;
  const x1 = Math.max(x0 + 40, W - der);
  const y0 = ARRIBA;
  const y1 = ALTO - ABAJO;
  const X = (i) => (N === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (N - 1));
  const Y = (v) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
  el._geo = { X, Y, x0, x1, y0, y1, N };

  const rejilla = marcas
    .map(
      (v, k) => `<line class="g-rej" x1="${x0}" x2="${x1}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>
        <text class="g-eje" x="${x0 - 8}" y="${(Y(v) + 4.5).toFixed(1)}" text-anchor="end">${esc(etqEje[k])}</text>`,
    )
    .join('');

  // Meses: tantos como quepan, contando desde el último hacia atrás.
  const hueco = N > 1 ? (x1 - x0) / (N - 1) : 999;
  const cada = Math.max(1, Math.ceil(Math.max(...cfg.meses.map(ancho)) / (hueco - 6)));
  const meses = cfg.meses
    .map((m, i) =>
      (N - 1 - i) % cada === 0 ? `<text class="g-eje" x="${X(i).toFixed(1)}" y="${ALTO - 6}" text-anchor="middle">${esc(m)}</text>` : '',
    )
    .join('');

  const lineas = cfg.series
    .map((s) => {
      const d = tramos(s.valores, X, Y);
      if (!d) return '';
      const bolitas =
        s.tipo === 'principal'
          ? s.valores
              .map((v, i) => (v == null ? '' : `<circle class="g-bola${cfg.provisional?.[i] ? ' prov' : ''}" cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="4"/>`))
              .join('')
          : '';
      return `<path class="g-linea ${s.tipo}" d="${d}"/>${bolitas}`;
    })
    .join('');

  // Etiquetas finales sin pisarse: se ordenan por altura y se separan lo justo.
  const etq = finales.map((f) => ({ ...f, y: Y(f.v) + 4.5 })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < etq.length; k++) etq[k].y = Math.max(etq[k].y, etq[k - 1].y + 15);
  const sobra = etq.length ? etq[etq.length - 1].y - (y1 + 4) : 0;
  if (sobra > 0) etq.forEach((e) => (e.y -= sobra));
  const fin = etq
    .map((e) => `<text class="g-fin ${e.s.tipo}" x="${x1 + 8}" y="${e.y.toFixed(1)}">${esc(e.texto)}</text>`)
    .join('');

  el.innerHTML = `<svg width="${W}" height="${ALTO}" viewBox="0 0 ${W} ${ALTO}" aria-hidden="true">
      ${rejilla}${meses}${lineas}${fin}
      <line class="g-cruz" y1="${y0}" y2="${y1}" x1="0" x2="0" style="display:none"/>
      <g class="g-marca"></g>
    </svg><div class="g-tip" hidden></div>`;
}

const ultimo = (vs) => {
  for (let i = vs.length - 1; i >= 0; i--) if (vs[i] != null) return i;
  return -1;
};

/** El trazo de una serie, cortado donde falta un mes. */
function tramos(valores, X, Y) {
  let d = '';
  let dentro = false;
  valores.forEach((v, i) => {
    if (v == null) {
      dentro = false;
      return;
    }
    d += `${dentro ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`;
    dentro = true;
  });
  return d;
}

// ── Etiqueta flotante (ratón, dedo y teclado) ───────────────────────────────

function enganchar(el) {
  if (el._enganchado) return;
  el._enganchado = true;
  el.dataset.noDeslizar = ''; // arrastrar el dedo por el gráfico recorre los meses: no cambia de pestaña
  const desde = (e) => {
    const g = el._geo;
    if (!g) return null;
    const x = e.clientX - el.getBoundingClientRect().left;
    if (x < g.x0 - 20 || x > g.x1 + 20) return null;
    return g.N === 1 ? 0 : Math.max(0, Math.min(g.N - 1, Math.round(((x - g.x0) / (g.x1 - g.x0)) * (g.N - 1))));
  };
  el.addEventListener('pointermove', (e) => marcar(el, desde(e)));
  el.addEventListener('pointerdown', (e) => marcar(el, desde(e)));
  el.addEventListener('pointerleave', () => document.activeElement !== el && marcar(el, null));
  el.addEventListener('focus', () => marcar(el, el._i ?? ultimo(el._graf.series[0].valores)));
  el.addEventListener('blur', () => marcar(el, null));
  el.addEventListener('keydown', (e) => {
    const N = el._geo?.N || 0;
    if (!N) return;
    const i = el._i ?? N - 1;
    const sig = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: N - 1 }[e.key];
    if (sig == null) {
      if (e.key === 'Escape') marcar(el, null);
      return;
    }
    e.preventDefault();
    marcar(el, Math.max(0, Math.min(N - 1, sig)));
  });
}

function marcar(el, i) {
  const g = el._geo;
  const cfg = el._graf;
  const cruz = el.querySelector('.g-cruz');
  const tip = el.querySelector('.g-tip');
  const capa = el.querySelector('.g-marca');
  if (!g || !cruz) return;
  el._i = i;
  if (i == null) {
    cruz.style.display = 'none';
    tip.hidden = true;
    capa.innerHTML = '';
    return;
  }
  const x = g.X(i);
  cruz.style.display = '';
  cruz.setAttribute('x1', x);
  cruz.setAttribute('x2', x);
  capa.innerHTML = cfg.series
    .filter((s) => s.tipo !== 'objetivo' && s.valores[i] != null)
    .map((s) => `<circle class="g-bola ${s.tipo} activa" cx="${x}" cy="${g.Y(s.valores[i])}" r="5.5"/>`)
    .join('');
  tip.innerHTML = `<strong>${esc(cfg.titulos[i])}${cfg.provisional?.[i] ? ' · provisional' : ''}</strong>${cfg.series
    .map(
      (s) =>
        `<span class="g-fila"><i class="g-mu ${s.tipo}"></i>${esc(s.nombre)}<b>${esc(s.valores[i] == null ? '—' : cfg.fmt(s.valores[i]))}</b></span>`,
    )
    .join('')}`;
  tip.hidden = false;
  const w = tip.offsetWidth;
  const izquierda = x + 12 + w > el.clientWidth ? x - 12 - w : x + 12;
  tip.style.left = `${Math.max(0, izquierda)}px`;
}
