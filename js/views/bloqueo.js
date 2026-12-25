// Pantalla de bloqueo con PIN (si lo has puesto en Ajustes → Privacidad). Tapa toda la app (también lo que haya
// abierto) hasta que se escribe el PIN. Sin el PIN, la única salida es borrar todo lo de este dispositivo.

import { hayPin, minutosBloqueo, comprobarPin, esperaPin, borrarDispositivo, PIN_MAX } from '../core/bloqueo.js';
import { icon, logo } from '../ui.js';

let bloqueada = false;
let ultimaActividad = Date.now();
let ocultaDesde = null;

export const estaBloqueada = () => bloqueada;

/** Al arrancar: si hay PIN, se bloquea ya; y desde entonces, tras los minutos elegidos sin usarla. */
export function iniciarBloqueo() {
  const actividad = () => {
    if (!bloqueada) ultimaActividad = Date.now();
  };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) => addEventListener(ev, actividad, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') ocultaDesde = Date.now();
    else {
      const fuera = ocultaDesde ? Date.now() - ocultaDesde : 0;
      ocultaDesde = null;
      if (hayPin() && fuera >= minutosBloqueo() * 60000) bloquear();
      else actividad();
    }
  });
  setInterval(() => {
    if (hayPin() && !bloqueada && Date.now() - ultimaActividad >= minutosBloqueo() * 60000) bloquear();
  }, 15000);
  if (hayPin()) bloquear();
  else document.documentElement.classList.remove('bloqueada');
}

export function bloquear() {
  if (bloqueada || !hayPin()) return;
  bloqueada = true;
  document.documentElement.classList.add('bloqueada');
  document.getElementById('dlg-bloqueo')?.remove();
  const d = document.createElement('dialog');
  d.id = 'dlg-bloqueo';
  d.className = 'dlg bloqueo';
  d.setAttribute('aria-labelledby', 'bq-titulo');
  d.innerHTML = `<form class="bloq" novalidate>
      <div class="bloq-marca">${logo(36)}<span>BCN Radar</span></div>
      <h2 id="bq-titulo">${icon('lock', 22)}Escribe tu PIN</h2>
      <input id="bq-pin" class="input bloq-pin" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" maxlength="${PIN_MAX}" aria-label="PIN" spellcheck="false">
      <p class="pw-error" role="alert" hidden></p>
      <button class="btn primary" type="submit">Entrar</button>
      <details class="pw-olvido bloq-olvido">
        <summary>He olvidado el PIN</summary>
        <p>Sin el PIN no se puede entrar. Puedes borrar todo lo de este dispositivo y empezar de cero: lo que exportaste sigue en su archivo (con su contraseña) y lo recuperas con «Importar».</p>
        <label for="bq-borrar">Escribe BORRAR para borrarlo todo</label>
        <div class="pw-fila"><input id="bq-borrar" class="input" autocomplete="off" autocapitalize="characters" spellcheck="false"><button type="button" class="btn ghost danger-txt" data-bq-borrar disabled>Borrar todo</button></div>
      </details>
    </form>`;
  document.body.append(d);
  const $ = (s) => d.querySelector(s);
  const error = (txt) => {
    $('.pw-error').hidden = !txt;
    $('.pw-error').textContent = txt || '';
  };
  // Escape no la cierra; y si algo la cierra mientras está bloqueada, vuelve.
  d.addEventListener('cancel', (e) => e.preventDefault());
  d.addEventListener('close', () => {
    if (bloqueada && d.isConnected && !d.open) d.showModal();
  });
  $('#bq-pin').addEventListener('input', () => error(''));
  $('#bq-borrar').addEventListener('input', (e) => ($('[data-bq-borrar]').disabled = e.target.value.trim().toUpperCase() !== 'BORRAR'));
  $('[data-bq-borrar]').addEventListener('click', async () => {
    await borrarDispositivo();
    location.reload();
  });
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const espera = esperaPin();
    if (espera) return error(`Demasiados intentos. Espera ${espera} s.`);
    const pin = $('#bq-pin').value.trim();
    if (!pin) return $('#bq-pin').focus();
    if (await comprobarPin(pin)) {
      bloqueada = false;
      ultimaActividad = Date.now();
      document.documentElement.classList.remove('bloqueada');
      d.remove();
      return;
    }
    $('#bq-pin').value = '';
    $('#bq-pin').focus();
    const s = esperaPin();
    error(s ? `PIN incorrecto. Demasiados intentos: espera ${s} s.` : 'PIN incorrecto.');
  });
  d.showModal();
  $('#bq-pin').focus();
}

/** Si se abre otra ventana mientras está bloqueada, el bloqueo vuelve a quedar encima. */
export function bloqueoEncima() {
  const d = document.getElementById('dlg-bloqueo');
  if (!bloqueada || !d?.open) return;
  d.close();
  d.showModal();
}
