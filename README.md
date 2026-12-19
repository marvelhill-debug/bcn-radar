# BCN Radar

Aplicación personal de seguimiento de RR. HH. por hotel: hoteles, personas, interacciones, agenda e indicadores.
Es una PWA: se instala en Android y en el ordenador, funciona sin conexión y guarda los datos
**solo en cada dispositivo** (IndexedDB). Sin servidores, sin bases de datos externas y sin cuentas.

> Estado: **fase 0 · cimientos** (v0.1.1). Ver el plan más abajo.

## Probarla en local

```bash
cd bcn-radar
python3 -m http.server 8765 --bind 127.0.0.1
# abre http://127.0.0.1:8765
```

Hay que servirla por http(s): abrir `index.html` con doble clic no funciona, porque los módulos
y el service worker lo necesitan.

## Publicarla (para instalarla en el móvil)

La app tiene que estar en una dirección **https**. La opción más simple es GitHub Pages:

1. Sube esta carpeta a un repositorio de GitHub (la raíz del repositorio debe contener `index.html`).
2. En el repositorio: **Settings → Pages → Build and deployment → Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. En un par de minutos estará en `https://<usuario>.github.io/<repositorio>/`.

En el repositorio **solo está el código**. Los datos nunca salen de cada dispositivo.

### Instalar

- **Android (Chrome):** abre la dirección, menú ⋮ → **Instalar aplicación** (o «Añadir a pantalla de inicio»).
- **Ordenador (Chrome o Edge):** icono de instalar en la barra de direcciones, o menú → **Instalar BCN Radar**.

Instalada, abre como una app más, funciona en modo avión y suele obtener **almacenamiento persistente**,
de modo que el navegador no borra los datos aunque le falte espacio.

### Actualizar

Al publicar una versión nueva, sube `VERSION` en `sw.js` y `APP_VERSION` en `js/core/version.js`
(deben coincidir). La app mostrará «Hay una versión nueva» y se actualizará al pulsar **Actualizar**,
después de guardar todo lo pendiente.

## Cuidado con los datos

- **Guardar automáticamente no es sincronizar automáticamente.** Cada dispositivo tiene sus propios datos
  hasta que se intercambian a mano mediante un archivo (fase 2).
- Si borras los datos del navegador o desinstalas la app, **se pierde lo guardado en ese dispositivo**.
  Exportar a menudo es la copia de seguridad.
- Hasta validar la fase 2, usa **datos ficticios**.
- En este repositorio **no hay datos de nadie**: ni hoteles, ni personas, ni indicadores. Todo entra desde
  la app o desde Excel y se queda en tus dispositivos.

## Arquitectura

```
index.html              Estructura mínima; el tema se aplica antes de pintar
manifest.webmanifest    Datos de instalación (nombre, iconos, colores)
sw.js                   Service worker: copia local de la app para funcionar sin conexión
css/app.css             Estilos. Claro = paleta A (arena, terracota, oliva) · Oscuro = paleta B
js/app.js               Arranque, navegación entre las 5 pestañas, indicador de sincronización
js/theme.js             Tema automático / claro / oscuro
js/ui.js                Escape de texto, iconos, fechas, avisos
js/sync-label.js        Textos del estado 🟢 🟠 🔴
js/core/db.js           IndexedDB (almacenes: records, meta, backups)
js/core/store.js        Registros con control de versiones, guardado y estado de sincronización
js/core/autosave.js     Guardado automático al dejar de escribir y al cerrar la app
js/core/schema.js       Modelo de datos y catálogo de indicadores
js/core/ids.js          Identificadores únicos, revisiones y huellas
js/views/*.js           Una vista por pestaña y el panel «Datos y ajustes»
tests/                  Pruebas automáticas en navegador (Playwright)
```

Sin frameworks ni compilación: HTML, CSS y JavaScript estándar. Para tocar algo basta con editar el archivo.

### Modelo de datos

Todas las relaciones van por **ID único**, nunca copiando datos.

| Entidad | Contenido |
|---|---|
| `hotel` | código de hotel (número), nombre, marca, foco, key user, contexto. Su ID sale del número sin ceros a la izquierda (`hot_<número>`) |
| `persona` | nombre, contacto, contexto |
| `asignacion` | persona ↔ hotel con puesto, departamento y fechas: histórico de cambios de hotel |
| `interaccion` | fecha, hotel, personas vinculadas, tipo, quién la registra |
| `nota` | **Lo importante**: interacción, texto, autor, fecha. Sin estado |
| `tarea` | **Lo pendiente**: interacción, descripción, quién la registra, responsable, fecha prevista, estado y fecha real de fin |
| `evento` | Agenda: título, fecha, hora, lugar, hotel y personas. **Nunca contiene tareas** |
| `indicador` | hotel · indicador · mes (`AAAA-MM`), valor, fecha de corte, provisional o cierre, e historial de valores anteriores |
| `importacion` | archivo, fecha, tipo (Excel o JSON) y resultado |

**Indicadores (mensuales):** rotación voluntaria e involuntaria, absentismo, bajas de larga duración,
vacantes abiertas, tiempo medio de selección, cobertura interna, eNPS, coste social y desviación del coste social
(% frente a presupuesto: (real − presupuesto) ÷ presupuesto × 100; positivo = por encima del presupuesto).

### Control de versiones y conflictos

Cada registro lleva una **revisión** (`rev`) y la lista de sus revisiones anteriores (`revs`). Al importar
un archivo de otro dispositivo (fase 2):

- Si la versión importada **desciende** de la local, se actualiza sin preguntar.
- Si la local desciende de la importada, se conserva la local, que es más reciente.
- Si ambas cambiaron por separado, hay un **🔴 conflicto** y decides tú, campo a campo, antes de aplicar nada.

Los borrados se guardan como marca de borrado para que también viajen. Antes de cualquier importación que
modifique datos existentes se hace una **copia de seguridad automática**. El ID de cada hotel sale de su
número de código de hotel, así que el mismo hotel dado de alta en dos dispositivos, o cargado desde Excel, nunca se duplica.

## Pruebas

```bash
python3 -m http.server 8765 --bind 127.0.0.1 &
node tests/fase0.test.js            # opcional: carpeta para capturas como argumento
```

Comprueban, entre otras cosas, el primer arranque, las 5 pestañas, el alta y edición de hoteles, el guardado automático,
la persistencia tras recargar, las reglas de versiones, el funcionamiento sin conexión, la sincronización
entre pestañas, la caché completa, la versión, el móvil sin desbordamiento y el texto mínimo de 13 px.

## Plan

| Fase | Contenido |
|---|---|
| **0 · Cimientos** ✅ | PWA instalable y offline, 5 pestañas, temas, base de datos con versiones, guardado automático, alta de hoteles |
| 1 · Núcleo | Fichas de hotel, Personas con histórico, Interacciones con notas y tareas |
| 2 · Sincronización | Exportar e importar JSON, estados 🟢🟠🔴, conflictos, copias de seguridad |
| 3 · Agenda e Indicadores | Eventos, plantilla Excel, importación validada, panel de indicadores |
| 4 · Pulido | Búsqueda global, ajustes finos, guía de uso |

No incluido por ahora (la arquitectura lo permite más adelante): Microsoft Graph, conexión automática con
OneDrive, autenticación corporativa, bases de datos externas y sincronización automática.
