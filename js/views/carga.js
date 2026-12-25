// «Carga desde Excel» (Ajustes → Cargas masivas): descargar plantillas, subir un Excel y la vista previa
// de lo que entra y lo que no antes de aplicar nada.

import { getMeta } from '../core/store.js';
import { PLANTILLAS, plantilla, leerLibro, analizar, aplicar, cargasHechas } from '../core/carga.js';
import { MIME_XLSX } from '../core/xlsx.js';
import { cifrarOffice, esOfficeCifrado, descifrarOffice } from '../core/office-cifrado.js';
import { pedirContrasenaExcel, pedirContrasenaArchivo } from './contrasena.js';
import { esc, icon, dialog, toast, fmtDateTime, plural } from '../ui.js';

const MAX_LISTA = 200;

function descargar(datos, nombre) {
  const url = URL.createObjectURL(new Blob([datos], { type: MIME_XLSX }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const resumen = (n) =>
  [
    n.nuevos && plural(n.nuevos, 'nuevo', 'nuevos'),
    n.actualizados && plural(n.actualizados, 'actualizado', 'actualizados'),
    n.iguales && `${n.iguales} sin cambios`,
    n.rechazadas && plural(n.rechazadas, 'rechazada', 'rechazadas'),
  ]
    .filter(Boolean)
    .join(' · ');

function sumar(resultado = {}) {
  const t = { nuevos: 0, actualizados: 0, iguales: 0, rechazadas: 0 };
  Object.values(resultado).forEach((n) => Object.keys(t).forEach((k) => (t[k] += n?.[k] || 0)));
  return t;
}

// ── Bloque de Ajustes → Cargas masivas ──────────────────────────────────────

/** Plantillas con tus datos (para cambiarlos y sobrescribirlos) o vacías (para dar de alta). Se recuerda mientras la app está abierta. */
let modo = 'datos';
const MODOS = {
  datos: 'Vienen con lo que tienes ahora, con contraseña (Excel te la pedirá al abrirla). Cambia lo que quieras y súbela: lo que cambies se sobrescribe (cada fila se reconoce por su ID app o su código) y lo nuevo se da de alta.',
  vacia: 'Solo con los títulos de las columnas, para dar de alta desde cero.',
};

export function pintarCarga(el) {
  const hechas = cargasHechas().slice(0, 5);
  const yo = getMeta('device')?.name || '';
  el.innerHTML = `
    <h3>Carga desde Excel</h3>
    <p class="hint">Descarga la plantilla, rellénala o cámbiala y súbela. Antes de guardar nada verás qué entra, qué cambia y por qué. Nunca borra nada, y antes de aplicar se hace una copia de seguridad.</p>
    <div class="carga-bloque">
      <span class="carga-tit">Plantillas</span>
      <div class="seg carga-modo" role="radiogroup" aria-label="Qué plantillas">
        <label><input type="radio" name="carga-modo" value="datos" ${modo === 'datos' ? 'checked' : ''}><span>Con tus datos</span></label>
        <label><input type="radio" name="carga-modo" value="vacia" ${modo === 'vacia' ? 'checked' : ''}><span>Vacías</span></label>
      </div>
      <p class="hint carga-modo-txt" aria-live="polite">${MODOS[modo]}</p>
      <div class="carga-plantillas">
        ${PLANTILLAS.map((p) => `<button type="button" class="btn ghost sm" data-plantilla="${esc(p.clave)}">${icon('download', 16)}${esc(p.titulo)}</button>`).join('')}
      </div>
    </div>
    <div class="row-btns">
      <label class="btn primary file-btn">${icon('upload', 18)}Subir Excel
        <input type="file" class="sr" data-carga-archivo accept=".xlsx,.csv,${MIME_XLSX},text/csv">
      </label>
    </div>
    ${
      hechas.length
        ? `<div class="carga-bloque">
            <span class="carga-tit">Últimas cargas</span>
            <ul class="carga-hechas">${hechas
              .map((r) => {
                const d = r.data;
                const otro = d.dispositivo && d.dispositivo !== yo ? ` · en «${esc(d.dispositivo)}»` : '';
                return `<li><span><strong>${esc(d.archivo || 'Excel')}</strong> · ${esc(fmtDateTime(d.fecha))}${otro}</span><small>${esc(resumen(sumar(d.resultado)) || 'Sin cambios')}</small></li>`;
              })
              .join('')}</ul>
          </div>`
        : ''
    }`;
}

export function engancharCarga(el) {
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-plantilla]');
    if (!b) return;
    try {
      const vacia = modo === 'vacia';
      const p = plantilla(b.dataset.plantilla, { vacia });
      // Con tus datos, con contraseña: la del Excel (no se guarda en ningún sitio).
      if (!vacia) {
        const pw = await pedirContrasenaExcel({ nombre: p.nombre });
        if (pw == null) return;
        descargar(await cifrarOffice(p.datos, pw), p.nombre);
        toast(`Descargada ${p.nombre}, con contraseña`);
        return;
      }
      descargar(p.datos, p.nombre);
      toast(`Descargada ${p.nombre}`);
    } catch (x) {
      console.error(x);
      toast(`No se ha podido crear la plantilla: ${x.message}`, { kind: 'error', ms: 6000 });
    }
  });
  el.addEventListener('change', async (e) => {
    if (e.target.name === 'carga-modo') {
      modo = e.target.value;
      el.querySelector('.carga-modo-txt').textContent = MODOS[modo];
      return;
    }
    const input = e.target.closest('[data-carga-archivo]');
    const file = input?.files?.[0];
    if (!file) return;
    input.value = ''; // para poder volver a subir el mismo archivo
    await abrirCarga(file);
  });
}

// ── Vista previa ────────────────────────────────────────────────────────────

function noSePuede(texto) {
  dialog(
    'dlg-aviso',
    `<div class="dlg-body confirm">
      <h2>No se puede cargar</h2>
      <p>${esc(texto)}</p>
      <p class="hint">No se ha cambiado nada.</p>
      <div class="row-btns"><button class="btn primary" data-close>Entendido</button></div>
    </div>`,
  );
}

/** Lee un archivo y enseña qué pasaría al cargarlo. */
export async function abrirCarga(file) {
  let libro;
  try {
    let buf = await file.arrayBuffer();
    // Un Excel con contraseña (como el de «Con tus datos»): se pide y se abre aquí, sin guardarla.
    const u8 = new Uint8Array(buf);
    if (esOfficeCifrado(u8)) {
      const claro = await pedirContrasenaArchivo({
        nombre: file.name,
        titulo: 'Este Excel tiene contraseña',
        texto: 'La que le pusiste al descargarlo. No se guarda en ningún sitio.',
        probar: (pw) => descifrarOffice(u8, pw),
      });
      if (!claro) return;
      buf = claro.buffer.slice(claro.byteOffset, claro.byteOffset + claro.byteLength);
    }
    libro = await leerLibro(buf, file.name);
  } catch (x) {
    console.warn('No se puede leer el archivo:', x.message);
    noSePuede(x.message || 'No se ha podido leer el archivo.');
    return;
  }
  let plan;
  try {
    plan = analizar(libro, file.name);
  } catch (x) {
    console.error(x);
    noSePuede(`No se ha podido leer el contenido (${x.message}).`);
    return;
  }
  vistaPrevia(libro, file.name, plan);
}

const ESTADO = { nuevo: 'Nuevo', actualizado: 'Cambia', igual: 'Sin cambios', rechazada: 'Rechazada' };

function lista(filas, cuerpo) {
  const extra = filas.length > MAX_LISTA ? `<li class="cg-mas">Y ${filas.length - MAX_LISTA} más.</li>` : '';
  return `<ul class="cg-filas">${filas.slice(0, MAX_LISTA).map(cuerpo).join('')}${extra}</ul>`;
}

function tarjetaHoja(h) {
  const rech = h.filas.filter((f) => f.estado === 'rechazada');
  const conAvisos = h.filas.filter((f) => f.estado !== 'rechazada' && f.avisos.length && !(f.estado === 'igual' && f.avisos.length === 1 && /no se toca\.$/.test(f.avisos[0])));
  const cambian = h.filas.filter((f) => f.estado === 'nuevo' || f.estado === 'actualizado');
  const cuentas = [
    [h.n.nuevos, 'nuevo', 'nuevos', 'n-nuevo'],
    [h.n.actualizados, 'actualizado', 'actualizados', 'n-cambia'],
    [h.n.iguales, 'sin cambios', 'sin cambios', 'n-igual'],
    [h.n.rechazadas, 'rechazada', 'rechazadas', 'n-rech'],
  ].filter(([n]) => n > 0);
  const fila = (f, conMotivo) => `<li>
      <span class="cg-n">Fila ${f.fila}</span>
      <span class="cg-txt"><strong>${esc(f.etiqueta)}</strong>${conMotivo && f.motivo ? `<span class="cg-motivo">${esc(f.motivo)}</span>` : ''}${f.avisos
        .map((a) => `<span class="cg-aviso">${esc(a)}</span>`)
        .join('')}</span>
    </li>`;
  return `<section class="cg-hoja" data-hoja="${esc(h.clave)}">
    <div class="cg-head"><h3>${esc(h.titulo)}</h3><span class="meta-line">hoja «${esc(h.nombre)}»</span></div>
    ${h.error ? `<p class="alerta">${esc(h.error)}</p>` : ''}
    ${cuentas.length ? `<ul class="cg-cuentas">${cuentas.map(([n, uno, varios, cls]) => `<li class="${cls}"><b>${n}</b> ${esc(n === 1 ? uno : varios)}</li>`).join('')}</ul>` : ''}
    ${h.avisos.map((a) => `<p class="aviso">${esc(a)}</p>`).join('')}
    ${rech.length ? `<details class="cg-det rech" open><summary>${plural(rech.length, 'fila rechazada', 'filas rechazadas')}: no se carga${rech.length === 1 ? '' : 'n'}</summary>${lista(rech, (f) => fila(f, true))}</details>` : ''}
    ${conAvisos.length ? `<details class="cg-det" open><summary>${plural(conAvisos.length, 'fila', 'filas')} con avisos: entra${conAvisos.length === 1 ? '' : 'n'}, pero no del todo</summary>${lista(conAvisos, (f) => fila(f, false))}</details>` : ''}
    ${
      cambian.length
        ? `<details class="cg-det"><summary>Qué cambia (${cambian.length})</summary>${lista(
            cambian,
            (f) => `<li><span class="chip ${f.estado === 'nuevo' ? 'nuevo' : 'cambia'}">${ESTADO[f.estado]}</span><span class="cg-txt"><strong>${esc(f.etiqueta)}</strong></span></li>`,
          )}</details>`
        : ''
    }
  </section>`;
}

function vistaPrevia(libro, nombre, plan) {
  const cambia = plan.total.nuevos + plan.total.actualizados > 0;
  const d = dialog(
    'dlg-carga',
    `<div class="dlg-head">
      <h2>Carga desde Excel</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <div class="imp-origen">
        <strong>${esc(nombre)}</strong>
        <span class="meta-line">${plan.hojas.length ? `${plural(plan.hojas.length, 'hoja', 'hojas')}: ${esc(plan.hojas.map((h) => h.titulo.toLowerCase()).join(', '))}` : 'Ninguna hoja con datos para cargar'}</span>
      </div>
      ${plan.ignoradas.length ? `<p class="aviso">No se cargan estas hojas: ${esc(plan.ignoradas.join(' '))}</p>` : ''}
      ${
        !plan.hojas.length
          ? '<p class="alerta">No encuentro nada que cargar. Usa una de las plantillas: cada hoja se reconoce por su nombre (Hoteles, Personas…) y por los títulos de sus columnas.</p>'
          : !cambia
            ? `<p class="imp-nada">No hay nada que cambiar${plan.total.rechazadas ? ': lo que no está ya igual se ha rechazado (mira por qué abajo).' : ': ya tienes todo lo de este archivo.'}</p>`
            : `<p class="cg-total">Entra${plan.total.nuevos + plan.total.actualizados === 1 ? '' : 'n'} <strong>${esc(resumen({ ...plan.total, iguales: 0, rechazadas: 0 }))}</strong>${plan.total.rechazadas ? `; ${plural(plan.total.rechazadas, 'fila rechazada', 'filas rechazadas')}` : ''}.</p>`
      }
      ${plan.hojas.map(tarjetaHoja).join('')}
      ${cambia ? '<p class="hint">Al aplicar se guarda antes una copia de seguridad de este dispositivo (Ajustes → Datos → Copias de seguridad).</p>' : ''}
      <p class="error" id="cg-err" role="alert"></p>
      <div class="row-btns">
        ${cambia ? '<button class="btn primary" data-aplicar>Aplicar la carga</button><button class="btn ghost" data-close>Cancelar</button>' : '<button class="btn primary" data-close>Entendido</button>'}
      </div>
    </div>`,
  );
  d.classList.add('full');
  d.querySelector('[data-aplicar]')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = 'Aplicando…';
    try {
      const hecho = await aplicar(libro, nombre);
      d.close();
      const t = resumen({ ...hecho.total, iguales: 0 });
      toast(hecho.escritos ? `Carga aplicada: ${t}` : 'No había nada que cambiar', { ms: 5000 });
    } catch (x) {
      console.error(x);
      d.querySelector('#cg-err').textContent = `No se ha podido aplicar (${x.message}). No se ha cambiado nada.`;
      b.disabled = false;
      b.textContent = 'Reintentar';
    }
  });
}
