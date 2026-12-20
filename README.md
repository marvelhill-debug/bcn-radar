# BCN Radar

Aplicación personal de seguimiento de RR. HH. por hotel: hoteles, personas, interacciones e indicadores.
Es una PWA: se instala en Android y en el ordenador, funciona sin conexión y guarda los datos
**solo en cada dispositivo** (IndexedDB). Sin servidores, sin bases de datos externas y sin cuentas.

> Estado: **fase 3 · carga desde Excel** (v0.6.0): indicadores, catálogo y carga masiva con plantillas. Ver el plan más abajo.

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

## El inicio y a quién llevas tiempo sin ver

La app abre siempre en **Hoteles**, que hace de inicio.

- **Hoteles:** primero los hoteles foco y, después, los que llevan **más días sin visita**. Cada tarjeta dice
  cuándo fue la última, y la ficha de cada hotel también. Cuenta como visita una interacción de tipo **Visita**
  en ese hotel (una llamada o una reunión no). Con **más de 15 días**, o sin ninguna visita, sale en terracota.
- **Personas → Sin contacto reciente:** las 5 personas que más tiempo llevan sin una interacción contigo
  (de cualquier tipo). Primero las que pasan de su umbral: **90 días**, o **30** si es la dirección del hotel
  (puesto «Director/a», «Director/a de hotel» o «general», «Hotel manager» o «General manager»). **Ver todos**
  despliega la lista completa, con las personas con las que aún no hay ninguna interacción al final.
  Quien ya no está en ningún hotel no sale. Encima, un **buscador** por nombre, puesto u hotel (sin tildes).
- Lo que tiene fecha futura no cuenta: ni es una visita ni un contacto.

## Cada hotel con su cara

- **Foto del hotel:** se sube desde **Editar** en la ficha. Se reduce en el propio dispositivo a unos **200 KB**
  y se elige el encuadre (arriba, centro o abajo). Sale como portada de la ficha, en miniatura en el inicio y en la
  franja del hotel. Sin foto, un dibujo con los colores de la app.
- **Logo de la marca:** una vez por marca (unos **30 KB**), sobre una placa blanca que se ve igual en claro y en
  oscuro. Se sube desde el propio hotel o desde **Ajustes → Marcas**, donde también se añaden, se renombran
  (cambia en todos sus hoteles) y se borran. La marca se reconoce por el nombre, sin tildes ni mayúsculas.
- **Quién dirige el hotel** sale solo, a partir del puesto en Personas; con ubicación guardada, **Cómo llegar**.
- **Franja del hotel:** con un hotel elegido, Personas, Interacciones e Indicadores llevan arriba su foto, logo,
  nombre y última visita, con **Ver todos** para volver a todos los hoteles.
- **Personas con un hotel elegido:** «A quién te toca ver» (quien pasa del umbral o no tiene ninguna interacción),
  la dirección destacada con un botón directo de **Interacción**, los jefes y, plegado, **Antes en este hotel**.
- Fotos y logos viajan en el archivo de sincronización; si chocan, se eligen viéndolos. **Nunca están en el código**:
  el repositorio es público, así que cada imagen la subes tú y se queda en tus dispositivos.

## Indicadores

Un dato al mes por hotel e indicador (provisional, con su fecha de corte, o de cierre). El **total de Barcelona**
no se calcula: se carga como un hotel más, con el código **BCN**.

- **Barrita en la ficha del hotel:** cada indicador visible con su valor y tres comparaciones: **vs mes anterior**,
  **vs total BCN** y **vs objetivo** (✓ cumple / ✗ no cumple). Verde es bueno y rojo malo según el indicador sea
  mejor si baja o si sube; siempre con flecha o ✓/✗, nunca solo color. Tocar una tesela lleva a ese indicador.
- **Pestaña Indicadores con «Todos» los hoteles:** por indicador, el total BCN, el objetivo, un gráfico de líneas
  con bolitas de los últimos 12 meses (el objetivo en discontinua) y la tabla de hoteles (foco primero, luego por
  nombre) con su valor, vs mes anterior y vs objetivo. Tocar un hotel lo elige.
- **Con un hotel elegido:** solo ese hotel, y en el gráfico el hotel, el total BCN en gris y el objetivo.
- **Mes / Acumulado** (del año): en el acumulado el gráfico va de enero al mes elegido. **Visibles / Todos**:
  los visibles son los que marcas en el catálogo (también los de la barrita).
- **Catálogo:** todos los indicadores; si se ven, cómo se acumulan (**se suman**, **media** o **dato de cierre**,
  el del último mes), si es mejor que suban o bajen, el **objetivo, común para todos los hoteles** (mensual si se
  suma: en el acumulado, por los meses que van) y la definición. Se guarda solo y viaja al sincronizar.
- Las diferencias van en **pp** (puntos porcentuales) en los %, y en su unidad en el resto (días, pts, k€).
  Personas y euros (vacantes, bajas largas, coste social, presupuesto) son sumas: el total BCN no se compara con un
  hotel ni con el objetivo, que es por hotel. La desviación del coste social se recalcula con coste y presupuesto.

## Carga desde Excel

**Datos y ajustes → Carga desde Excel.** Para dar de alta o poner al día muchas cosas de golpe.

- **Plantillas:** Hoteles, Personas, Marcas, Catálogo de indicadores, Datos de indicadores, Interacciones (con su
  hoja de Tareas) y **Todo en un archivo**. Vienen **con tus datos de ahora** (las interacciones, vacías; los datos
  de indicadores, con una fila por hotel y otra para BCN del mes en curso), con listas desplegables donde toca
  y una hoja **Instrucciones** que explica cada columna. Las columnas en gris son para orientarte: la app no las lee.
- **Subir Excel** (`.xlsx` o `.csv`; el `.xls` antiguo no: guárdalo antes como `.xlsx`). Cada hoja se reconoce por
  su nombre o, si no, por sus columnas, así que se pueden juntar varias en un archivo.
- **Vista previa antes de guardar nada:** por hoja, cuántas filas entran nuevas, cuántas cambian, cuántas siguen igual
  y cuántas se rechazan, **con la fila y el motivo**. **Aplicar la carga** guarda todo de una vez (o nada), después
  de una **copia de seguridad**, y queda en «Últimas cargas».
- **Nunca borra nada.** Una celda vacía deja lo que hubiera. Subir dos veces el mismo archivo no duplica: sale «sin cambios».
  Si una misma fila aparece dos veces en el archivo, no entra ninguna de las dos.

Reglas por tipo:

| Hoja | Se reconoce por | Qué hace |
|---|---|---|
| Marcas | nombre | Solo crea las que faltan (también se crean al escribirlas en Hoteles). Los logos, en la app |
| Hoteles | código (número) | Alta o actualización. BCN no es un hotel. La foto, en la app |
| Personas | **ID app** o, si no hay, el nombre exacto (sin tildes ni mayúsculas) | Si el nombre coincide con dos personas, se rechaza y pide el ID. Cambiar hotel o puesto cierra el anterior (queda en el historial) y abre el nuevo en «Desde». **Fecha de salida** cierra su puesto sin borrar a nadie |
| Catálogo | código | Visible, acumulado, mejor si, objetivo y definición. Un código nuevo da de alta **un indicador propio**. No se borran: Visible = No. Un guion (-) quita el objetivo o vuelve a la definición de serie |
| Datos de indicadores | código de hotel (o BCN) + mes | Una columna por indicador. Provisional (con fecha de corte) o cierre. Un cierre sustituye al provisional; un provisional no toca un mes cerrado ni un corte más antiguo. Corregir un cierre es volver a cargarlo: el valor anterior queda en el historial. La desviación no se carga: se calcula |
| Interacciones y Tareas | fecha, hora, hotel, tipo y asunto | Solo altas (lo que ya está se cambia en la app). Las personas, por nombre separadas por «;»: si una no existe, la fila se rechaza. Las tareas se enlazan con su interacción por la columna Ref |

Los datos de indicadores no se editan a mano en la app: se corrigen volviendo a cargarlos. Al sincronizar, dos
versiones del mismo dato nunca son un conflicto: gana el cierre y, si no, el corte más reciente; la otra va al historial.

## El hotel en el que estás

Arriba de todas las pestañas hay una barra con **Todos** y tus hoteles. El hotel elegido **filtra todo**:
su ficha en Hoteles, sus personas, sus interacciones, lo pendiente y el contador del menú. Con **Todos** se ve todo.

- **Automático:** si el hotel tiene su ubicación guardada y has dado permiso de ubicación, al abrir la app
  (y al volver a ella tras unos minutos) se elige el hotel en el que estás (a menos de 250 m) o, si no estás
  en ninguno, el más cercano a menos de 3 km. Más lejos de todos: **Todos**.
- **Manual:** toca otro hotel (o **Todos**) cuando quieras. Se respeta hasta que llegues a un hotel distinto.
  El botón de ubicación (a la derecha de la barra) vuelve al modo automático.
- **Guardar la ubicación de un hotel:** ficha del hotel → **Editar** → «Estoy aquí: guardar esta ubicación»
  (estando en el hotel) o pega las coordenadas de Google Maps (mantén pulsado el hotel en el mapa y copia
  los números; también vale un enlace de Google Maps).
- **Privacidad:** tu posición no se guarda ni sale del dispositivo; solo se guardan las coordenadas de cada hotel.
  La app no pide permiso de ubicación al abrirse: solo cuando pulsas el botón o guardas la ubicación de un hotel.

## Sincronizar entre dispositivos (PC ↔ móvil)

Todo a mano y con archivos, sin servidores. **Datos y ajustes** (el indicador 🟢🟠🔴) → **Exportar** / **Importar**.

1. En el dispositivo donde has trabajado, **Exportar**.
   - Ordenador (Chrome o Edge): se abre «Guardar como». Elige la carpeta de OneDrive; la próxima vez la recordará.
   - Móvil: si el sistema lo permite se abre el menú de compartir; elige **OneDrive**. Si no, el archivo va a
     **Descargas** y lo subes a OneDrive desde su app.
2. En el otro dispositivo, **Importar** y elige el archivo más reciente (el nombre lleva el dispositivo y la fecha:
   `bcn-radar_pc_2026-12-19_2215.json`).
3. Antes de aplicar nada verás un resumen: nuevos, actualizados, combinados, borrados y conflictos.

Qué hace al importar, registro a registro:

- Lo que **no viene** en el archivo **no se toca**. Solo se borra lo que llega borrado.
- Si el archivo trae una versión **más reciente**, se actualiza. Si la de aquí es más reciente, se conserva.
- Si **los dos** cambiasteis el mismo registro, se **combinan campo a campo** (por ejemplo: la descripción
  de una tarea cambiada en el PC y el «hecha» marcado en el móvil). Solo si los dos cambiasteis el **mismo campo**
  de forma distinta, o uno borró lo que el otro modificó, hay un **🔴 conflicto** y eliges qué se queda.
  Por defecto está marcado lo más reciente y, si uno lo borró, conservarlo.
- Si cierras sin resolver, no se aplica nada y el indicador se queda en 🔴 hasta que lo resuelvas o descartes el archivo.
- Antes de cualquier importación que cambie datos se hace una **copia de seguridad** automática. En
  **Datos y ajustes → Copias de seguridad** puedes descargar cualquiera o **restaurarla** (antes se guarda otra
  del estado actual, así que también se puede deshacer). Se guardan las 10 últimas.

Estados: 🟢 todo exportado · 🟠 hay cambios sin exportar · 🔴 hay una importación con conflictos por resolver.

## Cuidado con los datos

- **Guardar automáticamente no es sincronizar automáticamente.** Cada dispositivo tiene sus propios datos
  hasta que exportas en uno e importas en el otro.
- Si borras los datos del navegador o desinstalas la app, **se pierde lo guardado en ese dispositivo**.
  Exportar a menudo es la copia de seguridad.
- Antes de meter datos reales, haz una **ida y vuelta de prueba** (PC → móvil → PC) con datos ficticios.
- En este repositorio **no hay datos de nadie**: ni hoteles, ni personas, ni indicadores. Todo entra desde
  la app o desde Excel y se queda en tus dispositivos.

## Arquitectura

```
index.html              Estructura mínima; el tema se aplica antes de pintar
manifest.webmanifest    Datos de instalación (nombre, iconos, colores)
sw.js                   Service worker: copia local de la app para funcionar sin conexión
css/app.css             Estilos. Claro = paleta A (arena, terracota, oliva) · Oscuro = paleta B
js/app.js               Arranque, navegación entre las 4 pestañas, indicador de sincronización
js/contexto.js          Hotel en el que estás: elección automática por ubicación o manual, y su barra
js/theme.js             Tema automático / claro / oscuro
js/ui.js                Escape de texto, iconos, fechas, avisos
js/sync-label.js        Textos del estado 🟢 🟠 🔴
js/core/db.js           IndexedDB (almacenes: records, meta, backups)
js/core/store.js        Registros con control de versiones, guardado y estado de sincronización
js/core/autosave.js     Guardado automático al dejar de escribir y al cerrar la app
js/core/schema.js       Modelo de datos, reglas del inicio (umbrales) y catálogo de indicadores
js/core/consultas.js    Relaciones entre registros (personas de un hotel, pendientes, última visita…), en caché
js/core/ubicacion.js    Distancias, permiso de ubicación y lectura de coordenadas pegadas
js/core/sync.js         Exportar e importar archivos JSON, combinar versiones, conflictos y copias de seguridad
js/core/ids.js          Identificadores únicos, revisiones y huellas
js/core/indicadores.js  Catálogo con tus cambios, valores del mes o acumulados, total BCN, objetivo y variaciones
js/core/xlsx.js        Leer y escribir Excel (.xlsx) y leer .csv, sin librerías
js/core/carga.js       Plantillas, lectura con vista previa y aplicación de la carga desde Excel
js/views/*.js           Una vista por pestaña, piezas comunes (comun.js), el gráfico (grafico.js), «Datos y ajustes» y la carga (carga.js)
tests/                  Pruebas automáticas en navegador (Playwright)
```

Sin frameworks ni compilación: HTML, CSS y JavaScript estándar. Para tocar algo basta con editar el archivo.

### Modelo de datos

Todas las relaciones van por **ID único**, nunca copiando datos.

| Entidad | Contenido |
|---|---|
| `marca` | nombre y logo (imagen reducida). Su ID sale del nombre (`mar_<nombre>`): dos dispositivos no la duplican |
| `hotel` | código de hotel (número), nombre, marca (por su nombre), foco, contexto, ubicación (lat, lon), foto (imagen reducida) y encuadre. Su ID sale del número sin ceros a la izquierda (`hot_<número>`) |
| `persona` | nombre, contacto, contexto |
| `asignacion` | persona ↔ hotel con puesto, departamento y fechas: histórico de cambios de hotel |
| `interaccion` | fecha, hora, hotel, personas vinculadas, tipo, asunto, quién la registra |
| `nota` | **Lo importante**: interacción, texto, autor, fecha. Sin estado |
| `tarea` | **Lo pendiente**: interacción, descripción, quién la registra, responsable, fecha prevista, estado y fecha real de fin |
| `indicador` | hotel (o `bcn`, el total de Barcelona) · indicador · mes (`AAAA-MM`), valor, fecha de corte, provisional o cierre, e historial de valores anteriores |
| `catalogo` | tus cambios a un indicador: visible, cómo se acumula, mejor si sube o baja, objetivo y definición. Los indicadores propios (dados de alta desde Excel) llevan además nombre y unidad |
| `importacion` | archivo, fecha, tipo (Excel o JSON) y resultado |

**Indicadores (mensuales):** rotación voluntaria e involuntaria, absentismo, bajas de larga duración,
vacantes abiertas, tiempo medio de selección, cobertura interna, eNPS, coste social, presupuesto de coste social
(no visible de serie) y desviación del coste social (% frente a presupuesto: (real − presupuesto) ÷ presupuesto × 100;
positivo = por encima del presupuesto).

### Control de versiones y conflictos

Cada registro lleva una **revisión** (`rev`), la lista de sus revisiones anteriores (`revs`) y, mientras tiene
cambios sin exportar, la última versión compartida de la que parte (`base`). Al importar un archivo de otro dispositivo:

- Si la versión importada **desciende** de la local, se actualiza sin preguntar.
- Si la local desciende de la importada, se conserva la local, que es más reciente.
- Si ambas cambiaron por separado, se combinan **a tres bandas** con la `base` común: cada campo se queda con el
  lado que lo cambió. Las listas de personas suman lo añadido en cada lado. Si los dos cambiaron el mismo campo
  de forma distinta, o uno borró y el otro modificó, hay un **🔴 conflicto** y decides tú antes de aplicar nada.
- El archivo lleva una huella (`checksum`): si está incompleto o tocado, no se importa.

Los borrados se guardan como marca de borrado para que también viajen. Antes de cualquier importación que
modifique datos existentes se hace una **copia de seguridad automática**. El ID de cada hotel sale de su
número de código de hotel, así que el mismo hotel dado de alta en dos dispositivos, o cargado desde Excel, nunca se duplica.

## Pruebas

```bash
python3 -m http.server 8765 --bind 127.0.0.1 &
node tests/fase0.test.js            # opcional: carpeta para capturas como argumento
node tests/fase1.test.js
node tests/fase2.test.js
node tests/inicio.test.js
node tests/identidad.test.js
node tests/indicadores.test.js
node tests/carga.test.js
```

Comprueban, entre otras cosas, el primer arranque, las 4 pestañas, el alta y edición de hoteles, el guardado automático,
la persistencia tras recargar, las reglas de versiones, el funcionamiento sin conexión, la sincronización
entre pestañas, la caché completa, la versión, el móvil sin desbordamiento y el texto mínimo de 13 px.
La fase 1 simula ubicaciones (en el hotel, cerca, en otro hotel y lejos) y recorre personas con cambio de hotel,
interacciones con notas y tareas, el filtrado por hotel en todas las pestañas y el uso en móvil.
La fase 2 simula **dos dispositivos** (PC y móvil) que se pasan archivos de verdad: alta duplicada del mismo hotel,
cambios en paralelo que se combinan solos, conflictos resueltos campo a campo, borrados que viajan, importación
a medias que sobrevive a una recarga, copias y restauración, archivos dañados o ajenos, archivos antiguos
y un menú de compartir cancelado. Al final, PC y móvil quedan con los mismos datos y versiones.
La del inicio comprueba qué cuenta como visita y como contacto, los umbrales (15 días; 90 y 30 para la dirección),
el orden de hoteles y personas, «Ver todos» y el buscador en Personas, la vista de un hotel y el móvil.
La de identidad dibuja imágenes en el navegador: una foto de varios MB que se queda en unos 200 KB, el encuadre,
el logo compartido por la marca, Ajustes → Marcas, la franja, que nada que no sea una imagen se pinte,
y fotos y logos que viajan a otro dispositivo y, si chocan, se eligen viéndolos.
La de indicadores carga datos hechos para comprobar las cuentas a mano: total BCN, mes y acumulado (suma, media,
dato de cierre y desviación recalculada), objetivos y su juicio, mes provisional, el catálogo, la barrita, el
gráfico con ratón y teclado, y el móvil.
La de carga descarga las 7 plantillas y sube archivos hechos con openpyxl (como los de Excel), con LibreOffice y en CSV
(`tests/fixtures/generar-carga.py` los vuelve a generar): filas buenas y malas de cada tipo con su motivo, nada
guardado antes de aplicar, resubir sin duplicar, cambio de hotel y salida, cierre sobre provisional con historial,
corrección, indicador propio, sincronización sin conflictos y el móvil.

## Plan

| Fase | Contenido |
|---|---|
| **0 · Cimientos** ✅ | PWA instalable y offline, pestañas, temas, base de datos con versiones, guardado automático, alta de hoteles |
| **1 · Núcleo** ✅ | Hotel en el que estás (ubicación o manual) filtrando todo, fichas de hotel, Personas con histórico, Interacciones con notas y tareas |
| **2 · Sincronización** ✅ | Exportar e importar JSON, combinación campo a campo, estados 🟢🟠🔴, conflictos, copias de seguridad |
| **2.1 · Inicio** ✅ | Fuera la Agenda (duplicaba Outlook). Inicio con días sin visita por hotel; «Sin contacto reciente» en Personas |
| **2.2 · Identidad del hotel** ✅ | Foto con encuadre, logo por marca, franja del hotel, Personas por hotel y buscador |
| **2.3 · Carga desde Excel** ✅ | Plantillas descargables (hoteles, personas, marcas, catálogo, datos de indicadores, interacciones), vista previa e histórico |
| **3 · Indicadores** ✅ | Barrita en la ficha, pestaña con total BCN, objetivo, gráfico y detalle por hotel, catálogo |
| 4 · Pulido | Búsqueda global, ajustes finos, guía de uso |

No incluido por ahora (la arquitectura lo permite más adelante): Microsoft Graph, conexión automática con
OneDrive, autenticación corporativa, bases de datos externas y sincronización automática.
