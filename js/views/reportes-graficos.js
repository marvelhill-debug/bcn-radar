// Gráficos de los reportes: el ánimo (índice, semáforo por hotel, mosaico de bolitas, mapa de calor) y el género
// (el número, pirámides, barras al 100 %, el espejo de tu atención), y las frases de «Lo que dicen los datos».
// HTML y SVG planos con los colores del tema: se ven igual en claro y en oscuro y salen al imprimir.
// Cada gráfico lleva su texto (cifras y leyenda), así que el color nunca es lo único que dice algo.

import { esc } from '../ui.js';

const NOMBRE = { bien: 'Bien', regular: 'Regular', preocupa: 'Me preocupa', '': 'Sin marcar' };
/** Tramo de un índice (0–100) para su color: me preocupa, regular o bien. */
const tramo = (v) => (v == null ? 'sin' : v < 40 ? 'preocupa' : v < 70 ? 'regular' : 'bien');
const pct = (n, total) => (total ? (n / total) * 100 : 0);

/** Línea de 8 semanas (los huecos sin dato, sin línea) con el último punto de su color. */
function lineaSemanas(serie) {
  const W = 160;
  const H = 36;
  const x = (k) => 4 + (k * (W - 8)) / (serie.length - 1);
  const y = (v) => H - 4 - ((v ?? 0) / 100) * (H - 8);
  const tramos = [];
  let cur = [];
  serie.forEach((v, k) => {
    if (v == null) {
      if (cur.length) tramos.push(cur);
      cur = [];
    } else cur.push(`${x(k).toFixed(1)},${y(v).toFixed(1)}`);
  });
  if (cur.length) tramos.push(cur);
  const ult = serie.length - 1;
  const puntos = serie
    .map((v, k) => (v == null ? '' : `<circle cx="${x(k).toFixed(1)}" cy="${y(v).toFixed(1)}" r="7" fill="transparent"><title>${k === ult ? 'Ahora' : `Hace ${ult - k} ${ult - k === 1 ? 'semana' : 'semanas'}`}: ${v}</title></circle>`))
    .join('');
  return `<svg class="rg-linea" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Índice de las últimas 8 semanas: ${serie.map((v) => v ?? 'sin dato').join(', ')}">
    ${tramos.map((t) => (t.length > 1 ? `<polyline points="${t.join(' ')}"/>` : '')).join('')}
    ${serie[ult] != null ? `<circle class="ult b-${tramo(serie[ult])}" cx="${x(ult).toFixed(1)}" cy="${y(serie[ult]).toFixed(1)}" r="4"/>` : ''}
    ${puntos}</svg>`;
}

/** Anillo de un % (cobertura del semáforo). */
function anillo(p, cls = '') {
  const r = 15;
  const c = 2 * Math.PI * r;
  return `<svg class="rg-anillo ${cls}" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><circle class="fondo" cx="20" cy="20" r="${r}"/>${
    p > 0 ? `<circle class="valor" cx="20" cy="20" r="${r}" stroke-dasharray="${((c * p) / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 20 20)"/>` : ''
  }</svg>`;
}

const leyendaAnimo = (conSin = true) =>
  `<div class="rg-leyenda">${['bien', 'regular', 'preocupa', ...(conSin ? [''] : [])].map((k) => `<span><i class="b-${k || 'sin'}"></i>${NOMBRE[k]}</span>`).join('')}</div>`;
const leyendaGen = () => '<div class="rg-leyenda rg-centro"><span><i class="g-m"></i>Mujeres</span><span><i class="g-h"></i>Hombres</span></div>';

// ── Ánimo ───────────────────────────────────────────────────────────────────

function indice(b) {
  const r = b.reparto;
  const cob = b.total ? Math.round((b.marcadas / b.total) * 100) : 0;
  const d = b.delta;
  const delta = d == null ? '' : `<span class="rg-delta ${d > 0 ? 'ok' : d < 0 ? 'mal' : ''}">${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${d ? Math.abs(d) : ''} ${esc(b.vs)}</span>`;
  return `<div class="rg-indice">
      <div class="rg-ind-n b-${tramo(b.valor)}"><b>${b.valor ?? '—'}</b><small>/100</small></div>
      <div class="rg-ind-d">${delta}<span class="rg-lbl">Índice de ánimo · 8 semanas</span>${lineaSemanas(b.serie)}</div>
    </div>
    <div class="rg-chips">
      <span class="rg-chip"><i class="b-bien"></i>${r.bien} bien</span>
      <span class="rg-chip"><i class="b-regular"></i>${r.regular} regular</span>
      <span class="rg-chip"><i class="b-preocupa"></i>${r.preocupa} me preocupa</span>
    </div>
    <div class="rg-cob">${anillo(cob)}<span><b>${cob} %</b> del equipo con semáforo · ${b.marcadas} de ${b.total}${b.marcadas < b.total ? '. El resto, sin marcar.' : '.'}</span></div>`;
}

function semaforo(b) {
  const filas = b.filas
    .map((f) => {
      const n = f.bien + f.regular + f.preocupa + f.sin;
      const seg = (k, v) => (v ? `<i class="b-${k}" style="flex-grow:${v}"></i>` : '');
      const titulo = `${f.bien} bien · ${f.regular} regular · ${f.preocupa} me preocupa · ${f.sin} sin marcar`;
      return `<div class="rg-sem-f"><span class="rg-n">${esc(f.nombre)}</span>
        <span class="rg-barra" title="${esc(titulo)}" role="img" aria-label="${esc(titulo)}">${seg('bien', f.bien)}${seg('regular', f.regular)}${seg('preocupa', f.preocupa)}${seg('sin', f.sin)}</span>
        <b class="rg-ix t-${tramo(f.indice)}">${f.indice ?? '—'}</b><span class="sr">de ${n}</span></div>`;
    })
    .join('');
  return `<div class="rg-sem"><div class="rg-sem-cab"><span></span><span></span><span>Índice</span></div>${filas}</div>${leyendaAnimo()}`;
}

function mosaico(b) {
  const filas = b.filas
    .map(
      (f) => `<div class="rg-mos-f"><span class="rg-n">${esc(f.nombre)}</span><span class="rg-dots">${f.puntos
        .map((x) => `<i class="b-${x.v || 'sin'}${x.clave ? ' clave' : ''}${x.nuevo ? ' nuevo' : ''}" title="${esc(`${x.nombre}${x.clave ? ' ★' : ''} · ${NOMBRE[x.v]}`)}"></i>`)
        .join('')}</span></div>`,
    )
    .join('');
  return `<div class="rg-mos">${filas}</div>
    <div class="rg-leyenda">${['bien', 'regular', 'preocupa'].map((k) => `<span><i class="b-${k}"></i>${NOMBRE[k]}</span>`).join('')}
      <span><i class="b-sin hueca"></i>Sin marcar</span><span><i class="b-bien clave"></i>Persona clave</span><span><i class="b-bien nuevo"></i>Primeros 90 días</span></div>`;
}

function calor(b) {
  const cab = `<span></span>${b.etiquetas.map((e) => `<span class="rg-cal-s">${esc(e)}</span>`).join('')}`;
  const filas = b.filas
    .map(
      (f) =>
        `<span class="rg-n">${esc(f.nombre)}</span>${f.valores
          .map((v, k) => `<span class="rg-cal-c ${v == null ? 'vacia' : `c-${tramo(v)}`}" title="${esc(`${f.nombre} · ${b.etiquetas[k]}: ${v ?? 'sin semáforos'}`)}">${v ?? ''}</span>`)
          .join('')}`,
    )
    .join('');
  return `<div class="rg-calor" style="--n:${b.etiquetas.length}">${cab}${filas}</div>
    <div class="rg-leyenda"><span><i class="c-preocupa"></i>Menos de 40</span><span><i class="c-regular"></i>40 a 69</span><span><i class="c-bien"></i>70 o más</span><span>Cada columna, el índice al acabar esa semana</span></div>`;
}

function frases(b) {
  return `<div class="rg-frases">${b.items
    .map((x) => `<div class="rg-frase ${esc(x.cls || '')}"><span class="rg-ic" aria-hidden="true">${esc(x.ic)}</span><p><b>${esc(x.b)}</b>${x.txt ? ` ${esc(x.txt)}` : ''}${x.acc ? `<span class="rg-acc">${esc(x.acc)}</span>` : ''}</p></div>`)
    .join('')}</div>`;
}

// ── Género ──────────────────────────────────────────────────────────────────

function numero(b) {
  const n = b.m + b.h;
  const pm = b.pct == null ? null : b.pct;
  const cumple = pm != null && pm >= b.objetivo;
  return `<div class="rg-num">
      <div class="rg-num-v"><b>${pm ?? '—'}</b><small>%</small></div>
      <div class="rg-num-t"><span>${b.m} mujeres · ${b.h} hombres${b.otro ? ` · ${b.otro} otro` : ''}</span>
        <span>objetivo ${b.objetivo} % · ${pm == null ? '<span class="rg-lbl">sin datos suficientes</span>' : cumple ? '<b class="ok">lo cumples ✓</b>' : '<b class="mal">por debajo ✗</b>'}</span></div>
    </div>
    ${n ? `<div class="rg-100 grande"><i class="g-m" style="flex-grow:${b.m}"></i><i class="g-h" style="flex-grow:${b.h}"></i><b class="obj" style="left:${b.objetivo}%" title="Objetivo ${b.objetivo} %"></b></div>
    <div class="rg-num-l"><span>Mujeres ${Math.round(pct(b.m, n))} %</span><span>▲ objetivo ${b.objetivo} %</span><span>Hombres ${Math.round(pct(b.h, n))} %</span></div>` : ''}
    ${b.sin ? `<p class="rep-nota">${b.sin} ${b.sin === 1 ? 'persona' : 'personas'} sin género indicado (no cuentan en el %).</p>` : ''}`;
}

function piramide(b) {
  const max = Math.max(1, ...b.filas.map((f) => Math.max(f.m, f.h)));
  const filas = b.filas
    .map(
      (f) => `<div class="rg-pir-f">
        <span class="rg-pir-v">${f.m}</span>
        <span class="rg-pir-b izq"><i class="g-m" style="width:${pct(f.m, max)}%"></i></span>
        <span class="rg-pir-l">${esc(f.nombre)}<small class="${f.pct != null && b.objetivo != null && f.pct < b.objetivo ? 'mal' : ''}">${f.pct == null ? '—' : `${f.pct} %`}</small></span>
        <span class="rg-pir-b"><i class="g-h" style="width:${pct(f.h, max)}%"></i></span>
        <span class="rg-pir-v der">${f.h}</span>
      </div>`,
    )
    .join('');
  return `${leyendaGen()}<div class="rg-pir">${filas}</div>`;
}

function embudo(b) {
  return `<div class="rg-embudo">${b.pasos
    .map((x, k) => `${k ? '<span class="rg-flecha" aria-hidden="true">→</span>' : ''}<span><b class="${x.mal ? 'mal' : ''}">${x.pct} %</b>${esc(x.nombre)}</span>`)
    .join('')}</div><p class="rep-nota rg-centro">${esc(b.txt)}</p>`;
}

function barras100(b) {
  const filas = b.filas
    .map((f) => {
      const mal = f.pct != null && b.objetivo != null && f.pct < b.objetivo;
      const barra =
        f.pct == null
          ? `<span class="rg-100 vacia">${f.m + f.h + f.otro ? `solo ${f.m + f.h + f.otro} con género` : 'sin género indicado'}</span>`
          : `<span class="rg-100" title="${esc(`${f.m} mujeres · ${f.h} hombres`)}"><i class="g-m" style="flex-grow:${f.m}"></i><i class="g-h" style="flex-grow:${f.h}"></i><b class="mitad"></b>${b.objetivo != null ? `<b class="obj" style="left:${b.objetivo}%"></b>` : ''}</span>`;
      return `<div class="rg-b100-f${f.total ? ' total' : ''}"><span class="rg-n">${esc(f.nombre)}</span>${barra}<b class="rg-p ${mal ? 'mal' : ''}">${f.pct == null ? '—' : `${f.pct} %`}</b></div>`;
    })
    .join('');
  return `<div class="rg-b100">${filas}</div><div class="rg-leyenda"><span><i class="g-m"></i>Mujeres</span><span><i class="g-h"></i>Hombres</span><span>La línea fina, el 50 %${b.objetivo != null ? '; la gruesa, tu objetivo' : ''}</span></div>`;
}

function espejo(b) {
  const filas = b.filas
    .map((f) => {
      const max = Math.max(f.m, f.h) || 1;
      return `<div class="rg-esp-l">${esc(f.l)}</div>
        <div class="rg-esp-f"><span class="rg-pir-v">${esc(f.tm)}</span><span class="rg-pir-b izq"><i class="g-m" style="width:${pct(f.m, max)}%"></i></span><span class="rg-pir-b"><i class="g-h" style="width:${pct(f.h, max)}%"></i></span><span class="rg-pir-v der">${esc(f.th)}</span></div>`;
    })
    .join('');
  return `${leyendaGen()}<div class="rg-esp">${filas}</div><p class="rep-nota rg-centro">${b.nm} ${b.nm === 1 ? 'mujer' : 'mujeres'} · ${b.nh} ${b.nh === 1 ? 'hombre' : 'hombres'}</p>`;
}

const PINTA = { indice, semaforo, mosaico, calor, frases, numero, piramide, embudo, barras100, espejo };

/** El HTML de un bloque gráfico (o null si no lo es). */
export const htmlGrafico = (b) => (PINTA[b.t] ? PINTA[b.t](b) : null);
