// Marcas: nombre y logo. El logo se sube una vez por marca y lo comparten todos sus hoteles.
// La marca de un hotel es el nombre escrito en su ficha; aquí salen también las marcas que solo
// están escritas en algún hotel (sin logo todavía), para poder subirles el logo.

import { get, save, remove } from '../core/store.js';
import { marcaId } from '../core/schema.js';
import { slug } from '../core/ids.js';
import { marcasConHoteles, marcaLlamada, hoteles } from '../core/consultas.js';
import { comprimirLogo, esImagen } from '../core/imagenes.js';
import { esc, icon, toast, confirmar, plural, escribiendoEn } from '../ui.js';

const hotelesDe = (nombre) => hoteles().filter((h) => slug(h.data.marca) === slug(nombre));

/** Comprime el logo y lo guarda en la marca (la crea si todavía no existe). */
export async function guardarLogo(nombre, file) {
  const n = String(nombre || '').trim();
  if (!n) throw new Error('Primero escribe el nombre de la marca.');
  const logo = await comprimirLogo(file);
  const m = marcaLlamada(n);
  if (m) return save('marca', m.id, { ...m.data, logo });
  // El ID sale del nombre (dos dispositivos que crean la misma marca no la duplican), salvo que
  // ya lo use otra marca a la que se cambió el nombre.
  const id = marcaId(n);
  const ocupado = get(id) && slug(get(id).data.nombre) !== slug(n);
  return save('marca', ocupado ? null : id, { nombre: n, logo });
}

export async function quitarLogo(nombre) {
  const m = marcaLlamada(nombre);
  if (m) await save('marca', m.id, { ...m.data, logo: null });
}

async function nuevaMarca(nombre) {
  const n = nombre.trim();
  if (!n) return 'Escribe el nombre de la marca.';
  if (marcaLlamada(n) || hotelesDe(n).length) return `Ya tienes la marca ${n}.`;
  const id = marcaId(n);
  await save('marca', get(id) ? null : id, { nombre: n, logo: null });
  return '';
}

/** Cambia el nombre de la marca y el de todos sus hoteles. */
async function renombrar(viejo, nuevo) {
  const n = nuevo.trim();
  if (!n) return 'El nombre de la marca no puede quedar vacío.';
  if (n === viejo) return '';
  if (slug(n) !== slug(viejo) && (marcaLlamada(n) || hotelesDe(n).length)) return `Ya tienes la marca ${n}.`;
  const m = marcaLlamada(viejo);
  const hs = hotelesDe(viejo);
  if (m) await save('marca', m.id, { ...m.data, nombre: n });
  for (const h of hs) await save('hotel', h.id, { ...h.data, marca: n });
  return '';
}

async function borrar(nombre) {
  const hs = hotelesDe(nombre);
  const ok = await confirmar({
    titulo: `¿Borrar la marca ${nombre}?`,
    texto: hs.length
      ? `${plural(hs.length, 'hotel se queda', 'hoteles se quedan')} sin marca. El logo también se borra.`
      : 'El logo también se borra.',
    si: 'Borrar',
    peligro: true,
  });
  if (!ok) return;
  const m = marcaLlamada(nombre);
  if (m) await remove(m.id);
  for (const h of hs) await save('hotel', h.id, { ...h.data, marca: '' });
  toast(`Marca ${nombre} borrada`);
}

/** Sección «Marcas» de Ajustes. */
export function pintarMarcas(el) {
  const ms = marcasConHoteles();
  el.innerHTML = `
    ${
      ms.length
        ? `<ul class="marca-list">${ms
            .map(
              ({ nombre, marca, hoteles: hs }) => `
          <li class="marca-row" data-marca="${esc(nombre)}">
            ${
              esImagen(marca?.data.logo)
                ? `<span class="placa sm"><img src="${esc(marca.data.logo)}" alt="Logo de ${esc(nombre)}"></span>`
                : '<span class="placa sm vacia">sin logo</span>'
            }
            <span class="marca-main">
              <input class="input" value="${esc(nombre)}" data-marca-nombre aria-label="Nombre de la marca ${esc(nombre)}" autocomplete="off">
              <small class="hint">${hs.length ? plural(hs.length, 'hotel', 'hoteles') : 'Ningún hotel'}</small>
            </span>
            <label class="btn ghost sm file-btn">${icon('upload', 16)}${esImagen(marca?.data.logo) ? 'Cambiar' : 'Logo'}
              <input type="file" accept="image/*" data-marca-logo hidden>
            </label>
            <button class="icon-btn" type="button" data-marca-borrar aria-label="Borrar la marca ${esc(nombre)}">${icon('trash', 18)}</button>
          </li>`,
            )
            .join('')}</ul>`
        : '<p class="hint">Todavía no hay marcas. Escribe la marca en la ficha de cada hotel o añádela aquí.</p>'
    }
    <form class="inline marca-nueva" data-marca-nueva novalidate>
      <input class="input" id="aj-marca-nueva" placeholder="Nueva marca" autocomplete="off" aria-label="Nombre de la nueva marca">
      <button class="btn ghost sm" type="submit">${icon('plus', 16)}Añadir</button>
    </form>
    <p class="error" data-marca-err role="alert"></p>`;
  // El archivo se escucha en el propio campo: si la lista se repinta mientras eliges el logo,
  // el campo antiguo sigue avisando y el logo no se pierde.
  el.querySelectorAll('[data-marca-logo]').forEach((input) => {
    const nombre = input.closest('[data-marca]').dataset.marca;
    input.addEventListener('change', () => subirLogo(el, nombre, input.files?.[0]));
  });
}

async function subirLogo(el, nombre, file) {
  if (!file) return;
  const err = el.querySelector('[data-marca-err]');
  try {
    await guardarLogo(nombre, file);
    if (err) err.textContent = '';
    if (!escribiendoEn(el)) pintarMarcas(el);
    toast(`Logo de ${nombre} guardado`);
  } catch (x) {
    if (err) err.textContent = x.message;
  }
}

/** Eventos de la sección (se enganchan una vez: la sección se repinta sola al cambiar los datos). */
export function engancharMarcas(el) {
  const err = (t) => {
    const e = el.querySelector('[data-marca-err]');
    if (e) e.textContent = t;
  };
  el.addEventListener('change', async (e) => {
    const fila = e.target.closest('[data-marca]');
    if (!fila) return;
    const nombre = fila.dataset.marca;
    if (!e.target.matches('[data-marca-nombre]')) return;
    const problema = await renombrar(nombre, e.target.value);
    err(problema);
    if (problema) e.target.value = nombre;
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('[data-marca-nombre]')) {
      e.preventDefault();
      e.target.blur();
    }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-marca-borrar]');
    if (b) borrar(b.closest('[data-marca]').dataset.marca);
  });
  el.addEventListener('submit', async (e) => {
    if (!e.target.matches('[data-marca-nueva]')) return;
    e.preventDefault();
    const input = el.querySelector('#aj-marca-nueva');
    const problema = await nuevaMarca(input.value);
    err(problema);
    if (problema) return;
    pintarMarcas(el);
    el.querySelector('#aj-marca-nueva')?.focus();
  });
}
