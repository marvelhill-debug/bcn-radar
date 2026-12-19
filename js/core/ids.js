// Identificadores, revisiones y huellas.
// Todo lo que viaja entre dispositivos se identifica con IDs únicos: nunca con nombres.

const rnd = (n) => {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, n * 2);
};

/** ID único de registro: prefijo legible + UUID. */
export function newId(prefix) {
  const uuid = crypto.randomUUID ? crypto.randomUUID() : `${rnd(4)}-${rnd(2)}-${rnd(2)}-${rnd(2)}-${rnd(6)}`;
  return `${prefix}_${uuid}`;
}

/** Revisión aleatoria: identifica una versión concreta del contenido de un registro. */
export function newRev() {
  return `r${Date.now().toString(36)}${rnd(5)}`;
}

/** Huella rápida (cyrb53) de un texto. Se usa para comprobar la integridad de los archivos. */
export function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** JSON con las claves ordenadas: dos objetos iguales producen siempre el mismo texto. */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

export function sameContent(a, b) {
  return stableStringify(a) === stableStringify(b);
}

/** Texto en minúsculas, sin tildes y con guiones: «Mi Código 1» → «mi-codigo-1». */
export function slug(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * ID derivado de un código de negocio (por ejemplo, el código de un hotel).
 * El mismo código da siempre el mismo ID, en cualquier dispositivo y desde cualquier origen
 * (alta manual o Excel), así que un mismo hotel nunca se duplica.
 */
export const codeId = (prefix, code) => `${prefix}_${slug(code)}`;
