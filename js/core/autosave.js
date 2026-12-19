// Guardado automático con espera corta: agrupa pulsaciones y guarda en cuanto el usuario para de escribir.
// Antes de cerrar u ocultar la app se fuerza el guardado de todo lo pendiente.

const active = new Set();

export function autosaver(saveFn, { delay = 400, onState = () => {} } = {}) {
  let timer = null;
  let latest;
  let chain = Promise.resolve();

  const run = () => {
    timer = null;
    active.delete(api);
    const value = latest;
    onState('saving');
    chain = chain
      .then(() => saveFn(value))
      .then(() => onState('saved'))
      .catch((err) => {
        console.error(err);
        onState('error', err);
      });
    return chain;
  };

  const api = {
    schedule(value) {
      latest = value;
      clearTimeout(timer);
      timer = setTimeout(run, delay);
      active.add(api);
      onState('dirty');
    },
    flush() {
      if (timer) {
        clearTimeout(timer);
        return run();
      }
      return chain;
    },
  };
  return api;
}

export function flushAll() {
  return Promise.all([...active].map((s) => s.flush()));
}

addEventListener('pagehide', flushAll);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushAll();
});
