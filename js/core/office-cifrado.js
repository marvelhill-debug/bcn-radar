// Excel con contraseña: el cifrado de Office («agile», el de Excel 2010 en adelante; MS-OFFCRYPTO 2.3.4.10–15).
// Excel pide la contraseña al abrirlo y lo guarda con ella; la app lo descifra al subirlo. Todo con Web Crypto:
//   · Clave a partir de la contraseña: SHA-512 de la sal y la contraseña (UTF-16LE), 100.000 vueltas más.
//   · El libro (el .xlsx de siempre) va cifrado con AES-256-CBC en trozos de 4096 bytes, con su HMAC-SHA-512.
//   · Todo dentro de un archivo compuesto (CFB, el de los .xls) con dos partes: EncryptionInfo y EncryptedPackage.
// La contraseña no se guarda en ningún sitio.

const NS_PW = 'http://schemas.microsoft.com/office/2006/keyEncryptor/password';
const BLOQUE = {
  verifInput: [0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79],
  verifValue: [0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e],
  clave: [0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6],
  hmacClave: [0x5f, 0xb2, 0xad, 0x01, 0x0c, 0xb9, 0xe1, 0xf6],
  hmacValor: [0xa0, 0x67, 0x7f, 0x02, 0xb2, 0x2c, 0x84, 0x33],
};
const ALG = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA384: 'SHA-384', SHA512: 'SHA-512' };
const SEGMENTO = 4096;
const VUELTAS = 100000;

const unir = (...xs) => {
  const o = new Uint8Array(xs.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of xs) {
    o.set(x, p);
    p += x.length;
  }
  return o;
};
const le32 = (n) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n >>> 0, true);
  return b;
};
const le64 = (n) => unir(le32(n % 2 ** 32), le32(Math.floor(n / 2 ** 32)));
const azar = (n) => crypto.getRandomValues(new Uint8Array(n));
const b64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const deB64 = (s) => Uint8Array.from(atob(s || ''), (c) => c.charCodeAt(0));
const utf16le = (s) => {
  const o = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    o[2 * i] = c & 255;
    o[2 * i + 1] = c >> 8;
  }
  return o;
};
const resumen = async (alg, ...xs) => new Uint8Array(await crypto.subtle.digest(alg, unir(...xs)));
/** Ajusta a `n` bytes: corta o rellena con 0x36. */
const ajustar = (u8, n) => (u8.length >= n ? u8.slice(0, n) : unir(u8, new Uint8Array(n - u8.length).fill(0x36)));
const iguales = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** El resumen de la contraseña: H0 = hash(sal + contraseña); Hn = hash(n + Hn−1), `vueltas` veces. */
async function hashContrasena(alg, contrasena, sal, vueltas) {
  let h = await resumen(alg, sal, utf16le(contrasena));
  const buf = new Uint8Array(4 + h.length);
  const dv = new DataView(buf.buffer);
  for (let i = 0; i < vueltas; i++) {
    dv.setUint32(0, i, true);
    buf.set(h, 4);
    h = new Uint8Array(await crypto.subtle.digest(alg, buf));
  }
  return h;
}
const claveDe = async (alg, h, bloque, bytes) => ajustar(await resumen(alg, h, Uint8Array.from(bloque)), bytes);
const aes = (bytes) => crypto.subtle.importKey('raw', bytes, 'AES-CBC', false, ['encrypt', 'decrypt']);

/** AES-CBC sin relleno (los datos ya son múltiplo de 16): Web Crypto añade un bloque de relleno, que sobra. */
async function cifrarSinRelleno(clave, iv, datos) {
  return new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, clave, datos)).slice(0, datos.length);
}
/** AES-CBC sin relleno: se añade el bloque de relleno que Web Crypto espera (cifrado con el último bloque como vector). */
async function descifrarSinRelleno(clave, iv, datos) {
  const ultimo = datos.slice(datos.length - 16);
  const extra = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: ultimo }, clave, new Uint8Array(16).fill(16))).slice(0, 16);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, clave, unir(datos, extra)));
}
const multiplo = (u8, n = 16) => (u8.length % n ? unir(u8, new Uint8Array(n - (u8.length % n))) : u8);

// ── Cifrar ──────────────────────────────────────────────────────────────────

/** Un .xlsx (bytes) → el mismo libro con contraseña, como lo guardaría Excel. */
export async function cifrarOffice(paquete, contrasena) {
  const alg = 'SHA-512';
  const salClave = azar(16);
  const salPw = azar(16);
  const claveLibro = azar(32);
  const hmacClave = azar(64);
  const verif = azar(16);
  const h = await hashContrasena(alg, contrasena, salPw, VUELTAS);
  const [k1, k2, k3] = await Promise.all([BLOQUE.verifInput, BLOQUE.verifValue, BLOQUE.clave].map(async (b) => aes(await claveDe(alg, h, b, 32))));
  const encVerif = await cifrarSinRelleno(k1, salPw, verif);
  const encVerifHash = await cifrarSinRelleno(k2, salPw, await resumen(alg, verif));
  const encClave = await cifrarSinRelleno(k3, salPw, claveLibro);
  const kLibro = await aes(claveLibro);
  const trozos = [le64(paquete.length)];
  for (let i = 0, n = Math.ceil(paquete.length / SEGMENTO); i < n; i++) {
    const iv = ajustar(await resumen(alg, salClave, le32(i)), 16);
    trozos.push(await cifrarSinRelleno(kLibro, iv, multiplo(paquete.subarray(i * SEGMENTO, (i + 1) * SEGMENTO))));
  }
  const cifrado = unir(...trozos);
  const ivHK = ajustar(await resumen(alg, salClave, Uint8Array.from(BLOQUE.hmacClave)), 16);
  const ivHV = ajustar(await resumen(alg, salClave, Uint8Array.from(BLOQUE.hmacValor)), 16);
  const kHmac = await crypto.subtle.importKey('raw', hmacClave, { name: 'HMAC', hash: alg }, false, ['sign']);
  const hmac = new Uint8Array(await crypto.subtle.sign('HMAC', kHmac, cifrado));
  const encHmacClave = await cifrarSinRelleno(kLibro, ivHK, hmacClave);
  const encHmacValor = await cifrarSinRelleno(kLibro, ivHV, hmac);
  const comun = 'saltSize="16" blockSize="16" keyBits="256" hashSize="64" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512"';
  const xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' +
    `<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" xmlns:p="${NS_PW}" xmlns:c="http://schemas.microsoft.com/office/2006/keyEncryptor/certificate">` +
    `<keyData ${comun} saltValue="${b64(salClave)}"/>` +
    `<dataIntegrity encryptedHmacKey="${b64(encHmacClave)}" encryptedHmacValue="${b64(encHmacValor)}"/>` +
    `<keyEncryptors><keyEncryptor uri="${NS_PW}"><p:encryptedKey spinCount="${VUELTAS}" ${comun} saltValue="${b64(salPw)}" encryptedVerifierHashInput="${b64(encVerif)}" encryptedVerifierHashValue="${b64(encVerifHash)}" encryptedKeyValue="${b64(encClave)}"/></keyEncryptor></keyEncryptors>` +
    '</encryption>';
  const info = unir(Uint8Array.from([4, 0, 4, 0, 0x40, 0, 0, 0]), new TextEncoder().encode(xml));
  return escribirCfb([
    ['EncryptionInfo', info],
    ['EncryptedPackage', cifrado],
  ]);
}

// ── Descifrar ───────────────────────────────────────────────────────────────

/** ¿Es un archivo compuesto (un .xls, o un Excel con contraseña)? */
export const esCompuesto = (u8) => u8?.length >= 512 && [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((b, i) => u8[i] === b);

/** ¿Es un Excel con contraseña? (un archivo compuesto con EncryptionInfo y EncryptedPackage) */
export function esOfficeCifrado(u8) {
  if (!esCompuesto(u8)) return false;
  try {
    const c = leerCfb(u8);
    return c.tiene('EncryptionInfo') && c.tiene('EncryptedPackage');
  } catch {
    return false;
  }
}

/** Un Excel con contraseña → el .xlsx de dentro. Con otra contraseña, error con `contrasena: true`. */
export async function descifrarOffice(u8, contrasena) {
  const c = leerCfb(u8);
  const info = c.leer('EncryptionInfo');
  const paquete = c.leer('EncryptedPackage');
  if (!info || !paquete) throw new Error('Es un Excel antiguo (.xls). Ábrelo y guárdalo como «Libro de Excel (.xlsx)».');
  const dv = new DataView(info.buffer, info.byteOffset, info.byteLength);
  if (dv.getUint16(0, true) !== 4 || dv.getUint16(2, true) !== 4) {
    throw new Error('Este Excel usa un cifrado antiguo que la app no abre. Ábrelo en Excel, quítale la contraseña y súbelo.');
  }
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(info.subarray(8)), 'application/xml');
  const kd = doc.getElementsByTagName('keyData')[0];
  const ek = doc.getElementsByTagNameNS(NS_PW, 'encryptedKey')[0];
  if (!kd || !ek) throw new Error('No se entiende el cifrado de este Excel.');
  const num = (el, a) => Number(el.getAttribute(a));
  const algK = ALG[ek.getAttribute('hashAlgorithm')];
  const algD = ALG[kd.getAttribute('hashAlgorithm')];
  if (!algK || !algD || ek.getAttribute('cipherAlgorithm') !== 'AES' || kd.getAttribute('cipherAlgorithm') !== 'AES') {
    throw new Error('Este Excel usa un cifrado que la app no abre. Ábrelo en Excel, quítale la contraseña y súbelo.');
  }
  const bytes = num(ek, 'keyBits') / 8;
  const bs = num(ek, 'blockSize');
  const salPw = ajustar(deB64(ek.getAttribute('saltValue')), bs);
  const h = await hashContrasena(algK, contrasena, deB64(ek.getAttribute('saltValue')), num(ek, 'spinCount'));
  const k1 = await aes(await claveDe(algK, h, BLOQUE.verifInput, bytes));
  const k2 = await aes(await claveDe(algK, h, BLOQUE.verifValue, bytes));
  const verif = (await descifrarSinRelleno(k1, salPw, deB64(ek.getAttribute('encryptedVerifierHashInput')))).slice(0, num(ek, 'saltSize'));
  const verifHash = (await descifrarSinRelleno(k2, salPw, deB64(ek.getAttribute('encryptedVerifierHashValue')))).slice(0, num(ek, 'hashSize'));
  if (!iguales(await resumen(algK, verif), verifHash)) {
    const e = new Error('La contraseña no es la de este Excel.');
    e.contrasena = true;
    throw e;
  }
  const k3 = await aes(await claveDe(algK, h, BLOQUE.clave, bytes));
  const claveLibro = (await descifrarSinRelleno(k3, salPw, deB64(ek.getAttribute('encryptedKeyValue')))).slice(0, num(kd, 'keyBits') / 8);
  const kLibro = await aes(claveLibro);
  const pdv = new DataView(paquete.buffer, paquete.byteOffset, paquete.byteLength);
  const tam = pdv.getUint32(0, true) + pdv.getUint32(4, true) * 2 ** 32;
  const salD = deB64(kd.getAttribute('saltValue'));
  const bsD = num(kd, 'blockSize');
  const datos = paquete.subarray(8);
  const trozos = [];
  for (let i = 0, n = Math.ceil(datos.length / SEGMENTO); i < n; i++) {
    const iv = ajustar(await resumen(algD, salD, le32(i)), bsD);
    const seg = datos.subarray(i * SEGMENTO, (i + 1) * SEGMENTO);
    trozos.push(await descifrarSinRelleno(kLibro, iv, seg.length % 16 ? seg.subarray(0, seg.length - (seg.length % 16)) : seg));
  }
  return unir(...trozos).slice(0, tam);
}

// ── Archivo compuesto (CFB, versión 3: sectores de 512 bytes) ───────────────

const FIN = 0xfffffffe;
const LIBRE = 0xffffffff;
const SECT_FAT = 0xfffffffd;
const NADA = 0xffffffff;
const SEC = 512;
const MINI = 64;
const CORTE = 4096;

/** Orden de los nombres en el directorio: primero los más cortos; a igual largo, en mayúsculas. */
const ordenNombre = (a, b) => a.length - b.length || (a.toUpperCase() < b.toUpperCase() ? -1 : a.toUpperCase() > b.toUpperCase() ? 1 : 0);

/** [[nombre, bytes]] → un archivo compuesto con esas partes en la raíz. */
export function escribirCfb(partes) {
  const chicas = partes.filter(([, d]) => d.length < CORTE);
  const grandes = partes.filter(([, d]) => d.length >= CORTE);
  // La «mini secuencia»: las partes pequeñas, en trozos de 64 bytes.
  const inicioMini = new Map();
  const miniFat = [];
  for (const [n, d] of chicas) {
    const k = Math.ceil(d.length / MINI);
    inicioMini.set(n, miniFat.length);
    for (let j = 0; j < k; j++) miniFat.push(j < k - 1 ? miniFat.length + 1 : FIN);
  }
  const bytesMini = miniFat.length * MINI;
  const nMiniFat = Math.ceil((miniFat.length * 4) / SEC);
  const nMini = Math.ceil(bytesMini / SEC);
  const nDir = Math.ceil(((1 + partes.length) * 128) / SEC);
  const nGrandes = grandes.map(([, d]) => Math.ceil(d.length / SEC));
  const nDatos = nDir + nMiniFat + nMini + nGrandes.reduce((a, b) => a + b, 0);
  let nFat = 1;
  while (nFat * (SEC / 4) < nDatos + nFat) nFat++;
  if (nFat > 109) throw new Error('El Excel es demasiado grande para ponerle contraseña.');
  const fat = new Uint32Array(nFat * (SEC / 4)).fill(LIBRE);
  for (let i = 0; i < nFat; i++) fat[i] = SECT_FAT;
  let p = nFat;
  const cadena = (n) => {
    if (!n) return FIN;
    const ini = p;
    for (let j = 0; j < n; j++) fat[ini + j] = j < n - 1 ? ini + j + 1 : FIN;
    p += n;
    return ini;
  };
  const iniDir = cadena(nDir);
  const iniMiniFat = cadena(nMiniFat);
  const iniMini = cadena(nMini);
  const iniGrandes = grandes.map((_, k) => cadena(nGrandes[k]));
  const out = new Uint8Array(SEC * (1 + p));
  const dv = new DataView(out.buffer);
  const off = (s) => SEC * (s + 1);
  // Cabecera
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  dv.setUint16(0x18, 0x003e, true);
  dv.setUint16(0x1a, 0x0003, true);
  dv.setUint16(0x1c, 0xfffe, true);
  dv.setUint16(0x1e, 9, true);
  dv.setUint16(0x20, 6, true);
  dv.setUint32(0x2c, nFat, true);
  dv.setUint32(0x30, iniDir, true);
  dv.setUint32(0x38, CORTE, true);
  dv.setUint32(0x3c, iniMiniFat, true);
  dv.setUint32(0x40, nMiniFat, true);
  dv.setUint32(0x44, FIN, true);
  dv.setUint32(0x48, 0, true);
  for (let i = 0; i < 109; i++) dv.setUint32(0x4c + 4 * i, i < nFat ? i : LIBRE, true);
  // FAT
  fat.forEach((v, i) => dv.setUint32(off(0) + 4 * i, v, true));
  // Directorio: la raíz y, debajo, las partes en un árbol de búsqueda equilibrado (rojo-negro).
  const orden = partes.map(([n], k) => ({ n, k: k + 1 })).sort((a, b) => ordenNombre(a.n, b.n));
  const nodos = new Map();
  const prof = [];
  const arbol = (lo, hi, d) => {
    if (lo > hi) return NADA;
    const m = (lo + hi) >> 1;
    const nodo = { izq: arbol(lo, m - 1, d + 1), der: arbol(m + 1, hi, d + 1), d };
    nodos.set(orden[m].k, nodo);
    prof.push(d);
    return orden[m].k;
  };
  const cima = arbol(0, orden.length - 1, 0);
  const maxProf = Math.max(0, ...prof);
  const completo = orden.length === 2 ** (maxProf + 1) - 1;
  const entrada = (i, nombre, tipo, { izq = NADA, der = NADA, hijo = NADA, rojo = false, ini = FIN, tam = 0 } = {}) => {
    const o = off(iniDir) + 128 * i;
    for (let j = 0; j < nombre.length; j++) dv.setUint16(o + 2 * j, nombre.charCodeAt(j), true);
    dv.setUint16(o + 0x40, (nombre.length + 1) * 2, true);
    out[o + 0x42] = tipo;
    out[o + 0x43] = rojo ? 0 : 1;
    dv.setUint32(o + 0x44, izq, true);
    dv.setUint32(o + 0x48, der, true);
    dv.setUint32(o + 0x4c, hijo, true);
    dv.setUint32(o + 0x74, ini, true);
    dv.setUint32(o + 0x78, tam, true);
  };
  entrada(0, 'Root Entry', 5, { hijo: cima, ini: iniMini, tam: bytesMini });
  partes.forEach(([n, d], k) => {
    const nodo = nodos.get(k + 1);
    const g = grandes.findIndex(([m]) => m === n);
    entrada(k + 1, n, 2, {
      izq: nodo.izq,
      der: nodo.der,
      rojo: !completo && nodo.d === maxProf && maxProf > 0,
      ini: g >= 0 ? iniGrandes[g] : inicioMini.get(n),
      tam: d.length,
    });
  });
  for (let i = partes.length + 1; i < (nDir * SEC) / 128; i++) {
    const o = off(iniDir) + 128 * i;
    dv.setUint32(o + 0x44, NADA, true);
    dv.setUint32(o + 0x48, NADA, true);
    dv.setUint32(o + 0x4c, NADA, true);
  }
  // Mini FAT y mini secuencia
  if (nMiniFat) {
    for (let i = 0; i < (nMiniFat * SEC) / 4; i++) dv.setUint32(off(iniMiniFat) + 4 * i, i < miniFat.length ? miniFat[i] : LIBRE, true);
    for (const [n, d] of chicas) out.set(d, off(iniMini) + inicioMini.get(n) * MINI);
  }
  grandes.forEach(([, d], k) => out.set(d, off(iniGrandes[k])));
  return out;
}

/** Lee un archivo compuesto → { tiene(nombre), leer(nombre) → bytes | null }. */
export function leerCfb(u8) {
  if (!esCompuesto(u8)) throw new Error('No es un archivo compuesto.');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const sec = 1 << dv.getUint16(0x1e, true);
  const mini = 1 << dv.getUint16(0x20, true);
  const corte = dv.getUint32(0x38, true);
  const off = (s) => sec * (s + 1);
  const u32 = (o) => dv.getUint32(o, true);
  // Sectores de la FAT: los 109 de la cabecera y los de la cadena DIFAT.
  const difat = [];
  for (let i = 0; i < 109; i++) {
    const s = u32(0x4c + 4 * i);
    if (s !== LIBRE) difat.push(s);
  }
  for (let s = u32(0x44), vueltas = 0; s !== FIN && s !== LIBRE && vueltas < 1e5; vueltas++) {
    for (let i = 0; i < sec / 4 - 1; i++) {
      const x = u32(off(s) + 4 * i);
      if (x !== LIBRE) difat.push(x);
    }
    s = u32(off(s) + sec - 4);
  }
  const fat = [];
  difat.slice(0, u32(0x2c)).forEach((s) => {
    for (let i = 0; i < sec / 4; i++) fat.push(u32(off(s) + 4 * i));
  });
  const cadena = (ini, tabla, leerSector, tam) => {
    const trozos = [];
    for (let s = ini, n = 0; s !== FIN && s !== LIBRE && s < tabla.length && n < 1e6; n++) {
      trozos.push(leerSector(s));
      s = tabla[s];
    }
    return unir(...trozos);
  };
  const deFat = (ini) => cadena(ini, fat, (s) => u8.subarray(off(s), off(s) + sec));
  const dir = deFat(u32(0x30));
  const ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  const entradas = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const largo = ddv.getUint16(o + 0x40, true);
    let nombre = '';
    for (let j = 0; j < Math.max(0, largo / 2 - 1); j++) nombre += String.fromCharCode(ddv.getUint16(o + 2 * j, true));
    entradas.push({ nombre, tipo: dir[o + 0x42], ini: ddv.getUint32(o + 0x74, true), tam: ddv.getUint32(o + 0x78, true) });
  }
  const raiz = entradas[0];
  const secMini = raiz && raiz.ini !== FIN ? deFat(raiz.ini) : new Uint8Array(0);
  const miniFatBytes = u32(0x3c) !== FIN ? deFat(u32(0x3c)) : new Uint8Array(0);
  const mdv = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength);
  const miniFat = Array.from({ length: miniFatBytes.length / 4 }, (_, i) => mdv.getUint32(4 * i, true));
  const leerEntrada = (e) => {
    if (e.tam < corte) return cadena(e.ini, miniFat, (s) => secMini.subarray(s * mini, (s + 1) * mini)).slice(0, e.tam);
    return deFat(e.ini).slice(0, e.tam);
  };
  const buscar = (n) => entradas.find((e) => e.tipo === 2 && e.nombre === n);
  return { tiene: (n) => !!buscar(n), leer: (n) => (buscar(n) ? leerEntrada(buscar(n)) : null) };
}
