// 1.6 · Entrar con la huella o la cara (WebAuthn), con el PIN de respaldo. Usa el lector simulado de Chromium.
// Uso: node tests/biometria.test.js [carpeta-capturas]   (con el servidor en 127.0.0.1:8765 o BASE_URL)
const { chromium, devices } = require('playwright');
const path = require('path');

// WebAuthn no admite direcciones IP: por localhost.
const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8765/').replace('127.0.0.1', 'localhost');
const SHOTS = process.argv[2] || null;

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`);
  if (!cond) failures++;
};
const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
const meta = (page, k) => page.evaluate(async (k) => (await import('./js/core/store.js')).getMeta(k) ?? null, k);
const abierta = (page) => page.waitForSelector('#dlg-bloqueo', { state: 'detached', timeout: 15000 });
const bloqueada = (page) => page.waitForSelector('#dlg-bloqueo[open]');
const abrirPrivacidad = async (page) => {
  await page.evaluate(async () => (await import('./js/views/ajustes.js')).openAjustes({ seccion: 'privacidad' }));
  await page.waitForSelector('#dlg-ajustes[open] #aj-privacidad .pv-blq');
};
async function entrar(browser, errores, { lector }) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  let id = null;
  if (lector) {
    const r = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    });
    id = r.authenticatorId;
  }
  await page.goto(BASE);
  await page.waitForSelector('#dlg-bienvenida[open]');
  await page.fill('#bv-autor', 'Ana');
  await page.fill('#bv-disp', 'Móvil');
  await page.click('#dlg-bienvenida button[type=submit]');
  await page.waitForSelector('#dlg-bienvenida', { state: 'detached' });
  /** El lector reconoce (o no) a quien lo toca. */
  const reconoce = (si) => cdp.send('WebAuthn.setUserVerified', { authenticatorId: id, isUserVerified: si });
  return { ctx, page, reconoce };
}
/** Simula salir de la app y volver al cabo de `min` minutos. */
const salirYVolver = (page, min) =>
  page.evaluate((min) => {
    const poner = (v) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const real = Date.now;
    poner('hidden');
    Date.now = () => real() + min * 60000;
    poner('visible');
    Date.now = real;
  }, min);

(async () => {
  const browser = await chromium.launch();
  const errores = [];
  const { ctx, page, reconoce } = await entrar(browser, errores, { lector: true });

  // ── Activarla sin PIN: primero pide el PIN de respaldo ────────────────────
  await abrirPrivacidad(page);
  await page.waitForSelector('[data-pv-bio]', { state: 'visible' });
  ok(!(await page.isChecked('[data-pv-bio]')), 'Con lector, Ajustes → Privacidad ofrece la huella o la cara, sin marcar');
  await page.click('[data-pv-bio]');
  await page.waitForSelector('#dlg-pin[open]');
  await page.click('#dlg-pin [data-close]');
  await page.waitForSelector('#dlg-pin', { state: 'detached' });
  await page.waitForFunction(() => !document.querySelector('[data-pv-bio]').checked);
  ok(!(await meta(page, 'biometria')) && !(await meta(page, 'pin')), 'Sin PIN lo pide antes; si se cancela, no se activa nada');
  await page.click('[data-pv-bio]');
  await page.fill('#pin-1', '2468');
  await page.fill('#pin-2', '2468');
  await page.click('#dlg-pin [type=submit]');
  await page.waitForFunction(() => /huella, la cara o el PIN/.test(document.getElementById('aj-privacidad').textContent));
  const m = await meta(page, 'biometria');
  ok(m?.id && (await page.isChecked('[data-pv-bio]')), 'Con el PIN puesto, se activa');
  ok(Object.keys(m).sort().join() === 'desde,id', 'Solo se guarda el identificador de la credencial');
  await page.locator('[data-pv-bio]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(SHOTS ? 4500 : 0);
  await shot(page, 'bio-ajustes');

  // ── Al abrir ──────────────────────────────────────────────────────────────
  await page.reload();
  await page.waitForSelector('#pill');
  await page.waitForFunction(() => !document.documentElement.classList.contains('bloqueada'));
  await abierta(page);
  ok(true, 'Al abrir la app, la pide sola y entra sin escribir el PIN');

  await reconoce(false);
  await page.reload();
  await bloqueada(page);
  await page.waitForSelector('[data-bq-bio]:not([disabled])');
  ok(!(await page.isVisible('#dlg-bloqueo .pw-error')), 'Si falla la que pide sola, sigue bloqueada y sin mensaje');
  ok(await page.evaluate(() => getComputedStyle(document.getElementById('app')).visibility === 'hidden'), 'Y la app, tapada');
  await shot(page, 'bio-bloqueo');
  await page.click('[data-bq-bio]');
  await page.waitForSelector('#dlg-bloqueo .pw-error:not([hidden])');
  ok(/Prueba otra vez o escribe el PIN/.test(limpio(await page.textContent('#dlg-bloqueo .pw-error'))), 'Con el botón y sin reconocerte, lo dice y no entra');
  await page.fill('#bq-pin', '1111');
  await page.click('#dlg-bloqueo [type=submit]');
  await page.waitForFunction(() => document.querySelector('#dlg-bloqueo .pw-error')?.textContent === 'PIN incorrecto.');
  await page.fill('#bq-pin', '2468');
  await page.click('#dlg-bloqueo [type=submit]');
  await abierta(page);
  ok(true, 'El PIN sigue valiendo de respaldo (y uno equivocado, no)');

  await page.reload();
  await page.waitForSelector('[data-bq-bio]:not([disabled])');
  await reconoce(true);
  await page.click('[data-bq-bio]');
  await abierta(page);
  ok(true, 'Tras un fallo, el botón vuelve a pedirla y entra');

  // ── Al volver ─────────────────────────────────────────────────────────────
  await reconoce(false);
  await salirYVolver(page, 1);
  await page.waitForTimeout(200);
  ok((await page.locator('#dlg-bloqueo').count()) === 0, 'Un minuto fuera no la bloquea');
  await page.evaluate(() => {
    const g = navigator.credentials.get.bind(navigator.credentials);
    window.__pedidas = 0;
    navigator.credentials.get = (o) => (window.__pedidas++, g(o));
  });
  await salirYVolver(page, 6);
  await page.waitForSelector('[data-bq-bio]:not([disabled])');
  ok((await page.evaluate(() => window.__pedidas)) === 1, 'Tras 6 minutos fuera se bloquea y la pide sola');
  await salirYVolver(page, 1);
  await page.waitForTimeout(200);
  ok((await page.evaluate(() => window.__pedidas)) === 1, 'Una sola vez por bloqueo: no insiste si la cancelas');
  await reconoce(true);
  await page.click('[data-bq-bio]');
  await abierta(page);

  // ── Quitarla ──────────────────────────────────────────────────────────────
  await page.evaluate(() => document.getElementById('dlg-ajustes')?.close());
  await abrirPrivacidad(page);
  await page.click('[data-pv-bio]');
  await page.waitForFunction(() => /pide el PIN al abrir/.test(document.getElementById('aj-privacidad').textContent));
  await page.reload();
  await bloqueada(page);
  ok(!(await meta(page, 'biometria')) && (await page.locator('[data-bq-bio]').count()) === 0, 'Desactivada: solo pide el PIN');
  await page.fill('#bq-pin', '2468');
  await page.click('#dlg-bloqueo [type=submit]');
  await abierta(page);
  await abrirPrivacidad(page);
  await page.waitForSelector('[data-pv-bio]', { state: 'visible' });
  await page.click('[data-pv-bio]');
  await page.waitForFunction(() => /huella, la cara o el PIN/.test(document.getElementById('aj-privacidad').textContent));
  await page.click('[data-pv-sin-pin]');
  await page.click('#dlg-confirmar [data-si]');
  await page.waitForFunction(() => /Desactivado\./.test(document.getElementById('aj-privacidad').textContent));
  ok(!(await meta(page, 'biometria')) && !(await meta(page, 'pin')), 'Quitar el PIN quita también la huella');
  await ctx.close();

  // ── Un dispositivo sin lector ─────────────────────────────────────────────
  const sin = await entrar(browser, errores, { lector: false });
  await abrirPrivacidad(sin.page);
  await sin.page.waitForTimeout(400);
  ok(!(await sin.page.isVisible('[data-pv-bio]')), 'Sin lector no se ofrece');
  await sin.ctx.close();

  ok(errores.length === 0, `Sin errores en consola${errores.length ? `: ${errores.slice(0, 3).join(' | ')}` : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} prueba(s) fallida(s)` : '\nTodo correcto');
  process.exit(failures ? 1 : 0);
})();
