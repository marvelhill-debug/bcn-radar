// La 1.0, con tres piezas:
//  · El estreno: la primera vez que abres la 1.0, el radar barre la pantalla y enciende tus hoteles (colocados según
//    su ubicación), cae confeti y sale el «1.0». Una vez por dispositivo; se repite tocando 5 veces la versión en
//    Ajustes → Datos.
//  · Tu año en BCN Radar: pantallas que pasas con el dedo, al estilo de los resúmenes anuales de las apps de música,
//    con una tarjeta para compartir (sin nombres de personas) y la copia de seguridad al final. Está en Reportes y
//    se abre sola una vez al año, del 15 de diciembre en adelante.
//  · Cómo hemos llegado aquí: de la 0.1 a la 1.0.
// Todo se calcula en el dispositivo con tus datos: sin conexión y sin que salga nada de la app.

import { getMeta, setMeta } from '../core/store.js';
import { hoteles } from '../core/consultas.js';
import { esCentro } from '../core/schema.js';
import { resumenAnio, aniosConDatos, anioPorDefecto, intsDelAnio, MIN_PARA_ABRIRSE, MESES_C, DIAS_C } from '../core/anio.js';
import { HISTORIA, VERSIONES, DIAS } from '../core/historia.js';
import { VERSION_CORTA, VERSION_MAYOR } from '../core/version.js';
import { crearCopia } from '../core/sync.js';
import { exportar } from './sincronizar.js';
import { menosMovimiento } from '../theme.js';
import { esc, icon, logo, dialog, toast, hoyISO, fmtFecha, fmtFechaLarga, plural, parseISODate } from '../ui.js';

/** Lo que se estrena: cuando cambie el número grande, habrá otro estreno. */
const ESTRENO = VERSION_MAYOR;
/** Segundos que tarda el barrido del radar en dar la primera vuelta. */
const VUELTA = 2.6;

const anioDeHoy = () => Number(hoyISO().slice(0, 4));

// ── Cuándo sale cada cosa ───────────────────────────────────────────────────

/** Al abrir la app (con tu nombre ya puesto): el estreno la primera vez; si no, tu año, cuando toca. */
export function alArrancar() {
  if (getMeta('estreno') !== ESTRENO) return openEstreno();
  if (tocaElAnio()) return openAnio({ auto: true });
}

/** Quien empieza ahora (la bienvenida) no tiene nada que estrenar ni que resumir: se da por visto. */
export async function darPorVisto() {
  await setMeta('estreno', ESTRENO);
  await setMeta('anioVisto', anioDeHoy());
}

/** Del 15 de diciembre en adelante, una vez, si el año tiene algo que contar. */
export function tocaElAnio() {
  const hoy = hoyISO();
  const y = anioDeHoy();
  return hoy.slice(5, 7) === '12' && Number(hoy.slice(8, 10)) >= 15 && getMeta('anioVisto') !== y && intsDelAnio(y).length >= MIN_PARA_ABRIRSE;
}

// ── Utilidades ──────────────────────────────────────────────────────────────

/** Números al azar, pero siempre los mismos (el confeti cae igual cada vez). */
function azar(semilla = 7) {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ubiValida = (u) => u && Number.isFinite(u.lat) && Number.isFinite(u.lon);
const diasEntre = (a, b) => Math.round((parseISODate(b) - parseISODate(a)) / 86400000);
const pct = (v, max) => (max ? Math.max(3, Math.round((v / max) * 100)) : 0);
const nf = (n) => Number(n).toLocaleString('es-ES');

// ── El estreno ──────────────────────────────────────────────────────────────

/**
 * Los hoteles en el radar: los que tienen ubicación, en su sitio (el centro, el punto medio de todos); los que no,
 * en un anillo por fuera. x e y van de -1 a 1; `d`, cuándo los toca el barrido (va como las agujas del reloj).
 */
export function puntosRadar() {
  const hs = hoteles().filter((h) => !esCentro(h));
  const con = hs.filter((h) => ubiValida(h.data.ubicacion));
  const sin = hs.filter((h) => !ubiValida(h.data.ubicacion));
  const pts = [];
  if (con.length === 1) pts.push({ h: con[0], x: 0.38, y: -0.38 });
  else if (con.length) {
    const lat0 = con.reduce((s, h) => s + h.data.ubicacion.lat, 0) / con.length;
    const lon0 = con.reduce((s, h) => s + h.data.ubicacion.lon, 0) / con.length;
    const k = Math.cos((lat0 * Math.PI) / 180);
    const xy = con.map((h) => ({ h, x: (h.data.ubicacion.lon - lon0) * k, y: -(h.data.ubicacion.lat - lat0) }));
    const r = Math.max(...xy.map((p) => Math.hypot(p.x, p.y))) || 1;
    xy.forEach((p) => pts.push({ h: p.h, x: (p.x / r) * 0.72, y: (p.y / r) * 0.72 }));
  }
  sin.forEach((h, k) => {
    const a = (k / sin.length) * 2 * Math.PI + 0.35;
    pts.push({ h, x: 0.86 * Math.sin(a), y: -0.86 * Math.cos(a) });
  });
  return pts.map((p) => {
    const ang = (Math.atan2(p.x, -p.y) + 2 * Math.PI) % (2 * Math.PI);
    return { ...p, d: Math.round((ang / (2 * Math.PI)) * VUELTA * 100) / 100 };
  });
}

function confeti(n = 56) {
  const r = azar(19);
  const colores = ['#E08463', '#E6B85C', '#C9D08F', '#7DBA84', '#F6F1E7', '#B4532F'];
  return Array.from({ length: n }, () => {
    const w = 6 + Math.round(r() * 8);
    const redondo = r() < 0.3;
    return `<i style="--x:${Math.round(r() * 100)}%;--w:${w}px;--h:${redondo ? w : Math.round(w * (1.6 + r()))}px;--r:${redondo ? '50%' : '2px'};--c:${colores[Math.floor(r() * colores.length)]};--del:${(VUELTA + r() * 1.4).toFixed(2)}s;--dur:${(2.6 + r() * 2.2).toFixed(2)}s;--dx:${Math.round((r() - 0.5) * 160)}px;--rot:${Math.round((r() - 0.5) * 1440)}deg"></i>`;
  }).join('');
}

/** El estreno de la 1.0. `repetir`: desde el huevo de pascua (no cambia nada guardado). */
export function openEstreno({ repetir = false } = {}) {
  if (!repetir) setMeta('estreno', ESTRENO);
  const pts = puntosRadar();
  const anio = anioPorDefecto();
  const hayAnio = intsDelAnio(anio).length > 0;
  const d = dialog(
    'dlg-estreno',
    `<div class="es">
      <button class="icon-btn es-x" data-close aria-label="Cerrar">${icon('close')}</button>
      <div class="es-radar" aria-hidden="true">
        <svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="97"/><circle cx="100" cy="100" r="66"/><circle cx="100" cy="100" r="34"/><path d="M100 3v194M3 100h194"/></svg>
        <span class="es-barrido"></span>
        ${pts.map((p) => `<i class="es-punto" style="left:${(50 + p.x * 50).toFixed(1)}%;top:${(50 + p.y * 50).toFixed(1)}%;--d:${p.d}s" title="${esc(p.h.data.nombre)}"></i>`).join('')}
        <b class="es-centro"></b>
      </div>
      <div class="es-texto">
        <p class="es-kick" style="--i:0">${logo(20)}BCN Radar</p>
        <h2 class="es-v" style="--i:1">1<span>.</span>0</h2>
        <p class="es-lema" style="--i:2">Ya no está en construcción: ahora es tu herramienta.</p>
        <p class="es-cifras" style="--i:3">${VERSIONES} versiones en ${DIAS} días${pts.length ? ` · ${plural(pts.length, 'hotel', 'hoteles')} en tu radar` : ''}</p>
        <div class="es-btns" style="--i:4">
          ${hayAnio ? `<button class="btn primary" type="button" data-es-anio>${icon('star', 18)}Ver tu ${anio}</button>` : `<button class="btn primary" type="button" data-close>Empezar</button>`}
          <button class="btn ghost" type="button" data-es-historia>Cómo hemos llegado aquí</button>
        </div>
      </div>
      <div class="es-confeti" aria-hidden="true">${confeti()}</div>
    </div>`,
  );
  d.classList.add('estreno');
  d.setAttribute('aria-label', 'BCN Radar 1.0');
  d.tabIndex = -1;
  d.focus(); // sin el anillo de foco en la X mientras gira el radar
  if (menosMovimiento()) d.classList.add('quieto');
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-es-anio]')) {
      d.close();
      openAnio({ anio, desdeEstreno: true });
    } else if (e.target.closest('[data-es-historia]')) openHistoria();
  });
  return d;
}

// ── Tu año ──────────────────────────────────────────────────────────────────

/** Las pantallas del año, con lo que haya que contar. Cada una: { id, tema, html }. */
export function pantallasAnio(r, { desdeEstreno = false, anios = [] } = {}) {
  const P = [];
  const nada = !r.total;
  const varios = anios.length > 1;
  const iAnio = anios.indexOf(r.anio);
  const usandola = r.empezaste ? diasEntre(r.empezaste, r.hasta) + 1 : 0;
  P.push({
    id: 'portada',
    tema: 'ink',
    html: `<p class="an-kick">${logo(20)}BCN Radar</p>
      <h2 class="an-mega">Tu ${r.anio}</h2>
      <p class="an-big">${r.enCurso ? `hasta hoy, ${esc(fmtFecha(r.hasta))}` : 'de enero a diciembre'}</p>
      ${r.empezaste ? `<p>Empezaste el ${esc(fmtFecha(r.empezaste))}: ${plural(usandola, 'día', 'días')} con BCN Radar.</p>` : ''}
      ${nada ? `<p>Todavía no hay nada apuntado en ${r.anio}.</p>` : '<p class="an-pista">Toca a la derecha o desliza para seguir.</p>'}
      ${
        varios
          ? `<div class="an-anios"><button class="icon-btn" type="button" data-an-anio="${anios[iAnio - 1] ?? ''}" ${iAnio > 0 ? '' : 'disabled'} aria-label="Año anterior">${icon('back', 20)}</button><b>${r.anio}</b><button class="icon-btn" type="button" data-an-anio="${anios[iAnio + 1] ?? ''}" ${iAnio < anios.length - 1 ? '' : 'disabled'} aria-label="Año siguiente">${icon('next', 20)}</button></div>`
          : ''
      }`,
  });
  if (nada) return P;

  const semanas = Math.max(1, diasEntre(r.primera, r.hasta) / 7);
  const media = Math.round(r.total / semanas);
  P.push({
    id: 'numeros',
    tema: 'terra',
    html: `<p class="an-kick">Tu año, en números</p>
      <div class="an-num">
        <div><b>${nf(r.visitas)}</b><span>${r.visitas === 1 ? 'visita' : 'visitas'}</span></div>
        <div><b>${nf(r.interacciones)}</b><span>${r.interacciones === 1 ? 'interacción' : 'interacciones'}</span></div>
        <div><b>${nf(r.personas)}</b><span>${r.personas === 1 ? 'persona distinta' : 'personas distintas'}</span></div>
        <div><b>${nf(r.dias)}</b><span>${r.dias === 1 ? 'día con algo apuntado' : 'días con algo apuntado'}</span></div>
      </div>
      ${media >= 1 && semanas >= 2 ? `<p>Desde el ${esc(fmtFecha(r.primera))}, una media de ${media} a la semana entre visitas e interacciones.</p>` : ''}`,
  });

  if (r.hotelTop) {
    const max = r.porHotel[0].n;
    P.push({
      id: 'hotel',
      tema: 'oliva',
      html: `<p class="an-kick">El hotel que más pisaste</p>
        <h2 class="an-mega an-nombre">${esc(r.hotelTop.nombre)}</h2>
        <p class="an-big">${plural(r.hotelTop.n, 'visita', 'visitas')}</p>
        ${r.porHotel.length > 1 ? `<div class="an-hb">${r.porHotel.map((h, i) => `<div class="${i === 0 ? 'max' : ''}"><span>${esc(h.nombre)}</span><i><i style="width:${pct(h.n, max)}%"></i></i><b>${h.n}</b></div>`).join('')}</div>` : ''}
        ${r.hotelesVisitables ? `<p>Visitaste ${r.hotelesVisitados} de tus ${plural(r.hotelesVisitables, 'hotel', 'hoteles')}.</p>` : ''}`,
    });
  }

  const mesesConDatos = r.porMes.filter((m) => m.visitas + m.interacciones).length;
  if (r.mesTop && mesesConDatos >= 2) {
    const tot = r.porMes.map((m) => m.visitas + m.interacciones);
    const max = Math.max(...tot);
    P.push({
      id: 'mes',
      tema: 'mostaza',
      html: `<p class="an-kick">Tu mejor mes</p>
        <h2 class="an-mega">${esc(r.mesTop.nombre)}</h2>
        <p class="an-big">${r.mesTop.n} entre visitas e interacciones</p>
        <div class="an-cols" style="--n:12">${r.porMes.map((m, i) => `<div class="${i === r.mesTop.mes ? 'max' : ''}${m.futuro ? ' fut' : ''}"><span><i style="height:${tot[i] ? pct(tot[i], max) : 0}%"></i></span><small>${MESES_C[i]}</small></div>`).join('')}</div>`,
    });
  }

  if (r.diaTop && r.total >= 5) {
    const max = Math.max(...r.porDia);
    P.push({
      id: 'ritmo',
      tema: 'crema',
      html: `<p class="an-kick">Tu día</p>
        <h2 class="an-mega">${esc(r.diaTop.nombre)}</h2>
        <p class="an-big">el ${r.diaTop.pct} % de lo que apuntaste</p>
        <div class="an-cols" style="--n:7">${r.porDia.map((n, i) => `<div class="${i === r.diaTop.dia ? 'max' : ''}"><span><i style="height:${n ? pct(n, max) : 0}%"></i></span><small>${DIAS_C[i]}</small></div>`).join('')}</div>
        ${r.horaTop ? `<p>Y tu hora: entre las ${r.horaTop.hora} y las ${r.horaTop.hora + 1}.</p>` : ''}`,
    });
  }

  if (r.km) {
    const diagonal = Math.floor(r.km.km / 11);
    P.push({
      id: 'km',
      tema: 'terra',
      html: `<p class="an-kick">De hotel en hotel</p>
        <h2 class="an-mega">≈ ${nf(r.km.km)} km</h2>
        <p class="an-big">en línea recta</p>
        <p>Entre los hoteles que visitaste el mismo día (${plural(r.km.dias, 'día', 'días')}). Es aproximado: la calle nunca va en línea recta.</p>
        ${diagonal >= 1 ? `<p>Más o menos, ${diagonal === 1 ? 'la Diagonal de punta a punta' : `${diagonal} veces la Diagonal de punta a punta`}.</p>` : ''}`,
    });
  }

  if (r.personasTop.length) {
    const [p, ...resto] = r.personasTop;
    P.push({
      id: 'personas',
      tema: 'ink',
      html: `<p class="an-kick">Con quien más hablaste <span class="an-priv">Solo para ti</span></p>
        <h2 class="an-mega an-nombre">${esc(p.nombre)}${p.clave ? ' ★' : ''}</h2>
        <p class="an-big">${plural(p.n, 'conversación', 'conversaciones')}</p>
        ${resto.length ? `<p>Y después: ${resto.map((x) => `${esc(x.nombre)}${x.clave ? ' ★' : ''} (${x.n})`).join(' y ')}.</p>` : ''}
        <p class="an-nota">No sale en la tarjeta para compartir.</p>`,
    });
  }

  if (r.tareas.hechas) {
    P.push({
      id: 'tareas',
      tema: 'mostaza',
      html: `<p class="an-kick">Tareas</p>
        <h2 class="an-mega">${nf(r.tareas.hechas)}</h2>
        <p class="an-big">${r.tareas.hechas === 1 ? 'tarea cerrada' : 'tareas cerradas'}</p>
        ${r.tareas.pendientes ? `<p>Te quedan ${plural(r.tareas.pendientes, 'pendiente', 'pendientes')}${r.tareas.vencidas ? ` (${plural(r.tareas.vencidas, 'vencida', 'vencidas')})` : ''}.</p>` : '<p>Y ninguna pendiente. Así da gusto.</p>'}`,
    });
  }

  if (r.animo) {
    const s = r.animo.semaforos;
    const n = s.bien + s.regular + s.preocupa || 1;
    const seg = [
      ['bien', 'Todo en orden'],
      ['regular', 'Seguir de cerca'],
      ['preocupa', 'Necesita apoyo'],
    ].filter(([k]) => s[k]);
    P.push({
      id: 'animo',
      tema: 'ink',
      html: `<p class="an-kick">Qué necesitaba tu equipo <span class="an-priv">Solo para ti</span></p>
        <h2 class="an-mega">${nf(r.animo.total)}</h2>
        <p class="an-big">${r.animo.total === 1 ? 'semáforo marcado' : 'semáforos marcados'}</p>
        <div class="an-rep">${seg.map(([k]) => `<i class="b-${k}" style="flex:${s[k]}"></i>`).join('')}</div>
        <div class="an-rep-l">${seg.map(([k, l]) => `<span><i class="b-${k}"></i>${l} ${Math.round((s[k] / n) * 100)} %</span>`).join('')}</div>
        ${r.animo.indice != null ? `<p>Índice del equipo ${r.enCurso ? 'hoy' : 'a fin de año'}: <b>${r.animo.indice}/100</b>${r.animo.antes?.valor != null ? (r.animo.antes.valor === r.animo.indice ? ` (igual que a finales de ${esc(r.animo.antes.mes)})` : ` (a finales de ${esc(r.animo.antes.mes)}, ${r.animo.antes.valor})`) : ''}.</p>` : ''}`,
    });
  }

  if (r.indicador) {
    const x = r.indicador;
    const vs = x.serie;
    const [lo, hi] = [Math.min(...vs), Math.max(...vs)];
    const pts = vs.map((v, i) => `${((i / (vs.length - 1)) * 300).toFixed(1)},${(70 - ((v - lo) / (hi - lo || 1)) * 60).toFixed(1)}`).join(' ');
    P.push({
      id: 'indicador',
      tema: 'crema',
      html: `<p class="an-kick">El indicador del año · total BCN</p>
        <h2 class="an-mega an-nombre">${esc(x.nombre)}</h2>
        <p class="an-big">de ${esc(x.desde)} a ${esc(x.hasta)}</p>
        <svg class="an-linea" viewBox="-6 0 312 80" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/><circle cx="300" cy="${pts.split(' ').at(-1).split(',')[1]}" r="5"/></svg>
        <p>De ${esc(x.mesDesde)} a ${esc(x.mesHasta)}: el que más ha mejorado.</p>`,
    });
  }

  P.push({
    id: 'final',
    tema: 'ink',
    html: `<p class="an-kick">Tu ${r.anio}, en una tarjeta</p>
      <img class="an-tarjeta" alt="Tarjeta resumen de tu ${r.anio} en BCN Radar" width="1080" height="1350">
      <p class="an-nota">Sin nombres de personas: se puede enseñar.</p>
      <div class="an-btns"><button class="btn primary" type="button" data-an-compartir>${icon('share', 18)}Compartir la tarjeta</button></div>
      <div class="an-copia">
        <h3>${desdeEstreno ? 'Empieza la 1.0 con tu copia hecha' : `Cierra ${r.anio} con tu copia hecha`}</h3>
        <p>Una copia en este dispositivo y, mejor todavía, el archivo en OneDrive.</p>
        <div class="an-btns">
          <button class="btn ghost sm" type="button" data-an-copia>${icon('check', 18)}Hacer la copia</button>
          <button class="btn ghost sm" type="button" data-an-exportar>${icon('upload', 18)}Exportar el archivo</button>
        </div>
      </div>`,
  });
  return P;
}

/** Tu año. `auto`: se ha abierto solo (del 15 de diciembre en adelante); `desdeEstreno`: viene del estreno. */
export function openAnio({ anio = anioPorDefecto(), desdeEstreno = false, auto = false } = {}) {
  if (auto || anio === anioDeHoy()) setMeta('anioVisto', anioDeHoy());
  const anios = aniosConDatos();
  const st = { anio, k: 0, r: null, P: [], atras: false };
  const d = dialog('dlg-anio', '<div class="an"></div>');
  d.classList.add('anio');
  d.setAttribute('aria-label', `Tu ${anio} en BCN Radar`);
  d.tabIndex = -1;
  if (menosMovimiento()) d.classList.add('quieto');
  const $an = d.querySelector('.an');

  const cargar = (a) => {
    st.anio = a;
    st.r = resumenAnio(a);
    st.P = pantallasAnio(st.r, { desdeEstreno, anios });
    st.k = 0;
    pintar();
  };
  const pintar = () => {
    // Lo que tenía el foco desaparece al repintar: se devuelve al mismo botón (o al diálogo), para seguir con el teclado.
    const foco = d.contains(document.activeElement) ? document.activeElement.dataset.anMover || 'dlg' : null;
    const p = st.P[st.k];
    const ultima = st.k === st.P.length - 1;
    d.dataset.tema = p.tema;
    $an.innerHTML = `
      <div class="an-top">
        <div class="an-prog" aria-hidden="true">${st.P.map((_, i) => `<i class="${i <= st.k ? 'si' : ''}"></i>`).join('')}</div>
        <button class="icon-btn an-x" type="button" data-close aria-label="Cerrar">${icon('close')}</button>
      </div>
      <section class="an-s${menosMovimiento() ? '' : st.atras ? ' entra atras' : ' entra'}" data-an="${p.id}" aria-live="polite">${p.html}</section>
      <div class="an-nav">
        <button class="icon-btn" type="button" data-an-mover="-1" aria-label="Anterior" ${st.k ? '' : 'disabled'}>${icon('back', 22)}</button>
        <span class="an-n">${st.k + 1} / ${st.P.length}</span>
        ${ultima ? `<button class="btn primary" type="button" data-close>Cerrar</button>` : `<button class="btn primary" type="button" data-an-mover="1">Siguiente${icon('next', 18)}</button>`}
      </div>`;
    if (foco) {
      const b = foco !== 'dlg' && $an.querySelector(`[data-an-mover="${foco}"]:not(:disabled)`);
      (b || d).focus({ preventScroll: true });
    }
    if (p.id === 'final') {
      const img = $an.querySelector('.an-tarjeta');
      dibujarTarjeta(st.r).then((c) => (img.src = c.toDataURL('image/png')));
    }
  };
  const mover = (paso) => {
    const k = st.k + paso;
    if (k < 0 || k >= st.P.length) return;
    st.atras = paso < 0;
    st.k = k;
    pintar();
  };

  d.addEventListener('click', async (e) => {
    const t = e.target;
    const m = t.closest('[data-an-mover]');
    if (m) return mover(Number(m.dataset.anMover));
    const a = t.closest('[data-an-anio]');
    if (a) return a.dataset.anAnio && cargar(Number(a.dataset.anAnio));
    if (t.closest('[data-an-compartir]')) return compartirTarjeta(st.r);
    if (t.closest('[data-an-copia]')) {
      await crearCopia(desdeEstreno ? 'Copia del estreno de la 1.0' : `Copia de fin de ${st.anio}`);
      return toast('Copia guardada en este dispositivo (Ajustes → Datos)');
    }
    if (t.closest('[data-an-exportar]')) return exportar();
    // Tocar la pantalla: a la izquierda, atrás; a la derecha, adelante (no en botones ni en la última).
    const s = t.closest('.an-s');
    if (!s || t.closest('button, a, input') || st.k === st.P.length - 1) return;
    const b = s.getBoundingClientRect();
    mover(e.clientX - b.left < b.width / 3 ? -1 : 1);
  });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') mover(1);
    if (e.key === 'ArrowLeft') mover(-1);
  });
  // Deslizar el dedo de lado: la siguiente o la anterior.
  let x0 = null;
  d.addEventListener('pointerdown', (e) => (x0 = e.clientX));
  d.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 60) {
      mover(dx < 0 ? 1 : -1);
      d.dataset.deslizado = '1'; // el clic que viene detrás no cuenta como toque
      setTimeout(() => delete d.dataset.deslizado, 0);
    }
  });
  d.addEventListener(
    'click',
    (e) => {
      if (d.dataset.deslizado) e.stopImmediatePropagation();
    },
    true,
  );
  cargar(anio);
  d.focus();
  return d;
}

// ── La tarjeta para compartir (una imagen, hecha en el dispositivo) ─────────

function recortar(x, txt, max) {
  if (x.measureText(txt).width <= max) return txt;
  let t = txt;
  while (t.length > 1 && x.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}
function rect(x, a, b, w, h, r) {
  x.beginPath();
  x.moveTo(a + r, b);
  x.arcTo(a + w, b, a + w, b + h, r);
  x.arcTo(a + w, b + h, a, b + h, r);
  x.arcTo(a, b + h, a, b, r);
  x.arcTo(a, b, a + w, b, r);
  x.closePath();
}

/** Las líneas de la tarjeta: nunca nombres de personas. */
export function lineasTarjeta(r) {
  const L = [];
  if (r.hotelTop) L.push(['Hotel más visitado', `${r.hotelTop.nombre} (${r.hotelTop.n})`]);
  if (r.mesTop && r.porMes.filter((m) => m.visitas + m.interacciones).length >= 2) L.push(['Mejor mes', r.mesTop.nombre]);
  if (r.diaTop && r.total >= 5) L.push(['Día favorito', r.diaTop.nombre]);
  if (r.km) L.push(['De hotel en hotel', `≈ ${nf(r.km.km)} km`]);
  if (r.tareas.hechas) L.push(['Tareas cerradas', nf(r.tareas.hechas)]);
  return L.slice(0, 4);
}

export async function dibujarTarjeta(r) {
  try {
    await Promise.all(['700 100px Jost', '600 40px Jost', '400 36px "DM Sans"', '700 36px "DM Sans"'].map((f) => document.fonts.load(f)));
  } catch {
    /* sin las fuentes, con las del sistema */
  }
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const crema = '#F6F1E7';
  const gris = '#B3AA98';
  x.fillStyle = '#1C1D18';
  x.fillRect(0, 0, W, H);
  // El radar, arriba a la derecha
  x.strokeStyle = '#34362E';
  x.lineWidth = 4;
  [300, 205, 110].forEach((rr) => {
    x.beginPath();
    x.arc(W - 140, 210, rr, 0, 2 * Math.PI);
    x.stroke();
  });
  x.fillStyle = 'rgba(224, 132, 99, 0.28)';
  x.beginPath();
  x.moveTo(W - 140, 210);
  x.arc(W - 140, 210, 300, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.25);
  x.closePath();
  x.fill();
  x.fillStyle = '#E6B85C';
  x.beginPath();
  x.arc(W - 140, 210, 16, 0, 2 * Math.PI);
  x.fill();
  // Título
  x.fillStyle = '#E08463';
  x.font = '600 42px Jost';
  x.fillText('BCN Radar', 80, 130);
  x.fillStyle = crema;
  x.font = '700 156px Jost';
  x.fillText(`Mi ${r.anio}`, 72, 310);
  x.fillStyle = gris;
  x.font = '400 42px "DM Sans"';
  x.fillText(r.enCurso ? `en BCN Radar · hasta el ${fmtFecha(r.hasta)}` : 'en BCN Radar', 80, 380);
  // Las cuatro cifras
  const cifras = [
    [r.visitas, r.visitas === 1 ? 'visita' : 'visitas', '#E08463'],
    [r.interacciones, r.interacciones === 1 ? 'interacción' : 'interacciones', '#E6B85C'],
    [r.personas, r.personas === 1 ? 'persona distinta' : 'personas distintas', '#C9D08F'],
    [r.dias, r.dias === 1 ? 'día con algo apuntado' : 'días con algo apuntado', '#7DBA84'],
  ];
  cifras.forEach(([n, l, col], i) => {
    const tx = 80 + (i % 2) * 470;
    const ty = 450 + Math.floor(i / 2) * 248;
    x.fillStyle = '#2A2C25';
    rect(x, tx, ty, 450, 226, 28);
    x.fill();
    x.fillStyle = col;
    x.font = '700 112px Jost';
    x.fillText(recortar(x, nf(n), 390), tx + 36, ty + 138);
    x.fillStyle = gris;
    x.font = '400 36px "DM Sans"';
    x.fillText(recortar(x, l, 390), tx + 38, ty + 192);
  });
  // Lo más destacado
  lineasTarjeta(r).forEach(([l, v], i) => {
    const ly = 1022 + i * 64;
    x.textAlign = 'left';
    x.fillStyle = gris;
    x.font = '400 38px "DM Sans"';
    x.fillText(l, 80, ly);
    x.textAlign = 'right';
    x.fillStyle = crema;
    x.font = '700 38px "DM Sans"';
    x.fillText(recortar(x, v, 520), W - 80, ly);
  });
  x.textAlign = 'left';
  x.fillStyle = '#B4532F';
  rect(x, 80, H - 112, 120, 10, 5);
  x.fill();
  x.fillStyle = '#8F8778';
  x.font = '400 32px "DM Sans"';
  x.fillText(`BCN Radar ${VERSION_CORTA}`, 80, H - 52);
  return c;
}

async function compartirTarjeta(r) {
  const c = await dibujarTarjeta(r);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  const nombre = `BCN-Radar-${r.anio}.png`;
  const file = new File([blob], nombre, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `Mi ${r.anio} en BCN Radar` });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`Descargada ${nombre}`);
}

// ── Cómo hemos llegado aquí ─────────────────────────────────────────────────

export function openHistoria() {
  const dias = [];
  HISTORIA.forEach((x) => {
    const g = dias.at(-1);
    if (g?.f === x.f) g.xs.push(x);
    else dias.push({ f: x.f, xs: [x] });
  });
  const d = dialog(
    'dlg-historia',
    `<div class="dlg-head">
      <h2>Cómo hemos llegado aquí</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body hist">
      <div class="hist-cifras">
        <div><b>${VERSIONES}</b><span>versiones</span></div>
        <div><b>${DIAS}</b><span>días</span></div>
        <div><b>${HISTORIA.length}</b><span>grandes pasos</span></div>
      </div>
      ${dias
        .map(
          (g) => `<section class="hist-dia">
            <h3>${esc(fmtFechaLarga(g.f))}</h3>
            <ol class="hist-l">${g.xs.map((x) => `<li class="${x.v === ESTRENO ? 'uno' : ''}"><span class="hist-v">${esc(x.v)}</span><div><b>${esc(x.t)}</b><p>${esc(x.d)}</p></div></li>`).join('')}</ol>
          </section>`,
        )
        .join('')}
    </div>`,
  );
  d.classList.add('full');
  return d;
}
