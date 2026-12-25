// Hoteles: alta y ficha (tipo, datos, contexto, foto, ubicación y borrar).
// Tipo: Hotel o Centro de operaciones. El centro no se visita ni tiene ubicación y sale siempre el primero:
// en su ficha no salen «Hotel foco» ni «Ubicación» (si tenía, se conserva por si vuelve a ser hotel).
// Ya no son una pestaña: el hotel se elige arriba, en el selector (zona.js), y su ficha se abre
// desde allí. Los hoteles no vienen escritos en el código: los das de alta tú, uno a uno o desde Excel.

import { get, save } from '../core/store.js';
import { CODIGO_HOTEL, hotelId, TIPOS_HOTEL, TIPO_CENTRO } from '../core/schema.js';
import { marcasConHoteles, marcaLlamada } from '../core/consultas.js';
import { comprimirFoto, esImagen, pesoDataURL } from '../core/imagenes.js';
import { posicionActual, parseCoords, RADIO_AQUI } from '../core/ubicacion.js';
import { distanciaA, usarPosicion } from '../contexto.js';
import { esc, icon, dialog, autosaveStatus, bindAutosave, toast, fmtDistancia, fmtBytes } from '../ui.js';
import { fotoHotel } from './identidad.js';
import { guardarLogo } from './marcas.js';
import { botonBorrar, borrarHotel } from './borrar.js';

const distTexto = (h) => {
  const d = distanciaA(h);
  return d == null ? '' : d <= RADIO_AQUI ? 'estás aquí' : `a ${fmtDistancia(d)}`;
};

// ── Alta y edición ──────────────────────────────────────────────────────────

const campos = (h = {}) => {
  const centro = h.tipo === TIPO_CENTRO;
  return `
  <div class="field">
    <span class="lbl" id="ht-tipo-l">Tipo</span>
    <div class="seg ht-tipo" role="radiogroup" aria-labelledby="ht-tipo-l">
      ${TIPOS_HOTEL.map(([v, l]) => `<label><input type="radio" name="ht-tipo" value="${v}" ${(centro ? TIPO_CENTRO : 'hotel') === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}
    </div>
    <small class="hint" id="ht-tipo-hint" ${centro ? '' : 'hidden'}>No se visita ni tiene ubicación, y sale siempre el primero (sin marcarlo como foco).</small>
  </div>
  <div class="field">
    <label for="ht-nombre">Nombre</label>
    <input id="ht-nombre" class="input" value="${esc(h.nombre)}" autocomplete="off" required>
  </div>
  <div class="field">
    <label for="ht-marca">Marca <span class="opt">(opcional)</span></label>
    <input id="ht-marca" class="input" value="${esc(h.marca)}" autocomplete="off" list="ht-marcas">
    <datalist id="ht-marcas">${marcasConHoteles().map((m) => `<option value="${esc(m.nombre)}"></option>`).join('')}</datalist>
    <div class="logo-marca" id="ht-logo"></div>
  </div>
  <label class="check" id="ht-foco-l" ${centro ? 'hidden' : ''}>
    <input type="checkbox" id="ht-foco" ${h.foco ? 'checked' : ''}>
    <span>Hotel foco <small>sale el primero en las listas</small></span>
  </label>`;
};

const leer = (d) => ({
  nombre: d.querySelector('#ht-nombre').value.trim(),
  marca: d.querySelector('#ht-marca').value.trim(),
  tipo: d.querySelector('input[name="ht-tipo"]:checked')?.value || 'hotel',
  foco: d.querySelector('#ht-foco').checked,
});

/** Con «Centro de operaciones», fuera «Hotel foco» y «Ubicación» (y una línea que explica por qué). */
function verTipo(d) {
  const centro = leer(d).tipo === TIPO_CENTRO;
  d.querySelector('#ht-tipo-hint').hidden = !centro;
  d.querySelector('#ht-foco-l').hidden = centro;
  const ubi = d.querySelector('#ht-ubi-blk');
  if (ubi) ubi.hidden = centro;
}

export function openNuevoHotel() {
  const d = dialog(
    'dlg-hotel',
    `
    <div class="dlg-head">
      <h2>Nuevo hotel</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <form class="dlg-body" novalidate>
      <div class="field">
        <label for="ht-codigo">Código de hotel</label>
        <input id="ht-codigo" class="input code-input" inputmode="numeric" maxlength="10" autocomplete="off" spellcheck="false" required>
        <small class="hint">El número de código del hotel, solo cifras. Es único y no se puede cambiar después.</small>
      </div>
      ${campos()}
      <p class="error" id="ht-err" role="alert"></p>
      <button class="btn primary" type="submit">Añadir hotel</button>
    </form>`,
  );
  const codigo = d.querySelector('#ht-codigo');
  codigo.addEventListener('input', () => {
    codigo.value = codigo.value.replace(/\s/g, '');
  });
  d.querySelector('.ht-tipo').addEventListener('change', () => verTipo(d));
  d.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = d.querySelector('#ht-err');
    const cod = codigo.value.trim();
    const data = { codigo: cod, ...leer(d), contexto: '', ubicacion: null };
    const id = hotelId(cod);
    const problema = !CODIGO_HOTEL.test(cod)
      ? 'El código de hotel tiene que ser un número, solo cifras.'
      : get(id)
        ? `Ya tienes un hotel con el código ${get(id).data.codigo}.`
        : !data.nombre
          ? 'Falta el nombre del hotel.'
          : '';
    err.textContent = problema;
    if (problema) return;
    await save('hotel', id, data);
    d.close();
    toast('Hotel añadido');
  });
  codigo.focus();
}

/** Ficha del hotel: contexto, datos, foto y ubicación (todo se guarda solo) y la papelera. */
export function openFichaHotel(id) {
  const h = get(id);
  if (!h) return;
  const d = dialog(
    'dlg-hotel',
    `
    <div class="dlg-head">
      <h2 id="ht-titulo">${esc(h.data.nombre)}</h2>
      ${botonBorrar('Borrar este hotel')}
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body">
      <div class="field">
        <label for="hf-ctx">Contexto</label>
        <textarea id="hf-ctx" class="input area" rows="3" placeholder="Situación del hotel, prioridades, temas abiertos…">${esc(h.data.contexto)}</textarea>
        <span class="saved" id="hf-ctx-st" aria-live="polite"></span>
      </div>
      <div class="field">
        <label for="ht-codigo-fijo">Código de hotel</label>
        <input id="ht-codigo-fijo" class="input code-input" value="${esc(h.data.codigo)}" readonly aria-describedby="ht-codigo-hint">
        <small class="hint" id="ht-codigo-hint">No se puede cambiar: identifica al hotel en todos tus dispositivos y en el Excel.</small>
      </div>
      ${campos(h.data)}
      <p class="error" id="ht-err" role="alert"></p>
      <span class="saved" id="ht-st" aria-live="polite"></span>
      <section class="block">
        <h3>Foto</h3>
        <div id="ht-foto"></div>
        <p class="error" id="ht-foto-err" role="alert"></p>
        <small class="hint">Se reduce sola, a unos 200 KB, y viaja al sincronizar. Sale arriba, en el selector de hotel, y en la lista de hoteles.</small>
      </section>
      <section class="block" id="ht-ubi-blk" ${h.data.tipo === TIPO_CENTRO ? 'hidden' : ''}>
        <h3>Ubicación</h3>
        <p class="hint">Sirve para que BCN Radar sepa en qué hotel estás. Tu posición no se guarda: solo la del hotel.</p>
        <p class="ubi-estado" id="ht-ubi"></p>
        <div class="row-btns">
          <button class="btn ghost sm" type="button" data-ubi-aqui>${icon('pin', 16)}Estoy aquí: guardar esta ubicación</button>
          <button class="btn ghost sm" type="button" data-ubi-quitar hidden>Quitar</button>
        </div>
        <div class="field">
          <label for="ht-coords">O pega las coordenadas de Google Maps</label>
          <div class="inline">
            <input id="ht-coords" class="input" placeholder="41.40338, 2.17403" autocomplete="off" inputmode="decimal">
            <button class="btn ghost sm" type="button" data-ubi-pegar>Usar</button>
          </div>
          <small class="hint">En Google Maps, mantén pulsado el hotel y copia los números que aparecen.</small>
        </div>
        <p class="error" id="ht-ubi-err" role="alert"></p>
      </section>
    </div>`,
  );
  const $ = (s) => d.querySelector(s);
  const err = $('#ht-err');
  // Se guarda solo, al dejar de escribir; el código no cambia nunca porque de él sale el ID.
  const saver = autosaveStatus($('#ht-st'), (data) => save('hotel', id, { ...get(id).data, ...data }));
  const ctxSaver = bindAutosave($('#hf-ctx'), $('#hf-ctx-st'), (contexto) => save('hotel', id, { ...get(id).data, contexto }));
  d.addEventListener('input', (e) => {
    if (e.target.id === 'ht-coords' || e.target.id === 'hf-ctx' || e.target.type === 'file' || e.target.name === 'ht-encuadre') return;
    if (e.target.name === 'ht-tipo') verTipo(d);
    const data = leer(d);
    err.textContent = data.nombre ? '' : 'El nombre no puede quedar vacío.';
    if (data.nombre) saver.schedule(data);
    if (data.nombre && e.target.id === 'ht-nombre') $('#ht-titulo').textContent = data.nombre;
    if (e.target.id === 'ht-marca') pintarLogo();
  });
  d.addEventListener('close', () => {
    saver.flush();
    ctxSaver.flush();
  });
  $('[data-borrar]').addEventListener('click', async () => {
    await saver.flush();
    await ctxSaver.flush();
    if (await borrarHotel(id)) d.close();
  });

  // Logo de la marca: se sube desde aquí o desde Ajustes → General → Marcas; lo comparten todos sus hoteles.
  const pintarLogo = () => {
    const nombre = $('#ht-marca').value.trim();
    const m = marcaLlamada(nombre);
    const tiene = esImagen(m?.data.logo);
    $('#ht-logo').hidden = !nombre;
    $('#ht-logo').innerHTML = nombre
      ? `${tiene ? `<span class="placa sm"><img src="${esc(m.data.logo)}" alt="Logo de ${esc(nombre)}"></span>` : '<span class="placa sm vacia">sin logo</span>'}
        <label class="btn ghost sm file-btn">${icon('upload', 16)}${tiene ? 'Cambiar logo' : 'Subir logo de la marca'}
          <input type="file" accept="image/*" data-logo hidden>
        </label>
        <small class="hint">Lo comparten todos los hoteles de ${esc(nombre)} y sale en sus reportes.</small>
        <p class="error" id="ht-logo-err" role="alert"></p>`
      : '';
  };
  pintarLogo();
  $('#ht-logo').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      await saver.flush();
      await guardarLogo($('#ht-marca').value, f);
      pintarLogo();
      toast('Logo guardado');
    } catch (x) {
      pintarLogo();
      $('#ht-logo-err').textContent = x.message;
    }
  });

  // Foto: se reduce en el dispositivo y se guarda al momento, con su encuadre.
  const pintarFoto = (ocupado = false) => {
    const hh = get(id);
    const hay = esImagen(hh.data.foto);
    const enc = hh.data.encuadre || 'centro';
    $('#ht-foto').innerHTML = `
      ${fotoHotel(hh, 'previa')}
      <div class="row-btns">
        <label class="btn ghost sm file-btn${ocupado ? ' disabled' : ''}">${icon('upload', 16)}${ocupado ? 'Reduciendo la foto…' : hay ? 'Cambiar foto' : 'Subir foto'}
          <input type="file" accept="image/*" data-foto hidden ${ocupado ? 'disabled' : ''}>
        </label>
        ${hay ? '<button class="btn ghost sm" type="button" data-foto-quitar>Quitar</button>' : ''}
      </div>
      ${
        hay
          ? `<div class="encuadre"><span class="hint">Encuadre</span>
              <div class="seg" role="radiogroup" aria-label="Encuadre de la foto">
                ${[['arriba', 'Arriba'], ['centro', 'Centro'], ['abajo', 'Abajo']]
                  .map(([v, l]) => `<label><input type="radio" name="ht-encuadre" value="${v}" ${enc === v ? 'checked' : ''}><span>${l}</span></label>`)
                  .join('')}
              </div>
            </div>`
          : ''
      }`;
  };
  const guardarFoto = async (cambios) => {
    await saver.flush();
    await save('hotel', id, { ...get(id).data, ...cambios });
    pintarFoto();
  };
  pintarFoto();
  $('#ht-foto').addEventListener('change', async (e) => {
    if (e.target.name === 'ht-encuadre') return guardarFoto({ encuadre: e.target.value });
    const f = e.target.matches('[data-foto]') && e.target.files?.[0];
    if (!f) return;
    $('#ht-foto-err').textContent = '';
    pintarFoto(true);
    try {
      const foto = await comprimirFoto(f);
      await guardarFoto({ foto, encuadre: get(id).data.encuadre || 'centro' });
      toast(`Foto guardada (${fmtBytes(pesoDataURL(foto))})`);
    } catch (x) {
      pintarFoto();
      $('#ht-foto-err').textContent = x.message;
    }
  });
  $('#ht-foto').addEventListener('click', (e) => {
    if (e.target.closest('[data-foto-quitar]')) guardarFoto({ foto: null });
  });

  const pintarUbi = () => {
    const u = get(id)?.data.ubicacion;
    const dist = distTexto(get(id));
    $('#ht-ubi').textContent = u
      ? `Guardada: ${u.lat.toFixed(5)}, ${u.lon.toFixed(5)}${dist ? ` · ${dist}` : ''}${u.precision ? ` · precisión ±${Math.round(u.precision)} m` : ''}`
      : 'Sin ubicación todavía.';
    $('[data-ubi-quitar]').hidden = !u;
  };
  const guardarUbi = async (ubicacion) => {
    await saver.flush();
    await save('hotel', id, { ...get(id).data, ubicacion });
    pintarUbi();
  };
  pintarUbi();

  $('[data-ubi-aqui]').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    $('#ht-ubi-err').textContent = '';
    b.disabled = true;
    b.lastChild.textContent = 'Buscando dónde estás…';
    try {
      const p = await posicionActual({ timeout: 20000, fresca: true });
      await guardarUbi({ lat: Math.round(p.lat * 1e6) / 1e6, lon: Math.round(p.lon * 1e6) / 1e6, precision: Math.round(p.acc) });
      await usarPosicion(p);
      pintarUbi();
      toast(p.acc > 150 ? `Ubicación guardada, pero con poca precisión (±${Math.round(p.acc)} m). Si puedes, repítelo junto a una ventana.` : 'Ubicación guardada', { ms: p.acc > 150 ? 6000 : 2600 });
    } catch (x) {
      $('#ht-ubi-err').textContent = x.message;
    } finally {
      b.disabled = false;
      b.lastChild.textContent = 'Estoy aquí: guardar esta ubicación';
    }
  });
  $('[data-ubi-pegar]').addEventListener('click', async () => {
    const c = parseCoords($('#ht-coords').value);
    $('#ht-ubi-err').textContent = c ? '' : 'No reconozco esas coordenadas. Deben parecerse a 41.40338, 2.17403.';
    if (!c) return;
    await guardarUbi(c);
    $('#ht-coords').value = '';
    usarPosicion();
    toast('Ubicación guardada');
  });
  $('[data-ubi-quitar]').addEventListener('click', async () => {
    await guardarUbi(null);
    usarPosicion();
  });
}
