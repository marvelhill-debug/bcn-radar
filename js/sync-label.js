// Textos del indicador de sincronización 🟢 🟠 🔴

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/** Texto completo. */
export function syncLabel(s) {
  if (s.state === 'conflict') return `${plural(s.conflicts, 'conflicto', 'conflictos')} por resolver`;
  if (s.state === 'pending') return `${plural(s.pending, 'cambio', 'cambios')} sin exportar`;
  return s.lastExportAt ? 'Todo exportado' : 'Sin cambios pendientes';
}

/** Texto corto para la cabecera del móvil. */
export function syncShort(s) {
  if (s.state === 'conflict') return 'Conflicto';
  if (s.state === 'pending') return `${s.pending} sin exportar`;
  return 'Al día';
}
