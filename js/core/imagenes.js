// Fotos de hotel y logos de marca: se reducen en el propio dispositivo antes de guardarse.
// Se guardan como data URL dentro del registro, así viajan en el archivo de sincronización
// sin depender de ningún servidor. Nunca forman parte del código (el repositorio es público).

export const MAX_FOTO = 220 * 1024; // ~200 KB por foto
export const MAX_LOGO = 40 * 1024; // ~30 KB por logo

const TIPOS = /^data:image\/(jpeg|png|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+=*$/;

/** ¿Es una imagen que se puede pintar sin riesgo? (data URL de imagen en base64, nada más). */
export const esImagen = (v) => typeof v === 'string' && v.length < 2_000_000 && TIPOS.test(v);

/** Tamaño aproximado en bytes de un data URL en base64. */
export const pesoDataURL = (v) => Math.round(((v?.length || 0) - (v?.indexOf(',') + 1 || 0)) * 0.75);

async function abrir(file) {
  if (!file || !/^image\//.test(file.type || '')) throw new Error('Ese archivo no es una imagen.');
  try {
    return await createImageBitmap(file);
  } catch {
    // Algunos navegadores no abren ciertas imágenes con createImageBitmap: se intenta con <img>.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch {
      throw new Error('No se puede abrir esa imagen. Prueba con un JPG o un PNG.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function lienzo(src, max, fondo) {
  const w0 = src.width;
  const h0 = src.height;
  const k = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k));
  c.height = Math.max(1, Math.round(h0 * k));
  const g = c.getContext('2d');
  if (fondo) {
    g.fillStyle = fondo;
    g.fillRect(0, 0, c.width, c.height);
  }
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Foto de hotel: JPEG de hasta 1600 px por el lado largo y unos 200 KB. */
export async function comprimirFoto(file) {
  const src = await abrir(file);
  for (const max of [1600, 1280, 1024, 800]) {
    const c = lienzo(src, max, '#FFFFFF');
    for (const q of [0.82, 0.72, 0.62, 0.52]) {
      const url = c.toDataURL('image/jpeg', q);
      if (pesoDataURL(url) <= MAX_FOTO) return url;
    }
  }
  throw new Error('No se ha podido reducir la foto lo suficiente. Prueba con otra.');
}

const leerTexto = (file) => file.text();
function aBase64(t) {
  const bytes = new TextEncoder().encode(t);
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

/** Logo de marca: SVG tal cual si es ligero; si no, PNG (o JPEG sobre blanco) de unos 30 KB. */
export async function comprimirLogo(file) {
  if (file?.type === 'image/svg+xml' && file.size <= MAX_LOGO) {
    const svg = await leerTexto(file);
    if (/<svg[\s>]/i.test(svg)) return `data:image/svg+xml;base64,${aBase64(svg)}`;
  }
  const src = await abrir(file);
  for (const max of [480, 360, 280, 200]) {
    const png = lienzo(src, max).toDataURL('image/png');
    if (pesoDataURL(png) <= MAX_LOGO) return png;
    // Va sobre una placa blanca: si el PNG pesa demasiado, un JPEG sobre blanco se ve igual.
    const jpg = lienzo(src, max, '#FFFFFF').toDataURL('image/jpeg', 0.9);
    if (pesoDataURL(jpg) <= MAX_LOGO) return jpg;
  }
  throw new Error('No se ha podido reducir el logo lo suficiente. Prueba con otro.');
}
