// Versión de la app. Debe coincidir con VERSION en sw.js (lo comprueban las pruebas).
export const APP_VERSION = '1.6.0';
export const APP_PHASE = 'Versión estable';
/** «1.6»: la que se enseña en el pie de los reportes y en la tarjeta del año. */
export const VERSION_CORTA = APP_VERSION.split('.').slice(0, 2).join('.');
/** «1.0»: la versión grande, la del estreno y el sello (con la 2.0 habría otro estreno). */
export const VERSION_MAYOR = `${APP_VERSION.split('.')[0]}.0`;
