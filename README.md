# BCN Radar

Aplicación personal de seguimiento de RR. HH. por hotel: hoteles, personas, interacciones e indicadores.
Es una PWA: se instala en Android y en el ordenador, funciona sin conexión y guarda los datos
**solo en cada dispositivo** (IndexedDB). Sin servidores, sin bases de datos externas y sin cuentas.

> Estado: **versión estable** (v1.6.0: entrar con la huella). Desde la 1.0 ya no está en construcción: los datos y la
> sincronización no cambiarán de forma que rompa lo que tienes. Las novedades llegan como 1.7, 1.8…; los
> arreglos, como 1.6.1.
> Ver «La 1.0» y el plan más abajo.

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

**Atajos del icono:** en Android (y en el ordenador), manteniendo pulsado el icono de la app salen **Nueva
interacción**, **Registrar visita** y **Reportes**. La visita se apunta en el hotel elegido (antes mira unos segundos dónde
estás); si ya hay una hoy, lo dice; sin hotel elegido, abre la lista para elegirlo. En iPhone no hay atajos
(Safari no los admite).

### Actualizar

Al publicar una versión nueva, sube `VERSION` en `sw.js` y `APP_VERSION` en `js/core/version.js`
(deben coincidir). La app mostrará «Hay una versión nueva» y se actualizará al pulsar **Actualizar**,
después de guardar todo lo pendiente.

## Cómo está organizada

```
┌ BCN Radar                     ● Copia · 3 días · A · ⚙    ┐  ← se va al bajar
│ [foto] Hotel Alfa ▾          [Registrar visita] [Cómo llegar] │  ← selector de hotel
│        Visita hace 5 días · Marta S.                         │     (fijo al bajar)
├ Personas · Interacciones · Indicadores ─────────────────────┤  ← pestañas (fijas)
│ …la pestaña, filtrada por el hotel elegido…                 │
```

- **Lo primero es elegir hotel** (o **Todos los hoteles**): es la segunda fila de la barra, con la foto del hotel,
  su nombre, la última visita y quién lo dirige. Con **Todos**, cuántos hoteles llevan más de 15 días sin visita
  (con un punto mostaza si alguno se pasa). A la derecha, **Cómo llegar** (si el hotel tiene ubicación) o, con
  Todos, el botón de ubicación.
- **Al tocarlo se abre la lista** (en el móvil sube desde abajo; en el ordenador se despliega debajo):
  **Todos** y tus hoteles, primero los foco y luego los que llevan **más días sin visita**, con su foto, **a cuánto
  está** cada uno («Estás aquí», «a 850 m», «a 3,4 km» o «Sin ubicación») y los días.
  El **lápiz** de cada fila abre la **ficha** del hotel (datos, contexto, foto, logo, ubicación y borrar).
  Abajo, **Añadir hotel**.
- Debajo, las tres pestañas: **Personas** (la app abre aquí), **Interacciones** e **Indicadores**. Todo se filtra
  por el hotel elegido. Al bajar, solo se va la fila de la marca: el selector y las pestañas se quedan arriba.
- En el móvil, **deslizar el dedo** a un lado sobre la pestaña pasa a la de al lado (a la izquierda, la siguiente;
  a la derecha, la anterior). No cuenta si empieza en el borde de la pantalla (el «atrás» del teléfono), en un
  campo de texto, en el gráfico de indicadores o con una ficha abierta; ni si el dedo va más de arriba abajo.
- Sin ningún hotel todavía, el selector dice **Añade tu primer hotel** y una tarjeta ofrece también cargarlos
  desde Excel o traer los datos de otro dispositivo.

## A quién llevas tiempo sin ver

- **Visitas:** cuenta como visita una interacción de tipo **Visita** en ese hotel (un individual, un briefing u
  otro, no: pueden ser en remoto). Cómo registrarla, en el apartado siguiente.
  Con **más de 15 días**, o sin ninguna visita, sale en terracota en la lista de hoteles.
- **Personas → Sin contacto reciente** (con Todos): solo quien **pasa de su umbral** o **no tiene ninguna
  interacción** contigo (de cualquier tipo). El umbral es **90 días**, o **30** si es la dirección del hotel
  (puesto «Director/a», «Director/a de hotel» o «general», «Hotel manager», «General manager», «Director/a de
  cluster» o «Cluster general manager»). Primero la
  dirección, después las **personas clave** (★), quien más días lleva, quien está en sus **primeros 90 días**
  («Día 30») y al final quien nunca, por nombre. Se ven 5; **Ver todos** despliega
  el resto. Quien ya no está en ningún hotel no sale. Encima, un **buscador** por nombre, puesto u hotel (sin tildes).
- Lo que tiene fecha futura no cuenta: ni es una visita ni un contacto.

## Seguimiento de personas

Cuatro cosas pequeñas, sin formularios nuevos:

| | Qué es | Dónde se ve |
|---|---|---|
| **¿Qué necesita?** | Al registrar una interacción: Todo en orden · Seguir de cerca · Necesita apoyo. Con varias personas, **vale para todas** («para las 3 personas»). Opcional, nada marcado de serie (tocar lo marcado lo desmarca). Manda **lo último marcado**; una interacción después sin marcar no lo cambia. **Caduca**: pasados 60 días (o 30 o 90, en Ajustes → Privacidad) deja de contar, y a los 12 meses se borra | Bolita de color en la esquina del avatar de cada persona (verde, ámbar o rojo); punto de color en la ficha, en su línea de tiempo y en la lista de Interacciones; etiqueta en el detalle de la interacción; bloque **Necesitan apoyo · N** encima de «A quién te toca ver» (y con Todos); con un hotel, «5 en orden · 2 a seguir de cerca · 1 necesita apoyo» |
| **Primeros 90 días** | Los días 30, 60 y 90 desde el «Desde» de su puesto más reciente (un cambio de puesto o de hotel cuenta). Si no has hablado con ella en los 15 días antes de ese día, sale en «A quién te toca ver» como **Día 30** (60, 90) hasta que registres una interacción. Pasado el día 120 deja de salir | «A quién te toca ver» y «Sin contacto reciente»; en la ficha, «día 32 de 90» |
| **Aniversarios** | Años en el hotel (un cambio de puesto dentro del mismo hotel no los reinicia), desde el primer año. Semana de lunes a domingo | **Aniversarios esta semana** en Personas; en la ficha, «Cumple 5 años en Hotel Alfa el jueves» |
| **Persona clave** | Casilla en la ficha (lápiz) o columna **Clave** del Excel de Personas. Mismo umbral de 90 días | ★ junto al nombre y, en «A quién te toca ver», justo después de la dirección |
| **Género** | Mujer · Hombre · Otro · Sin indicar (de serie), en la ficha (lápiz), al dar de alta o en la columna **Género** del Excel de Personas. Nunca se deduce del nombre | Solo en el reporte de género, en cifras |
| **Cumpleaños** | **Solo día y mes** (opcional), en la ficha (lápiz) y al dar de alta con dos listas (día y mes), o en la columna **Fecha de nacimiento** del Excel de Personas (dd/mm; si trae el año, no se guarda). El año no se guarda nunca: el que había antes de la 1.5, el que llega de otro dispositivo, de un Excel o de una copia de seguridad, se quita solo. El 29 de febrero, el 28 los años que no son bisiestos. Quien ya no está en ningún hotel no sale | **Hoy** y **Esta semana** en Personas; en la ficha, «Cumpleaños: 17 de diciembre» y «Hoy es su cumpleaños» o «Cumple años el sábado» (sin edad); en los reportes; en el aviso y en Outlook |
| **Antigüedad en la compañía** | **Fecha de antigüedad** (opcional), en la ficha (lápiz), al dar de alta o en la columna **Antigüedad en la compañía** del Excel de Personas (también vale «Fecha de antigüedad»). Sin fechas futuras ni anteriores a 1900. **Con el año**, para contar los años en la compañía. Es distinta del «Desde», que es la del hotel y el puesto | En la ficha, «En la compañía desde dic 2016 · 10 años»; sus **aniversarios en la compañía** en «Hoy», «Esta semana», la ficha, los reportes, el aviso y Outlook. Si entró en la compañía en su hotel de ahora (mismo día), sale solo el de la compañía |
| **Desde (hotel y puesto)** | El **«Desde»** de cada puesto (al dar de alta, al cambiar de hotel o puesto, o en la columna **Desde** del Excel de Personas, que también corrige la de un puesto que ya existe) | Los aniversarios en el hotel cuentan desde que entró en ese hotel; los días 30/60/90, desde su puesto más reciente |

### «Hoy» en Personas

Arriba del todo (con «Todos» y con un hotel), **solo si hay algo**: los **cumpleaños**, los **aniversarios en la
compañía** (con una medalla), los **aniversarios en el hotel** y los **días 30, 60 y 90** de las incorporaciones,
por ese orden. El **viernes** enseña también lo del sábado
y el domingo («mañana», «el domingo»); el **lunes**, lo del fin de semana que acaba de pasar («el sábado», «ayer»,
en gris), por si no abriste la app. Cada fila abre la ficha y, en cumpleaños y aniversarios, **Felicitar** abre un
correo con el asunto puesto («¡Feliz cumpleaños!» o «¡Feliz aniversario!») o, si solo hay teléfono, la llamada.
Debajo, **Esta semana** (de lunes a domingo) recoge los cumpleaños y aniversarios de los otros días, sin repetir
los de «Hoy».

### Avisos (Ajustes → General → Cumpleaños y aniversarios)

- **Notificación** (casilla, apagada de serie): sin nombres, para que no salgan en la pantalla de bloqueo
  («Hoy: 2 cumpleaños, 1 aniversario y 1 incorporación en su día 90.»); tocarla abre Personas. BCN Radar no tiene
  servidor, así que no puede avisar a una hora fija: **Chrome o Edge** despiertan la app **instalada** más o menos
  una vez al día (sincronización periódica) y el service worker mira lo que la app dejó preparado para ese día (los
  próximos 60 días, al abrirla y cada vez que cambian los datos). Una notificación por día, como mucho. En iPhone y
  en otros navegadores no se puede: la casilla lo dice y se queda sin marcar.
- **Añadir a Outlook**: todos los cumpleaños y aniversarios (en la compañía y en el hotel; si coinciden, solo el
  de la compañía) como **eventos que se repiten cada año**, a las 9:00,
  15 minutos, con aviso a esa hora (sin el año de nacimiento). Se recuerda en este dispositivo cuáles has añadido:
  la siguiente vez el botón dice «Añadir los nuevos · N» y solo van esos. Si cambias una fecha, el evento sale
  como nuevo: borra el antiguo en Outlook.

**Fechas «Desde» de carga:** una carga desde Excel sin «Desde» pone la fecha del día. Si una misma fecha la
comparten **5 o más personas**, se toma como fecha de carga y no cuenta para los 90 días ni para los aniversarios
(si no, todas saldrían como nuevas). **Ajustes → Datos** dice cuáles son, para corregirlas en la columna «Desde»
del Excel de Personas.

## Registrar una visita

Una visita es una interacción de tipo **Visita** de ese hotel, con la fecha y la hora de ahora. **Una visita es solo
una visita**: estar en el hotel, sin personas ni «¿Qué necesita?» (eso va en las interacciones de ese día); se le
pueden añadir notas («Lo que has visto en el hotel…») y tareas. **Una por hotel y día.** Tres maneras:

- **Aviso al llegar:** si la app ve que estás en un hotel (a menos de 250 m) y hoy no tiene visita, pregunta
  «Estás en Hotel Alfa · ¿Registrar la visita de hoy?» con **Registrar visita** y **Ahora no**. Una vez por hotel
  y día: con «Ahora no» no vuelve a preguntar hoy por ese hotel. Necesita la ubicación del hotel guardada y el
  permiso de ubicación, y **solo funciona con la app abierta** (una web no puede vigilar la ubicación cerrada):
  el aviso sale al abrirla, o al volver a ella, estando allí.
- **Botón «Registrar visita»:** con un hotel elegido y sin visita hoy. En el móvil, encima de «+ Interacción»;
  en el ordenador, en el selector de hotel. Desaparece en cuanto la registras.
- **Una visita olvidada:** «+ Interacción», tipo **Visita** y, en «Cambiar», otra fecha. Con Visita desaparecen
  «Con quién» y «¿Qué necesita?» (si habías marcado a alguien, no se guarda; volviendo a otro tipo sigue ahí) y,
  con «Todos», se despliega el hotel para elegirlo. Si ese hotel ya tiene visita ese día lo avisa («Hotel Alfa ya
  tiene visita el 20 dic · **Ver**») y no deja guardar otra (tampoco al editar).

Al registrarla sale un aviso con **Deshacer** y el selector pasa a «Visita hoy». Si ya hay una visita hoy
en ese hotel, ni aviso ni botón.

**Al abrir una visita**, el bloque **«Ese día en el hotel · N interacciones»**: todo lo registrado en ese hotel ese
día, por hora y con el formato de la lista (semáforo y pendientes incluidos), y encima **«Viste a 6 personas»** con
sus avatares (y su bolita). Tocando una se abre (en el móvil, encima de la visita: «Volver» regresa a ella). En la
lista de Interacciones la visita se lee «Visita a Hotel Alfa · 4 interacciones ese día». Las visitas de antes que
ya traían personas las conservan, y al editarlas se pueden quitar.

## Registrar una interacción

Una sola pantalla, pensada para apuntarla en plena conversación, con **Guardar** siempre a la vista abajo:

- **Arriba, una línea:** «Hotel Alfa · hoy, 20:56 · **Cambiar**». Cambiar despliega fecha, hora y hotel. Con
  Todos, el hotel lo pone la primera persona que marques.
- **Tipo:** **Individual** (marcado de serie), **Briefing**, **Grupal** y **Visita** (en un centro de operaciones, sin Visita).
- **Con quién:** las personas marcadas suben arriba como chips (con su ✕); debajo, un buscador (por nombre o
  puesto, sin tildes) y una lista compacta con nombre y puesto. Desde la ficha de una persona, o su botón
  **Interacción**, ya viene puesta y la lista queda plegada tras «+ Añadir a alguien más».
- **¿Qué necesita?** (opcional; con varias personas, para todas): Todo en orden · Seguir de cerca · Necesita apoyo. Ver «Seguimiento de personas».
- **Nota** (opcional), en la misma pantalla.
- **Tareas**, plegadas tras **+ Añadir tarea**: qué hay que hacer y para cuándo (**Sin fecha**, de serie;
  **Mañana**, **1 semana**, **1 mes** u **Otra**, con calendario). Con **+ Otra tarea** se añaden más; las
  anteriores se quedan en una línea (tocándola se abre otra vez) con su ✕. Una sin texto no se guarda. Intro en
  una tarea no guarda la interacción. Las tareas no tienen responsable.
- **Asunto** (opcional), entre «Con quién» y la nota. Vacío, se pone solo («Individual con Marta Soler», «Briefing
  con Lola Gil y 3 más»), y eso es lo que propone el campo mientras eliges.
- Al guardar, un aviso «Interacción guardada · 2 tareas» con **Ver**, que la abre.

En la lista de **Interacciones**, debajo del asunto: el hotel (con Todos), con quién y su puesto («Lola Gil · Jefa
de cocina»; con varias, «Lola Gil (Jefa de cocina), Jordi Puig (Director de RRHH)», en dos renglones como mucho
y después «y N más»). Va por fechas, con separadores (**Más adelante**, **Esta semana**, **La semana pasada** y
después el mes: «Noviembre», «Diciembre de 2025»), y en cada una el día («jue 17»). Con un hotel elegido, una
visita o un briefing sin asunto ni personas dicen solo «Visita» o «Briefing», sin repetir el hotel.

**Buscar:** encima de la lista, un buscador que mira el asunto, las notas, las tareas, las personas, su puesto, el
tipo y el hotel, sin tildes ni mayúsculas (con varias palabras, tienen que estar todas). Busca en el hotel elegido,
con **Buscar en todos los hoteles** para ampliar. Lo encontrado sale resaltado y, si está en una nota o una tarea,
se ve el trozo («Nota: …de los **turnos** de verano…»).

**Añadir a Outlook:** en una tarea con fecha prevista, el botón **Añadir a Outlook** crea un evento a las **9:00**
de ese día, de **15 minutos** y con **aviso** 15 minutos antes. Título: la tarea; descripción: el hotel, con quién y
de qué interacción viene. En el ordenador se descarga un `.ics` (al abrirlo, Outlook lo guarda). En el móvil
se elige: el `.ics` (Outlook o el calendario del teléfono) o **Outlook web** con el evento ya relleno.

**Tipos antiguos:** One-to-one, Llamada y Videollamada se ven como **Individual**, y Reunión y Otro como **Grupal**. No se
reescribe ningún dato: solo cambia cómo se ven (y, al editar una, ya se guarda con el tipo nuevo). El Excel acepta
también los nombres antiguos.

**Puestos en mayúsculas** (como vienen de algunos Excel): «HOUSEKEEPING MANAGER» se ve «Housekeeping manager». Las
siglas sin vocales se quedan (RRHH, SSTT, F&B) y lo escrito con mayúsculas y minúsculas no se toca. Solo cambia cómo
se ve: el dato guardado es el mismo.

## Ficha de una persona

Se abre para **leer**; el **lápiz** de arriba (junto a la papelera) muestra nombre, contacto y «Para recordar» para
cambiarlos (se guardan solos; **Hecho** vuelve). De arriba abajo:

- **Cabecera:** iniciales, nombre (con ★ si es persona clave), puesto y departamento, y su hotel con desde cuándo
  (si está en varios, sus puestos y hoteles; en sus primeros 90 días, «día 32 de 90»), su cumpleaños (día y mes,
  sin edad), su antigüedad («En la compañía desde dic 2016 · 10 años») y, si es esta semana,
  su cumpleaños y sus aniversarios. Debajo, el **último contacto**, en verde si está dentro de su umbral (90 días; 30 la
  dirección) y en mostaza si se ha pasado o no hay ninguno, con el umbral al lado, y lo último marcado en
  **«¿Qué necesita?»** y cuándo (sin nada si ya caducó).
- **Interacción**, y **Correo** y **Llamar** si en Contacto hay un correo o un teléfono (en el móvil, como iconos).
- **Para recordar**, en una tarjeta (si está vacío, «+ Añade lo que conviene recordar»).
- **Pendiente:** las tareas abiertas de las interacciones en las que ha estado.
- **Interacciones**, como línea de tiempo: fecha, tipo (con su color), lo marcado en «¿Qué necesita?», asunto y de qué fue: el primer párrafo de la nota o, sin nota, la primera tarea («Tarea: Revisar su plan de formación (y 1 tarea más)»). Se ven 8 y
  «Ver las N».
- **Hotel y puesto**, plegado al final (abierto si ahora no está en ningún hotel): Cambiar, Ya no está aquí,
  Añadir otro hotel y el histórico.
- **Todo lo de esta persona**, al final: un documento con todo lo que la app guarda de ella (datos, «Para
  recordar», puestos, interacciones con sus notas, tareas y lo marcado en «¿Qué necesita?»), sin los nombres de los
  demás, para imprimir (o PDF) o copiar. Es lo que pide el derecho de acceso del RGPD.

## Reportes

El icono del **documento con barras**, arriba junto a la ruedecita (en el móvil ocupa el sitio de tu inicial, que
pasa a **Ajustes → General**), abre cuatro reportes, en pestañas: **A hoy · Semanal · Mensual · Género**. Todos con
vista previa, el ámbito (todos los hoteles o uno; de serie, el elegido), **Imprimir o PDF**, **Copiar texto** (para
pegarlo en un correo o en Teams) y, en el móvil, **Compartir**:

| Reporte | Periodo | Qué sale de serie | Se puede añadir |
|---|---|---|---|
| **A hoy** | Hoy, sin flechas (y el año, del 1 de enero a hoy) | El hotel (quién lo dirige, última visita, cobertura a hoy); con todos, **el tablero**: una fila por hotel con la barra de días sin visita (la raya, 15), el anillo de cobertura y las vencidas, lo más urgente arriba · ánimo · personas, cada una con su bolita del semáforo y sus iniciales (clave sin contacto, a quién te toca ver, primeros 90 días en una pista con las marcas 30/60/90, aniversarios de los próximos 30 días en una tira; las listas largas, cortadas con «y N más») · lo pendiente (lo vencido por antigüedad: menos de 7 días, de 7 a 30 y más de 30, con la barra de días de retraso; y lo que está por vencer) · indicadores en **tarjetas** (último dato cargado, barra frente al objetivo, línea de 12 meses, total BCN y el año) · el año hasta hoy (visitas, interacciones y personas, y 12 barras, una por mes) | — |
| **Semanal** | De lunes a domingo, con flechas ‹ › (de serie, la de hoy) | Cifras (visitas, interacciones y personas distintas; los 7 días en casillas, de más o menos color según las interacciones y con un punto el día de visita; con todos, los hoteles que has tocado y, tachados, los que no) · visitas (qué hotel y qué día) · por hotel (la visita y a quién viste, cada persona con el color de su semáforo; los hoteles sin tocar, al final) · tareas hechas y vencidas (con sus días de retraso) · ánimo · lo que viene la semana próxima, **día a día** (tareas, días 30/60/90 y aniversarios) · lo que dicen los datos de la semana | Lista de interacciones con su asunto |
| **Mensual** | Un mes, con flechas ‹ › | **El titular del mes** y las cifras con ▲▼ y las barritas de sus 6 últimos meses · las visitas en **un calendario** (cada día, de más o menos color según las interacciones; con un marco, los de visita) y qué hotel qué día, con la racha más larga sin visitas · por hotel y tareas, como en el semanal · cobertura por hotel (barra con la raya del 50 % y máximo de días seguidos sin visita; lo peor arriba) · indicadores del mes en tarjetas con 12 meses frente al objetivo · ánimo · lo que viene el mes próximo · lo que dicen los datos del mes | Personas clave sin contacto, frente a su umbral · lista de interacciones |
| **Género** | Hoy, sin flechas | El número (% de mujeres frente al **objetivo**, de serie 40 %, con su barra y la marca del objetivo) · pirámide por nivel (dirección de hotel y jefaturas; con 5 o más en cada uno, el embudo de jefaturas a dirección) y los departamentos en barras, de más mujeres a más hombres · pirámide por años en el puesto · por hotel (el total BCN arriba, contando a cada persona una vez) · tu atención por género, en espejo (interacciones por persona en 90 días, vistas a tiempo y quién te preocupa) · lo que dicen los datos | — |

- **Qué necesita el equipo** (el semáforo de «¿Qué necesita?», solo las marcas sin caducar), en A hoy, semanal y
  mensual, marcado **Solo para ti**, en gráficos:
  - **Índice del equipo** de 0 a 100 sobre las personas con semáforo (todo en orden 100, seguir de cerca 50,
    necesita apoyo 0; con menos de 5 personas marcadas, ni índice ni reparto), con ▲▼
    frente al fin del mes anterior (A hoy y mensual) o a la semana anterior, su línea de 8 semanas, el reparto y qué
    parte del equipo tiene semáforo (el resto, sin marcar).
  - **Semáforo por hotel** (con todos, en A hoy y en el mensual): una barra por hotel con su reparto y su índice; lo
    que más preocupa, arriba.
  - **El equipo en bolitas** (A hoy): una por persona, de su color (hueca, sin marcar), con un aro la persona clave y
    un punto quien está en sus primeros 90 días; con todos, una fila por hotel; con uno, por departamento. Al pasar
    por encima, quién es.
  - **8 semanas, hotel a hotel** (mensual con todos): mapa de calor del índice de cada hotel al acabar cada semana.
  - **Lo que dicen los datos** (A hoy) y quién necesita apoyo (en un periodo pasado, quién lo necesitaba al acabar).
    En pantalla, con nombres; al copiar, compartir o imprimir, sin ellos («3 personas necesitan apoyo — 2 en Hotel
    Alfa»).
  - **Copiar** en la cabecera de la sección: copia solo esta sección, con bolitas 🟢🟡🔴⚪, para pegarlo en WhatsApp o
    en Teams. El botón no sale al imprimir.
  - Se apaga en «Configurar».
- **Lo que dicen los datos** (ánimo, género, semanal y mensual) y **el titular del mes**: frases que salen de **reglas
  fijas** sobre tus datos, calculadas en el dispositivo. Sin inteligencia artificial y sin conexión: nada sale de la
  app y, con los mismos datos, salen las mismas frases. Cada regla habla solo si hay algo que decir y con datos
  suficientes; van por orden de importancia (como mucho 5, y 6 en género). Si ninguna salta, «Nada que destacar».

  | Ánimo | Género |
  |---|---|
  | Alguien lleva 14 días o más en «necesita apoyo» sin que hayáis vuelto a hablar (si es clave, «Te toca») | Techo de cristal: 10 puntos o más de mujeres en jefaturas que en dirección (o al revés) |
  | Un hotel concentra la mitad o más de quien necesita apoyo (al menos 2) | Hoteles sin ninguna mujer en la dirección |
  | Hoteles con 5 personas o más y ningún semáforo | Departamentos segregados: 80 % o más de mujeres, o 20 % o menos |
  | El departamento más tocado: 5 o más con semáforo y el 60 % en seguir de cerca o necesita apoyo | Las altas de los últimos 12 meses frente al objetivo |
  | Los nuevos (primeros 90 días) o la dirección frente al resto: 15 puntos de índice o más | Ves menos a mujeres o a hombres: 25 % menos interacciones por persona |
  | Semáforos de hace más de 90 días | Personas sin género indicado |

  | Semanal | Mensual |
  |---|---|
  | Hoteles con más de 15 días sin visita (y esta semana tampoco) | Hoteles sin ninguna visita en el mes («de momento», si está en curso) |
  | Un hotel se lleva el 40 % o más de la semana (con 6 interacciones o más) | Dos hoteles se llevan el 60 % o más de las visitas (con 5 visitas o más y 4 hoteles o más) |
  | A cuántas personas clave viste y quién está fuera de su umbral (con 2 clave o más) | Un indicador que empeora 3 meses seguidos, en un hotel o en el total BCN |
  | Tu mejor semana en 2 meses (personas distintas, frente a las 8 anteriores) o una semana tranquila (la mitad o menos de tu media) | El mejor dato del año de un indicador |
  | 3 tareas vencidas o más | Tu mes con más personas distintas de los últimos 6 |
  | | Hoteles por debajo del 50 % de cobertura |

  **El titular del mes** sale de las mismas cifras: si las visitas suben o bajan un 20 % o más frente al mes anterior
  (con 3 o más), «Un mes de mucha calle» o «de más despacho»; si no, lo mismo con las interacciones (con 5 o más); si
  no, «Un mes de N visitas y N interacciones con N personas distintas». Con todos, añade el hotel que se queda sin
  visita («todavía no has ido a…», si el mes está en curso). El color, solo en la cifra.

- **Género:** solo cifras y gráficos, ningún nombre. Mujeres en terracota y hombres en azul (se distinguen también
  con daltonismo, en claro y en oscuro). Con menos de 5 personas con género indicado, el % no se da (sale «—» o
  «solo 4 con género»; en «Vistas a tiempo», «2 de 3»); por debajo del objetivo, en rojo. El % es sobre quien tiene el género indicado; cuántas no lo tienen sale aparte.
  El género se pone en la ficha (lápiz) o en la columna **Género** del Excel de Personas, y nunca se deduce del nombre.
  «Tu atención por género» también va marcado **Solo para ti**.
- **Configurar** enseña las secciones de cada reporte con su casilla (y, en el de género, el objetivo). Se guarda solo
  y **viaja al sincronizar** (cada casilla por separado: dos dispositivos que cambian casillas distintas se juntan sin
  conflicto). **Volver a lo de serie** lo deja como venía.
- Solo cuenta lo que ya ha pasado: una interacción con fecha de mañana no es visita ni contacto. El periodo en curso
  sale como «en curso, hasta hoy» y no se puede ir más allá. Las vencidas son las de a día de hoy.
- Recuerda el último reporte que viste (quien venía del antiguo resumen de hotel abre «A hoy»).
- **Imprimir o PDF** imprime solo la hoja del reporte, en blanco y con los gráficos en color; en el diálogo de
  imprimir, «Guardar como PDF». El PDF propone un nombre con el reporte y el periodo.
- **Logo de la marca:** con un hotel elegido, el de su marca sale arriba a la derecha, en su placa blanca; la placa
  toma la forma del logo (cuadrado o alargado). Va en la vista y en lo que se imprime o se guarda en PDF; con todos
  los hoteles, o si la marca no tiene logo, no sale. El texto copiado o compartido sigue siendo solo texto.

## La 1.0

Con la 1.0, BCN Radar deja de estar en construcción. Para celebrarlo:

| Qué | Cuándo sale | Qué hace |
|---|---|---|
| **El estreno** | La primera vez que abres la 1.0 (una vez por dispositivo; quien empieza de cero no lo ve) | El radar barre la pantalla y enciende tus hoteles, colocados según su ubicación (los que no la tienen, en el anillo de fuera; el centro de operaciones es el punto del centro). Luego el «1.0», confeti y tres botones: tu año, cómo hemos llegado aquí y cerrar. Con las animaciones apagadas, todo quieto y sin confeti |
| **Tu año en BCN Radar** | En **Reportes → ⭐ Tu 2026** y en Ajustes → Datos. Se abre solo una vez al año, del 15 de diciembre en adelante, si el año tiene 10 apuntes o más | Pantallas a pantalla completa que se pasan tocando (izquierda, atrás; derecha, adelante), deslizando o con las flechas del teclado. En diciembre, el año que acaba; el resto del año, el anterior; con flechas en la portada para ver otros años |
| **Cómo hemos llegado aquí** | Ajustes → Datos y el estreno | De la 0.1 a la 1.0, por días: 35 versiones en 5 días, 18 grandes pasos |
| **El sello 1.0** | Ajustes → Datos, el pie de los reportes («BCN Radar 1.0 · fecha · firma») y la tarjeta del año | Y un huevo de pascua: **cinco toques seguidos en la versión** repiten el estreno |

Las pantallas del año, cada una solo si hay algo que contar:

| Pantalla | Qué cuenta |
|---|---|
| Portada | El año, hasta hoy si está en curso, y desde cuándo usas la app |
| Números | Visitas, interacciones, personas distintas y días con algo apuntado (y la media por semana) |
| El hotel que más pisaste | El primero y los cinco con más visitas; cuántos de tus hoteles visitaste |
| Tu mejor mes | Barras de enero a diciembre (con dos meses o más con datos) |
| Tu día | El día de la semana con más apuntes y tu franja horaria (con 10 apuntes con hora) |
| De hotel en hotel | **≈ km en línea recta** entre los hoteles visitados un mismo día, en el orden de sus horas. Es aproximado: la calle nunca va recta. Y cuántas veces la Diagonal (11 km) |
| Con quien más hablaste | **Solo para ti**: la persona con más conversaciones y las dos siguientes (con dos o más). No sale en la tarjeta |
| Tareas | Las cerradas en el año, las pendientes y las vencidas |
| Tu termómetro | **Solo para ti**: semáforos marcados, el reparto y el índice de ánimo de hoy frente al de tu primer mes con semáforo |
| El indicador del año | El indicador del total BCN que más ha mejorado, del primer mes con dato al último, con su línea |
| La tarjeta | Una imagen de 1080 × 1350 para compartir (o se descarga como `BCN-Radar-2026.png`): cifras, hotel más visitado, mejor mes, día favorito y km. **Nunca lleva nombres de personas.** Debajo, la copia de seguridad: en el dispositivo y el archivo para OneDrive |

Todo se calcula en el dispositivo con tus datos: sin conexión y sin que salga nada de la app.

## Ajustes

La **ruedecita** de arriba abre **Ajustes**, con seis secciones (en el móvil, tres arriba y tres debajo):

| Sección | Qué hay | Se abre también desde |
|---|---|---|
| **Sincronizar** (la de serie) | Exportar, importar, conflictos | El indicador 🟢🟠🔴 de arriba |
| **Cargas masivas** | Plantillas y subir Excel, últimas cargas | «Cargarlos desde Excel» |
| **General** | Tu nombre (con tu inicial), este dispositivo, cumpleaños y aniversarios (la notificación y «Añadir a Outlook») y marcas | Tu inicial, arriba (en el ordenador) |
| **Privacidad** | La contraseña del archivo, el PIN, cuánto vale cada marca de «¿Qué necesita?», el aviso de datos delicados, la limpieza y la revisión anual, lo que hace la app sola y la ficha del tratamiento. Ver «Privacidad» | La tarjeta de la revisión anual en Personas |
| **Apariencia** | Tema, tamaño de letra, densidad, fotos de los hoteles, color y animaciones | |
| **Datos** | Fechas «Desde» de carga (si las hay), copias de seguridad, almacenamiento, empezar de cero y «Acerca de BCN Radar» (el sello 1.0, la versión, «Cómo hemos llegado aquí» y tu año) | |

### Apariencia

Todo se aplica al momento y es **de este dispositivo** (no viaja al sincronizar: en el móvil puedes querer la letra
más grande que en el PC). **Volver a lo de serie** lo deja todo como venía.

| Ajuste | Opciones (la primera, de serie) | Qué cambia |
|---|---|---|
| **Tema** | Automático · Claro · Oscuro | Automático sigue al teléfono o al ordenador |
| **Tamaño de letra** | Normal · Grande · Muy grande | Todo el texto, un 12 % o un 25 % más grande (la barra de arriba se queda igual, para que quepa) |
| **Densidad** | Compacta · Cómoda | Más aire en las listas (personas, interacciones, tareas, hoteles) |
| **Fotos de los hoteles** | Con foto · Solo el nombre | Sin fotos en el selector de hotel ni en la lista de hoteles |
| **Color** | Teja · Oliva · Azul · Granate | La barra de arriba, los botones principales y lo marcado. Contraste comprobado en claro y oscuro |
| **Animaciones** | Sí · No | Sin animaciones, las pantallas cambian de golpe (también al deslizar entre pestañas) |

## Personas en varios hoteles (cluster)

Alguien puede tener **varios puestos a la vez, uno por hotel**: un cluster manager de dos hoteles, o dos
departamentos en dos hoteles distintos.

- **Ficha de la persona → Hoteles y puestos:** todos sus puestos abiertos, cada uno con **Cambiar** (cierra ese
  y abre el nuevo) y **Ya no está aquí** (cierra solo ese). **Añadir otro hotel** suma uno sin cerrar ninguno.
- **Dónde sale:** en cada uno de sus hoteles (Personas, «A quién te toca ver», al registrar una interacción),
  con su puesto en ese hotel y «también en …». Con Todos, una sola vez: «Cluster manager · Hotel Alfa, Hotel Beta».
- **Dirección:** «Director/a de cluster» y «Cluster general manager» son la dirección de cada uno de sus hoteles
  (salen en «Dirige» y su umbral es de 30 días). Un cluster de un departamento («Cluster HR manager»…), no: 90 días.
  Una interacción con esa persona cuenta en cualquiera de sus hoteles; los días sin visita siguen siendo por hotel.
- **Borrar un hotel:** quien está además en otro hotel solo pierde este, aunque marques «Borrar también a esas
  personas»; la confirmación dice dónde sigue.
- Si deja uno de sus hoteles, sale en «Antes en este hotel» de ese, con «ahora en …».

## Centro de operaciones

Un tipo de hotel para lo que no es un hotel que se visita (la oficina desde la que se coordina todo). Se elige en
la ficha, arriba del todo: **Tipo → Hotel · Centro de operaciones**.

| | Hotel | Centro de operaciones |
|---|---|---|
| Lista para elegir | Por foco y días sin visita, con distancia | **Siempre el primero**, con su icono si no tiene foto y «Centro de operaciones» debajo |
| Visitas | Aviso al llegar, botón «Registrar visita», días sin visita | **No se visita**: ni aviso, ni botón, ni «Sin visitas»; no cuenta en «más de 15 días» ni ofrece el tipo «Visita» |
| Foco | Casilla «Hotel foco» | No hace falta: ya va siempre primero |
| Ubicación | «Estoy aquí», coordenadas, «Cómo llegar» | No tiene (si tenía una, se guarda por si vuelve a ser hotel) |
| Personas, interacciones, umbrales | Igual | Igual (90 días; 30 con la dirección, que sale como «Dirección del centro») |
| Indicadores | Suma en el total BCN | Igual: suma como un hotel más |
| Excel (columna **Tipo** de la hoja Hoteles) | «Hotel» (vacío también: o lo que ya tenía) | «Centro de operaciones» |

## Cada hotel con su cara

- **Foto del hotel:** se sube desde su ficha (lápiz en la lista de hoteles). Se reduce en el propio dispositivo a
  unos **200 KB** y se elige el encuadre (arriba, centro o abajo). Sale en el selector de hotel y en la lista.
  Sin foto, un dibujo con los colores de la app.
- **Logo de la marca:** una vez por marca (unos **30 KB**), sobre una placa blanca que se ve igual en claro y en
  oscuro. Sale en los **reportes de sus hoteles** (arriba a la derecha, también al imprimir o en PDF). Se sube desde
  el propio hotel o desde **Ajustes → General → Marcas**, donde también se añaden, se renombran (cambia en todos sus
  hoteles) y se borran. La marca se reconoce por el nombre, sin tildes ni mayúsculas.
- **Quién dirige el hotel** sale solo, a partir del puesto en Personas; con ubicación guardada, **Cómo llegar**.
- **Personas con un hotel elegido:** «A quién te toca ver» (quien pasa del umbral o no tiene ninguna interacción),
  la dirección destacada (para apuntar algo con ella, el botón **Interacción** de abajo o el de su ficha), los jefes y, plegado, **Antes en este hotel**.
- Fotos y logos viajan en el archivo de sincronización; si chocan, se eligen viéndolos. **Nunca están en el código**:
  el repositorio es público, así que cada imagen la subes tú y se queda en tus dispositivos.

## Indicadores

Un dato al mes por hotel e indicador (provisional, con su fecha de corte, o de cierre). El **total de Barcelona**
no se calcula: se carga como un hotel más, con el código **BCN**.

- **Barrita del hotel** (arriba de la pestaña, con un hotel elegido): cada indicador visible con su valor y tres
  comparaciones: **vs mes anterior**, **vs total BCN** y **vs objetivo** (✓ cumple / ✗ no cumple). Verde es bueno y
  rojo malo según el indicador sea mejor si baja o si sube; siempre con flecha o ✓/✗, nunca solo color. Tocar una
  tesela baja hasta ese indicador.
- **Pestaña Indicadores con «Todos» los hoteles:** una tarjeta compacta por indicador:
  - arriba, el **total BCN** en grande con sus chips (**vs mes anterior** y **objetivo**: ✓ lo cumple / ✗ no) y, al
    lado, su **evolución de 12 meses en una línea con bolitas** (verde si ese mes cumplió el objetivo, terracota si
    no; el objetivo, en discontinua; la última bolita, el mes elegido). Sin total BCN cargado: «sin cargar» y sin
    línea vacía;
  - debajo, **por hotel, una línea cada uno** (foco primero, luego por nombre): nombre (los largos, en dos líneas),
    una **barra** sobre la misma escala que los demás (desde cero), su valor y la variación vs mes anterior. La barra
    es **verde si cumple el objetivo y terracota si no**; el objetivo (discontinua) y el total BCN (gris) van como
    marcas. Arriba, «**3 de 4 en objetivo**». Tocar un hotel lo elige;
  - los hoteles sin dato del mes, en una línea («Sin dato en nov: …»; el centro de operaciones sin dato no se nombra).
- **Lo que no tiene ningún dato en el mes** (ni de un hotel ni el total) no ocupa una tarjeta llena de guiones: va
  al final, en «Sin datos en nov 2026», como etiquetas. Si falta el total BCN del mes, un aviso arriba con «Cargar».
- **Con un hotel elegido:** solo ese hotel, y en el gráfico el hotel, el total BCN en gris y el objetivo.
- **Arriba, en una fila:** el mes con sus flechas, **Mes / Acumulado** (en un móvil estrecho, «Acum.») y el botón
  de opciones, con **Visibles / Todos** y el **Catálogo** (con «Todos» elegido, el botón lo dice: «Todos · 11»). Si
  el mes es de cierre o provisional, sale en la línea de arriba, junto al hotel.
- **Mes / Acumulado** (del año): en el acumulado el gráfico va de enero al mes elegido. **Visibles / Todos**:
  los visibles son los que marcas en el catálogo (también los de la barrita).
- **Catálogo:** todos los indicadores; si se ven, cómo se acumulan (**se suman**, **media** o **dato de cierre**,
  el del último mes), si es mejor que suban o bajen, el **objetivo, común para todos los hoteles** (mensual si se
  suma: en el acumulado, por los meses que van) y la definición. Se guarda solo y viaja al sincronizar.
- Las diferencias van en **pp** (puntos porcentuales) en los %, y en su unidad en el resto (días, pts, k€).
  Personas y euros (vacantes, bajas largas, coste social, presupuesto) son sumas: el total BCN no se compara con un
  hotel ni con el objetivo, que es por hotel. La desviación del coste social se recalcula con coste y presupuesto.

## Carga desde Excel

**Ajustes → Cargas masivas.** Para dar de alta o poner al día muchas cosas de golpe.

- **Plantillas:** Hoteles, Personas, Marcas, Catálogo de indicadores, Datos de indicadores, Interacciones (con su
  hoja de Tareas) y **Todo en un archivo**, con listas desplegables donde toca y una hoja **Instrucciones** que
  explica cada columna. Las columnas en gris son para orientarte (salvo el **ID app**, que no se toca). Dos formas:
  - **Con tus datos** (de serie): todo lo que tienes ahora, para **editarlo en el Excel y subirlo**: lo que cambies
    se sobrescribe y lo que añadas se da de alta. Cada fila se reconoce por su **ID app** (personas, interacciones y
    tareas) o por su código (hoteles, catálogo, hotel + mes en los datos de indicadores). Los datos de indicadores
    traen lo cargado (una fila por hotel y mes, con su estado y su corte) más el mes en curso para rellenar.
  - **Vacías**: solo los títulos de las columnas, para dar de alta desde cero.
- **Subir Excel** (`.xlsx` o `.csv`; el `.xls` antiguo no: guárdalo antes como `.xlsx`). Cada hoja se reconoce por
  su nombre o, si no, por sus columnas, así que se pueden juntar varias en un archivo.
- **Vista previa antes de guardar nada:** por hoja, cuántas filas entran nuevas, cuántas cambian, cuántas siguen igual
  y cuántas se rechazan, **con la fila y el motivo**. **Aplicar la carga** guarda todo de una vez (o nada), después
  de una **copia de seguridad**, y queda en «Últimas cargas».
- **Nunca borra nada.** Quitar una fila del Excel no la borra de la app. Una celda vacía deja lo que hubiera; para
  vaciar un campo de texto, un guion (-). Subir dos veces el mismo archivo no duplica: sale «sin cambios».
  Si una misma fila aparece dos veces en el archivo, no entra ninguna de las dos.

Reglas por tipo:

| Hoja | Se reconoce por | Qué hace |
|---|---|---|
| Marcas | nombre | Solo crea las que faltan (también se crean al escribirlas en Hoteles). Los logos, en la app |
| Hoteles | código (número) | Alta o actualización, con su tipo (Hotel o Centro de operaciones). BCN no es un hotel. La foto, en la app |
| Personas | **ID app** o, si no hay, el nombre exacto (sin tildes ni mayúsculas), **y el hotel** | **Una fila por persona y hotel**: la misma persona en varias filas con hoteles distintos son varios puestos a la vez (cluster). Si el nombre coincide con dos personas, se rechaza y pide el ID. En un solo hotel, cambiar hotel o puesto cierra el anterior (queda en el historial) y abre el nuevo en «Desde». Con varios hoteles, cada fila toca solo el de su hotel; para sumarle uno nuevo tienen que estar las filas de los que ya tiene (si no, se rechaza: no se sabe si es un cambio o uno más). **Fecha de salida** cierra el puesto de esa fila sin borrar a nadie. **Clave**: Sí o No; **Género**: Mujer, Hombre u Otro (también femenino o masculino; otra cosa avisa y no se pone); **Fecha de nacimiento** y **Antigüedad en la compañía**: dd/mm/aaaa (una fecha que no existe, futura o, la antigüedad, anterior a su nacimiento avisa y no se pone); **Para recordar**: el texto de la ficha. Vacías, no cambian; un guion (-) vacía el contacto, «Para recordar», el género, la fecha de nacimiento o la antigüedad |
| Catálogo | código | Visible, acumulado, mejor si, objetivo y definición. Un código nuevo da de alta **un indicador propio**. No se borran: Visible = No. Un guion (-) quita el objetivo o vuelve a la definición de serie |
| Datos de indicadores | código de hotel (o BCN) + mes | Una columna por indicador. Provisional (con fecha de corte) o cierre. Un cierre sustituye al provisional; un provisional no toca un mes cerrado ni un corte más antiguo. El mismo valor no cambia nada (salvo cerrar un provisional). Corregir un cierre es volver a cargarlo: el valor anterior queda en el historial. La desviación no se carga: se calcula |
| Interacciones y Tareas | **ID app** o, si no hay, fecha, hora, hotel, tipo y asunto | Con **ID app**, se sobrescribe lo que cambies (fecha, hotel, tipo, asunto, personas, «¿Qué necesita?», la nota si tiene una sola; en las tareas, descripción, fechas y estado, sin que haga falta la hoja de Interacciones); un guion (-) vacía el asunto, las personas, el semáforo o la fecha prevista. Sin ID app, es un alta (y si ya existe igual, «Ya la tenías: no se toca»). Tipo: Individual, Briefing, Grupal o Visita (también los antiguos: One-to-one, Llamada y Videollamada entran como Individual; Reunión y Otro, como Grupal). Las personas, por nombre separadas por «;»: si una no existe, la fila se rechaza. **¿Cómo lo ves?**: Bien, Regular o Me preocupa, para todas sus personas (otra cosa avisa y se carga sin él). **Una visita es solo una visita**: si trae personas o «¿Qué necesita?», se carga sin ellos y lo dice; una segunda visita al mismo hotel el mismo día se rechaza. Las tareas se enlazan con su interacción por la columna Ref |

Los datos de indicadores no se editan a mano en la app: se corrigen volviendo a cargarlos. Al sincronizar, dos
versiones del mismo dato nunca son un conflicto: gana el cierre y, si no, el corte más reciente; la otra va al historial.

## El hotel en el que estás

El hotel elegido en el selector **filtra todo**: sus personas, sus interacciones, lo pendiente, sus indicadores
y el contador de la pestaña. Con **Todos** se ve todo.

- **Automático:** si el hotel tiene su ubicación guardada y has dado permiso de ubicación, al abrir la app
  (y al volver a ella tras unos minutos) se elige el hotel en el que estás, **solo si estás a menos de 250 m**.
  Si no estás en ninguno: **Todos**. El selector y la lista lo dicen («Estás aquí»).
- **A cuánto está cada hotel:** en la lista. Al abrirla, con el permiso ya dado, mira dónde estás sin preguntar.
  Si no lo sabe, arriba de la lista sale **Ver a cuánto está cada hotel** (ahí sí pide permiso la primera vez).
- **Manual:** elige otro hotel (o **Todos**) en la lista cuando quieras. Se respeta hasta que llegues a un hotel
  distinto. El botón de ubicación (al lado del selector con Todos, o arriba en la lista) vuelve al modo automático.
- **Guardar la ubicación de un hotel:** ficha del hotel → «Estoy aquí: guardar esta ubicación»
  (estando en el hotel) o pega las coordenadas de Google Maps (mantén pulsado el hotel en el mapa y copia
  los números; también vale un enlace de Google Maps).
- **Privacidad:** tu posición no se guarda ni sale del dispositivo; solo se guardan las coordenadas de cada hotel.
  La app no pide permiso de ubicación al abrirse: solo cuando pulsas el botón o guardas la ubicación de un hotel.

## Sincronizar entre dispositivos (PC ↔ móvil)

Todo a mano y con archivos, sin servidores. **Ajustes → Sincronizar** (el indicador 🟢🟠🔴 o la ruedecita) →
**Exportar** / **Importar**.

1. En el dispositivo donde has trabajado, **Exportar**.
   - Ordenador (Chrome o Edge): se abre «Guardar como». Elige la carpeta de OneDrive; la próxima vez la recordará.
   - Móvil: si el sistema lo permite se abre el menú de compartir; elige **OneDrive**. Si no, el archivo va a
     **Descargas** y lo subes a OneDrive desde su app.
   La primera vez pide una **contraseña** (10 caracteres o más) y el archivo sale **cifrado**:
   `bcn-radar_pc_2026-12-19_2215.bcnr`. Sin ella no se puede leer. Ver «Privacidad».
2. En el otro dispositivo, **Importar** y elige el archivo más reciente (el nombre lleva el dispositivo y la fecha).
   La primera vez pide la contraseña; desde entonces, ese dispositivo también exporta con ella. Un `.json` de
   antes de la 1.5 se sigue pudiendo importar, con un aviso para que lo borres de donde lo tengas.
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
  **Ajustes → Datos → Copias de seguridad** puedes descargar cualquiera o **restaurarla** (antes se guarda otra
  del estado actual, así que también se puede deshacer). Se guardan las de los últimos 30 días (10 como mucho).

Estados: 🟢 todo exportado · cambios con una copia reciente: **«Copia · 3 días»**, discreto, del color de la barra
(en el ordenador, «Última copia hace 3 días») · 🟠 cambios y la última copia hace **7 días o más** (o ninguna:
«Sin copia») · 🔴 hay una importación con conflictos por resolver. En Ajustes → Sincronizar, también cuántos cambios
hay desde entonces. En un móvil estrecho, arriba queda el icono de BCN Radar sin el nombre, para que quepa.

## Borrar

- **Hotel, persona, interacción, nota y tarea** se borran con la **papelera** de la cabecera de su ficha.
- Antes pregunta, y dice **qué se lleva por delante**: un hotel, sus interacciones (con sus notas y tareas), sus
  datos de indicadores y los puestos en él (las personas se quedan sin hotel, salvo que marques **Borrar también
  a esas personas**); una persona, su histórico de puestos (sale de las interacciones en las que estaba, que se
  quedan); una interacción, sus notas y tareas.
- Después, un aviso con **Deshacer** durante 10 segundos lo deja todo como estaba.
- Se borra **de verdad**: de lo borrado solo queda que existió (para que el otro dispositivo también lo borre), sin
  sus datos. Al borrar una persona, dos casillas marcadas de serie: borrar también sus interacciones a solas (con
  sus notas y tareas) y quitarla de las copias de seguridad de este dispositivo.
- Los borrados **viajan** al sincronizar. Si en el otro dispositivo cambiaste lo que aquí borraste, al importar
  pregunta qué se queda.
- **Ajustes → Datos → Empezar de cero** borra todos los datos de este dispositivo (hay que escribir BORRAR).
  Antes guarda una **copia de seguridad** y se queda quién eres; el resto de dispositivos no se tocan.

## Privacidad

**Ajustes → Privacidad** (la app ayuda a cumplir el RGPD; quien decide si el tratamiento es correcto es el DPD de
la empresa):

| | Qué hace |
|---|---|
| **Archivo cifrado** | Lo que exportas va cifrado con tu contraseña (AES-256-GCM, clave con PBKDF2 de 600.000 vueltas), como `.bcnr`. El dispositivo guarda una llave que no se puede sacar, nunca la contraseña. Si la cambias, los archivos viejos se siguen abriendo. Si la olvidas, no hay forma de recuperarla: pon otra y exporta otra vez |
| **Excel «con tus datos»** | Al bajar una plantilla con tus datos, pide una contraseña para ese Excel (cifrado de Office, AES-256): Excel la pide al abrirlo. Al subirlo cifrado, la app la pide. No se guarda |
| **Bloqueo con PIN** | Opcional, de 4 a 8 números: lo pide al abrir y tras 5, 15 o 30 minutos sin usarla. Se guarda una huella, no el PIN. Si lo olvidas, la única salida es borrar lo de ese dispositivo |
| **Huella o cara** | Opcional, encima del PIN, que queda de respaldo. La pide sola al abrir la app o al volver a ella ya bloqueada; si se cancela, están el botón y el PIN. La comprueba el propio dispositivo (WebAuthn: Android, Windows Hello, Touch ID…), que también puede ofrecer su PIN o patrón; la huella y la cara no llegan a la app. Quien pueda desbloquear el dispositivo puede entrar. Como el PIN, evita miradas ajenas, no cifra los datos. Se activa en cada dispositivo, necesita https y va ligada a la dirección de la app |
| **«¿Qué necesita?»** | Cada marca vale 30, 60 (de serie) o 90 días; a los 12 meses se borra sola |
| **Fuera de la app, sin nombres** | Al copiar, compartir o imprimir un reporte, quién necesita apoyo sale como «3 personas necesitan apoyo — 2 en Hotel Alfa»; los grupos de **menos de 5 personas** marcadas no dan índice ni reparto (en pantalla, solo para ti, sí salen los nombres) |
| **Pie confidencial** | Reportes, texto copiado, documentos y Excel llevan «Confidencial · datos personales» |
| **Datos delicados** | Aviso (no bloqueo) si escribes algo de salud, afiliación sindical, religión, orientación sexual, origen étnico, ideas políticas o condenas (art. 9 RGPD). Se puede apagar |
| **Limpieza y revisión anual** | Quien lleva más de 12 meses fuera de todos los hoteles: borrar sus notas y marcas (se queda su histórico de puestos) o borrarla del todo. Una vez al año, una tarjeta en Personas recuerda la revisión; «Revisado hoy» la guarda |
| **Cumpleaños sin año** | Solo día y mes: basta para felicitar y la edad no se sabe |
| **Todo lo de esta persona** | En su ficha: el documento con todo lo suyo (derecho de acceso) |
| **Ficha del tratamiento** | Qué datos, para qué, dónde, cuánto tiempo y cómo se protegen (art. 30), con los plazos de ese dispositivo, para imprimir o copiar y pasársela al DPD, que valida la base jurídica |

Lo hace sola al abrir: borra las marcas de hace más de 12 meses, vacía lo borrado antes de la 1.5, quita el año de
los nacimientos (también en las copias de seguridad) y borra las copias de más de 30 días. La caducidad y el PIN
son de cada dispositivo; la contraseña, la misma en los dos.

## Cuidado con los datos

- **Guardar automáticamente no es sincronizar automáticamente.** Cada dispositivo tiene sus propios datos
  hasta que exportas en uno e importas en el otro.
- Si borras los datos del navegador o desinstalas la app, **se pierde lo guardado en ese dispositivo**.
  Exportar a menudo es la copia de seguridad.
- Los `.json` exportados antes de la 1.5 **no van cifrados**: bórralos de OneDrive cuando hayas exportado un `.bcnr`.
- Antes de meter datos reales, haz una **ida y vuelta de prueba** (PC → móvil → PC) con datos ficticios.
- En este repositorio **no hay datos de nadie**: ni hoteles, ni personas, ni indicadores. Todo entra desde
  la app o desde Excel y se queda en tus dispositivos.

## Arquitectura

```
index.html              Estructura mínima; el tema se aplica antes de pintar
manifest.webmanifest    Datos de instalación (nombre, iconos, colores)
sw.js                   Service worker: copia local de la app para funcionar sin conexión
css/app.css             Estilos. Claro = paleta A (arena, terracota, oliva) · Oscuro = paleta B
js/app.js               Arranque, barra (marca, selector de hotel y 3 pestañas), navegación e indicador de sincronización
js/contexto.js          Hotel en el que estás: elección automática por ubicación (a menos de 250 m) o manual
js/theme.js             Tema automático / claro / oscuro
js/ui.js                Escape de texto, iconos, fechas, avisos
js/sync-label.js        Textos del estado 🟢 🟠 🔴
js/core/db.js           IndexedDB (almacenes: records, meta, backups)
js/core/store.js        Registros con control de versiones, guardado y estado de sincronización
js/core/autosave.js     Guardado automático al dejar de escribir y al cerrar la app
js/core/schema.js       Modelo de datos, reglas del inicio (umbrales) y catálogo de indicadores
js/core/consultas.js    Relaciones entre registros (personas de un hotel, pendientes, última visita…), en caché
js/core/ubicacion.js    Distancias, permiso de ubicación y lectura de coordenadas pegadas
js/core/sync.js         Exportar e importar (archivo cifrado), combinar versiones, conflictos y copias de seguridad
js/core/cifrado.js      Cifrado del archivo de sincronización (AES-256-GCM, PBKDF2) y llaves del dispositivo
js/core/office-cifrado.js  Excel con contraseña (cifrado de Office, agile) para escribir y leer
js/core/privacidad.js   Caducidades, limpieza al abrir, quien lleva 12 meses fuera, palabras delicadas
js/core/bloqueo.js      PIN (huella PBKDF2) y bloqueo por inactividad
js/core/biometria.js    Entrar con la huella o la cara del dispositivo (WebAuthn), con el PIN de respaldo
js/core/ids.js          Identificadores únicos, revisiones y huellas
js/core/indicadores.js  Catálogo con tus cambios, valores del mes o acumulados, total BCN, objetivo y variaciones
js/core/xlsx.js        Leer y escribir Excel (.xlsx) y leer .csv, sin librerías
js/core/carga.js       Plantillas, lectura con vista previa y aplicación de la carga desde Excel
js/core/borrado.js      Qué arrastra cada borrado (plan) y cómo deshacerlo
js/views/zona.js        Selector de hotel de la barra y su lista (con la ficha de cada hotel)
js/views/borrar.js      Papelera, confirmación con lo que arrastra y «Deshacer»
js/views/visita.js      Registrar la visita: aviso al llegar a un hotel, botón y «Deshacer»
js/views/*.js           Una vista por pestaña, la ficha del hotel (hoteles.js), piezas comunes (comun.js), el gráfico (grafico.js), Ajustes (ajustes.js) y la carga (carga.js)
tests/                  Pruebas automáticas en navegador (Playwright)
```

Sin frameworks ni compilación: HTML, CSS y JavaScript estándar. Para tocar algo basta con editar el archivo.

### Modelo de datos

Todas las relaciones van por **ID único**, nunca copiando datos.

| Entidad | Contenido |
|---|---|
| `marca` | nombre y logo (imagen reducida). Su ID sale del nombre (`mar_<nombre>`): dos dispositivos no la duplican |
| `hotel` | código de hotel (número), nombre, marca (por su nombre), tipo (hotel o centro de operaciones), foco, contexto, ubicación (lat, lon), foto (imagen reducida) y encuadre. Su ID sale del número sin ceros a la izquierda (`hot_<número>`) |
| `persona` | nombre, contacto, contexto («Para recordar»), clave (persona clave), género (`mujer`, `hombre`, `otro` o vacío: sin indicar), nacimiento (`--MM-DD`: solo día y mes; o vacío) y antiguedad (en la compañía desde; `AAAA-MM-DD` o vacía) |
| `asignacion` | persona ↔ hotel con puesto, departamento y fechas: histórico de cambios de hotel. Una persona puede tener varias abiertas a la vez, una por hotel (cluster) |
| `interaccion` | fecha, hora, hotel, personas vinculadas, tipo, asunto, quién la registra y termómetro («¿Qué necesita?»: bien = todo en orden, regular = seguir de cerca, preocupa = necesita apoyo; vale para todas sus personas) |
| `nota` | **Lo importante**: interacción, texto, autor, fecha. Sin estado |
| `tarea` | **Lo pendiente**: interacción, descripción, quién la registra, fecha prevista, estado y fecha real de fin |
| `indicador` | hotel (o `bcn`, el total de Barcelona) · indicador · mes (`AAAA-MM`), valor, fecha de corte, provisional o cierre, e historial de valores anteriores |
| `catalogo` | tus cambios a un indicador: visible, cómo se acumula, mejor si sube o baja, objetivo y definición. Los indicadores propios (dados de alta desde Excel) llevan además nombre y unidad |
| `importacion` | archivo, fecha, tipo (Excel o JSON) y resultado |
| `reporte` | qué secciones salen en cada reporte (`rep_hoy`, `rep_semanal`, `rep_mensual`, `rep_genero`): una casilla por sección (`s_<sección>`) y, en el de género, el objetivo (`objetivo`, %); lo que no está, como viene de serie |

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
node tests/borrar.test.js
node tests/cluster.test.js
node tests/visita.test.js
node tests/ficha.test.js
node tests/apariencia.test.js
node tests/centro.test.js
node tests/seguimiento.test.js
node tests/reportes.test.js
node tests/estreno.test.js
node tests/cumpleanos.test.js
node tests/pulido.test.js
node tests/privacidad.test.js
node tests/biometria.test.js
```

Comprueban, entre otras cosas, el primer arranque, el selector de hotel y las 3 pestañas, el alta y edición de hoteles, el guardado automático,
la persistencia tras recargar, las reglas de versiones, el funcionamiento sin conexión, la sincronización
entre pestañas, la caché completa, la versión, el móvil sin desbordamiento y el texto mínimo de 13 px.
La fase 1 simula ubicaciones (en el hotel, cerca, en otro hotel y lejos), la distancia de cada hotel en la lista
(y el aviso para verla sin permiso) y recorre personas con cambio de hotel,
interacciones con notas y tareas, el filtrado por hotel en todas las pestañas y el uso en móvil.
La fase 2 simula **dos dispositivos** (PC y móvil) que se pasan archivos de verdad: alta duplicada del mismo hotel,
cambios en paralelo que se combinan solos, conflictos resueltos campo a campo, borrados que viajan, importación
a medias que sobrevive a una recarga, copias y restauración, archivos dañados o ajenos, archivos antiguos
y un menú de compartir cancelado. Al final, PC y móvil quedan con los mismos datos y versiones.
La del inicio comprueba qué cuenta como visita y como contacto, los umbrales (15 días; 90 y 30 para la dirección),
el orden de hoteles y personas, «Ver todos» y el buscador en Personas, la vista de un hotel y el móvil (la lista
que sube desde abajo, y el selector y las pestañas que se quedan fijos al bajar).
La de identidad dibuja imágenes en el navegador: una foto de varios MB que se queda en unos 200 KB, el encuadre,
el logo compartido por la marca, Ajustes → Marcas, el selector, que nada que no sea una imagen se pinte,
y fotos y logos que viajan a otro dispositivo y, si chocan, se eligen viéndolos.
La de indicadores carga datos hechos para comprobar las cuentas a mano: total BCN, mes y acumulado (suma, media,
dato de cierre y desviación recalculada), objetivos y su juicio, mes provisional, el catálogo, la barrita, el
gráfico con ratón y teclado, y el móvil.
La de carga descarga las 7 plantillas y sube archivos hechos con openpyxl (como los de Excel), con LibreOffice y en CSV
(`tests/fixtures/generar-carga.py` los vuelve a generar): filas buenas y malas de cada tipo con su motivo, nada
guardado antes de aplicar, resubir sin duplicar, cambio de hotel y salida, cierre sobre provisional con historial,
corrección, indicador propio, sincronización sin conflictos, las columnas Género, «Para recordar» y «¿Qué necesita?»
(con lo que no vale), la visita sin personas y una por hotel y día, las plantillas vacías o con tus datos (interacciones,
tareas y datos de indicadores incluidos), editar por ID app y vaciar con «-», y el móvil.
La de borrar recorre cada borrado con lo que arrastra y su «Deshacer», el hotel con y sin su gente, dos personas
borradas que compartían una interacción, el borrado que viaja y choca con un cambio en el otro dispositivo,
y «Empezar de cero».
La de cluster recorre a alguien en dos hoteles: las listas con Todos y con cada hotel, la dirección de cluster
y su umbral, añadir otro hotel, cambiar uno, «Ya no está aquí», borrar un hotel sin borrar a quien sigue en otro
y la carga desde Excel con una fila por persona y hotel (sumar un hotel, el caso dudoso que se rechaza, la salida
de un solo hotel y una persona nueva en dos hoteles).
La de visitas simula estar en un hotel: el aviso, «Ahora no» (que no vuelve a preguntar ni al recargar), registrar
desde el aviso y desde el botón (ordenador y móvil), «Deshacer», que con una visita hoy no haya ni aviso ni botón,
y una visita olvidada con su fecha; que una visita es solo una visita (sin «Con quién» ni termómetro, aunque se
hubieran marcado; el hotel que se despliega con «Todos»; una por hotel y día, con su aviso y «Ver», también al
editar; «Ese día en el hotel» con la gente vista, su bolita y la hora; abrir una del día, encima en el móvil; la
cuenta en la lista y las antiguas con personas). Recorre también la pantalla nueva de interacción (tipo de serie, la línea de
hotel y hora, el hotel que sale de la primera persona, chips, buscador por puesto, nota y «Ver»), los tipos
antiguos vistos como los nuevos sin reescribir datos, el asunto automático, el puesto en la lista, los puestos en
mayúsculas y Ajustes (qué sección abre cada botón y las cinco secciones en el móvil).
La de la ficha recorre la ficha de persona (cabecera, estado frente al umbral, correo y teléfono, «Para recordar»,
lo pendiente de sus interacciones, la línea de tiempo con «Ver las N», hotel y puesto plegados que no se pliegan
solos al repintar, el lápiz, alguien sin interacciones y alguien sin hotel), las tareas al crear la interacción
(atajos de fecha, varias, plegar, ✕, Intro, la vacía que no se guarda y el aviso con «Ver») y, en el móvil,
deslizar entre pestañas (siguiente, anterior, los extremos, el arrastre vertical, el corto y lento, el borde de la
pantalla, el golpe rápido y con una ficha abierta).
La de apariencia cambia cada ajuste y mide su efecto (tamaño del texto, aire de las filas, fotos, colores de la
barra y lo marcado, animaciones), comprueba que se guarda solo en el dispositivo y se aplica antes de que arranque
la app (sin parpadeo), que un valor raro o roto no rompe nada, «Volver a lo de serie», el contraste de los cuatro
colores en claro y oscuro, y el móvil con la letra muy grande sin desbordar.
La de seguimiento recorre el termómetro (lo último marcado manda, el del hotel, «Te preocupan» con Todos y con un
hotel, la fila que sale con una o varias personas y vale para todas, desmarcar, guardar y editar), los primeros 90 días (día 30 y 60, quien
ya está vista, el cambio de puesto y las fechas de carga), los aniversarios (con un cambio de puesto dentro del
hotel), el orden con la persona clave y su casilla, Ajustes → Datos, la columna «Clave» del Excel, el buscador de
Interacciones (tildes, varias palabras, en todos los hoteles y el trozo resaltado), el `.ics` y el enlace de Outlook
web, y los atajos del icono.
La de reportes siembra datos relativos a hoy (vale cualquier día) y comprueba los cuatro reportes: periodos (también la
semana entre dos años), cifras, lo de mañana que no cuenta, la comparación ▲▼, la cobertura y los días sin visita,
los indicadores (del mes y el último dato con el año, en tarjetas con su barra y su línea), «lo que viene» (día a día en
el semanal), el titular y las barritas de 6 meses, el calendario del mes, el tablero de A hoy, las personas con su
bolita, la pista de los 90 días y la tira de aniversarios, lo vencido por antigüedad, el año en 12 barras, los 7 días y
los hoteles tocados, A hoy con todos y con un hotel (y el centro),
el ánimo (el índice con ▲▼ y su línea, el reparto, el semáforo por hotel, las bolitas por hotel y por departamento,
el mapa de calor, sin listas de quién empeora o mejora, quién te preocupaba al acabar un mes pasado, «Copiar» con
bolitas), el de género (el número, las pirámides por nivel y por años en el puesto, departamentos y hoteles en barras,
sin % con menos de 5, sin nombres, el objetivo en rojo y tu atención en espejo), las reglas de «Lo que dicen los
datos» de ánimo, género, semana y mes, y el titular (con datos a propósito en un navegador limpio: cada regla, su orden y el máximo), el ámbito, las flechas, que la vista previa se pone al día, «Configurar» (cada casilla, «Solo para
ti», el objetivo, volver a lo de serie), la sincronización de la configuración (sin conflicto y con conflicto
legible), el archivo de una versión más nueva, copiar, imprimir (solo la hoja, en blanco, con los gráficos en color y sin el botón de copiar), el logo de la marca (con un hotel de una marca con logo, también impreso; con todos o sin marca, no), el móvil (las cuatro
pestañas en una fila, tablas y gráficos de los cuatro reportes sin desbordar, «Compartir» y tu inicial en Ajustes) y el atajo del icono.
La de la 1.0 fija la fecha (20 de diciembre de 2026) y comprueba que quien empieza de cero no ve el estreno y quien
viene de una 0.x sí (una vez), los puntos del radar según la ubicación, las cuentas del año hechas a mano (visitas,
mejor mes, día y hora, ≈ 22 km en línea recta, personas, tareas, ánimo e indicador), las once pantallas con su
color, moverse con toques, flechas y deslizando, los años, la tarjeta de 1080 × 1350 sin nombres de personas, la
copia, cuándo se abre solo (del 15 de diciembre, una vez, con 10 apuntes o más), la historia, el sello, el huevo
de pascua, el pie de los reportes, sin animaciones y el móvil sin salirse ni hacer scroll.

La de cumpleaños fija la fecha (jueves 17 de diciembre de 2026) y comprueba que el año de los nacimientos se quita
solo (en los datos y en su base), las cuentas (sin edad, el 29 de febrero, quien ya no está), «Hoy» con «Todos» y con un hotel (orden, «Felicitar» con correo o teléfono, la
ficha), «Esta semana» sin repetir, la fecha en la ficha y en el alta (sin futuras), el Excel (la columna en la
plantilla con tus datos, cambiar, avisos, quitar con «-» y alta), los reportes, el .ics de cada año (y «los
nuevos»), la casilla del aviso (con y sin permiso), lo preparado sin nombres, el service worker que avisa una vez
al día, el viernes, el lunes, un día sin nada y el móvil; y la antigüedad en la compañía (sin repetir el
aniversario del hotel si entró allí, la ficha, el lápiz, el Excel con otro nombre de columna, Outlook, el aviso,
los reportes y el alta).
La de pulido (1.4.1) fija la fecha y comprueba el aviso de copia (discreto hasta 6 días, naranja con 7 o sin copia,
sin el número en la barra y con él en Sincronizar, sin montarse sobre el nombre en móviles de 390 y 360), la barra
del hotel con frases que caben enteras (y completas para el lector de pantalla), los nombres repetidos con la
inicial del apellido, los buscadores, los separadores de fecha y «Visita» a secas con un hotel, el historial de la
ficha (la nota o la tarea) e Indicadores en una fila con su menú.
La de privacidad (1.5) siembra datos relativos a hoy y comprueba lo que la app hace sola al abrir (marcas de más de
12 meses, borrados de antes, copias de más de 30 días, el año del nacimiento en los datos y en las copias), la
caducidad de 60 y 90 días, los grupos de menos de 5 sin índice, el texto copiado y el impreso sin nombres (y en
pantalla con ellos), «Todo lo de esta persona», el aviso de datos delicados, la limpieza y la revisión anual, el
borrado de verdad (también de las copias), la ficha del tratamiento, el PIN (corto, equivocado y bueno), el
archivo cifrado de un dispositivo a otro (contraseña corta, distinta, equivocada y buena; un `.json` de antes con
su aviso) y el Excel con contraseña (de bajada y de subida), y el móvil. Como exportar pide la contraseña, las
demás pruebas usan `tests/cifrado-ayuda.js`, que la pone y descifra lo descargado.
La de biometría (1.6) usa el lector simulado de Chromium: activarla sin PIN (lo pide antes), cancelar, entrar sola al
abrir, el botón tras un fallo, el PIN de respaldo, volver a la app ya bloqueada, desactivarla, quitar el PIN y un
dispositivo sin lector. Va por `localhost`, porque WebAuthn no admite direcciones IP.

## Plan

| Fase | Contenido |
|---|---|
| **0 · Cimientos** ✅ | PWA instalable y offline, pestañas, temas, base de datos con versiones, guardado automático, alta de hoteles |
| **1 · Núcleo** ✅ | Hotel en el que estás (ubicación o manual) filtrando todo, fichas de hotel, Personas con histórico, Interacciones con notas y tareas |
| **2 · Sincronización** ✅ | Exportar e importar JSON, combinación campo a campo, estados 🟢🟠🔴, conflictos, copias de seguridad |
| **2.1 · Inicio** ✅ | Fuera la Agenda (duplicaba Outlook). Inicio con días sin visita por hotel; «Sin contacto reciente» en Personas |
| **2.2 · Identidad del hotel** ✅ | Foto con encuadre, logo por marca, franja del hotel, Personas por hotel y buscador |
| **2.3 · Carga desde Excel** ✅ | Plantillas descargables (hoteles, personas, marcas, catálogo, datos de indicadores, interacciones), vista previa e histórico |
| **3 · Indicadores** ✅ | Barrita del hotel, pestaña con total BCN, objetivo, gráfico y detalle por hotel, catálogo |
| **3.1 · Selector y borrar** ✅ | El hotel se elige arriba (selector con lista y distancias), 3 pestañas, borrar con «Deshacer», «Empezar de cero» |
| **3.2 · Varios hoteles por persona** ✅ | Cluster managers y departamentos en dos hoteles: ficha, listas, dirección de cluster, borrar y Excel |
| **3.3 · Visitas e interacción rápida** ✅ | Registrar la visita (aviso al llegar y botón), una sola pantalla para la interacción, cuatro tipos, puesto en la lista, Ajustes por secciones |
| **3.4 · Ficha de persona y tareas al momento** ✅ | Ficha nueva (perfil, estado del contacto, para recordar, línea de tiempo), tareas en la pantalla de nueva interacción y sin responsable, deslizar entre pestañas, Apariencia y Datos en Ajustes |
| **3.5 · Apariencia** ✅ | Tamaño de letra, densidad, fotos de los hoteles, color de acento y animaciones, por dispositivo |
| **3.6 · Centro de operaciones** ✅ | Tipo de hotel que no se visita ni tiene ubicación y va siempre primero; tarjeta de dirección sin botón propio |
| **3.7 · Seguimiento de personas** ✅ | Termómetro «¿Cómo lo ves?», primeros 90 días, aniversarios, persona clave, buscador en Interacciones, «Añadir a Outlook» y atajos del icono |
| **3.8 · Reportes** ✅ | Resumen de hotel, semanal y mensual, configurables (y sincronizados), para imprimir o PDF, copiar o compartir |
| **3.9 · A hoy, ánimo y género** ✅ | «A hoy» en lugar del resumen de hotel, el ánimo como sección en cada reporte, el reporte de género y el campo género en la persona; el Excel con Género, «Para recordar» y «¿Cómo lo ves?» |
| **3.10 · Plantillas para editar** ✅ | Plantillas vacías o con tus datos; interacciones, tareas y datos de indicadores salen en el Excel y se editan subiéndolo (por ID app) |
| **3.11 · Ánimo y género en gráficos** ✅ | Índice de ánimo, semáforo por hotel, el equipo en bolitas, mapa de calor; pirámides y barras de género; «Lo que dicen los datos» con reglas fijas; copiar el ánimo con bolitas |
| **3.12 · A hoy, semanal y mensual en gráficos** ✅ | Tablero de hoteles, personas con su bolita, pista de 90 días, tira de aniversarios, vencidas por antigüedad, tarjetas de indicadores, el año en barras; los 7 días y los hoteles tocados, por hotel con bolitas, agenda día a día; titular del mes, barritas de 6 meses, calendario, cobertura en barras; «Lo que dicen los datos» de la semana y del mes |
| **1.0 · Primera versión estable** ✅ | El estreno (radar con tus hoteles y confeti), tu año en BCN Radar con su tarjeta para compartir y la copia de seguridad, «Cómo hemos llegado aquí», el sello 1.0 y su huevo de pascua |
| **1.1 · Indicadores compactos** ✅ | Con «Todos»: el total BCN con su línea de 12 meses al lado, cada hotel en una línea con su barra (verde si cumple el objetivo, terracota si no), «x de y en objetivo» y lo que no tiene datos del mes en una línea al final |
| **1.2 · Cumpleaños y «Hoy»** ✅ | Fecha de nacimiento (ficha, alta y Excel), «Hoy» arriba de Personas (cumpleaños, aniversarios y días 30/60/90; viernes con el finde y lunes con el que pasó) con «Felicitar», «Esta semana», cumpleaños en los reportes, la notificación sin nombres y Outlook con eventos de cada año |
| **1.3 · Antigüedad en la compañía** ✅ | Fecha de antigüedad (ficha, alta y Excel) y sus aniversarios en «Hoy», «Esta semana», la ficha, los reportes, el aviso y Outlook, sin repetir el del hotel si coinciden |
| **1.4 · Logo de la marca en los reportes** ✅ | Con un hotel, el logo de su marca arriba a la derecha del reporte, en la vista y en el PDF |
| **1.4.1 · Pulido** ✅ | Aviso de copia por días, barra del hotel que cabe, nombres repetidos con inicial, historial con de qué fue, buscadores, Interacciones por fechas e Indicadores en una fila |
| **1.5 · Privacidad** ✅ | «¿Qué necesita?» con caducidad, sin nombres fuera de la app y sin índice con menos de 5, archivo cifrado y Excel con contraseña, borrado de verdad, «Todo lo de esta persona», limpieza y revisión anual, aviso de datos delicados, PIN, cumpleaños sin año, pie confidencial y la ficha del tratamiento |
| **1.6 · Huella o cara** ✅ | Desbloquear la app con la huella o la cara del dispositivo, con el PIN de respaldo |
| 1.x · Pulido | Búsqueda global, ajustes finos, guía de uso |

No incluido por ahora (la arquitectura lo permite más adelante): Microsoft Graph, conexión automática con
OneDrive, autenticación corporativa, bases de datos externas y sincronización automática.
