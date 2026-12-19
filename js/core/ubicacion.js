// Ubicación del dispositivo. Solo se usa en este dispositivo para saber en qué hotel estás:
// la posición no se guarda ni se envía a ninguna parte. Lo único que se guarda son las
// coordenadas de cada hotel, que pones tú.

/** A esta distancia o menos de un hotel, «estás en el hotel». */
export const RADIO_AQUI = 250;
/** Más lejos que esto de todos los hoteles, no estás en ninguno: se muestran todos. */
export const RADIO_CERCA = 3000;

const rad = (g) => (g * Math.PI) / 180;

/** Distancia en metros entre dos puntos {lat, lon} (fórmula del haversine). */
export function distancia(a, b) {
  const R = 6371000;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 'granted' · 'prompt' · 'denied' · 'unsupported' */
export async function permisoUbicacion() {
  if (!('geolocation' in navigator)) return 'unsupported';
  try {
    const p = await navigator.permissions?.query({ name: 'geolocation' });
    return p?.state || 'prompt';
  } catch {
    return 'prompt';
  }
}

/** Posición actual {lat, lon, acc, at}. `fresca`: sin reutilizar una lectura reciente. Rechaza con un mensaje legible. */
export function posicionActual({ timeout = 12000, fresca = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Este navegador no da la ubicación.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }),
      (e) =>
        reject(
          new Error(
            e.code === 1
              ? 'BCN Radar no tiene permiso para usar la ubicación. Puedes darlo en los ajustes del navegador.'
              : 'No se ha podido saber dónde estás. Prueba otra vez en un momento.',
          ),
        ),
      { enableHighAccuracy: true, timeout, maximumAge: fresca ? 0 : 60000 },
    );
  });
}

const valida = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
const redondea = (n) => Math.round(n * 1e6) / 1e6;

/**
 * Coordenadas pegadas por el usuario. Acepta lo que copia Google Maps («41.40338, 2.17403»),
 * enlaces de Google Maps (…/@41.40,2.17,17z · …!3d41.40!4d2.17 · ?q=41.40,2.17)
 * y la coma decimal española separada por espacio o punto y coma («41,40338; 2,17403»).
 */
export function parseCoords(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const patrones = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/,
    /(-?\d{1,3},\d+)\s*[;\s]\s*(-?\d{1,3},\d+)/,
  ];
  for (const re of patrones) {
    const m = t.match(re);
    if (!m) continue;
    const lat = Number(m[1].replace(',', '.'));
    const lon = Number(m[2].replace(',', '.'));
    if (valida(lat, lon)) return { lat: redondea(lat), lon: redondea(lon) };
  }
  return null;
}
