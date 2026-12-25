// Gráficos de los reportes: el ánimo (índice, semáforo por hotel, mosaico de bolitas, mapa de calor) y el género
// (el número, pirámides, barras al 100 %, el espejo de tu atención), y las frases de «Lo que dicen los datos».
// HTML y SVG planos con los colores del tema: se ven igual en claro y en oscuro y salen al imprimir.
// Cada gráfico lleva su texto (cifras y leyenda), así que el color nunca es lo único que dice algo.

import { esc } from '../ui.js';

const NOMBRE = { bien: 'Todo en orden', regular: 'Seguir de cerca', preocupa: 'Necesita apoyo', '': 'Sin marcar' };
/** Tramo de un índice (0–100) para su color: necesita apoyo, seguir de cerca o todo en orden. */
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

// ── Qué necesita el equipo ──────────────────────────────────────────────────────────────

function indice(b) {
  const r = b.reparto;
  const cob = b.total ? Math.round((b.marcadas / b.total) * 100) : 0;
  const d = b.delta;
  const delta = d == null ? '' : `<span class="rg-delta ${d > 0 ? 'ok' : d < 0 ? 'mal' : ''}">${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${d ? Math.abs(d) : ''} ${esc(b.vs)}</span>`;
  // Grupos pequeños (menos de b.min): sin índice con pocas marcadas y sin reparto con poca gente.
  const pocos = b.valor == null && b.marcadas > 0;
  return `<div class="rg-indice">
      <div class="rg-ind-n b-${tramo(b.valor)}"><b>${b.valor ?? '—'}</b><small>/100</small></div>
      <div class="rg-ind-d">${delta}<span class="rg-lbl">Índice del equipo · 8 semanas</span>${lineaSemanas(b.serie)}</div>
    </div>
    ${pocos || !r ? `<p class="rg-pocos">${!r ? `Menos de ${b.min} personas: no se da el índice ni el reparto` : `Con menos de ${b.min} personas con semáforo no se da el índice`}, para que no se pueda saber quién es quién.</p>` : ''}
    ${
      r
        ? `<div class="rg-chips">
      <span class="rg-chip"><i class="b-bien"></i>${r.bien} en orden</span>
      <span class="rg-chip"><i class="b-regular"></i>${r.regular} a seguir de cerca</span>
      <span class="rg-chip"><i class="b-preocupa"></i>${r.preocupa} ${r.preocupa === 1 ? 'necesita' : 'necesitan'} apoyo</span>
    </div>`
        : ''
    }
    <div class="rg-cob">${anillo(cob)}<span><b>${cob} %</b> del equipo con semáforo · ${b.marcadas} de ${b.total}${b.marcadas < b.total ? '. El resto, sin marcar.' : '.'}</span></div>`;
}

function semaforo(b) {
  const filas = b.filas
    .map((f) => {
      const n = f.bien + f.regular + f.preocupa + f.sin;
      if (f.pocos) return `<div class="rg-sem-f pocos"><span class="rg-n">${esc(f.nombre)}</span><span class="rg-pocos-f">Menos de ${b.min} personas</span><b class="rg-ix t-sin">—</b></div>`;
      const seg = (k, v) => (v ? `<i class="b-${k}" style="flex-grow:${v}"></i>` : '');
      const titulo = `${f.bien} en orden · ${f.regular} a seguir de cerca · ${f.preocupa} ${f.preocupa === 1 ? 'necesita' : 'necesitan'} apoyo · ${f.sin} sin marcar`;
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
    ${b.fuera ? `<p class="rg-pocos">${b.fuera === 1 ? 'Falta 1 persona' : `Faltan ${b.fuera} personas`} de grupos de menos de ${b.min}, para que no se pueda saber quién es quién.</p>` : ''}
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

// ── A hoy, semanal y mensual ────────────────────────────────────────────────

const pctDe = (v, max) => Math.max(0, Math.min(100, max ? (v / max) * 100 : 0));
/** Bolita con iniciales, del color del semáforo de la persona. */
const avatar = (x, cls = '') => `<span class="rg-av b-${x.v || 'sin'} ${cls}" aria-hidden="true">${esc(x.ini)}</span>`;
const nombreYMeta = (x) => `<span class="rg-gt"><b>${esc(x.txt)}</b>${x.meta ? `<small>${esc(x.meta)}</small>` : ''}</span>`;
/** Anillo con el % dentro (cobertura). */
const anilloPct = (p) =>
  `<span class="rg-anillo-n ${p == null ? '' : p < 50 ? 'mal' : 'ok'}" title="${p == null ? 'Sin personas' : `${p} % a tiempo`}">${anillo(p ?? 0)}<b>${p ?? '—'}</b></span>`;

/** Barritas de los últimos meses (la última, de color). */
export function miniBarras(serie) {
  const max = Math.max(1, ...serie);
  return `<span class="rg-mini" aria-hidden="true">${serie.map((v, k) => `<i class="${k === serie.length - 1 ? 'ult' : ''}" style="height:${Math.max(6, pctDe(v, max))}%"></i>`).join('')}</span>`;
}

function tablero(b) {
  const max = Math.max(30, ...b.filas.map((f) => f.dias ?? 0));
  const filas = b.filas
    .map((f) => {
      const mal = !f.centro && (f.dias == null || f.dias > b.umbral);
      const barra = f.centro
        ? '<span class="rg-lbl">no se visita</span>'
        : `<span class="rg-dsv"><span class="rg-pista"><i class="${mal ? 'mal' : ''}" style="width:${f.dias == null ? 100 : pctDe(f.dias, max)}%"></i><b class="rg-raya" style="left:${pctDe(b.umbral, max)}%"></b></span><b class="rg-dsv-n ${mal ? 'mal' : ''}">${f.dias == null ? 'nunca' : f.dias}</b></span>`;
      return `<div class="rg-tab-f"><span class="rg-n">${esc(f.nombre)}</span>${barra}${anilloPct(f.cob)}<b class="rg-badge ${f.venc ? 'mal' : ''}" title="Tareas vencidas">${f.venc}</b></div>`;
    })
    .join('');
  return `<div class="rg-tab"><div class="rg-tab-cab"><span>Hotel</span><span>Días sin visita</span><span>Cobert.</span><span>Venc.</span></div>${filas}</div>
    <div class="rg-leyenda"><span><i class="rg-c-mal"></i>Más de ${b.umbral} días</span><span><i class="rg-c-neutro"></i>Dentro de plazo</span></div>`;
}

function gente(b) {
  return `<ul class="rg-gente">${b.items
    .map((x) => (x.cls === 'mas' ? `<li class="mas"><span class="rg-lbl">${esc(x.txt)}</span></li>` : `<li>${avatar(x)}${nombreYMeta(x)}${x.tag ? `<span class="rg-tag ${esc(x.tagCls || '')}">${esc(x.tag)}</span>` : ''}</li>`))
    .join('')}</ul>`;
}

function pista(b) {
  return `<div class="rg-pistas">${b.items
    .map(
      (x) => `<div class="rg-pista-f">${nombreYMeta(x)}<span class="rg-pista-t" aria-hidden="true">${[0, 30, 60, 90].map((h) => `<b style="left:${pctDe(h, 90)}%"></b>`).join('')}<i style="left:${pctDe(x.dia, 90)}%"></i></span><span class="rg-pista-d">día ${x.dia}</span></div>`,
    )
    .join('')}<div class="rg-pista-f rg-pista-esc" aria-hidden="true"><span></span><span class="rg-pista-e">${[0, 30, 60, 90].map((h) => `<small style="left:${pctDe(h, 90)}%">${h}</small>`).join('')}</span><span></span></div></div>`;
}

function tira(b) {
  const marcas = new Set(b.marcas);
  return `<div class="rg-tira" style="--n:${b.n}" aria-hidden="true">${Array.from({ length: b.n }, (_, k) => `<i class="${k === 0 ? 'hoy' : ''}${marcas.has(k) ? ' si' : ''}"></i>`).join('')}</div>
    <div class="rg-tira-l" aria-hidden="true"><span>hoy</span><span>+${Math.floor((b.n - 1) / 2)}</span><span>+${b.n - 1}</span></div>
    <ul class="rep-lista">${b.items.map((x) => `<li><span class="t">${esc(x.txt)}</span> <span class="m">${esc(x.meta)}</span></li>`).join('')}</ul>`;
}

function retraso(b) {
  const t = b.tramos;
  const seg = (k, n, txt) => (n ? `<i class="rg-t-${k}" style="flex-grow:${n}" title="${esc(txt)}">${n}</i>` : '');
  const max = Math.max(30, ...b.items.map((x) => x.dias));
  return `<div class="rg-tramos" role="img" aria-label="${t.a} de menos de 7 días, ${t.b} de 7 a 30, ${t.c} de más de 30">${seg('a', t.a, 'Menos de 7 días')}${seg('b', t.b, 'De 7 a 30 días')}${seg('c', t.c, 'Más de 30 días')}</div>
    <div class="rg-leyenda"><span><i class="rg-t-a"></i>Menos de 7 días</span><span><i class="rg-t-b"></i>7 a 30</span><span><i class="rg-t-c"></i>Más de 30</span></div>
    <div class="rg-ret">${b.items
      .map((x) => `<div class="rg-ret-f">${nombreYMeta(x)}<span class="rg-ret-b"><i class="${x.dias > 30 ? 'mal' : 'reg'}" style="width:${pctDe(x.dias, max)}%"></i></span><b class="rg-ret-d">${x.dias} d</b></div>`)
      .join('')}${b.mas ? `<p class="rg-lbl">y ${b.mas} más</p>` : ''}</div>`;
}

/** Línea de 12 meses con la del objetivo discontinua y el último punto de su color. */
function lineaKpi(serie, obj, j) {
  const W = 160;
  const H = 40;
  const vs = serie.filter((v) => v != null);
  if (vs.length < 2) return '';
  const todos = obj != null ? [...vs, obj] : vs;
  let [lo, hi] = [Math.min(...todos), Math.max(...todos)];
  if (hi - lo < 1e-9) [lo, hi] = [lo - 1, hi + 1];
  const x = (k) => 4 + (k * (W - 8)) / (serie.length - 1);
  const y = (v) => H - 5 - ((v - lo) / (hi - lo)) * (H - 10);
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
  return `<svg class="rg-linea rg-kpi-l" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    ${obj != null ? `<line class="obj" x1="2" x2="${W - 2}" y1="${y(obj).toFixed(1)}" y2="${y(obj).toFixed(1)}"/>` : ''}
    ${tramos.map((t) => (t.length > 1 ? `<polyline points="${t.join(' ')}"/>` : '')).join('')}
    ${serie[ult] != null ? `<circle class="ult ${j === 'bien' ? 'b-bien' : j === 'mal' ? 'b-preocupa' : 'b-neutro'}" cx="${x(ult).toFixed(1)}" cy="${y(serie[ult]).toFixed(1)}" r="4"/>` : ''}</svg>`;
}

function kpis(b) {
  return `<div class="rg-kpis">${b.items
    .map((x) => {
      const juicio = x.obj ? `<span class="${x.j === 'bien' ? 'ok' : x.j === 'mal' ? 'mal' : ''}">${x.j === 'bien' ? '✓ cumple' : x.j === 'mal' ? '✗ no cumple' : 'objetivo'} · obj. ${esc(x.obj)}</span>` : '<span>sin objetivo</span>';
      const estado = b.bala
        ? juicio
        : `${x.delta ? `<span class="${x.jd === 'bien' ? 'ok' : x.jd === 'mal' ? 'mal' : ''}">${esc(x.delta.txt)}</span>` : ''}${x.obj ? `${x.delta ? ' · ' : ''}<span class="${x.j === 'bien' ? 'ok' : x.j === 'mal' ? 'mal' : ''}">${x.j === 'bien' ? '✓' : x.j === 'mal' ? '✗' : ''} obj. ${esc(x.obj)}</span>` : ''}`;
      const puedeBala = b.bala && x.num != null && x.objNum != null && x.num >= 0 && x.objNum >= 0;
      const max = puedeBala ? Math.max(x.num, x.objNum) * 1.25 || 1 : 1;
      const bala = puedeBala
        ? `<span class="rg-bala" aria-hidden="true"><i class="${x.j === 'bien' ? 'ok' : x.j === 'mal' ? 'mal' : ''}" style="width:${pctDe(x.num, max)}%"></i><b class="rg-raya" style="left:${pctDe(x.objNum, max)}%"></b></span>`
        : '';
      const extra = [x.bcn ? `BCN ${x.bcn}` : '', x.anio ? `año ${x.anio}` : ''].filter(Boolean).join(' · ');
      return `<div class="rg-kpi"><span class="rg-kpi-n">${esc(x.nombre)}${x.mes ? ` <small>· ${esc(x.mes)}</small>` : ''}</span><b class="rg-kpi-v">${esc(x.v)}</b><span class="rg-kpi-s">${estado}</span>${bala}${lineaKpi(x.serie, x.objNum, x.j)}${extra ? `<small class="rg-kpi-x">${esc(extra)}</small>` : ''}</div>`;
    })
    .join('')}</div>`;
}

function meses(b) {
  const max = Math.max(1, ...b.items.map((x) => x.visitas + x.interacciones));
  return `<div class="rg-meses">${b.items
    .map((x) => {
      const t = x.visitas + x.interacciones;
      const tit = x.futuro ? `${x.l}: todavía no` : `${x.l}: ${x.visitas} visitas · ${x.interacciones} interacciones`;
      return `<div class="rg-mes ${x.futuro ? 'futuro' : ''}" title="${esc(tit)}"><span class="rg-mes-c"><span class="rg-mes-b" style="height:${pctDe(t, max)}%">${x.visitas ? `<i class="v" style="flex-grow:${x.visitas}"></i>` : ''}${x.interacciones ? `<i class="i" style="flex-grow:${x.interacciones}"></i>` : ''}</span></span><small>${esc(x.l.charAt(0).toUpperCase())}</small></div>`;
    })
    .join('')}</div><div class="rg-leyenda"><span><i class="rg-c-int"></i>Interacciones</span><span><i class="rg-c-vis"></i>Visitas</span></div>`;
}

/** Nivel de 0 a 4 de un número frente al máximo (para los tonos de las casillas). */
const nivel = (n, max) => (!n ? 0 : Math.min(4, Math.max(1, Math.ceil((n / Math.max(1, max)) * 4))));

function dias(b) {
  const max = Math.max(1, ...b.items.map((x) => x.n));
  return `<div class="rg-dias">${b.items
    .map(
      (x) =>
        `<div class="rg-dia"><span class="rg-dia-c ${x.futuro ? 'futuro' : `n${nivel(x.n, max)}`}" title="${esc(`${x.l}: ${x.futuro ? 'todavía no' : `${x.n} interacciones${x.visita ? ' · visita' : ''}`}`)}">${x.futuro || !x.n ? '' : x.n}${x.visita ? '<i class="rg-visita" aria-label="visita"></i>' : ''}</span><small>${esc(x.l)}</small></div>`,
    )
    .join('')}</div><div class="rg-leyenda"><span>Color: interacciones de ese día</span><span><i class="rg-c-visita"></i>Día con visita</span></div>`;
}

function chips(b) {
  return `<div class="rg-chips">${b.items.map((x) => `<span class="rg-chip ${x.ok ? 'si' : 'no'}">${x.ok ? '' : '<span class="sr">Sin tocar: </span>'}${esc(x.txt)}</span>`).join('')}</div>`;
}

function titular(b) {
  return `<p class="rg-titular">${b.partes.map((x) => (x.cls ? `<span class="${esc(x.cls)}">${esc(x.txt)}</span>` : esc(x.txt))).join('')}</p>`;
}

function calendario(b) {
  const max = Math.max(1, ...b.dias.map((x) => x.n));
  const huecos = Array.from({ length: b.primero }, () => '<span></span>').join('');
  const celdas = b.dias
    .map((x) => {
      const tit = x.futuro ? `${x.d}: todavía no` : `${x.d}: ${x.n} interacciones${x.visitas.length ? ` · visita a ${x.visitas.join(', ')}` : ''}`;
      return `<span class="rg-cal-d ${x.futuro ? 'futuro' : `n${nivel(x.n, max)}`}${x.visitas.length ? ' con-visita' : ''}" title="${esc(tit)}">${x.d}</span>`;
    })
    .join('');
  return `<div class="rg-mesc">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => `<small>${d}</small>`).join('')}${huecos}${celdas}</div>
    <div class="rg-leyenda"><span>Menos</span><span class="rg-rampa">${[0, 1, 2, 3, 4].map((k) => `<i class="n${k}"></i>`).join('')}</span><span>Más interacciones</span><span><i class="rg-c-visita-cal"></i>Visita</span></div>
    ${b.hoteles.length ? `<div class="rg-chips rg-cal-h">${b.hoteles.map((x) => `<span class="rg-chip"><b>${esc(x.nombre)}</b> <span>${esc(x.txt)}</span></span>`).join('')}</div>` : '<p class="rep-nada">Ninguna visita.</p>'}`;
}

function coberturaB(b) {
  const filas = b.filas
    .map((f) => {
      const mal = f.pct != null && f.pct < 50;
      const sv = f.centro ? '—' : f.max == null ? 'sin vis.' : `${f.max} d`;
      const svMal = !f.centro && (f.max == null || f.max > b.umbral);
      return `<div class="rg-cob-f"><span class="rg-n">${esc(f.nombre)}</span><span class="rg-pista" title="${esc(`${f.dentro} de ${f.total}`)}"><i class="${mal ? 'mal' : 'ok'}" style="width:${f.pct ?? 0}%"></i><b class="rg-raya" style="left:50%"></b></span><b class="rg-p ${mal ? 'mal' : ''}">${f.pct == null ? '—' : `${f.pct} %`}</b><span class="rg-badge ancho ${svMal ? 'mal' : ''}" title="Máximo de días seguidos sin visita">${sv}</span></div>`;
    })
    .join('');
  return `<div class="rg-tab"><div class="rg-cob-f rg-tab-cab"><span>Hotel</span><span>A tiempo</span><span></span><span>Sin vis.</span></div>${filas}</div>`;
}

function porhotel(b) {
  return `<div class="rg-ph">${b.filas
    .map((f) => {
      const visita = f.visitas ? `<span class="rg-pill">Visita${f.visitas > 1 ? ` ×${f.visitas}` : ''}</span>` : '';
      const gente_ = f.personas.map((p) => `<span class="rg-av sm b-${p.v || 'sin'}" title="${esc(p.nombre)}">${esc(p.ini)}</span>`).join('');
      return `<div class="rg-ph-f ${f.cuenta ? '' : 'vacia'}"><span class="rg-gt"><b>${esc(f.nombre)}</b><small>${esc(f.cuenta || '—')}</small></span><span class="rg-ph-p">${f.cuenta ? `${visita}${gente_}` : `<span class="rg-lbl">sin tocar ${esc(b.cuando)}</span>`}</span></div>`;
    })
    .join('')}</div><div class="rg-leyenda"><span><i class="rg-c-vis"></i>Visita</span>${['bien', 'regular', 'preocupa', ''].map((k) => `<span><i class="b-${k || 'sin'}"></i>${NOMBRE[k]}</span>`).join('')}</div>`;
}

function hechas(b) {
  return `<ul class="rg-hechas">${b.items.map((x) => `<li><i aria-hidden="true">✓</i><span class="t">${esc(x.txt)}</span><small>${esc(x.meta)}</small></li>`).join('')}</ul>`;
}

function agenda(b) {
  const cols = b.dias
    .map(
      (d, k) =>
        `<div class="rg-ag-d ${k > 4 ? 'finde' : ''}"><small>${d.d}</small><b>${d.n}</b><span class="rg-ag-i">${d.items.map((x) => `<i class="${x.k}" aria-hidden="true">${esc(x.ic)}</i>`).join('')}</span></div>`,
    )
    .join('');
  const lista_ = b.items.length
    ? `<ul class="rg-ag-l">${b.items.map((x) => `<li><i class="${x.k}" aria-hidden="true">${esc(x.ic)}</i><span><b>${esc(x.dia)}</b> · <span class="t">${esc(x.txt)}</span>${x.meta ? ` <span class="m">(${esc(x.meta)})</span>` : ''}</span></li>`).join('')}</ul>`
    : '<p class="rep-nada">Nada en la semana próxima.</p>';
  return `<div class="rg-ag">${cols}</div>${lista_}`;
}

function umbral(b) {
  return `<ul class="rg-gente rg-umb">${b.items
    .map((x) => {
      const max = Math.max(x.dias ?? 0, x.umbral) * 1.15;
      const barra =
        x.dias == null
          ? '<span class="rg-pista nunca"><i style="width:100%"></i></span>'
          : `<span class="rg-pista"><i class="${x.dias > x.umbral ? 'mal' : ''}" style="width:${pctDe(x.dias, max)}%"></i><b class="rg-raya" style="left:${pctDe(x.umbral, max)}%"></b></span>`;
      return `<li>${avatar(x)}<span class="rg-umb-c"><span class="rg-umb-t">${nombreYMeta(x)}<span class="rg-tag mal">${esc(x.tag)}</span></span>${barra}</span></li>`;
    })
    .join('')}</ul>`;
}

const PINTA = {
  indice, semaforo, mosaico, calor, frases, numero, piramide, embudo, barras100, espejo,
  tablero, gente, pista, tira, retraso, kpis, meses, dias, chips, titular, calendario, cobertura: coberturaB, porhotel, hechas, agenda, umbral,
};

/** El HTML de un bloque gráfico (o null si no lo es). */
export const htmlGrafico = (b) => (PINTA[b.t] ? PINTA[b.t](b) : null);
