// Ayuda para las pruebas desde la 1.5: los archivos de sincronización van cifrados (AES-256-GCM) y el Excel «con tus
// datos» lleva contraseña. Aquí: la contraseña de prueba, rellenar el diálogo que la pida y descifrar en Node.
// Todos los datos son ficticios.
const { webcrypto } = require('crypto');
const fs = require('fs');

const PW = 'contraseña de prueba';
const MAGIA = [0x42, 0x43, 0x4e, 0x52]; // «BCNR»
const CAB = MAGIA.length + 1 + 16 + 12;

const esCifrado = (buf) => buf.length > CAB && MAGIA.every((b, i) => buf[i] === b);

async function clave(pw, sal) {
  const base = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return webcrypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 600000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** El texto de un archivo de sincronización (cifrado o no). */
async function descifrar(buf, pw = PW) {
  const u8 = new Uint8Array(buf);
  if (!esCifrado(u8)) return Buffer.from(u8).toString('utf8');
  const sal = u8.subarray(MAGIA.length + 1, MAGIA.length + 17);
  const iv = u8.subarray(MAGIA.length + 17, CAB);
  const k = await clave(pw, sal);
  return new TextDecoder().decode(await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv }, k, u8.subarray(CAB)));
}
const leerArchivo = async (p, pw = PW) => descifrar(fs.readFileSync(p), pw);

/** Cifra un texto como lo hace la app (para preparar archivos en las pruebas). */
async function cifrar(texto, pw = PW, sal = webcrypto.getRandomValues(new Uint8Array(16))) {
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const datos = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, await clave(pw, sal), new TextEncoder().encode(texto)));
  return Buffer.concat([Buffer.from(MAGIA), Buffer.from([1]), Buffer.from(sal), Buffer.from(iv), Buffer.from(datos)]);
}

const DIALOGOS = ['dlg-contrasena', 'dlg-pw-archivo', 'dlg-pw-excel'];

/**
 * Si sale un diálogo de contraseña (nueva al exportar, la de un archivo al importar o la del Excel), la rellena.
 * Espera hasta `timeout` ms o hasta que `parar()` diga que ya no hace falta. → true si había que ponerla.
 */
async function siPideContrasena(page, pw = PW, { timeout = 5000, parar = () => false } = {}) {
  const fin = Date.now() + timeout;
  while (Date.now() < fin && !parar()) {
    const id = await page.evaluate((ids) => ids.find((k) => document.getElementById(k)?.open) || null, DIALOGOS).catch(() => null);
    if (id) {
      if (id === 'dlg-contrasena') {
        await page.fill('#pw-1', pw);
        await page.fill('#pw-2', pw);
      } else if (id === 'dlg-pw-excel') {
        await page.fill('#pw-x1', pw);
        await page.fill('#pw-x2', pw);
      } else await page.fill('#pw-a', pw);
      await page.click(`#${id} [data-si]`);
      await page.waitForSelector(`#${id}`, { state: 'detached', timeout: 30000 });
      return true;
    }
    await page.waitForTimeout(40);
  }
  return false;
}

/** Pulsa algo que descarga un archivo, pone la contraseña si la pide y devuelve la descarga. */
async function descargar(page, selector, pw = PW) {
  let llego = false;
  const dl = page.waitForEvent('download', { timeout: 40000 }).then((d) => ((llego = true), d));
  await page.click(selector);
  await siPideContrasena(page, pw, { parar: () => llego });
  return dl;
}

/** Tras elegir un archivo para importar: pone la contraseña si la pide y espera a `listo`. */
async function trasAbrir(page, listo = '#dlg-importar[open], #dlg-aviso[open], #dlg-carga[open]', pw = PW) {
  const fin = Date.now() + 40000;
  while (Date.now() < fin) {
    if (await page.locator(listo).count()) return;
    if (await siPideContrasena(page, pw, { timeout: 200 })) continue;
  }
  throw new Error(`Tiempo agotado esperando ${listo}`);
}

/** Pone la contraseña en un dispositivo sin pasar por el diálogo (para pruebas que no van de esto). */
const ponerContrasena = (page, pw = PW) => page.evaluate(async (pw) => (await import('./js/core/cifrado.js')).ponerContrasena(pw), pw);

/** En el móvil simulado, lo compartido se guarda en base64 (es binario). */
const compartirBinario = () => {
  navigator.canShare = () => true;
  navigator.share = async ({ files }) => {
    if (window.__cancelar) throw new DOMException('Cancelado', 'AbortError');
    const u8 = new Uint8Array(await files[0].arrayBuffer());
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    window.__compartido = { nombre: files[0].name, b64: btoa(s) };
  };
};

module.exports = { PW, esCifrado, descifrar, leerArchivo, cifrar, siPideContrasena, descargar, trasAbrir, ponerContrasena, compartirBinario };
