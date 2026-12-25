// Excel sin librerías externas: escribe .xlsx (con anchos, cabecera fija, estilos planos y listas
// desplegables) y lee .xlsx y .csv. Todo en el dispositivo: funciona sin conexión.
//
// Lectura → { hojas: [{ nombre, oculta, filas: [[celda | null]] }] }, con cada celda como
//   { t: 's' | 'n' | 'b' | 'e', v, f }
//   t: texto, número, sí/no o error de Excel · f (solo números): 'fecha' | 'hora' | 'pct' | ''
//   Las fechas llegan como número de serie de Excel (sistema 1900), con f = 'fecha'.

export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const MAX_FILAS = 20000;
const MAX_COLUMNAS = 200;

// ── ZIP ─────────────────────────────────────────────────────────────────────

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function horaDos(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** ZIP sin comprimir (los archivos son pequeños): [{ nombre, datos: Uint8Array }] → Uint8Array */
function zip(archivos) {
  const enc = new TextEncoder();
  const partes = [];
  const central = [];
  let offset = 0;
  const { time, date } = horaDos(new Date());
  for (const f of archivos) {
    const nombre = enc.encode(f.nombre);
    const crc = crc32(f.datos);
    const n = f.datos.length;
    const l = new DataView(new ArrayBuffer(30));
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x0800, true); // nombres en UTF-8
    l.setUint16(8, 0, true); // sin comprimir
    l.setUint16(10, time, true);
    l.setUint16(12, date, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, n, true);
    l.setUint32(22, n, true);
    l.setUint16(26, nombre.length, true);
    partes.push(new Uint8Array(l.buffer), nombre, f.datos);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, n, true);
    c.setUint32(24, n, true);
    c.setUint16(28, nombre.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), nombre);
    offset += 30 + nombre.length + n;
  }
  const tamCentral = central.reduce((s, x) => s + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, archivos.length, true);
  e.setUint16(10, archivos.length, true);
  e.setUint32(12, tamCentral, true);
  e.setUint32(16, offset, true);
  const todo = [...partes, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(todo.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of todo) {
    out.set(x, p);
    p += x.length;
  }
  return out;
}

async function inflar(datos) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Este navegador no sabe abrir archivos .xlsx. Actualízalo, o guarda el Excel como CSV y súbelo así.');
  }
  const flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

/** Abre un ZIP: devuelve { tiene(nombre), texto(nombre) } (texto → null si no está). */
function abrirZip(buf) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  let fin = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new Error('El archivo está dañado o no es un Excel (.xlsx).');
  const total = dv.getUint16(fin + 10, true);
  let p = dv.getUint32(fin + 16, true);
  const dec = new TextDecoder();
  const entradas = new Map();
  for (let k = 0; k < total; k++) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error('El archivo está dañado o no es un Excel (.xlsx).');
    const flags = dv.getUint16(p + 8, true);
    const metodo = dv.getUint16(p + 10, true);
    const tam = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true);
    const xl = dv.getUint16(p + 30, true);
    const cl = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const nombre = dec.decode(u8.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/').replace(/^\/+/, '');
    if (flags & 1) throw new Error('El Excel está protegido con contraseña. Quítasela y vuelve a subirlo.');
    entradas.set(nombre.toLowerCase(), { metodo, tam, local });
    p += 46 + nl + xl + cl;
  }
  const bytes = async (nombre) => {
    const e = entradas.get(String(nombre).toLowerCase());
    if (!e) return null;
    if (dv.getUint32(e.local, true) !== 0x04034b50) throw new Error('El archivo está dañado.');
    const ini = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
    const datos = u8.subarray(ini, ini + e.tam);
    if (e.metodo === 0) return datos;
    if (e.metodo === 8) return inflar(datos);
    throw new Error('El Excel usa una compresión que no se puede leer. Ábrelo y vuelve a guardarlo como .xlsx.');
  };
  return {
    tiene: (nombre) => entradas.has(String(nombre).toLowerCase()),
    texto: async (nombre) => {
      const b = await bytes(nombre);
      return b ? dec.decode(b) : null;
    },
  };
}

// ── Leer XML ────────────────────────────────────────────────────────────────

function parsear(texto) {
  const d = new DOMParser().parseFromString(texto, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw new Error('El archivo está dañado: una de sus partes no se puede leer.');
  return d;
}
const hijos = (el, nombre) => [...el.children].filter((c) => c.localName === nombre);
const hijo = (el, nombre) => hijos(el, nombre)[0] || null;
const todos = (el, nombre) => [...el.getElementsByTagNameNS('*', nombre)];
const attrLocal = (el, nombre) => [...el.attributes].find((a) => a.localName === nombre)?.value ?? null;

/** Texto de Excel: los caracteres especiales vienen escritos como _x000D_. */
const desescapar = (s) => s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

/** Texto de un <si> o un <is>: el plano o la suma de sus trozos con formato (sin la guía fonética). */
function textoRico(el) {
  let s = '';
  for (const c of el.children) {
    if (c.localName === 't') s += c.textContent;
    else if (c.localName === 'r') for (const t of c.children) if (t.localName === 't') s += t.textContent;
  }
  return desescapar(s);
}

function resolver(base, destino) {
  if (destino.startsWith('/')) return destino.slice(1);
  const partes = base.split('/').slice(0, -1);
  for (const s of destino.split('/')) {
    if (s === '..') partes.pop();
    else if (s && s !== '.') partes.push(s);
  }
  return partes.join('/');
}

async function relaciones(z, parte) {
  const i = parte.lastIndexOf('/');
  const ruta = `${parte.slice(0, i + 1)}_rels/${parte.slice(i + 1)}.rels`;
  const t = await z.texto(ruta);
  if (!t) return [];
  return todos(parsear(t), 'Relationship').map((r) => ({
    id: r.getAttribute('Id'),
    tipo: r.getAttribute('Type') || '',
    destino: resolver(parte, r.getAttribute('Target') || ''),
  }));
}

// Formatos de número que son fechas u horas (los de serie de Excel y los que escribe cada uno).
const FECHAS = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 57, 58]);
const HORAS = new Set([18, 19, 20, 21, 32, 33, 45, 46, 47, 55, 56]);

function tipoFormato(id, codigo) {
  if (FECHAS.has(id)) return 'fecha';
  if (HORAS.has(id)) return 'hora';
  if (id === 9 || id === 10) return 'pct';
  if (!codigo) return '';
  const c = codigo
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/\[(?![hms]+\])[^\]]*\]/gi, '')
    .split(';')[0];
  if (/%/.test(c)) return 'pct';
  if (/[dy]/i.test(c) || /^m+$/i.test(c.trim())) return 'fecha';
  if (/[hs]/i.test(c)) return 'hora';
  return '';
}

/** «B12» → { fila: 12, col: 2 } (desde 1). */
function referencia(ref) {
  const m = /^([A-Z]+)(\d+)$/i.exec(ref || '');
  if (!m) return null;
  let col = 0;
  for (const ch of m[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { fila: Number(m[2]), col };
}

/** Número de serie de Excel (sistema 1900) para una fecha 'AAAA-MM-DD' (y hora opcional). */
export function serieDeFecha(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(iso || '');
  if (!m) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  return ms / 86400000 + 25569;
}

/** Número de serie de Excel → { fecha: 'AAAA-MM-DD', hora: 'HH:MM' }. */
export function fechaDeSerie(n) {
  const ms = Math.round((n - 25569) * 86400000 / 60000) * 60000;
  const d = new Date(ms);
  const p = (x) => String(x).padStart(2, '0');
  return {
    fecha: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`,
    hora: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`,
  };
}

async function leerXlsx(buf) {
  const z = abrirZip(buf);
  if (z.tiene('content.xml') && !z.tiene('[Content_Types].xml')) {
    throw new Error('Es un archivo de LibreOffice (.ods). Guárdalo como Excel (.xlsx) y vuelve a subirlo.');
  }
  const raiz = await relaciones(z, '');
  const libroRuta = raiz.find((r) => /\/officeDocument$/.test(r.tipo))?.destino || 'xl/workbook.xml';
  const libroTxt = await z.texto(libroRuta);
  if (!libroTxt) throw new Error('No es un Excel (.xlsx): no tiene hojas.');
  const libro = parsear(libroTxt);
  const rels = await relaciones(z, libroRuta);
  const porId = new Map(rels.map((r) => [r.id, r]));
  const pr = todos(libro, 'workbookPr')[0];
  const fecha1904 = ['1', 'true'].includes(pr?.getAttribute('date1904') || '');

  // Textos compartidos y formatos.
  const sstRuta = rels.find((r) => /\/sharedStrings$/.test(r.tipo))?.destino;
  const sstTxt = sstRuta ? await z.texto(sstRuta) : null;
  const sst = sstTxt ? todos(parsear(sstTxt), 'si').map(textoRico) : [];
  const estRuta = rels.find((r) => /\/styles$/.test(r.tipo))?.destino;
  const estTxt = estRuta ? await z.texto(estRuta) : null;
  let formatos = [];
  if (estTxt) {
    const est = parsear(estTxt);
    const codigos = new Map(todos(est, 'numFmt').map((n) => [Number(n.getAttribute('numFmtId')), n.getAttribute('formatCode') || '']));
    const xfs = todos(est, 'cellXfs')[0];
    formatos = xfs
      ? hijos(xfs, 'xf').map((x) => {
          const id = Number(x.getAttribute('numFmtId') || 0);
          return tipoFormato(id, codigos.get(id));
        })
      : [];
  }

  const hojas = [];
  for (const h of todos(libro, 'sheet')) {
    const nombre = h.getAttribute('name') || `Hoja ${hojas.length + 1}`;
    const rel = porId.get(attrLocal(h, 'id'));
    if (!rel || !/\/worksheet$/.test(rel.tipo)) continue; // gráficos, macros…
    const txt = await z.texto(rel.destino);
    if (!txt) continue;
    const doc = parsear(txt);
    const filas = [];
    let filaPrev = 0;
    for (const row of todos(doc, 'row')) {
      const r = Number(row.getAttribute('r')) || filaPrev + 1;
      filaPrev = r;
      if (r > MAX_FILAS) break;
      let colPrev = 0;
      for (const c of hijos(row, 'c')) {
        const ref = referencia(c.getAttribute('r'));
        const col = ref ? ref.col : colPrev + 1;
        colPrev = col;
        if (col > MAX_COLUMNAS) continue;
        const t = c.getAttribute('t') || 'n';
        const vEl = hijo(c, 'v');
        const v = vEl ? vEl.textContent : null;
        let celda = null;
        if (t === 's') celda = v != null ? { t: 's', v: sst[Number(v)] ?? '' } : null;
        else if (t === 'inlineStr') {
          const is = hijo(c, 'is');
          celda = is ? { t: 's', v: textoRico(is) } : null;
        } else if (t === 'str') celda = v != null ? { t: 's', v: desescapar(v) } : null;
        else if (t === 'b') celda = v != null ? { t: 'b', v: v === '1' || v === 'true' } : null;
        else if (t === 'e') celda = v != null ? { t: 'e', v } : null;
        else if (t === 'd') {
          const n = serieDeFecha(v);
          celda = n != null ? { t: 'n', v: n, f: 'fecha' } : v ? { t: 's', v } : null;
        } else if (v != null && v !== '') {
          const n = Number(v);
          if (Number.isFinite(n)) {
            const f = formatos[Number(c.getAttribute('s') || 0)] || '';
            celda = { t: 'n', v: f === 'fecha' && fecha1904 ? n + 1462 : n, f };
          }
        }
        if (celda && celda.t === 's' && celda.v === '') celda = null;
        if (!celda) continue;
        (filas[r - 1] ||= [])[col - 1] = celda;
      }
    }
    hojas.push({ nombre, oculta: (h.getAttribute('state') || 'visible') !== 'visible', filas: densas(filas) });
  }
  if (!hojas.length) throw new Error('El Excel no tiene ninguna hoja que se pueda leer.');
  return { hojas };
}

/** Rellena los huecos con null y quita las filas vacías del final. */
function densas(filas) {
  const out = [];
  for (let i = 0; i < filas.length; i++) {
    const f = filas[i] || [];
    out.push(Array.from({ length: f.length }, (_, j) => f[j] ?? null));
  }
  while (out.length && !out[out.length - 1].some(Boolean)) out.pop();
  return out;
}

// ── CSV ─────────────────────────────────────────────────────────────────────

function leerCsv(buf, nombre) {
  let txt;
  try {
    txt = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    txt = new TextDecoder('windows-1252').decode(buf); // el «CSV» que guarda Excel en Windows
  }
  txt = txt.replace(/^\uFEFF/, '');
  const primera = txt.split(/\r?\n/, 1)[0] || '';
  const cuenta = (s) => primera.split(s).length - 1;
  const sep = [';', ',', '\t'].map((s) => [s, cuenta(s)]).sort((a, b) => b[1] - a[1])[0][0];
  const filas = [];
  let fila = [];
  let campo = '';
  let comillas = false;
  const cerrarCampo = () => {
    const v = campo.trim();
    fila.push(v ? { t: 's', v } : null);
    campo = '';
  };
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (comillas) {
      if (ch === '"' && txt[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"' && !campo.trim()) {
      comillas = true;
      campo = '';
    } else if (ch === sep) cerrarCampo();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && txt[i + 1] === '\n') i++;
      cerrarCampo();
      filas.push(fila);
      fila = [];
      if (filas.length >= MAX_FILAS) break;
    } else campo += ch;
  }
  if (campo || fila.length) {
    cerrarCampo();
    filas.push(fila);
  }
  const base = String(nombre || 'CSV').replace(/\.[^.]+$/, '');
  return { hojas: [{ nombre: base, oculta: false, filas: densas(filas) }] };
}

/** Lee un .xlsx o un .csv (File, Blob o ArrayBuffer). Lanza un error con un mensaje para el usuario. */
export async function leerLibro(archivo, nombre = archivo?.name || '') {
  const buf = archivo instanceof ArrayBuffer ? archivo : await archivo.arrayBuffer();
  if (!buf.byteLength) throw new Error('El archivo está vacío.');
  const u8 = new Uint8Array(buf, 0, Math.min(8, buf.byteLength));
  if (u8[0] === 0x50 && u8[1] === 0x4b) return leerXlsx(buf);
  if (u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0) {
    throw new Error('Es un Excel antiguo (.xls). Ábrelo y guárdalo como «Libro de Excel (.xlsx)».');
  }
  if (/\.(csv|txt)$/i.test(nombre) || !/[\x00-\x08]/.test(new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(512, buf.byteLength))))) {
    return leerCsv(buf, nombre);
  }
  throw new Error('No es un Excel (.xlsx) ni un CSV.');
}

// ── Escribir ────────────────────────────────────────────────────────────────

// Estilos (índice en cellXfs).
export const ESTILO = { normal: 0, cab: 1, cabInfo: 2, info: 3, fecha: 4, texto: 5, titulo: 6, negrita: 7, envolver: 8 };

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CABECERA_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const escXml = (s) =>
  String(s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function letraColumna(i) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const ESTILOS_XML = `${CABECERA_XML}<styleSheet xmlns="${NS}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="5">
<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FF2E2A26"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="11"/><color rgb="FF7A7066"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="14"/><color rgb="FF2E2A26"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FF7A7066"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF2E2D5"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF1EFEA"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="4" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/**
 * Libro .xlsx → Uint8Array.
 * hojas: [{ nombre, columnas: [{ ancho, estilo }], filas: [[valor]], fijas: n, listas: [{ col, opciones, hasta }] }]
 * valor: texto | número | null | { v, e }   (e: un nombre de ESTILO; con e = 'fecha', v es 'AAAA-MM-DD')
 */
export function escribirXlsx(hojas) {
  const enc = new TextEncoder();
  const textos = [];
  const indice = new Map();
  const sst = (s) => {
    if (!indice.has(s)) {
      indice.set(s, textos.length);
      textos.push(s);
    }
    return indice.get(s);
  };
  const archivos = [];
  hojas.forEach((h, k) => {
    const filas = h.filas || [];
    const ancho = Math.max(h.columnas?.length || 0, ...filas.map((f) => f.length), 1);
    const celdas = filas
      .map((fila, i) => {
        const cs = fila
          .map((valor, j) => {
            if (valor == null || valor === '') return '';
            const obj = typeof valor === 'object' ? valor : { v: valor };
            const ref = `${letraColumna(j)}${i + 1}`;
            const est = ESTILO[obj.e] ?? h.columnas?.[j]?.estilo ?? 0;
            const s = est ? ` s="${est}"` : '';
            if (obj.e === 'fecha') {
              const n = serieDeFecha(obj.v);
              return n == null ? '' : `<c r="${ref}"${s}><v>${n}</v></c>`;
            }
            if (typeof obj.v === 'number' && Number.isFinite(obj.v)) return `<c r="${ref}"${s}><v>${obj.v}</v></c>`;
            const txt = String(obj.v);
            return txt ? `<c r="${ref}"${s} t="s"><v>${sst(txt)}</v></c>` : '';
          })
          .join('');
        return cs ? `<row r="${i + 1}">${cs}</row>` : '';
      })
      .join('');
    const cols = (h.columnas || [])
      .map((c, j) => `<col min="${j + 1}" max="${j + 1}" width="${c.ancho || 14}" customWidth="1"${c.estilo ? ` style="${c.estilo}"` : ''}/>`)
      .join('');
    const fijas = h.fijas || 0;
    const pane = fijas
      ? `<pane ySplit="${fijas}" topLeftCell="A${fijas + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${fijas + 1}" sqref="A${fijas + 1}"/>`
      : '';
    const listas = (h.listas || [])
      .map((l) => {
        const col = letraColumna(l.col);
        const f = `"${l.opciones.join(',')}"`;
        return `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Valor no válido" error="Elige un valor de la lista." sqref="${col}${(fijas || 1) + 1}:${col}${l.hasta || 5000}"><formula1>${escXml(f)}</formula1></dataValidation>`;
      })
      .join('');
    const dim = `A1:${letraColumna(ancho - 1)}${Math.max(filas.length, 1)}`;
    const xml = `${CABECERA_XML}<worksheet xmlns="${NS}" xmlns:r="${NS_R}"><dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"${k === 0 ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${celdas}</sheetData>${listas ? `<dataValidations count="${h.listas.length}">${listas}</dataValidations>` : ''}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>${h.pie ? `<headerFooter><oddFooter>${escXml(`&C${h.pie.replace(/&/g, '&&')}`)}</oddFooter></headerFooter>` : ''}</worksheet>`;
    archivos.push({ nombre: `xl/worksheets/sheet${k + 1}.xml`, xml });
  });
  const n = hojas.length;
  const nombreHoja = (s) => String(s).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31);
  const libro = `${CABECERA_XML}<workbook xmlns="${NS}" xmlns:r="${NS_R}"><workbookPr/><bookViews><workbookView activeTab="0"/></bookViews><sheets>${hojas
    .map((h, k) => `<sheet name="${escXml(nombreHoja(h.nombre))}" sheetId="${k + 1}"${h.oculta ? ' state="hidden"' : ''} r:id="rId${k + 1}"/>`)
    .join('')}</sheets></workbook>`;
  const libroRels = `${CABECERA_XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas
    .map((_, k) => `<Relationship Id="rId${k + 1}" Type="${NS_R}/worksheet" Target="worksheets/sheet${k + 1}.xml"/>`)
    .join('')}<Relationship Id="rId${n + 1}" Type="${NS_R}/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="${NS_R}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
  const sstXml = `${CABECERA_XML}<sst xmlns="${NS}" count="${textos.length}" uniqueCount="${textos.length}">${textos
    .map((t) => `<si><t${/^\s|\s$|\n/.test(t) ? ' xml:space="preserve"' : ''}>${escXml(t)}</t></si>`)
    .join('')}</sst>`;
  const ahora = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const tipos = `${CABECERA_XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${hojas
    .map((_, k) => `<Override PartName="/xl/worksheets/sheet${k + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    .join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const raiz = `${CABECERA_XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${NS_R}/extended-properties" Target="docProps/app.xml"/></Relationships>`;
  const core = `${CABECERA_XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>BCN Radar</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${ahora}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${ahora}</dcterms:modified></cp:coreProperties>`;
  const app = `${CABECERA_XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>BCN Radar</Application></Properties>`;
  const partes = [
    { nombre: '[Content_Types].xml', xml: tipos },
    { nombre: '_rels/.rels', xml: raiz },
    { nombre: 'docProps/core.xml', xml: core },
    { nombre: 'docProps/app.xml', xml: app },
    { nombre: 'xl/workbook.xml', xml: libro },
    { nombre: 'xl/_rels/workbook.xml.rels', xml: libroRels },
    { nombre: 'xl/styles.xml', xml: ESTILOS_XML },
    ...archivos,
    { nombre: 'xl/sharedStrings.xml', xml: sstXml },
  ];
  return zip(partes.map((p) => ({ nombre: p.nombre, datos: enc.encode(p.xml) })));
}
