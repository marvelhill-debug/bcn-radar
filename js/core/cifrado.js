// Cifrado del archivo de sincronización (y de las copias que se descargan). Todo con la criptografía del
// navegador (Web Crypto), sin nada de fuera:
//   · La clave sale de tu contraseña con PBKDF2-SHA-256 (600.000 vueltas) y una sal de 16 bytes.
//   · Cada archivo se cifra con AES-256-GCM y un vector nuevo (12 bytes): si alguien lo toca, o la contraseña
//     no es la buena, no se abre.
// Formato del archivo (.bcnr): «BCNR» · versión (1 byte) · sal (16) · vector (12) · datos cifrados.
// Dentro no se puede leer nada: ni nombres ni fechas.
//
// La contraseña no se guarda: se guarda la clave que sale de ella, como clave del navegador que no se puede
// sacar (no extraíble). Se pone una vez por dispositivo. El otro dispositivo, al importar el primer archivo, la
// pide y desde entonces exporta con ella. Si la olvidas, esos archivos no se abren: no hay puerta trasera.
import { getMeta, setMeta } from './store.js';

export const EXTENSION = '.bcnr';
export const MIN_CONTRASENA = 10;
const MAGIA = [0x42, 0x43, 0x4e, 0x52]; // «BCNR»
const VERSION = 1;
const ITERACIONES = 600000;
const CAB = MAGIA.length + 1 + 16 + 12;
const META = 'llaves';

const b64 = (u8) => btoa(String.fromCharCode(...u8));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Clave AES-GCM (no extraíble) a partir de una contraseña y una sal. */
export async function derivar(contrasena, sal) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(contrasena), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITERACIONES }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** ¿Es un archivo cifrado de BCN Radar? */
export const esCifrado = (u8) => u8?.length > CAB && MAGIA.every((b, i) => u8[i] === b);

/** La sal de un archivo cifrado, en base64 (sirve para saber si ya tienes su clave). */
export const salDe = (u8) => b64(u8.subarray(MAGIA.length + 1, MAGIA.length + 17));

/** Cifra un texto con una clave y su sal → bytes del archivo. */
export async function cifrar(texto, clave, salB64) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, clave, new TextEncoder().encode(texto)));
  const out = new Uint8Array(CAB + datos.length);
  out.set(MAGIA, 0);
  out[MAGIA.length] = VERSION;
  out.set(deB64(salB64), MAGIA.length + 1);
  out.set(iv, MAGIA.length + 17);
  out.set(datos, CAB);
  return out;
}

/** Descifra los bytes de un archivo con una clave. Lanza un error si la clave no es la suya o el archivo está tocado. */
export async function descifrar(u8, clave) {
  if (!esCifrado(u8)) throw new Error('No es un archivo cifrado de BCN Radar.');
  if (u8[MAGIA.length] !== VERSION) throw new Error('Este archivo es de una versión más nueva de BCN Radar: actualiza la app.');
  const iv = u8.subarray(MAGIA.length + 17, CAB);
  try {
    const plano = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, clave, u8.subarray(CAB));
    return new TextDecoder().decode(plano);
  } catch {
    const e = new Error('La contraseña no es la de este archivo.');
    e.contrasena = true;
    throw e;
  }
}

// ── Las claves de este dispositivo ──────────────────────────────────────────
// meta «llaves»: { principal: sal (con la que se exporta), claves: { [sal]: CryptoKey }, desde }

const llaves = () => getMeta(META) || { principal: null, claves: {} };

/** ¿Hay contraseña puesta en este dispositivo? */
export const hayContrasena = () => !!llaves().principal;
/** Desde cuándo (ISO) se exporta con la contraseña actual. */
export const contrasenaDesde = () => llaves().desde || null;

/** Pone (o cambia) la contraseña de este dispositivo. Las claves anteriores se conservan para abrir archivos viejos. */
export async function ponerContrasena(contrasena, { sal = null } = {}) {
  if ((contrasena || '').length < MIN_CONTRASENA) throw new Error(`La contraseña tiene que tener al menos ${MIN_CONTRASENA} caracteres.`);
  const s = sal || b64(crypto.getRandomValues(new Uint8Array(16)));
  const clave = await derivar(contrasena, deB64(s));
  const L = llaves();
  await setMeta(META, { principal: s, claves: { ...L.claves, [s]: clave }, desde: new Date().toISOString() });
}

/** Cifra el texto de un archivo con la contraseña de este dispositivo. */
export async function cifrarArchivo(texto) {
  const L = llaves();
  if (!L.principal) throw new Error('Pon una contraseña para tus archivos antes de exportar.');
  return cifrar(texto, L.claves[L.principal], L.principal);
}

/** ¿Este dispositivo ya tiene la clave de ese archivo? */
export const tieneClave = (u8) => !!llaves().claves[salDe(u8)];

/**
 * Descifra un archivo: con la clave que ya tengas para él o, si no, con `contrasena`. Si hace falta la contraseña
 * y no se da, lanza un error con `pide: true`. Una contraseña buena se recuerda y pasa a ser la de este dispositivo.
 */
export async function descifrarArchivo(u8, contrasena = null) {
  const sal = salDe(u8);
  const ya = llaves().claves[sal];
  if (ya) {
    try {
      return await descifrar(u8, ya);
    } catch (e) {
      // Con su clave de siempre y aun así no se abre: lo han cambiado o se ha estropeado al copiarlo.
      if (e.contrasena) throw new Error('El archivo está dañado o se ha modificado después de exportarlo: no se puede abrir. Exporta otro.');
      throw e;
    }
  }
  if (contrasena == null) {
    const e = new Error('Este archivo pide su contraseña.');
    e.pide = true;
    throw e;
  }
  const clave = await derivar(contrasena, deB64(sal));
  const texto = await descifrar(u8, clave);
  const L = llaves();
  await setMeta(META, { principal: sal, claves: { ...L.claves, [sal]: clave }, desde: new Date().toISOString() });
  return texto;
}
