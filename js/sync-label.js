// Textos del indicador de sincronización: cuándo fue la última copia (exportación), sin asustar con el número de
// cambios. Discreto mientras la copia es reciente; naranja si pasan 7 días (o no hay ninguna); rojo con conflictos.

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** A partir de cuántos días sin copia, con cambios, el aviso se pone naranja. */
export const DIAS_AVISO_COPIA = 7;

/** Días de calendario desde la última copia (null si nunca). */
export function diasDesdeCopia(s, hoy = new Date()) {
  if (!s.lastExportAt) return null;
  const a = new Date(s.lastExportAt);
  if (Number.isNaN(a.getTime())) return null;
  const d0 = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const d1 = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.max(0, Math.round((d1 - d0) / 864e5));
}

const cuando = (d) => (d === 0 ? 'hoy' : d === 1 ? 'ayer' : d < 60 ? `hace ${d} días` : `hace ${Math.floor(d / 30)} meses`);

/** Tono: 'ok', 'quieto' (cambios con copia reciente), 'pending' (cambios y copia vieja o ninguna) o 'conflict'. */
export function tonoSync(s) {
  if (s.state !== 'pending') return s.state;
  const d = diasDesdeCopia(s);
  return d != null && d < DIAS_AVISO_COPIA ? 'quieto' : 'pending';
}

/** Texto completo (en Sincronización), con los cambios desde la copia. */
export function syncLabel(s) {
  if (s.state === 'conflict') return `${plural(s.conflicts, 'conflicto', 'conflictos')} por resolver`;
  if (s.state === 'pending') {
    const d = diasDesdeCopia(s);
    return d == null ? `Sin copia todavía · ${plural(s.pending, 'cambio', 'cambios')} sin exportar` : `Última copia ${cuando(d)} · ${plural(s.pending, 'cambio', 'cambios')} desde entonces`;
  }
  return s.lastExportAt ? 'Todo exportado' : 'Sin cambios pendientes';
}

/** Texto de la cabecera en el ordenador: cuándo fue la copia, sin el número. */
export function syncPill(s) {
  if (s.state !== 'pending') return syncLabel(s);
  const d = diasDesdeCopia(s);
  return d == null ? 'Sin copia todavía' : `Última copia ${cuando(d)}`;
}

/** Texto corto para la cabecera del móvil, que quepa al lado del nombre: «Copia · 3 días». */
export function syncShort(s) {
  if (s.state === 'conflict') return 'Conflicto';
  if (s.state === 'pending') {
    const d = diasDesdeCopia(s);
    if (d == null) return 'Sin copia';
    return `Copia · ${d === 0 ? 'hoy' : d === 1 ? 'ayer' : d < 60 ? `${d} días` : `${Math.floor(d / 30)} meses`}`;
  }
  return 'Al día';
}
