// Desbloquear con la huella o la cara (opcional, Ajustes → Privacidad), encima del bloqueo con PIN: el PIN sigue
// siempre como respaldo. Usa WebAuthn con el lector del propio dispositivo (Android, Windows Hello, Touch ID…): la
// comprobación la hace el sistema, y la app solo recibe un «sí, es quien desbloquea este dispositivo». La huella y la
// cara no salen del sistema ni llegan a la app. Según el dispositivo, también deja usar su propio PIN o patrón.
//
// Como el PIN, es una barrera para miradas ajenas, no un cifrado: no hay servidor que valide la firma. Se guarda en
// meta 'biometria' = { id, desde } el identificador de la credencial, que no es secreto; no se exporta.

import { getMeta, setMeta, deleteMeta } from './store.js';
import { hayPin } from './bloqueo.js';

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const azar = (n) => crypto.getRandomValues(new Uint8Array(n));
const ESPERA = 60000;
/** En los datos del autenticador, tras los 32 bytes del dominio van las marcas; la 0x04: ha comprobado quién es. */
const verificado = (datos) => (new Uint8Array(datos)[32] & 0x04) !== 0;

/** ¿Tiene este dispositivo lector de huella o cara (o un bloqueo de pantalla) que la app pueda usar? */
export async function biometriaDisponible() {
  try {
    return !!(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** Solo cuenta con PIN puesto: sin PIN no hay bloqueo. */
export const hayBiometria = () => hayPin() && !!getMeta('biometria')?.id;

/** La activa en este dispositivo (el sistema pide la huella o la cara). false si se cancela o no se puede. */
export async function activarBiometria() {
  if (!hayPin()) return false;
  try {
    const c = await navigator.credentials.create({
      publicKey: {
        rp: { name: 'BCN Radar' },
        user: { id: azar(16), name: 'BCN Radar', displayName: 'BCN Radar' },
        challenge: azar(32),
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        attestation: 'none',
        timeout: ESPERA,
      },
    });
    if (!c) return false;
    await setMeta('biometria', { id: b64(c.rawId), desde: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
}

/** Pide la huella o la cara. true si el dispositivo confirma quién es; false si se cancela, falla o se corta. */
export async function comprobarBiometria(signal) {
  const m = getMeta('biometria');
  if (!m?.id) return false;
  try {
    const c = await navigator.credentials.get({
      signal,
      publicKey: {
        challenge: azar(32),
        allowCredentials: [{ type: 'public-key', id: deB64(m.id), transports: ['internal'] }],
        userVerification: 'required',
        timeout: ESPERA,
      },
    });
    if (!c || b64(c.rawId) !== m.id || !verificado(c.response.authenticatorData)) return false;
    await deleteMeta('pinFallos');
    return true;
  } catch {
    return false;
  }
}

export const quitarBiometria = () => deleteMeta('biometria');
