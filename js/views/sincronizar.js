// Exportar, importar (con resumen previo y resolución de conflictos) y copias de seguridad.
// Se usa desde Ajustes → Sincronizar y desde la bienvenida sin hoteles.

import { quitarAniosNacimiento } from '../core/privacidad.js';
import { get, getMeta, setMeta, deleteMeta, syncStatus, notify } from '../core/store.js';
import {
  crearExportacion, nombreArchivo, textoArchivo, marcarExportado, leerArchivo, planificar, importar,
  listarCopias, crearCopia, restaurarCopia, copiaComoArchivo,
} from '../core/sync.js';
import { TYPES, tipoInteraccion, TIPO_CENTRO, NOMBRE_CENTRO, nombreTermometro, nombreGenero } from '../core/schema.js';
import { nombreSeccion, REPORTES } from '../core/reportes.js';
import { esImagen } from '../core/imagenes.js';
import { ENCUADRE } from './identidad.js';
import { esc, icon, dialog, toast, confirmar, fmtDateTime, fmtFecha, plural } from '../ui.js';
import { syncLabel, tonoSync } from '../sync-label.js';
import { hayContrasena, cifrarArchivo, esCifrado, descifrarArchivo, EXTENSION } from '../core/cifrado.js';
import { pedirNuevaContrasena, pedirContrasenaArchivo } from './contrasena.js';

let exportando = false;

// ── Entregar y elegir archivos ──────────────────────────────────────────────
// Ordenador (Chrome/Edge): «Guardar como», recordando la carpeta (la de OneDrive, por ejemplo).
// Móvil: menú de compartir (OneDrive) si el sistema lo permite. Si no: descarga normal.
// Desde la 1.5 el archivo va cifrado (.bcnr); los .json de antes se siguen pudiendo importar.

const MIME = 'application/octet-stream';
const TIPOS_GUARDAR = [{ description: 'Datos de BCN Radar (cifrados)', accept: { [MIME]: [EXTENSION] } }];
const TIPOS_ABRIR = [{ description: 'Datos de BCN Radar', accept: { [MIME]: [EXTENSION], 'application/json': ['.json'] } }];

function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Devuelve { via, nombre } o null si cancelas. `bytes`: el archivo ya cifrado. */
async function entregar(bytes, nombre) {
  const blob = new Blob([bytes], { type: MIME });
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const h = await window.showSaveFilePicker({ suggestedName: nombre, id: 'bcn-radar-sync', types: TIPOS_GUARDAR });
      const w = await h.createWritable();
      await w.write(blob);
      await w.close();
      return { via: 'archivo', nombre: h.name };
    } catch (e) {
      if (e.name === 'AbortError') return null;
      console.warn('Guardar como no disponible, se descarga:', e);
    }
  }
  const file = new File([blob], nombre, { type: MIME });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: nombre });
      return { via: 'compartir', nombre };
    } catch (e) {
      if (e.name === 'AbortError') return null;
      console.warn('No se ha podido compartir, se descarga:', e);
    }
  }
  descargar(blob, nombre);
  return { via: 'descarga', nombre };
}

function elegirArchivo() {
  if (typeof window.showOpenFilePicker === 'function') {
    return window
      .showOpenFilePicker({ id: 'bcn-radar-sync', types: TIPOS_ABRIR })
      .then(([h]) => h.getFile())
      .catch((e) => {
        if (e.name === 'AbortError') return null;
        return elegirConInput();
      });
  }
  return elegirConInput();
}

function elegirConInput() {
  return new Promise((resolve) => {
    // Sin filtro de tipo: algunos gestores de archivos del móvil no reconocen .bcnr ni .json y los dejarían en gris.
    const input = Object.assign(document.createElement('input'), { type: 'file', hidden: true });
    input.addEventListener('change', () => {
      resolve(input.files[0] || null);
      input.remove();
    });
    input.addEventListener('cancel', () => {
      resolve(null);
      input.remove();
    });
    document.body.append(input);
    input.click();
  });
}

// ── Exportar ────────────────────────────────────────────────────────────────

/** La contraseña de los archivos, si aún no hay: la pide. → false si la cancelas. */
export async function asegurarContrasena(motivo) {
  return hayContrasena() || pedirNuevaContrasena({ motivo });
}

export async function exportar() {
  if (exportando) return;
  if (!(await asegurarContrasena('Desde la 1.5, lo que exportas va cifrado. Pon una contraseña para tus archivos (una vez en este dispositivo).'))) return;
  exportando = true;
  notify({ exportando: true });
  try {
    const f = await crearExportacion();
    const r = await entregar(await cifrarArchivo(textoArchivo(f)), nombreArchivo(f));
    if (!r) return;
    await marcarExportado(f, r.nombre);
    toast(
      r.via === 'archivo'
        ? `Exportado en ${r.nombre}. En el otro dispositivo, impórtalo.`
        : r.via === 'compartir'
          ? 'Exportado. Si lo has guardado en OneDrive, ya puedes importarlo en el otro dispositivo.'
          : `Descargado ${r.nombre}. Súbelo a OneDrive e impórtalo en el otro dispositivo.`,
      { ms: 6000 },
    );
  } catch (e) {
    console.error(e);
    toast(`No se ha podido exportar: ${e.message}`, { kind: 'error', ms: 6000 });
  } finally {
    exportando = false;
    notify({ exportando: false });
  }
}

// ── Importar ────────────────────────────────────────────────────────────────

export async function importarDesdeArchivo() {
  const file = await elegirArchivo();
  if (!file) return;
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    avisoError('No se ha podido leer el archivo.');
    return;
  }
  return abrirBytes(bytes, file.name);
}

/** Un archivo elegido: si va cifrado, se descifra (pidiendo la contraseña si hace falta); si es un .json de antes, tal cual. */
export async function abrirBytes(bytes, nombre) {
  if (!esCifrado(bytes)) return prepararImportacion(new TextDecoder().decode(bytes), nombre, { sinCifrar: true });
  let texto;
  try {
    texto = await descifrarArchivo(bytes);
  } catch (e) {
    if (!e.pide) return avisoError(e.message);
    texto = await pedirContrasenaArchivo({ nombre, probar: (pw) => descifrarArchivo(bytes, pw) });
    if (texto == null) return;
  }
  prepararImportacion(texto, nombre);
}

export function prepararImportacion(texto, nombre, { sinCifrar = false } = {}) {
  let leido;
  try {
    leido = leerArchivo(texto);
  } catch (e) {
    avisoError(e.message);
    return;
  }
  abrirImportacion({ info: { ...leido.info, fileName: nombre, ...(sinCifrar ? { sinCifrar: true } : {}) }, records: leido.records }, {});
}

function avisoError(texto) {
  dialog(
    'dlg-aviso',
    `<div class="dlg-body confirm">
      <h2>No se puede importar</h2>
      <p>${esc(texto)}</p>
      <p class="hint">No se ha cambiado nada.</p>
      <div class="row-btns"><button class="btn primary" data-close>Entendido</button></div>
    </div>`,
  );
}

/** Retoma una importación que se quedó con conflictos por resolver. */
export function retomarImportacion() {
  const p = getMeta('pendingImport');
  if (p) abrirImportacion(p, getMeta('importChoices') || {});
}

const CAMPOS = {
  codigo: 'Código', nombre: 'Nombre', marca: 'Marca', foco: 'Foco', contexto: 'Contexto', ubicacion: 'Ubicación',
  contacto: 'Contacto', personaId: 'Persona', hotelId: 'Hotel', puesto: 'Puesto', departamento: 'Departamento',
  desde: 'Desde', hasta: 'Hasta', fecha: 'Fecha', hora: 'Hora', personaIds: 'Personas', tipo: 'Tipo', titulo: 'Asunto',
  registradoPor: 'Registrado por', interaccionId: 'Interacción', texto: 'Texto', descripcion: 'Descripción',
  responsable: 'Responsable', fechaPrevista: 'Fecha prevista', estado: 'Estado', fechaFin: 'Fecha de fin',
  foto: 'Foto', encuadre: 'Encuadre', logo: 'Logo', clave: 'Persona clave', genero: 'Género', termometro: '¿Qué necesita?',
};

/** Campos con imagen: en un conflicto se enseña la imagen, nunca su texto. */
const IMAGEN = new Set(['foto', 'logo']);

const recorta = (t, n = 70) => {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

function abrirImportacion(pendiente, elecciones) {
  const { info } = pendiente;
  const entrantes = new Map(pendiente.records.map((r) => [r.id, r]));
  const buscar = (id) => get(id) || (entrantes.get(id)?.deleted ? null : entrantes.get(id)) || null;
  const plan = planificar(pendiente.records, elecciones);
  const conflictos = plan.conflictos;
  const conservar = conflictos.length > 0;
  if (conservar) {
    // Queda guardada: el estado pasa a 🔴 hasta que la termines o la descartes.
    setMeta('pendingImport', { ...pendiente, conflicts: conflictos.length });
  }

  const yo = getMeta('device') || {};
  const otro = info.device.name || 'otro dispositivo';
  const avisos = [];
  if (info.device.id && info.device.id === yo.id) {
    avisos.push(info.kind === 'backup' ? 'Es una copia de seguridad de este mismo dispositivo.' : 'Este archivo lo exportó este mismo dispositivo.');
  }
  if (info.sinCifrar) avisos.push('Este archivo no va cifrado (es de antes de la 1.5). Cuando acabes, bórralo de OneDrive o de donde lo tengas: los de ahora van con contraseña.');
  const ultimo = getMeta('importedFrom')?.[info.device.id];
  if (ultimo && info.exportedAt && info.exportedAt < ultimo) {
    avisos.push(`Ya importaste un archivo más reciente de «${otro}» (${fmtDateTime(ultimo)}). Importar este no deshace nada: lo más reciente se conserva.`);
  }

  const filas = [
    [plan.nuevos, 'nuevo', 'nuevos', 'no estaban aquí'],
    [plan.actualizados, 'actualizado', 'actualizados', 'más recientes en el archivo'],
    [plan.combinados, 'combinado', 'combinados', 'cambios de los dos dispositivos, juntos'],
    [plan.borrados, 'borrado', 'borrados', `se borraron en «${otro}»`],
    [plan.aqui, 'más reciente aquí', 'más recientes aquí', 'se conservan los de este dispositivo'],
    [plan.iguales, 'sin cambios', 'sin cambios', ''],
  ].filter(([n]) => n > 0);
  const nada = !plan.nuevos && !plan.actualizados && !plan.combinados && !plan.borrados && !conflictos.length;

  const valor = (src, g) => {
    const d = src.data || {};
    if (g === 'responsable') return (d.responsableId && buscar(d.responsableId)?.data.nombre) || d.responsable || '';
    const v = d[g];
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '';
    if (typeof v === 'boolean') return v ? 'Sí' : 'No';
    if (g === 'tipo' && src.type === 'hotel') return v === TIPO_CENTRO ? NOMBRE_CENTRO : 'Hotel';
    if (g === 'termometro') return nombreTermometro(v);
    if (g === 'genero') return nombreGenero(v);
    if (g === 'estado') return v === 'completada' ? 'Hecha' : 'Pendiente';
    if (g === 'hotelId' || g === 'personaId') return buscar(v)?.data.nombre || 'Eliminado';
    if (g === 'interaccionId') return titulo(buscar(v)) || 'Eliminada';
    if (g === 'personaIds') return v.map((id) => buscar(id)?.data.nombre || 'Persona eliminada').join(', ');
    if (g === 'encuadre') return { arriba: 'Arriba', centro: 'Centro', abajo: 'Abajo' }[v] || String(v);
    if (g === 'ubicacion') return v && v.lat != null ? `${Number(v.lat).toFixed(5)}, ${Number(v.lon).toFixed(5)}` : '';
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtFecha(v);
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  };
  function titulo(src) {
    if (!src) return '';
    const d = src.data || {};
    switch (src.type) {
      case 'asignacion':
        return `${buscar(d.personaId)?.data.nombre || 'Persona'} en ${buscar(d.hotelId)?.data.nombre || 'un hotel'}`;
      case 'interaccion':
        return d.titulo || `${tipoInteraccion(d.tipo) || 'Interacción'} · ${fmtFecha(d.fecha)}`;
      case 'nota':
        return recorta(d.texto);
      case 'tarea':
        return d.descripcion;
      case 'reporte':
        return `Reporte ${(REPORTES.find(([k]) => k === d.reporte)?.[1] || '').toLowerCase()}`.trim();
      default:
        return d.nombre || d.titulo || TYPES[src.type]?.label || '';
    }
  }
  const val = (t) => (t ? esc(t) : '<em>(vacío)</em>');
  const imagen = (src, g) => {
    const v = src.data?.[g];
    if (!esImagen(v)) return `<em>(sin ${g === 'logo' ? 'logo' : 'foto'})</em>`;
    const pos = g === 'foto' ? ` style="object-position:${ENCUADRE[src.data.encuadre] || 'center'}"` : '';
    return `<img class="conf-img${g === 'logo' ? ' logo' : ''}" src="${esc(v)}" alt=""${pos}>`;
  };

  const opcion = (c, i, campo, lado, etiqueta, texto) => `
    <label class="conf-op">
      <input type="radio" name="cf-${i}-${esc(campo)}" value="${lado}" data-conf="${esc(c.id)}" data-campo="${esc(campo)}" ${c.eleccion[campo] === lado ? 'checked' : ''}>
      <span class="conf-lado">${esc(etiqueta)}</span>
      <span class="conf-val">${texto}</span>
    </label>`;

  const tarjeta = (c, i) => {
    const vivo = c.L.deleted ? c.R : c.L;
    const cuerpo = c.borrado
      ? `<fieldset class="conf-campo"><legend>¿Se queda o se borra?</legend>
          ${opcion(c, i, 'borrado', 'local', 'Este dispositivo', c.L.deleted ? 'Lo borraste aquí' : 'Lo conservas, con los cambios de aquí')}
          ${opcion(c, i, 'borrado', 'remote', `«${otro}»`, c.R.deleted ? `Se borró en «${esc(otro)}»` : `Lo conservas, con los cambios de «${esc(otro)}»`)}
        </fieldset>`
      : c.grupos
          .map(
            (g) => `<fieldset class="conf-campo"><legend>${esc(c.type === 'reporte' && g.startsWith('s_') ? nombreSeccion(vivo.data?.reporte, g.slice(2)) : CAMPOS[g] || g)}</legend>
              ${opcion(c, i, g, 'local', 'Este dispositivo', IMAGEN.has(g) ? imagen(c.L, g) : val(valor(c.L, g)))}
              ${opcion(c, i, g, 'remote', `«${otro}»`, IMAGEN.has(g) ? imagen(c.R, g) : val(valor(c.R, g)))}
            </fieldset>`,
          )
          .join('');
    return `<article class="conf">
      <div class="conf-head"><span class="chip">${esc(TYPES[c.type]?.label || c.type)}</span><strong>${esc(titulo(vivo) || '—')}</strong></div>
      <p class="conf-cuando">Aquí: ${esc(fmtDateTime(c.L.updatedAt))} · En «${esc(otro)}»: ${esc(fmtDateTime(c.R.updatedAt))}</p>
      ${cuerpo}
    </article>`;
  };

  const d = dialog(
    'dlg-importar',
    `<div class="dlg-head">
      <h2>Importar datos</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <div class="imp-origen">
        <strong>${esc(info.fileName || 'Archivo')}</strong>
        <span class="meta-line">De «${esc(otro)}»${info.author ? ` · ${esc(info.author)}` : ''} · exportado ${esc(fmtDateTime(info.exportedAt))} · ${plural(info.count, 'registro', 'registros')}</span>
      </div>
      ${avisos.map((a) => `<p class="aviso">${esc(a)}</p>`).join('')}
      ${nada ? '<p class="imp-nada">Ya tienes todo lo de este archivo. No hay nada que cambiar.</p>' : ''}
      ${
        filas.length
          ? `<ul class="imp-resumen">${filas
              .map(([n, uno, varios, expl]) => `<li><b>${n}</b> <span>${esc(n === 1 ? uno : varios)}</span>${expl ? `<small>${esc(expl)}</small>` : ''}</li>`)
              .join('')}</ul>`
          : ''
      }
      ${
        conflictos.length
          ? `<section class="conflictos">
              <div class="sec-head"><h3><span class="dot conflict"></span>${plural(conflictos.length, 'conflicto', 'conflictos')}</h3></div>
              <p class="hint">Se cambió lo mismo en los dos dispositivos. Elige qué se queda; por defecto está marcado lo más reciente.</p>
              <div class="row-btns"><button class="btn ghost sm" data-todo="local">Todo lo de este dispositivo</button><button class="btn ghost sm" data-todo="remote">Todo lo de «${esc(otro)}»</button></div>
              ${conflictos.map(tarjeta).join('')}
            </section>`
          : ''
      }
      ${plan.tocaExistentes ? '<p class="hint">Antes de aplicar nada se guarda una copia de seguridad de este dispositivo.</p>' : ''}
      <p class="error" id="imp-err" role="alert"></p>
      <div class="row-btns">
        <button class="btn primary" data-aplicar>${conflictos.length ? 'Resolver e importar' : nada ? 'Hecho' : 'Importar'}</button>
        <button class="btn ghost" data-close>${conflictos.length ? 'Ahora no' : 'Cancelar'}</button>
        ${conflictos.length ? '<button class="btn ghost sm danger-txt" data-descartar>Descartar el archivo</button>' : ''}
      </div>
    </div>`,
  );
  d.classList.add('full');

  const elegir = (id, campo, lado) => {
    elecciones[id] = { ...(elecciones[id] || {}), [campo]: lado };
  };
  const guardarElecciones = () => conservar && setMeta('importChoices', elecciones);
  d.addEventListener('change', (e) => {
    const r = e.target.closest('input[data-conf]');
    if (!r) return;
    elegir(r.dataset.conf, r.dataset.campo, r.value);
    guardarElecciones();
  });
  d.querySelectorAll('[data-todo]').forEach((b) =>
    b.addEventListener('click', () => {
      d.querySelectorAll(`input[data-conf][value="${b.dataset.todo}"]`).forEach((r) => {
        r.checked = true;
        elegir(r.dataset.conf, r.dataset.campo, r.value);
      });
      guardarElecciones();
    }),
  );
  d.querySelector('[data-descartar]')?.addEventListener('click', async () => {
    const ok = await confirmar({ titulo: '¿Descartar este archivo?', texto: 'No se importa nada de él. Tus datos no cambian.', si: 'Descartar', peligro: true });
    if (!ok) return;
    await deleteMeta('importChoices');
    await deleteMeta('pendingImport');
    d.close();
    toast('Importación descartada');
  });
  d.querySelector('[data-aplicar]').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = 'Importando…';
    try {
      const hecho = await importar(pendiente, elecciones);
      await quitarAniosNacimiento(); // de un dispositivo con una versión anterior pueden llegar con año
      d.close();
      toast(resumenTexto(hecho) || 'Ya tenías todo lo de este archivo', { ms: 4500 });
    } catch (x) {
      console.error(x);
      d.querySelector('#imp-err').textContent = `No se ha podido importar (${x.message}). No se ha cambiado nada.`;
      b.disabled = false;
      b.textContent = 'Reintentar';
    }
  });
}

function resumenTexto(p) {
  const partes = [
    p.nuevos && plural(p.nuevos, 'nuevo', 'nuevos'),
    p.actualizados && plural(p.actualizados, 'actualizado', 'actualizados'),
    p.combinados && plural(p.combinados, 'combinado', 'combinados'),
    p.borrados && plural(p.borrados, 'borrado', 'borrados'),
    p.conflictos.length && plural(p.conflictos.length, 'conflicto resuelto', 'conflictos resueltos'),
  ].filter(Boolean);
  return partes.length ? `Importado: ${partes.join(' · ')}` : '';
}

// ── Bloques de Ajustes (Sincronizar y Datos) ────────────────────────────────

export function pintarSync(el) {
  const s = syncStatus();
  const p = getMeta('pendingImport');
  el.innerHTML = `
    <h3>Sincronización</h3>
    <div class="sync-state"><span class="dot ${tonoSync(s)}"></span>${esc(syncLabel(s))}</div>
    ${
      p
        ? `<div class="alerta">
            <p><strong>Importación a medias.</strong> ${esc(p.info.fileName || 'Un archivo')} (de «${esc(p.info.device.name)}») tiene ${plural(p.conflicts, 'conflicto', 'conflictos')} por resolver. Mientras tanto no se ha cambiado nada.</p>
            <button class="btn primary sm" data-resolver>Resolver</button>
          </div>`
        : ''
    }
    <div class="row-btns">
      <button class="btn primary" data-exportar ${exportando ? 'disabled' : ''}>${icon('upload', 18)}${exportando ? 'Exportando…' : 'Exportar'}</button>
      <button class="btn ghost" data-importar>${icon('download', 18)}Importar</button>
    </div>
    <dl class="kv">
      <dt>Última exportación</dt><dd>${esc(fmtDateTime(s.lastExportAt))}</dd>
      <dt>Última importación</dt><dd>${esc(fmtDateTime(s.lastImportAt))}${s.lastImportFrom ? ` · de «${esc(s.lastImportFrom)}»` : ''}</dd>
      <dt>Última carga de Excel</dt><dd>${esc(fmtDateTime(s.lastExcelAt))}</dd>
    </dl>
    <p class="sync-cifra ${hayContrasena() ? 'si' : ''}">${icon('lock', 16)}${hayContrasena() ? 'Lo que exportas va cifrado con tu contraseña.' : 'Lo que exportas irá cifrado: al exportar, te pedirá una contraseña.'} <button type="button" class="link-btn" data-ir-privacidad>${hayContrasena() ? 'Cambiarla' : 'Ponerla ahora'}</button></p>
    <p class="hint">Exporta en un dispositivo, guarda el archivo en OneDrive y ábrelo con «Importar» en el otro. Importar nunca borra nada que no venga borrado en el archivo y, si los dos cambiasteis lo mismo, te pregunta qué se queda.</p>`;
}

export async function pintarCopias(el) {
  let cs = [];
  try {
    cs = await listarCopias();
  } catch (e) {
    console.error(e);
  }
  el.innerHTML = `
    ${
      cs.length
        ? `<div class="copias">${cs
            .map(
              (c) => `<div class="copia-row">
                <span class="c-main"><strong>${esc(fmtDateTime(c.createdAt))}</strong><span class="m">${esc(c.motivo)} · ${plural(c.total, 'registro', 'registros')}</span></span>
                <span class="c-acc">
                  <button class="link-btn" data-copia-bajar="${esc(c.id)}">Descargar</button>
                  <button class="link-btn" data-copia-restaurar="${esc(c.id)}">Restaurar</button>
                </span>
              </div>`,
            )
            .join('')}</div>`
        : '<p class="hint">Todavía no hay copias.</p>'
    }
    <div class="row-btns"><button class="btn ghost sm" data-copia-nueva>Hacer una copia ahora</button></div>`;
}

/** Clics de los bloques de sincronización y copias. Devuelve true si el clic era suyo. */
export async function clicSync(e, { copiasEl } = {}) {
  const t = e.target;
  if (t.closest('[data-exportar]')) {
    exportar();
    return true;
  }
  if (t.closest('[data-importar]')) {
    importarDesdeArchivo();
    return true;
  }
  if (t.closest('[data-resolver]')) {
    retomarImportacion();
    return true;
  }
  if (t.closest('[data-copia-nueva]')) {
    await crearCopia('Copia manual');
    toast('Copia guardada en este dispositivo');
    if (copiasEl) pintarCopias(copiasEl);
    return true;
  }
  const bajar = t.closest('[data-copia-bajar]');
  const rest = t.closest('[data-copia-restaurar]');
  if (!bajar && !rest) return false;
  const c = (await listarCopias()).find((x) => x.id === (bajar || rest).dataset[bajar ? 'copiaBajar' : 'copiaRestaurar']);
  if (!c) return true;
  if (bajar) {
    if (!(await asegurarContrasena('La copia se descarga cifrada, como lo que exportas. Pon una contraseña para tus archivos.'))) return true;
    const f = copiaComoArchivo(c);
    await entregar(await cifrarArchivo(textoArchivo(f)), nombreArchivo(f, { copia: true }));
    return true;
  }
  const ok = await confirmar({
    titulo: `¿Volver a la copia del ${fmtDateTime(c.createdAt)}?`,
    texto: 'Los datos de este dispositivo quedarán como estaban en ese momento. Antes se guarda una copia de cómo están ahora, por si te arrepientes.',
    si: 'Restaurar',
    peligro: true,
  });
  if (!ok) return true;
  try {
    await restaurarCopia(c.id, `Antes de restaurar la copia del ${fmtDateTime(c.createdAt)}`);
    await quitarAniosNacimiento();
    toast('Copia restaurada');
  } catch (x) {
    toast(`No se ha podido restaurar: ${x.message}`, { kind: 'error', ms: 5000 });
  }
  if (copiasEl) pintarCopias(copiasEl);
  return true;
}

