// Bloqueo con PIN (opcional, Ajustes → Privacidad): al abrir la app y tras unos minutos sin usarla, o al volver a
// ella después de ese tiempo, pide el PIN. Es una barrera para miradas ajenas (el móvil o el PC que se queda
// desbloqueado), no un cifrado: los datos del dispositivo los protege el bloqueo del propio móvil o PC.
//
// Del PIN no se guarda el PIN, sino su huella (PBKDF2-SHA-256 con sal), en meta 'pin' = { sal, huella, min }.
// Los intentos fallidos se cuentan (meta 'pinFallos'): a partir del 5.º, hay que esperar, cada vez más.

import { getMeta, setMeta, deleteMeta } from './store.js';
import { write } from './db.js';

export const MINUTOS_BLOQUEO = [5, 15, 30];
export const PIN_MIN = 4;
export const PIN_MAX = 8;
const VUELTAS = 150000;
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function huella(pin, sal) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: VUELTAS }, base, 256));
}

export const hayPin = () => !!getMeta('pin')?.huella;
export const minutosBloqueo = () => (MINUTOS_BLOQUEO.includes(getMeta('pin')?.min) ? getMeta('pin').min : 5);
export const pinValido = (pin) => new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`).test(pin);

export async function ponerPin(pin, min = minutosBloqueo()) {
  if (!pinValido(pin)) throw new Error(`El PIN son de ${PIN_MIN} a ${PIN_MAX} números.`);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  await setMeta('pin', { sal: b64(sal), huella: b64(await huella(pin, sal)), min, desde: new Date().toISOString() });
  await deleteMeta('pinFallos');
}

export async function cambiarMinutos(min) {
  const p = getMeta('pin');
  if (p) await setMeta('pin', { ...p, min });
}

export async function quitarPin() {
  await deleteMeta('pin');
  await deleteMeta('biometria');
  await deleteMeta('pinFallos');
}

/** Segundos que quedan de espera tras varios fallos (0 = se puede probar). */
export function esperaPin() {
  const f = getMeta('pinFallos');
  return f?.hasta ? Math.max(0, Math.ceil((Date.parse(f.hasta) - Date.now()) / 1000)) : 0;
}

/** ¿Es el PIN? Cuenta los fallos: del 5.º en adelante, 30 s de espera, que se doblan con cada fallo (hasta 15 min). */
export async function comprobarPin(pin) {
  const p = getMeta('pin');
  if (!p) return true;
  if (esperaPin()) return false;
  const h = b64(await huella(String(pin), deB64(p.sal)));
  let igual = h.length === p.huella.length;
  for (let i = 0; i < h.length; i++) igual = igual && h[i] === p.huella[i];
  if (igual) {
    await deleteMeta('pinFallos');
    return true;
  }
  const n = (getMeta('pinFallos')?.n || 0) + 1;
  const espera = n >= 5 ? Math.min(900, 30 * 2 ** (n - 5)) : 0;
  await setMeta('pinFallos', { n, hasta: espera ? new Date(Date.now() + espera * 1000).toISOString() : null });
  return false;
}

/** Sin el PIN: se borra todo lo de este dispositivo (datos, copias y ajustes) para empezar de cero. */
export async function borrarDispositivo() {
  await write(['records', 'meta', 'backups'], (s) => {
    s.records.clear();
    s.meta.clear();
    s.backups.clear();
  });
}
