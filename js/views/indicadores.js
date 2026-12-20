// Indicadores.
//  · Pestaña Indicadores con «Todos» los hoteles: una tarjeta por indicador con el total de Barcelona,
//    el objetivo, su evolución mes a mes y el detalle de cada hotel.
//  · Pestaña Indicadores con un hotel: solo ese hotel, comparado con el mes anterior, el total BCN y el objetivo.
//  · Arriba eliges «Visibles» (los que marcas en el catálogo) o «Todos» los indicadores.
//  · Barrita en la ficha del hotel: cada indicador visible en una tesela, con las tres comparaciones.
//  · Catálogo: todos los indicadores; cuáles se ven, cómo se acumulan, si es mejor que suban o bajen,
//    el objetivo (común para todos los hoteles) y la definición.

import * as I from '../core/indicadores.js';
import { hoteles } from '../core/consultas.js';
import { hotelActual, elegirHotel } from '../contexto.js';
import { esc, icon, dialog, plural } from '../ui.js';
import { grafico, pintarGraficos } from './grafico.js';
import { openAjustes } from './ajustes.js';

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
  if (info.cierre) return '<span class="chip cierre">Cierre de mes</span>';
  const f = info.fechaCorte ? ` · datos a ${Number(info.fechaCorte.slice(8, 10))} ${I.nombreMes(info.fechaCorte.slice(0, 7))}` : '';
  return `<span class="chip prov">Provisional${esc(f)}</span>`;
}

function seg(nombre, attr, opciones, actual, etiqueta) {
  return `<div class="seg seg-sm" role="radiogroup" aria-label="${esc(etiqueta)}">${opciones
    .map(([v, t]) => `<label><input type="radio" name="${nombre}" value="${v}" ${attr} ${actual === v ? 'checked' : ''}><span>${esc(t)}</span></label>`)
    .join('')}</div>`;
}
const segModo = (nombre) =>
  seg(nombre, 'data-ind-modo', [['mes', 'Mes'], ['acum', 'Acumulado']], I.modo(), 'Dato del mes o acumulado del año');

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
      ${segModo('ind-modo')}
      ${seg('ind-ver', 'data-ind-ver', [['visibles', `Visibles · ${nVis}`], ['todos', `Todos · ${nTodos}`]], I.ver(), 'Indicadores visibles o todos')}
      ${estadoPeriodo(p)}
      <button class="btn ghost sm" data-catalogo>${icon('list', 18)}Catálogo</button>
    </div>`;

  const nH = hoteles().length;
  el.innerHTML = `
    <div class="view-head"><h1>Indicadores</h1>
      <span class="sub">${h ? esc(h.data.nombre) : `Total BCN · ${plural(nH, 'hotel', 'hoteles')}`} · ${
        I.modo() === 'acum' ? `acumulado de ene a ${esc(I.nombreMes(p))}` : 'dato del mes'
      }</span></div>
    ${filtros}
    ${sinBcn ? '<p class="hint aviso-bcn">Falta el total de Barcelona de este mes. Se carga en el Excel como un hotel más, con el código BCN.</p>' : ''}
    ${
      h
        ? `<div class="g-leyenda" aria-hidden="true"><span><i class="g-mu principal"></i>${esc(h.data.nombre)}</span><span><i class="g-mu contexto"></i>Total BCN</span><span><i class="g-mu objetivo"></i>Objetivo</span></div>`
        : ''
    }
    <div class="ind-grid${h ? ' uno' : ''}">
      ${inds.map((i) => (h ? tarjetaHotel(i, h, p) : tarjetaTodos(i, p))).join('')}
    </div>
    ${inds.length ? '' : '<p class="hint">No hay ningún indicador visible. Márcalos en el catálogo o elige «Todos».</p>'}`;

  pintarGraficos(el);
  irAlIndicador(el);

  el.onclick = (e) => {
    if (e.target.closest('[data-catalogo]')) return openCatalogo();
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

/** Con «Todos»: total de Barcelona, objetivo, gráfico y la tabla de hoteles. */
function tarjetaTodos(i, p) {
  const c = I.comparar(null, i.code, p);
  const obj = I.objetivo(i.code, p);
  const filas = hoteles()
    .map((h) => {
      const x = I.comparar(h.id, i.code, p);
      return `<tr>
        <th scope="row"><button class="link-in" data-hotel="${esc(h.id)}" title="Ver ${esc(h.data.nombre)}">${esc(h.data.nombre)}</button></th>
        <td class="num">${esc(I.fmt(i.code, x.v))}</td>
        <td>${delta(i.code, x.dMes, x.jMes, '', { corto: true })}</td>
        <td>${obj == null ? '' : delta(i.code, x.dObj, x.jObj, '', { objetivo: true, corto: true })}</td>
      </tr>`;
    })
    .join('');
  // El objetivo es por hotel: si el indicador es una suma, el total BCN no se compara con él.
  const kpiObj =
    obj == null
      ? '<strong class="sin">—</strong><span class="dl nada">sin objetivo</span>'
      : `<strong>${esc(I.fmt(i.code, obj))}</strong>${
          c.objetivo == null ? '<span class="dl nada">por hotel</span>' : delta(i.code, c.dObj, c.jObj, 'el total', { objetivo: true })
        }`;
  return `<article class="card ind-card" data-ind="${esc(i.code)}">
    ${cabecera(i)}
    <div class="ind-kpis">
      <div class="kpi"><span class="lbl">Total BCN</span><strong>${esc(I.fmt(i.code, c.v))}</strong>${delta(i.code, c.dMes, c.jMes, queMes(p))}</div>
      <div class="kpi"><span class="lbl">Objetivo</span>${kpiObj}</div>
    </div>
    ${cfgGrafico(i, null, p)}
    <table class="ind-tabla">
      <thead><tr><th scope="col">Hotel</th><th scope="col" class="num">${I.modo() === 'acum' ? 'Acum.' : 'Mes'}</th><th scope="col">${esc(queMes(p))}</th><th scope="col">${
        obj == null ? '' : 'vs obj.'
      }</th></tr></thead>
      <tbody>${filas}</tbody>
    </table>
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

/** Al llegar desde una tesela de la ficha, se baja hasta ese indicador. */
function irAlIndicador(el) {
  let code = null;
  try {
    code = sessionStorage.getItem('bcn-ind-ir');
    sessionStorage.removeItem('bcn-ind-ir');
  } catch {}
  if (!code) return;
  const card = el.querySelector(`[data-ind="${CSS.escape(code)}"]`);
  if (!card) return;
  requestAnimationFrame(() => {
    card.scrollIntoView({ block: 'start' });
    card.classList.add('destello');
  });
}

// ── Barrita de la ficha del hotel ───────────────────────────────────────────

export function barraIndicadores(h) {
  const p = I.periodoActual();
  if (!p) {
    return `<section class="card ind-barra vacia"><span>${icon('chart', 18)}</span><p class="hint">Los indicadores del hotel aparecerán aquí cuando cargues el primer Excel de datos.</p></section>`;
  }
  const inds = I.visibles();
  if (!inds.length) {
    return `<section class="card ind-barra vacia"><span>${icon('chart', 18)}</span><p class="hint">No hay indicadores visibles. Márcalos en el catálogo de la pestaña Indicadores.</p></section>`;
  }
  const cols = inds.length <= 6 ? inds.length : Math.ceil(inds.length / 2);
  const teselas = inds
    .map((i) => {
      const c = I.comparar(h.id, i.code, p);
      return `<a class="kpi-t" href="#indicadores" data-ind-ir="${esc(i.code)}" title="${esc(i.nombre)}">
        <span class="lbl">${esc(i.corto || i.nombre)}</span>
        <strong>${esc(I.fmt(i.code, c.v))}</strong>
        <span class="dls">
          ${delta(i.code, c.dMes, c.jMes, I.nombreMes(I.mover(p, -1)))}
          ${I.comparaConBcn(i) ? delta(i.code, c.dBcn, c.jBcn, 'BCN') : ''}
          ${c.objetivo == null ? '<span class="dl nada">—<small>obj.</small></span>' : delta(i.code, c.dObj, c.jObj, 'obj.', { objetivo: true })}
        </span>
      </a>`;
    })
    .join('');
  return `<section class="card ind-barra" aria-label="Indicadores del hotel">
    <div class="sec-head">
      <h2>Indicadores</h2>
      <span class="sub">${esc(I.nombrePeriodo(p))}</span>
      ${estadoPeriodo(p)}
      ${segModo('ficha-ind-modo')}
      <a class="link-btn" href="#indicadores">Ver detalle${icon('next', 16)}</a>
    </div>
    <div class="kpi-fila" style="--cols:${cols}" data-scroll="kpis">${teselas}</div>
  </section>`;
}

/** Manejadores de la barrita: el cambio mes/acumulado y recordar a qué indicador ibas. */
export function engancharBarra(root) {
  const barra = root.querySelector('.ind-barra');
  if (!barra) return;
  barra.addEventListener('change', (e) => {
    if (e.target.matches('[data-ind-modo]')) I.setVista({ modo: e.target.value });
  });
  barra.addEventListener('click', (e) => {
    const t = e.target.closest('[data-ind-ir]');
    if (!t) return;
    try {
      sessionStorage.setItem('bcn-ind-ir', t.dataset.indIr);
    } catch {}
  });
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
