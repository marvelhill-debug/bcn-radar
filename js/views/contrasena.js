// Diálogos de contraseña: la de tus archivos de sincronización (ponerla o cambiarla, y abrir un archivo de otro
// dispositivo) y la del Excel con tus datos (ponérsela al descargarlo y abrirlo al subirlo).
import { esc, icon, dialog } from '../ui.js';
import { ponerContrasena, MIN_CONTRASENA } from '../core/cifrado.js';

const ojo = (id) => `<button type="button" class="icon-btn sm pw-ojo" data-ojo="${id}" aria-label="Enseñar la contraseña" aria-pressed="false">${icon('eye', 18)}</button>`;
const campo = (id, label, auto = 'new-password') => `<div class="field pw-campo">
    <label for="${id}">${label}</label>
    <div class="pw-fila"><input id="${id}" class="input" type="password" autocomplete="${auto}" spellcheck="false" autocapitalize="off">${ojo(id)}</div>
  </div>`;

function engancharOjos(d) {
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ojo]');
    if (!b) return;
    const inp = d.querySelector(`#${b.dataset.ojo}`);
    const ver = inp.type === 'password';
    inp.type = ver ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(ver));
    b.setAttribute('aria-label', ver ? 'Ocultar la contraseña' : 'Enseñar la contraseña');
  });
}

/**
 * Poner o cambiar la contraseña de los archivos de sincronización. → Promise<boolean> (true si queda puesta).
 * `motivo`: una línea arriba (por ejemplo, «Para exportar, tus archivos van cifrados»).
 */
export function pedirNuevaContrasena({ cambiar = false, motivo = '' } = {}) {
  return new Promise((resolve) => {
    const d = dialog(
      'dlg-contrasena',
      `<form class="dlg-body confirm pw" novalidate>
        <h2>${icon('lock', 22)}${cambiar ? 'Cambiar la contraseña de tus archivos' : 'Contraseña para tus archivos'}</h2>
        ${motivo ? `<p>${esc(motivo)}</p>` : ''}
        <p class="hint">El archivo que exportas va cifrado (AES-256): sin la contraseña no se puede leer, aunque alguien lo encuentre en OneDrive, en el correo o en un USB. Ponla una vez en cada dispositivo; el otro te la pedirá al importar el primer archivo.</p>
        ${campo('pw-1', `Contraseña <span class="opt">(al menos ${MIN_CONTRASENA} caracteres)</span>`)}
        ${campo('pw-2', 'Repítela')}
        <p class="pw-aviso">${icon('info', 18)}<span><b>Si la olvidas, esos archivos no se pueden abrir:</b> no hay forma de recuperarla. Tus datos siguen en tus dispositivos y puedes exportar otra vez con una nueva.</span></p>
        <p class="pw-error" role="alert" hidden></p>
        <div class="row-btns">
          <button class="btn primary" type="submit" data-si>${cambiar ? 'Cambiar' : 'Poner contraseña'}</button>
          <button class="btn ghost" type="button" data-close>Cancelar</button>
        </div>
      </form>`,
    );
    engancharOjos(d);
    let ok = false;
    const err = d.querySelector('.pw-error');
    const si = d.querySelector('[data-si]');
    d.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const a = d.querySelector('#pw-1').value;
      const b = d.querySelector('#pw-2').value;
      const fallo = a.length < MIN_CONTRASENA ? `Tiene que tener al menos ${MIN_CONTRASENA} caracteres.` : a !== b ? 'Las dos no coinciden.' : '';
      err.hidden = !fallo;
      err.textContent = fallo;
      if (fallo) return d.querySelector(a.length < MIN_CONTRASENA ? '#pw-1' : '#pw-2').focus();
      si.disabled = true;
      si.textContent = 'Preparando…';
      try {
        await ponerContrasena(a);
        ok = true;
        d.close();
      } catch (x) {
        err.hidden = false;
        err.textContent = x.message;
        si.disabled = false;
        si.textContent = cambiar ? 'Cambiar' : 'Poner contraseña';
      }
    });
    d.addEventListener('close', () => resolve(ok));
    d.querySelector('#pw-1').focus();
  });
}

/**
 * Pide la contraseña para abrir un archivo cifrado. `probar(contrasena)` la intenta: si lanza un error con
 * `contrasena: true`, se dice que no es esa y se puede reintentar. → Promise<resultado de probar | null>
 */
export function pedirContrasenaArchivo({ nombre = '', titulo = 'Este archivo pide su contraseña', texto = '', probar }) {
  return new Promise((resolve) => {
    const d = dialog(
      'dlg-pw-archivo',
      `<form class="dlg-body confirm pw" novalidate>
        <h2>${icon('lock', 22)}${esc(titulo)}</h2>
        ${nombre ? `<p class="pw-nombre">${esc(nombre)}</p>` : ''}
        <p class="hint">${esc(texto || 'Es la que pusiste en el dispositivo que lo exportó. Desde ahora, este también exportará con ella.')}</p>
        ${campo('pw-a', 'Contraseña', 'current-password')}
        <p class="pw-error" role="alert" hidden></p>
        <details class="pw-olvido"><summary>No la recuerdo</summary><p>Sin ella este archivo no se puede abrir: no hay forma de recuperarla. En el dispositivo donde están los datos, cambia la contraseña en Ajustes → Privacidad y exporta otra vez.</p></details>
        <div class="row-btns">
          <button class="btn primary" type="submit" data-si>Abrir</button>
          <button class="btn ghost" type="button" data-close>Cancelar</button>
        </div>
      </form>`,
    );
    engancharOjos(d);
    let res = null;
    const err = d.querySelector('.pw-error');
    const si = d.querySelector('[data-si]');
    const inp = d.querySelector('#pw-a');
    d.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!inp.value) return inp.focus();
      si.disabled = true;
      si.textContent = 'Abriendo…';
      try {
        res = await probar(inp.value);
        d.close();
      } catch (x) {
        err.hidden = false;
        err.textContent = x.contrasena ? 'No es esa. Prueba otra vez.' : x.message;
        si.disabled = false;
        si.textContent = 'Abrir';
        inp.select();
        if (!x.contrasena) res = null;
      }
    });
    d.addEventListener('close', () => resolve(res));
    inp.focus();
  });
}

/**
 * Contraseña para el Excel con tus datos (la pide Excel al abrirlo). → Promise<string | null>
 * No se guarda en ningún sitio: puede ser la de tus archivos u otra.
 */
export function pedirContrasenaExcel({ nombre = '' } = {}) {
  return new Promise((resolve) => {
    const d = dialog(
      'dlg-pw-excel',
      `<form class="dlg-body confirm pw" novalidate>
        <h2>${icon('lock', 22)}Contraseña para el Excel</h2>
        ${nombre ? `<p class="pw-nombre">${esc(nombre)}</p>` : ''}
        <p class="hint">Lleva tus datos (notas y «¿Qué necesita?» incluidos), así que va con contraseña: Excel te la pedirá al abrirlo. Al subirlo otra vez a la app, también. No se guarda en ningún sitio.</p>
        ${campo('pw-x1', `Contraseña <span class="opt">(al menos ${MIN_CONTRASENA} caracteres)</span>`)}
        ${campo('pw-x2', 'Repítela')}
        <p class="pw-error" role="alert" hidden></p>
        <div class="row-btns">
          <button class="btn primary" type="submit" data-si>Descargar</button>
          <button class="btn ghost" type="button" data-close>Cancelar</button>
        </div>
      </form>`,
    );
    engancharOjos(d);
    let res = null;
    const err = d.querySelector('.pw-error');
    d.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const a = d.querySelector('#pw-x1').value;
      const b = d.querySelector('#pw-x2').value;
      const fallo = a.length < MIN_CONTRASENA ? `Tiene que tener al menos ${MIN_CONTRASENA} caracteres.` : a !== b ? 'Las dos no coinciden.' : '';
      err.hidden = !fallo;
      err.textContent = fallo;
      if (fallo) return;
      res = a;
      d.close();
    });
    d.addEventListener('close', () => resolve(res));
    d.querySelector('#pw-x1').focus();
  });
}
