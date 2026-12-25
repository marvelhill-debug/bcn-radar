// Ajustes → Privacidad: lo que decides tú para cumplir el RGPD con la app, y lo que hace ella sola.
//  · Contraseña de los archivos de sincronización (cifrados con AES-256).
//  · Bloqueo con PIN al abrir y tras unos minutos sin usarla, y entrar con la huella o la cara.
//  · Cuánto vale una marca de «¿Qué necesita?» (30, 60 o 90 días; a los 12 meses se borra sola).
//  · Aviso si escribes datos delicados (salud, sindicato, religión…).
//  · Limpieza: quien lleva más de 12 meses fuera de todos los hoteles, y la revisión anual.
//  · La ficha del tratamiento, para el DPD.

import { getMeta, setMeta, list, cambiarVarios, deshacer, notify } from '../core/store.js';
import { flushAll } from '../core/autosave.js';
import { hayContrasena, contrasenaDesde } from '../core/cifrado.js';
import { hayPin, ponerPin, quitarPin, cambiarMinutos, minutosBloqueo, MINUTOS_BLOQUEO, PIN_MIN, PIN_MAX, pinValido } from '../core/bloqueo.js';
import { biometriaDisponible, hayBiometria, activarBiometria, quitarBiometria } from '../core/biometria.js';
import { CADUCIDADES, caducidadTermo } from '../core/consultas.js';
import { fueraHaceMucho, avisoDelicadoActivo, DIAS_FUERA, DIAS_PURGA_MARCAS } from '../core/privacidad.js';
import { DIAS_COPIAS } from '../core/sync.js';
import { planOlvidar } from '../core/borrado.js';
import { PIE_CONFIDENCIAL } from '../core/schema.js';
import { pedirNuevaContrasena } from './contrasena.js';
import { borrarPersona } from './borrar.js';
import { esc, icon, logo, dialog, toast, confirmar, fmtFecha, hoyISO, plural, imprimirPagina, copiarTexto } from '../ui.js';

const seg = (nombre, ops, actual, attr) =>
  `<div class="seg" role="radiogroup" aria-label="${esc(nombre)}">${ops
    .map(([v, l]) => `<label><input type="radio" name="pv-${attr}" value="${esc(v)}" data-pv="${attr}" ${String(actual) === String(v) ? 'checked' : ''}><span>${esc(l)}</span></label>`)
    .join('')}</div>`;

export function pintarPrivacidad(el) {
  const fuera = fueraHaceMucho();
  const revisado = getMeta('revisionPrivacidad');
  el.innerHTML = `
    <section class="block pv-blq">
      <h3>${icon('lock', 18)}Archivo de sincronización</h3>
      <p class="pv-estado ${hayContrasena() ? 'si' : ''}">${hayContrasena() ? `Cifrado con tu contraseña${contrasenaDesde() ? ` desde el ${esc(fmtFecha(contrasenaDesde().slice(0, 10)))}` : ''}.` : 'Sin contraseña todavía: te la pedirá la primera vez que exportes.'}</p>
      <p class="hint">Lo que exportas va cifrado (AES-256): sin la contraseña no se puede leer. Pon la misma en los dos dispositivos. Del dispositivo se guarda una llave, nunca la contraseña.</p>
      <div class="row-btns"><button class="btn ghost sm" type="button" data-pv-contrasena>${icon('lock', 16)}${hayContrasena() ? 'Cambiar la contraseña' : 'Poner contraseña'}</button></div>
    </section>

    <section class="block pv-blq">
      <h3>${icon('shield', 18)}Bloqueo con PIN</h3>
      <p class="pv-estado ${hayPin() ? 'si' : ''}">${hayPin() ? `Activado: pide ${hayBiometria() ? 'la huella, la cara o el PIN' : 'el PIN'} al abrir y tras ${minutosBloqueo()} minutos sin usarla.` : 'Desactivado.'}</p>
      ${hayPin() ? `<div class="aj-op"><span class="lbl" id="pv-min-l">Bloquear tras</span>${seg('Bloquear tras', MINUTOS_BLOQUEO.map((m) => [m, `${m} min`]), minutosBloqueo(), 'min')}</div>` : ''}
      <p class="hint">Para que nadie vea tus notas si dejas el móvil o el PC desbloqueado. Si olvidas el PIN${hayBiometria() ? ', entra con la huella o la cara y pon otro aquí; si tampoco puedes' : ''}, la única salida es borrar todo lo de este dispositivo (lo exportado sigue en su archivo).</p>
      <div class="row-btns">
        <button class="btn ghost sm" type="button" data-pv-pin>${icon('shield', 16)}${hayPin() ? 'Cambiar el PIN' : 'Poner PIN'}</button>
        ${hayPin() ? '<button class="btn ghost sm" type="button" data-pv-sin-pin>Quitar el PIN</button>' : ''}
      </div>
      <div class="pv-bio" data-pv-bio-blq ${hayBiometria() ? '' : 'hidden'}>
        <label class="check"><input type="checkbox" data-pv-bio ${hayBiometria() ? 'checked' : ''}><span>Entrar con la huella o la cara</span></label>
        <p class="hint">Usa el lector de este dispositivo${hayPin() ? '' : ' y necesita un PIN de respaldo: te lo pedirá primero'}. Tu huella y tu cara no llegan a la app. Quien pueda desbloquear este dispositivo podrá entrar también aquí.</p>
      </div>
    </section>

    <section class="block pv-blq">
      <h3>«¿Qué necesita?»</h3>
      <div class="aj-op"><span class="lbl" id="pv-cad-l">Cada marca vale</span>${seg('Cada marca vale', CADUCIDADES.map((d) => [d, `${d} días`]), caducidadTermo(), 'caducidad')}</div>
      <p class="hint">Pasados esos días sin volver a marcarla, deja de contar: no sale en las listas ni en los reportes. Si sigue haciendo falta, márcala otra vez en la siguiente interacción. A los 12 meses, la marca se borra sola.</p>
    </section>

    <section class="block pv-blq">
      <h3>Datos delicados</h3>
      <label class="check"><input type="checkbox" data-pv-delicado ${avisoDelicadoActivo() ? 'checked' : ''}><span>Avisarme si escribo algo de salud, afiliación sindical, religión, orientación sexual, origen étnico, ideas políticas o condenas</span></label>
      <p class="hint">El RGPD los protege especialmente (art. 9). Es un aviso, no un bloqueo: decides tú si hace falta para tu trabajo.</p>
    </section>

    <section class="block pv-blq" id="pv-limpieza">
      <h3>Limpieza</h3>
      <p class="hint">Quien lleva más de 12 meses fuera de todos los hoteles. Puedes borrar sus notas y marcas (se queda su histórico de puestos) o borrarla del todo.</p>
      ${
        fuera.length
          ? `<ul class="pv-fuera">${fuera
              .map(
                ({ persona: p, desde }) => `<li>
                  <span class="t">${esc(p.data.nombre)}</span><span class="m">Nada suyo desde el ${esc(fmtFecha(desde))}</span>
                  <span class="row-btns"><button class="btn ghost sm" type="button" data-pv-olvidar="${esc(p.id)}">Borrar notas y marcas</button><button class="btn ghost sm danger-txt" type="button" data-pv-borrar="${esc(p.id)}">${icon('trash', 16)}Borrar del todo</button></span>
                </li>`,
              )
              .join('')}</ul>`
          : '<p class="pv-estado si">Nadie lleva más de 12 meses fuera.</p>'
      }
      <div class="pv-revision">
        <span>${revisado ? `Revisión anual: hecha el ${esc(fmtFecha(revisado))}.` : 'Revisión anual: sin hacer todavía.'}</span>
        <button class="btn ghost sm" type="button" data-pv-revisado>${icon('check', 16)}Revisado hoy</button>
      </div>
    </section>

    <section class="block pv-blq">
      <h3>Lo que hace la app sola</h3>
      <ul class="pv-solo">
        <li>Las marcas de «¿Qué necesita?» dejan de contar a los ${caducidadTermo()} días y se borran a los 12 meses.</li>
        <li>Lo que borras se borra de verdad: solo queda que existió, para que el otro dispositivo también lo borre.</li>
        <li>Las copias de seguridad se borran a los ${DIAS_COPIAS} días.</li>
        <li>Del nacimiento, solo el día y el mes: basta para felicitar, y la edad no se sabe. Si una fecha trae el año (de un Excel o de otro dispositivo), se quita.</li>
        <li>Fuera de la app (copiar, compartir, imprimir), quién necesita apoyo sale sin nombres, y los grupos de menos de 5 no dan índice ni reparto.</li>
        <li>Los reportes, el texto copiado y el Excel llevan «${esc(PIE_CONFIDENCIAL)}».</li>
      </ul>
    </section>

    <section class="block pv-blq">
      <h3>Ficha del tratamiento</h3>
      <p class="hint">Qué datos guarda la app, para qué, dónde, cuánto tiempo y cómo se protegen. Para pasársela al DPD de la empresa, que es quien la valida.</p>
      <div class="row-btns"><button class="btn ghost sm" type="button" data-pv-ficha>${icon('report', 16)}Ver la ficha del tratamiento</button></div>
    </section>`;
  // Lo de la huella solo se ofrece si este dispositivo tiene con qué (si ya está activado, siempre se puede quitar).
  if (!hayBiometria())
    biometriaDisponible().then((si) => {
      const b = el.querySelector('[data-pv-bio-blq]');
      if (b && si) b.hidden = false;
    });
}

/** Pide un PIN nuevo (dos veces). Resuelve true si se ha puesto. */
function pedirPin({ cambiar = false } = {}) {
  return new Promise((resolve) => {
    const d = dialog(
      'dlg-pin',
      `<form class="dlg-body confirm pw" novalidate>
        <h2>${cambiar ? 'Cambiar el PIN' : 'Poner PIN'}</h2>
        <p class="hint">De ${PIN_MIN} a ${PIN_MAX} números. Lo pedirá al abrir la app y tras ${minutosBloqueo()} minutos sin usarla.</p>
        <div class="field"><label for="pin-1">PIN</label><input id="pin-1" class="input bloq-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="${PIN_MAX}" autocomplete="off"></div>
        <div class="field"><label for="pin-2">Repítelo</label><input id="pin-2" class="input bloq-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="${PIN_MAX}" autocomplete="off"></div>
        <p class="pw-aviso">${icon('info', 18)}<span><b>Si lo olvidas, no hay forma de recuperarlo:</b> para volver a entrar habrá que borrar lo de este dispositivo. Exporta antes, por si acaso.</span></p>
        <p class="pw-error" role="alert" hidden></p>
        <div class="row-btns">
          <button class="btn primary" type="submit">${cambiar ? 'Cambiar' : 'Poner PIN'}</button>
          <button class="btn ghost" type="button" data-close>Cancelar</button>
        </div>
      </form>`,
    );
    let hecho = false;
    const err = (t) => {
      const e = d.querySelector('.pw-error');
      e.hidden = !t;
      e.textContent = t;
    };
    d.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const a = d.querySelector('#pin-1').value.trim();
      const b = d.querySelector('#pin-2').value.trim();
      if (!pinValido(a)) return err(`El PIN son de ${PIN_MIN} a ${PIN_MAX} números.`);
      if (a !== b) return err('Los dos PIN no coinciden.');
      await ponerPin(a);
      hecho = true;
      d.close();
    });
    d.addEventListener('close', () => resolve(hecho));
    d.querySelector('#pin-1').focus();
  });
}

/** Enganche del panel (una vez): cambios y botones. `repintar` vuelve a pintarlo. */
export function engancharPrivacidad(el, repintar = () => pintarPrivacidad(el)) {
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.pv === 'caducidad') {
      await setMeta('caducidadTermo', Number(t.value));
      notify({ ui: true });
      toast(`Cada marca vale ${t.value} días`);
    } else if (t.dataset.pv === 'min') {
      await cambiarMinutos(Number(t.value));
      toast(`Se bloquea tras ${t.value} minutos sin usarla`);
    } else if (t.matches('[data-pv-delicado]')) {
      await setMeta('avisoDelicado', t.checked);
      toast(t.checked ? 'Te avisará si escribes datos delicados' : 'Sin avisos de datos delicados');
    } else if (t.matches('[data-pv-bio]')) {
      if (!t.checked) {
        await quitarBiometria();
        toast('Huella o cara desactivada: se entra con el PIN');
      } else if (hayPin() || (await pedirPin())) {
        if (await activarBiometria()) toast('Ya puedes entrar con la huella o la cara');
        else toast('No se ha podido activar la huella o la cara. El PIN sigue funcionando.', { kind: 'error' });
      }
    } else return;
    repintar();
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-pv-contrasena')) {
      if (await pedirNuevaContrasena({ cambiar: hayContrasena() })) toast('Contraseña guardada en este dispositivo');
    } else if (b.hasAttribute('data-pv-pin')) {
      const cambiar = hayPin();
      if (await pedirPin({ cambiar })) toast(cambiar ? 'PIN cambiado' : 'PIN puesto: lo pedirá al abrir');
    } else if (b.hasAttribute('data-pv-sin-pin')) {
      if (!(await confirmar({ titulo: '¿Quitar el PIN?', texto: hayBiometria() ? 'La app dejará de bloquearse, y tampoco pedirá la huella o la cara.' : 'La app dejará de pedirlo al abrir.', si: 'Quitar' }))) return;
      await quitarPin();
      toast('PIN quitado');
    } else if (b.dataset.pvOlvidar) {
      const plan = planOlvidar(b.dataset.pvOlvidar);
      const nombre = list('persona').find((p) => p.id === b.dataset.pvOlvidar)?.data.nombre || 'esta persona';
      const deInts = [plan.n.notas ? plural(plan.n.notas, 'nota', 'notas') : '', plan.n.marcas ? plural(plan.n.marcas, 'marca', 'marcas') : ''].filter(Boolean).join(' y ');
      const que = [deInts ? `${deInts} de sus interacciones a solas` : '', plan.n.recordar ? 'su «Para recordar»' : ''].filter(Boolean).join(', y ');
      if (!que) return toast(`De ${nombre} no hay notas ni marcas que borrar`);
      if (!(await confirmar({ titulo: `¿Borrar las notas y marcas de ${nombre}?`, texto: `Se borra: ${que}. Se quedan la persona y su histórico de puestos.`, si: 'Borrar', peligro: true }))) return;
      await flushAll();
      const r = await cambiarVarios(plan);
      if (r) toast('Notas y marcas borradas', { ms: 10000, accion: { texto: 'Deshacer', fn: async () => (await deshacer(r), toast('Deshecho')) } });
    } else if (b.dataset.pvBorrar) {
      await borrarPersona(b.dataset.pvBorrar);
    } else if (b.hasAttribute('data-pv-revisado')) {
      await setMeta('revisionPrivacidad', hoyISO());
      notify({ ui: true });
      toast('Revisión anual hecha');
    } else if (b.hasAttribute('data-pv-ficha')) {
      return abrirFichaTratamiento();
    } else return;
    repintar();
  });
}

// ── Ficha del tratamiento (RGPD, art. 30) ───────────────────────────────────

/** El contenido de la ficha: [[apartado, texto]]. Lo que depende de tus ajustes sale como está en este dispositivo. */
export function fichaTratamiento() {
  const cad = caducidadTermo();
  return [
    ['Responsable', 'La empresa para la que trabajas (nombre y CIF, a completar). Quien usa la app lo hace como parte de su trabajo en Recursos Humanos.'],
    ['Finalidad', 'Seguimiento de Recursos Humanos de los equipos de los hoteles: contacto con cada persona, lo hablado y lo pendiente, qué necesita cada una (apoyo, seguimiento), cumpleaños y aniversarios, indicadores de gestión de los hoteles y reportes internos.'],
    ['Base jurídica (a validar por el DPD)', 'Interés legítimo en la gestión de personas (art. 6.1.f RGPD) y la relación laboral (art. 6.1.b). No se buscan categorías especiales de datos (art. 9): la app avisa si se escriben.'],
    ['Personas afectadas', 'Las de los equipos de los hoteles con las que se trabaja (dirección, jefaturas y quien se añada).'],
    [
      'Datos',
      `Nombre y contacto (teléfono o correo); hotel, puesto, departamento y fechas; género (opcional, para el reporte de igualdad); fecha de nacimiento (opcional; solo día y mes, sin el año); antigüedad en la compañía; persona clave; notas de las interacciones y tareas; «¿Qué necesita?» (Todo en orden, Seguir de cerca o Necesita apoyo).`,
    ],
    ['Dónde se guardan', 'Solo en los dispositivos de quien usa la app (en el navegador). La app no tiene servidores ni nube propia. Entre dispositivos viajan en un archivo cifrado que guarda quien la usa (por ejemplo, en el OneDrive de la empresa).'],
    ['Destinatarios', 'Nadie: la app no envía datos a ningún sitio. En los reportes que se copian, comparten o imprimen, quién necesita apoyo sale sin nombres y los grupos de menos de 5 personas no dan índice ni reparto.'],
    ['Transferencias internacionales', 'Ninguna por parte de la app.'],
    [
      'Plazos',
      `«¿Qué necesita?»: deja de contar a los ${cad} días y se borra a los ${Math.round(DIAS_PURGA_MARCAS / 30.4)} meses. Copias de seguridad: ${DIAS_COPIAS} días. Personas que llevan ${Math.round(DIAS_FUERA / 30.4)} meses fuera de todos los hoteles: la app propone borrar sus notas y marcas o borrarlas. Revisión anual.`,
    ],
    [
      'Seguridad',
      `Archivo de sincronización cifrado (AES-256-GCM, clave derivada con PBKDF2 y 600.000 vueltas)${hayContrasena() ? '' : ' — en este dispositivo, aún sin contraseña'}. Excel «con tus datos» con contraseña (cifrado de Office, AES-256). Bloqueo con PIN ${hayPin() ? `activado${hayBiometria() ? ' (también con la huella o la cara, que comprueba el dispositivo y no llegan a la app)' : ''}` : 'opcional (desactivado en este dispositivo)'}. Lo borrado se borra de verdad. Pie «${PIE_CONFIDENCIAL}» en reportes, texto copiado y Excel.`,
    ],
    ['Derechos', 'Acceso: «Todo lo de esta persona», en su ficha (para imprimir o PDF). Rectificación: se corrige en la ficha. Supresión: «Borrar» en la ficha, también de las copias de seguridad. Oposición y limitación: dejar de registrar o de marcar.'],
  ];
}

export function abrirFichaTratamiento() {
  const filas = fichaTratamiento();
  const firma = getMeta('author') || '';
  const html = `<header class="rep-doc-head">
      <div class="rep-marca">${logo(18)}<span>BCN Radar</span></div>
      <h1>Ficha del tratamiento</h1>
      <p class="rep-sub">Registro de actividad de tratamiento (RGPD, art. 30) · a ${esc(fmtFecha(hoyISO()))}</p>
    </header>
    <section class="rep-sec"><dl class="rep-kv pv-ficha">${filas.map(([k, v]) => `<div><dt>${esc(k)}</dt> <dd>${esc(v)}</dd></div> `).join('')}</dl></section>
    <p class="rep-nota">Ayuda a documentar el tratamiento; la valida el DPD de la empresa.</p>
    <footer class="rep-pie"><span>BCN Radar · ${esc(fmtFecha(hoyISO()))}${firma ? ` · ${esc(firma)}` : ''}</span><span class="rep-conf">${icon('lock', 13)}${esc(PIE_CONFIDENCIAL)}</span></footer>`;
  const texto = ['FICHA DEL TRATAMIENTO · BCN RADAR', `Registro de actividad de tratamiento (RGPD, art. 30) · a ${fmtFecha(hoyISO())}`, '', ...filas.flatMap(([k, v]) => [k.toUpperCase(), v, '']), 'Ayuda a documentar el tratamiento; la valida el DPD de la empresa.', `— ${PIE_CONFIDENCIAL}`].join('\n');
  const d = dialog(
    'dlg-ficha-rat',
    `<div class="dlg-head">
      <h2>Ficha del tratamiento</h2>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button>
    </div>
    <div class="dlg-body acc">
      <div class="row-btns acc-btns">
        <button class="btn primary sm" type="button" data-rat-imprimir>${icon('print', 16)}Imprimir o PDF</button>
        <button class="btn ghost sm" type="button" data-rat-copiar>${icon('copy', 16)}Copiar texto</button>
      </div>
      <article class="rep-doc acc-doc">${html}</article>
    </div>`,
  );
  d.addEventListener('click', async (e) => {
    if (e.target.closest('[data-rat-imprimir]')) imprimirPagina(`<article class="rep-doc impreso">${html}</article>`, 'BCN Radar · Ficha del tratamiento');
    if (e.target.closest('[data-rat-copiar]')) {
      const ok = await copiarTexto(texto, d);
      toast(ok ? 'Copiada: pégala en un correo al DPD' : 'No se ha podido copiar. Prueba con «Imprimir o PDF».', { kind: ok ? 'info' : 'error' });
    }
  });
  return d;
}
