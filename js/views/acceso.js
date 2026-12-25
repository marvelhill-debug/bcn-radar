// «Todo lo de esta persona» (RGPD, art. 15: derecho de acceso). Si alguien pide ver lo que guardas de él, aquí
// está todo en una página: sus datos, sus puestos y las interacciones en las que sale, con sus notas, tareas y
// marcas de «¿Qué necesita?». De las demás personas de esas interacciones no sale el nombre, solo cuántas eran.
// Se imprime (o se guarda como PDF) o se copia como texto. Antes de entregarlo, conviene leerlo.

import { get, getMeta } from '../core/store.js';
import { asignacionesDe, intsDePersona, notasDe, tareasDe } from '../core/consultas.js';
import { nombreGenero, nombreTermometro, tipoInteraccion, fmtPuesto, PIE_CONFIDENCIAL } from '../core/schema.js';
import { esc, icon, logo, dialog, toast, fmtFecha, hoyISO, plural, imprimirPagina, copiarTexto } from '../ui.js';

export const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/**
 * Fecha de nacimiento tal como se guarda: completa (AAAA-MM-DD) o solo día y mes (--MM-DD).
 * «12 abr 1990» o «12 de abril»; con `conAnio: false`, siempre «12 de abril».
 */
export function fmtNacimiento(v, { conAnio = true } = {}) {
  if (!v) return '';
  const sin = v.startsWith('--');
  if (!sin && conAnio) return fmtFecha(v);
  const [m, d] = v.slice(-5).split('-').map(Number);
  return `${d} de ${MESES_LARGOS[m - 1]}`;
}

/** El contenido del documento, para pintarlo y para copiarlo: [{ titulo, filas: [{ t, sub?, items? }] }]. */
export function documentoPersona(pid) {
  const p = get(pid);
  if (!p) return null;
  const d = p.data;
  const hotel = (id) => get(id)?.data.nombre || 'Hotel borrado';
  const datos = [
    ['Nombre', d.nombre],
    ['Contacto', d.contacto],
    ['Género', d.genero ? nombreGenero(d.genero) : ''],
    ['Cumpleaños', fmtNacimiento(d.nacimiento, { conAnio: false })],
    ['En la compañía desde', d.antiguedad ? fmtFecha(d.antiguedad) : ''],
    ['Persona clave', d.clave ? 'Sí' : ''],
    ['Para recordar', d.contexto],
    ['En BCN Radar desde', p.createdAt ? fmtFecha(p.createdAt.slice(0, 10)) : ''],
  ].filter(([, v]) => v);
  const puestos = asignacionesDe(pid)
    .slice()
    .sort((a, b) => (b.data.desde || '').localeCompare(a.data.desde || ''))
    .map((a) => ({
      t: `${hotel(a.data.hotelId)} · ${[fmtPuesto(a.data.puesto), fmtPuesto(a.data.departamento)].filter(Boolean).join(' · ') || 'Sin puesto'}`,
      sub: [a.data.desde ? `desde ${fmtFecha(a.data.desde)}` : '', a.data.hasta ? `hasta ${fmtFecha(a.data.hasta)}` : 'ahora'].filter(Boolean).join(' · '),
    }));
  const ints = intsDePersona(pid).map((i) => {
    const otras = (i.data.personaIds || []).filter((x) => x !== pid).length;
    const items = [
      i.data.termometro ? `¿Qué necesita?: ${nombreTermometro(i.data.termometro)}${otras ? ' (marcado para todas las personas de la interacción)' : ''}` : '',
      ...notasDe(i.id).map((n) => `Nota: ${n.data.texto}`),
      ...tareasDe(i.id).map((t) => `Tarea: ${t.data.descripcion}${t.data.estado === 'completada' ? ' (hecha)' : t.data.fechaPrevista ? ` (para el ${fmtFecha(t.data.fechaPrevista)})` : ''}`),
    ].filter(Boolean);
    return {
      t: `${fmtFecha(i.data.fecha)}${i.data.hora ? ` · ${i.data.hora}` : ''} · ${tipoInteraccion(i.data.tipo) || 'Interacción'} · ${hotel(i.data.hotelId)}`,
      sub: [i.data.titulo, otras ? `con ${plural(otras, 'persona más', 'personas más')}` : 'a solas'].filter(Boolean).join(' · '),
      items,
    };
  });
  return {
    nombre: d.nombre,
    hay: { grupo: intsDePersona(pid).some((i) => (i.data.personaIds || []).length > 1) },
    secciones: [
      { titulo: 'Sus datos', kv: datos },
      { titulo: `Hoteles y puestos${puestos.length ? ` · ${puestos.length}` : ''}`, filas: puestos, vacio: 'Sin puestos.' },
      { titulo: `Interacciones${ints.length ? ` · ${ints.length}` : ''}`, filas: ints, vacio: 'Sin interacciones.' },
    ],
  };
}

const pie = (firma) => `${PIE_CONFIDENCIAL} · Generado el ${fmtFecha(hoyISO())} con BCN Radar${firma ? ` por ${firma}` : ''}`;

export function htmlDocumento(doc, firma = '') {
  const sec = (s) => `<section class="rep-sec">
      <h3>${esc(s.titulo)}</h3>
      ${
        s.kv
          ? `<dl class="rep-kv">${s.kv.map(([k, v]) => `<div><dt>${esc(k)}</dt> <dd>${esc(v)}</dd></div> `).join('')}</dl>`
          : s.filas.length
            ? `<ul class="rep-lista acc-lista">${s.filas
                .map(
                  (f) => `<li><span class="t">${esc(f.t)}</span>${f.sub ? ` <span class="m">${esc(f.sub)}</span>` : ''}${
                    f.items?.length ? `<ul class="acc-items">${f.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''
                  }</li>`,
                )
                .join('')}</ul>`
            : `<p class="rep-nada">${esc(s.vacio)}</p>`
      }
    </section>`;
  return `<header class="rep-doc-head">
      <div class="rep-marca">${logo(18)}<span>BCN Radar</span></div>
      <h1>Todo lo de ${esc(doc.nombre)}</h1>
      <p class="rep-sub">Lo que guarda BCN Radar de esta persona a ${esc(fmtFecha(hoyISO()))}</p>
    </header>
    ${doc.secciones.map(sec).join('')}
    <footer class="rep-pie">${esc(pie(firma))}</footer>`;
}

export function textoDocumento(doc, firma = '') {
  const out = [`TODO LO DE ${doc.nombre.toUpperCase()}`, `Lo que guarda BCN Radar de esta persona a ${fmtFecha(hoyISO())}`];
  for (const s of doc.secciones) {
    out.push('', s.titulo.toUpperCase());
    if (s.kv) s.kv.forEach(([k, v]) => out.push(`${k}: ${v}`));
    else if (!s.filas.length) out.push(s.vacio);
    else
      s.filas.forEach((f) => {
        out.push(`• ${f.t}${f.sub ? ` (${f.sub})` : ''}`);
        (f.items || []).forEach((x) => out.push(`   – ${x}`));
      });
  }
  out.push('', `— ${pie(firma)}`);
  return out.join('\n');
}

/** El documento en un diálogo, con Imprimir o PDF y Copiar texto. */
export function abrirTodoDePersona(pid) {
  const doc = documentoPersona(pid);
  if (!doc) return;
  const firma = getMeta('author') || '';
  const d = dialog(
    'dlg-acceso',
    `<div class="dlg-head">
      <h2>Todo lo de esta persona</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body acc">
      <p class="hint acc-hint">${icon('shield', 16)}<span>Para cuando alguien pide ver lo que guardas de él (derecho de acceso). De las demás personas de cada interacción no sale el nombre.${
        doc.hay.grupo ? ' <b>Léelo antes de entregarlo:</b> una nota de una interacción con más gente puede hablar de otras personas.' : ''
      }</span></p>
      <div class="row-btns acc-btns">
        <button class="btn primary sm" type="button" data-acc-imprimir>${icon('print', 16)}Imprimir o PDF</button>
        <button class="btn ghost sm" type="button" data-acc-copiar>${icon('copy', 16)}Copiar texto</button>
      </div>
      <article class="rep-doc acc-doc">${htmlDocumento(doc, firma)}</article>
    </div>`,
  );
  d.addEventListener('click', async (e) => {
    if (e.target.closest('[data-acc-imprimir]')) imprimirPagina(`<article class="rep-doc impreso">${htmlDocumento(doc, firma)}</article>`, `BCN Radar · Todo lo de ${doc.nombre}`);
    if (e.target.closest('[data-acc-copiar]')) {
      const ok = await copiarTexto(textoDocumento(doc, firma), d);
      toast(ok ? 'Copiado: pégalo en un correo' : 'No se ha podido copiar. Prueba con «Imprimir o PDF».', { kind: ok ? 'info' : 'error' });
    }
  });
  return d;
}
