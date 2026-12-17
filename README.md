# Dungeons for Dummies · Gestor de batalla (DM)

App de pantalla única para que el DM lleve combates desde una **tablet o portátil**: iniciativa, PV,
condiciones, narración, registro y **mapas con fichas**, con paneles que se pueden mostrar u ocultar («⚙ Vista»).
Repositorio independiente de la web (Laravel) — comparte la paleta «Carmesí y oro».

## Stack
React 19 · TypeScript · Vite · Zustand (estado + persistencia local + deshacer) · three.js (mapa 3D) · vite-plugin-pwa (Workbox) · Vitest.

## Desarrollo
```bash
npm install
npm run dev        # servidor de desarrollo
npm test           # tests del estado
npm run build      # typecheck + build de producción
```

## PWA (instalable y sin conexión)
- **Instalar:** en Chrome/Edge/Android aparece «⬇ Instalar app» en la barra superior; en iPad/iPhone,
  Safari → Compartir → «Añadir a pantalla de inicio».
- **Sin conexión:** el service worker precachea todo (código, estilos, fuentes e iconos). La primera visita
  necesita red; después arranca y funciona sin ella. Los datos (batalla, mapas, retratos) viven en el
  dispositivo (localStorage + IndexedDB) y se pide al navegador almacenamiento persistente.
- **Actualizaciones:** al publicar una versión nueva sale un aviso «Actualizar»; no recarga en mitad del combate.
- **Despliegue:** requiere HTTPS y servirse desde la raíz del dominio (`start_url`/`scope` = `/`).
  Para otra ruta, cambia `base` en `vite.config.ts` y `start_url`/`scope` del manifiesto.
- **Probar el modo sin conexión:** `npm run build && npm run preview` (el service worker no se registra con `npm run dev`).

## Inicio y biblioteca

**Acceso:** la app del DM solo se abre desde una campaña de la web. En la página de la campaña, su DM pulsa **«Abrir en el Gestor de batalla»**:
la web crea un código de un solo uso (2 minutos) y abre la app con `#lanzar=<código>&campana=<id>`; la app lo canjea en `POST /api/v1/lanzar`
por un token de 30 días y abre (o crea) la carpeta de esa campaña. Sin sesión, la app muestra solo la portada. La ventana de jugadores
(`?view=players`) y los enlaces de invitación no necesitan sesión. La web necesita la migración `create_gestor_lanzamientos_table`.

Con la sesión se entra a la **biblioteca**: carpetas (opcionalmente ligadas a una campaña) con partidas, mapas, encuentros y escenas guardados
en la cuenta, que se abren desde cualquier dispositivo. Se vuelve con **Archivo → Inicio y biblioteca**.

Cada elemento lleva una miniatura (el mapa o la primera escena con imagen); los guardados antes de que existieran la reciben solos al abrir la biblioteca. Para las miniaturas la web necesita también la migración `add_miniatura_to_biblioteca_elementos`.

Lo guardado es el mismo archivo que «Exportar» (con sus imágenes dentro), hasta 4 MB por elemento. La web necesita la ruta
`/api/v1/biblioteca` (rama de la web con la migración `create_biblioteca_tables`: hay que ejecutar `php artisan migrate`).

## Exportar e importar («💾 Datos»)
- **Exportar** → un único `.dfd.json` con tres alcances: *Todo*, *Solo mapas* (con niebla y escala) o *Solo batalla*.
  Las imágenes de mapas y retratos van incrustadas en base64, así que el archivo es autosuficiente.
- **Importar** → se valida antes de aplicar nada y se muestra un resumen. Modos: *Reemplazar todo*, *Reemplazar la
  batalla* (conserva tus mapas) o *Solo añadir los mapas* (no toca la batalla). Los mapas importados reciben ids nuevos,
  por lo que nunca pisan los existentes.
- **Seguridad:** el archivo se trata como no fiable (`src/state/transfer.ts`): se reconstruye campo a campo con límites
  de rango y tamaño, se descartan referencias rotas y solo se aceptan imágenes PNG/JPEG/WebP/GIF (nunca SVG).

## Mapa 3D y mapas de ejemplo
- **3D real** (three.js, por defecto): el tablero se ve en perspectiva sobre una mesa, con cámara orbitable. Cada ficha es una
  miniatura de pie que **mira siempre a la cámara**: nombre y **barra de vida** (con PV temporales) arriba, **retrato circular**
  con el aro de su bando (verde PJ, azul aliado, rojo enemigo) abajo, ☠ y gris si cae y «?» si el nombre está oculto. Peana
  del color del bando, halo dorado en el turno activo y aro blanco si está dentro de una plantilla de área.
- **Cámara:** arrastrar el suelo gira, rueda o pellizco acerca, botón derecho o dos dedos desplazan. Botones ⟲ ⟳ (girar 45°),
  ＋ −, ⌖ (cenital) y ⌂ (restablecer). Arrastrar una **ficha** la mueve (con ajuste a casilla si está activo).
- **Herramientas en 3D:** mover, medir (línea con la distancia), niebla (pincel, la niebla es translúcida para el DM y opaca en
  «Vista jugadores» y en la presentación) y áreas (colocar, seleccionar y mover; el giro se cambia con el campo «Ángulo», sin
  tirador). Con una herramienta distinta de «Mover» el arrastre ya no gira la cámara: usa los botones o dos dedos.
- **Presentación:** igual que en 2D (sin herramientas, sin halo de turno, sin PV de enemigos, enemigos bajo la niebla ocultos),
  y además se esconden los botones de cámara; la cámara se puede seguir girando.
- **2D / 3D:** el conmutador de la barra del mapa recuerda tu elección. Si el dispositivo no tiene WebGL, la app avisa y usa el 2D
  sola. El motor 3D se carga bajo demanda y queda en la caché de la PWA, así que funciona sin conexión.
- **🗺 Mapas de ejemplo:** Mazmorra, Bosque y claro, Taberna y Cueva. Se dibujan por código (sin descargar imágenes, con semilla
  fija: salen siempre iguales) y se añaden como un mapa normal (niebla, fichas, medir, exportar…).
- **Sin muros.** En 3D solo hay objetos con volumen: pilares de la mazmorra, barra, chimenea, mesas y barriles de la taberna y
  árboles del bosque (la cueva no tiene relieve). El selector **Relieve** (Alto / Bajo / Oculto) evita que tapen las fichas.
- **Interfaz simplificada**: el mapa ocupa el lado izquierdo y siempre se ve entero sin hacer scroll; a su derecha, un panel con lo de la herramienta
  elegida (terreno, objetos, áreas, salas, ajustes y fichas por colocar). A la derecha de la pantalla: el turno activo y pestañas Iniciativa / Narración / Registro.
  La barra superior solo lleva lo esencial (Siguiente turno, Deshacer, 📺 Jugadores); el resto (vistas, presentar, solo mapa, encuentros, web, datos,
  pantalla completa) está en «⋯ Más». Sin mapas, una pantalla de bienvenida ofrece crear uno, usar un ejemplo o subir una imagen. Hasta ~1050 px de ancho el panel lateral pasa debajo del mapa.
- **Editor de mapas** («＋ Nuevo mapa» y herramienta «✏ Editar mapa»): crea un mapa del tamaño que quieras (4 a 100 casillas por lado) a partir de
  «En blanco», Sala, **Mazmorra** (pequeña, mediana, grande o enorme de hasta 96×72, con salas, pasillos, puertas dobles, columnas, cofres,
  tarimas y salas hundidas), Cueva, Bosque o Taberna, con vista previa y «🎲 Otro distinto». Cada casilla tiene **material** (piedra, losas,
  madera, hierba, tierra, arena, agua, lava, nieve, alfombra, mármol, adoquín, muro) y **altura** (−4 a +12 niveles; cada nivel es medio paso
  de casilla): tarimas, escalones, fosos y muros reales en 3D. Herramientas: Suelo, Altura, Muro, Borrar; formas: pincel, rectángulo, marco y bote;
  deshacer y rehacer por trazo. **Plantas**: «＋ Planta arriba» y «＋ Sótano» crean mapas enlazados del mismo edificio; una **escalera** puede
  llevar a otra planta: al tocarla, **las fichas que están encima viajan con ella** y aparecen junto a la escalera de vuelta (o en la misma casilla);
  los jugadores la siguen. Cualquier ficha se puede enviar a otra planta del edificio con el selector ↕ de «En el mapa». **Objetos**: puertas (también **dobles**), trampillas, cofres, rejas y
  mobiliario (columna, mesa, silla, barril, caja, árbol, arbusto, roca, cama, estantería, estatua, altar, brasero, pozo, alfombra, escalera) con tamaño y giro;
  cualquiera se puede marcar **oculto a los jugadores** (el DM lo ve en fantasma). Todo va en la exportación (con ids nuevos al importar).
- **Pantalla de jugadores en otra ventana** («📺 Jugadores»): abre `?view=players` en una ventana aparte, que arrastras a la tele o al
  proyector. Es solo lectura y sigue **en vivo** a la consola del DM (mapa, fichas, niebla, puertas, orden de iniciativa, cámara 3D) por
  `BroadcastChannel`: sin servidor ni red, pero **misma ventana de navegador/perfil y mismo dispositivo**. El DM elige qué ven:
  Mapa, Narración (lectura) o Pausa (negro). El punto verde indica que está conectada. La ventana de jugadores nunca guarda datos.
- **Tus propios objetos en cualquier mapa** (herramienta «🚪 Objetos»): elige puerta, trampilla, cofre o reja, ponle nombre y toca
  el mapa para colocarla (en 3D y en 2D). Un toque sobre uno tuyo lo selecciona; arrástralo para moverlo. Su panel permite
  renombrar, cambiar el largo (puertas y rejas, 1-8 casillas), ⟳ girar, abrir/cerrar y quitar. «Quitar todos los míos» limpia el mapa.
  Máx. 100 por mapa; trampillas y cofres son de 1×1. Se guardan con el mapa y viajan en la exportación. Los objetos de los mapas de
  ejemplo no se pueden mover ni quitar. Con un objeto seleccionado, un toque en el suelo solo lo deselecciona; el siguiente coloca otro.
- **Puertas, trampillas, cofres y rejas que se abren** (mapas de ejemplo): las puertas giran sobre sus bisagras, la trampilla se
  levanta y deja ver el hueco, el cofre enseña su oro y la reja sube. Se abren y cierran de tres maneras: con los botones
  «Puertas y objetos» (muestran su estado: abierta / cerrada), tocando el objeto en el mapa 3D (un toque; arrastrar sigue
  girando la cámara) o tocando su marcador en el 2D (🚪 🕳 🧰 ⛓). También funciona durante la presentación, con la herramienta
  «Mover». El estado se guarda con el mapa y viaja en la exportación (los ids desconocidos del archivo se descartan).
- **Salas:** cada mapa de ejemplo trae sus salas (p. ej. «Sala del tesoro», «Celda», «Claro», «Barra»). Cada botón 👁 / 🚫 / ◐
  oculta o revela la sala de una vez con la niebla de guerra: la primera que ocultas enciende la niebla con todo lo demás visible.
  En la vista de jugadores y en la presentación, **los objetos de una sala oculta (puertas, mobiliario…) desaparecen con ella**, para no delatar la planta.
  Las salas son un atajo para pintar niebla: se puede seguir ajustando a mano con el pincel.

## Solo mapa («🗺 Solo mapa»)
- El botón de la barra superior deja **el mapa ocupando toda la ventana**: sin iniciativa, narración ni registro, y con todas las
  herramientas del mapa a mano (mover, medir, niebla, áreas, salas y puertas). Se sale con **Esc** o con el botón «✕ Salir de
  “Solo mapa”». Combínalo con «⤢ Pantalla completa» para una única ventana sin bordes. Es solo una vista: la batalla sigue siendo la misma.

## Vista y pantalla completa

- **Presets** en la barra superior: *Exploración* (mapa, narración, registro), *Combate* (mapa, iniciativa, combatiente activo,
  registro), *Cinemática* (solo mapa y narración, con el texto grande para leerlo desde la mesa) y *Todo*. Si ajustas los paneles a
  mano en «⚙ Vista», ningún preset queda marcado. La elección se guarda.
- **Cinemática en modo lectura:** la narración se muestra como texto (título y cuerpo, con los saltos de línea) sin campos de
  escritura. **A− / A+** cambian el tamaño (se recuerda), **✎ Editar** abre el editor y **✔ Listo** vuelve a la lectura.
  **🎬 Presentar** oculta la barra y los ajustes para enseñar la pantalla; se sale con `Esc` o con el botón discreto de la
  esquina. En la presentación el mapa se enseña **como lo verían los jugadores**: sin herramientas, ajustes ni bandeja de
  fichas, con la niebla opaca (los enemigos tapados no se ven), **sin el halo dorado del turno activo**, **sin los PV de los
  enemigos** (ni la barra, ni la etiqueta, ni el texto accesible; los de jugadores y aliados sí se ven) y la herramienta
  fijada en *Mover*, así que las fichas se
  siguen arrastrando pero no se puede pintar niebla ni medir. Sin mapa, no se muestra nada de él. Al salir, vuelve todo.
- **Escenas de narración («🎞 Escenas»):** guarda la narración actual como escena (hasta 100), y luego *Mostrar*, reordenar (↑ ↓),
  renombrar y borrar. Mostrar **copia** la escena a la narración actual; si la editas después aparece «modificada» y puedes
  «Actualizar» la escena o guardarla como otra. **◀ n/N ▶** pasa de una escena a otra desde el panel o la vista de lectura, y en
  **Presentar** también con `←` `→` (o `RePág` `AvPág`). Se guardan en el dispositivo y viajan en «💾 Datos» (*Todo* o
  *Solo escenas*); al importar se **suman** a las que ya tienes.
- **⤢ Pantalla completa** (Esc para salir). No aparece donde el navegador no la ofrece (p. ej. iPhone); instalada como PWA ya
  se abre sin barra del navegador.

## Encuentros guardados («📚 Encuentros»)

- **Guardar:** del combate actual eliges qué combatientes (por defecto enemigos y aliados, no los PJ) y, si quieres, el mapa
  activo con sus fichas, niebla y áreas. Se guarda «a estrenar»: PG al máximo, sin PG temporales ni condiciones.
- **Cargar:** se **añade** a la batalla (no la reemplaza) y se puede deshacer con ↶. Los nombres no chocan: «Goblin 1» pasa a
  «Goblin 3» si ya hay dos. Iniciativa guardada o d20 nuevo, y «Con mapa» añade una copia del mapa con sus fichas.
- Se guardan en este dispositivo (hasta 100); las imágenes de retratos y mapas siguen en IndexedDB.
- **Exportar/importar:** «💾 Datos → Todo» los incluye, y «Solo encuentros» crea un archivo solo con ellos (y solo sus imágenes)
  para llevarlos a otra tablet. Al importar siempre se **suman** a los que ya tienes (nunca los sustituyen), hasta el límite de 100.

## Conexión con la web («🔗 Web»)
Conecta con la API v1 de la web (Laravel + Sanctum, ver `docs/api-app-batalla.md` en el repo de la web).
- **Conexión:** dirección de la web (https; http solo en localhost), correo y contraseña. La web devuelve un token que
  caduca a los 30 días; se guarda **solo en este dispositivo** (nunca entra en los archivos de exportación) y la contraseña
  no se guarda. «Cerrar sesión» revoca el token también en el servidor; si la web responde 401, la app se desconecta sola.
- **Importar:** del *bestiario* (con búsqueda y cantidad; los duplicados se numeran «Goblin 1, 2, 3…») o de una *campaña*
  (sus personajes con PG actuales/temporales y CA, y los enemigos que le asignaste). Iniciativa: d20 + modificador, solo
  el modificador, o 0 para escribirla a mano (se edita tocando el número en la lista). Las imágenes se copian como retratos.
- **Crónica:** genera el texto del combate (escena, rondas y estado final), editable, y lo envía a la web como **sesión nueva**
  o **añadido al resumen** de una existente (nunca pisa lo que escribió el DM).
- **PG finales → ficha:** en la pestaña «Crónica», los personajes importados desde una campaña salen listados con sus PG de la
  batalla y los de la ficha; «Guardar PG en las fichas» los escribe en la web (solo PG actuales y temporales, nunca el máximo ni
  otros datos; todo o nada, y los actuales se limitan al máximo de la ficha). Hay que importar el personaje desde la campaña
  para que quede vinculado; el vínculo no se incluye en los archivos de exportación. Pide confirmación porque sobrescribe la ficha.
- **Requisitos en la web:** variable `CORS_ALLOWED_ORIGINS` con el dominio de esta app. Para copiar imágenes, estas deben
  servirse con CORS (`/archivos/…` de la web, o un bucket que permita el origen); si no, la ficha se importa sin imagen.
- Los datos de la web se tratan como no fiables: se vuelven a validar y acotar (`src/api/parse.ts`) y solo se copian imágenes
  PNG/JPEG/WebP/GIF de hasta 8 MB.

## Estructura
- `src/api/` — cliente de la web, conexión, validación de respuestas, plan de importación y crónica.
- `src/state/` — `BattleState`, acciones y tests (la lógica vive aquí, no en los componentes). `defaultMaps.ts` dibuja los mapas de ejemplo.
- `src/map3d/` — motor 3D: `Map3D.tsx` (escena, cámara, interacción), `tokenArt.ts` (textura de la ficha), `coords.ts` y `portraits.ts`.
- `src/components/` — paneles de UI.
- `src/styles/tokens.css` — tokens de diseño (misma paleta que la web).

## Hoja de ruta
1. ✅ MVP: iniciativa, PV (con temporales), condiciones, narración, registro, deshacer, paneles configurables.
   ✅ Mapas: el DM sube una imagen (o crea un tablero vacío), coloca fichas de los combatientes y las arrastra por la cuadrícula (imágenes en IndexedDB).
   ✅ Niebla de guerra (pincel por casillas, «Vista jugadores») y regla para medir (metros o pies, diagonales simples o 1-2-1-2).
   ✅ Fichas con imagen propia (retrato recortado a 256 px, compartido entre copias del mismo enemigo).
   ✅ Plantillas de área (esfera, cono, línea, cubo) con presets de conjuros, arrastrables y giratorias; resaltan y listan las fichas afectadas.
   ✅ Mapa 3D (three.js) con fichas de pie con retrato y vida, y cuatro mapas de ejemplo con salas ocultables.
   ✅ Puertas, trampillas, cofres y rejas que se abren (3D y 2D) y modo «Solo mapa».
   ✅ Colocar tus propios puertas y objetos en cualquier mapa («🚪 Objetos»).
2. PWA instalable + IndexedDB (Dexie) para varias batallas guardadas.
3. Importar bestiario y fichas desde la API de la web (Laravel Sanctum) y devolver la crónica a `sesiones`.
4. ✅ Presets de vista (y modo lectura/presentación en Cinemática) («Exploración», «Combate», «Cinemática», «Todo») en la barra superior y pantalla completa.
   ✅ PWA instalable y sin conexión.
   ✅ Exportar/importar la batalla y los mapas (archivo `.dfd.json` con las imágenes incrustadas).
   ✅ Los encuentros guardados viajan en el archivo de exportación.
   ✅ Escenas de narración guardadas (con navegación y exportación).
   ✅ Conexión con la web: importar bestiario y campañas (personajes y enemigos) y devolver la crónica a `sesiones`.
5. ✅ Plantillas de combate guardadas («📚 Encuentros»).
   ✅ Devolver los PG finales de los personajes a la ficha de la web.

## Aspecto (v2)

Interfaz neutra y plana, inspirada en D&D Beyond Maps: paleta gris con un único acento rojo, **iconos propios en SVG** (`src/components/Icon.tsx`, sin emojis)
y un **raíl vertical de herramientas** sobre el borde izquierdo del mapa (con tooltip). La tipografía de grimorio (Cinzel) queda solo para la narración
que leen los jugadores.

## Mapas con detalle (v2)

- **Suelos con carácter** (`src/state/matArt.ts`): losas con bisel y grietas, tablas de madera con vetas y clavos, hierba con briznas y flores, adoquines,
  ladrillo con mortero y musgo, mármol con vetas, agua, lava… Cada material tiene **4 variantes** y un brillo propio por casilla, así que el suelo no repite
  la misma baldosa. Las caras laterales de tarimas, fosos y muros tienen su propio dibujo (estratos, borde de hierba) y los muros llevan cornisa.
- **Sombras reales** del sol sobre muros, mobiliario y fichas (botón de la luna en la cámara para quitarlas en tablets lentas) y **luz cálida parpadeante**
  en antorchas, hogueras y braseros (las 10 primeras iluminan de verdad).
- **9 objetos de ambiente nuevos**: antorcha, hoguera, escombros, huesos, vasija, tronco, estalagmita, setas y flores.
- **Generadores más ricos**: la mazmorra suma antorchas, escombros, huesos, vasijas, charcos, suelos de mármol y alfombra hacia el altar; la cueva,
  estalagmitas, setas y una hoguera; el bosque, orillas de arena, flores, troncos, rocas, árboles grandes y un campamento; la taberna, antorchas,
  taburetes, estantería y alfombra del hogar.
- La vista 2D usa las mismas texturas.

## Fichas y ajustes

- **Encuadre de imagen:** al subir un retrato se abre un recorte (arrastrar, rueda o deslizador de zoom, pellizco en táctil). Se guarda a 512 px en WebP.
- **Forma de la ficha:** disco, cuadrado redondeado o retrato con marco. Se aplica en el mapa 3D, en 2D y en la ventana de jugadores.
- **Ajustes (Menú → Ajustes):** color de acento, fondo (gris o negro), tamaño de la interfaz, tamaño de las fichas, mostrar nombre y PV en fichas, lado de la columna de herramientas y del panel lateral, y sombras. Se guardan por dispositivo y la ventana de jugadores del mismo navegador los sigue.
- **Colocar fichas:** en mapas con terreno entran en la casilla libre y transitable más cercana al centro.

## Mapas de ejemplo editables

- **Todos los ejemplos son editables:** «＋ Mapa → Mapas de ejemplo» crea un mapa con terreno por casilla, objetos propios y salas, igual que uno hecho en el editor. Se puede pintar suelo, cambiar alturas, mover o quitar objetos y ocultar o revelar salas.
- **Cómo se convierten:** el suelo sale de mirar de qué color está pintada cada casilla del ejemplo y se pasa al material más parecido (con una lista de materiales posibles por mapa). Las salas del ejemplo marcan dónde hay suelo; lo de alrededor queda como muro o vacío. Las piezas con volumen (pilares, mesas, barriles, árboles…) pasan a ser objetos.
- **Mapas antiguos:** un mapa de ejemplo que ya tuvieras en la batalla muestra el botón «Hacer editable». Conserva fichas, niebla, puertas abiertas y tus objetos.
- **Exportar e importar:** las salas del mapa viajan en el archivo (con límites y saneado).

## Presets de castillo, cripta y templo

Se eligen en «＋ Mapa → Nuevo mapa editable». Cada uno es un mapa de terreno normal (se edita, se le añaden plantas…) y «Otro distinto» cambia los detalles con otra semilla.

- **Castillo (56×44, mín. 44×34):** foso con puente de madera, portón con rastrillo, muralla con cuatro torres con estancia y puerta, patio de armas con pozo y puestos, y un torreón con sala del trono (estrado en dos niveles), armería y biblioteca.
- **Cripta (44×36, mín. 30×28):** nave con alfombra y columnas, reja al sepulcro, criptas laterales con sarcófagos, estatuas y ofrendas, una puerta secreta oculta (la ves tú; los jugadores no) y la cámara del señor con estrado, tesoro oculto y un pozo a la cripta inferior.
- **Templo (48×36, mín. 40×28):** pórtico con columnas, nave con alfombra, bancos y estatuas, pilas de agua, ábside con altar en tres niveles, sacristía y archivo, y jardín alrededor.
- Por debajo del tamaño mínimo se crea una sala en su lugar.

## Muros de roca

- **Material «Roca»:** un muro natural (facetas angulosas, estratos, grietas y algo de musgo) que se comporta como un muro: no se camina por él y las fichas nuevas no caen encima. Se ve igual en 3D (con su cornisa rocosa) y en 2D.
- **Editor:** con la herramienta «Muro» eliges entre **Muro** (ladrillo) y **Roca**.
- **Cuevas:** la cueva generada y el ejemplo de la cueva (al convertirlo en editable) se rodean de roca. Mazmorra, castillo, templo y taberna siguen con muro de ladrillo.
- **Archivos:** la roca viaja en la exportación como cualquier otro material.

## Mostrar en otro dispositivo

La pantalla de jugadores puede estar en **otro aparato** (una tele con navegador, otro portátil, un móvil). Va por WebRTC, de dispositivo a dispositivo: los datos de la batalla no pasan por ningún servidor.

**Cómo se usa**
1. En el DM: «Jugadores → Mostrar en otro dispositivo».
2. Elige una de las dos formas de conectar:
   - **Con código corto** (necesita estar conectado a la web con «🔗 Web»): el DM ve un código de 8 caracteres y un QR. En el otro aparato se abre `?view=players` (o se escanea el QR), se escribe el código y listo. El código caduca a los 10 minutos y sirve una sola vez.
   - **Copiando códigos** (no necesita la web): el DM copia un código largo al otro aparato, este devuelve otro código de respuesta y el DM lo pega.
3. Se pueden conectar varios aparatos a la vez. «Quitar» corta uno.

**Qué recibe el otro aparato:** el mapa, las fichas, la niebla, las puertas, la iniciativa, el modo de pantalla (mapa, narración, pausa) y la cámara 3D, en directo. Las imágenes de mapas y retratos se las pide al DM cuando las necesita.

**Qué no recibe nunca:** los PV de los enemigos (se envían como 1/1), las condiciones ocultas, el nombre ni el retrato de lo que está oculto, los objetos ocultos, el vínculo con la web, el registro ni las escenas. El otro aparato es de solo lectura y no guarda nada.

**Misma red o redes distintas:** en la misma wifi funciona sin más. Entre redes distintas hay que marcar «Usar servidor STUN» en **los dos** aparatos; con algunos routers estrictos puede no conectar (no hay servidor TURN).

**Despliegue en la web (solo para el código corto):** `php artisan migrate` y añadir el origen de la app a `CORS_ALLOWED_ORIGINS`. Por la web solo pasa la oferta de conexión, no la batalla.

**Limitaciones:** si se corta la conexión, la pantalla avisa y hay que emparejar de nuevo con un código nuevo. No está probado con una tele ni una tablet reales, y el emparejamiento por código corto no está probado en un navegador contra la web real.

## Menú superior, zoom 2D, medir y rendimiento
- **Barra de menús:** Archivo, Mapa, Herramientas, Vista, Pantalla y Combate. Reúne todas las opciones de la app (nuevo mapa, niebla, plantas, herramientas, 2D/3D, zoom, muros, calidad del 3D, paneles, presentar, pantalla completa, exportar…). Los elementos con casilla se quedan abiertos; `Esc` o un toque fuera cierran. El menú y el mapa comparten el estado de `src/state/ui.ts`.
- **Tamaño de ficha:** de 0,5 a 6 casillas (⚙ en la lista de iniciativa o al crear). Las de tamaño par se centran en la esquina de la cuadrícula. La imagen tiene escala y desplazamiento propios.
- **Zoom del mapa 2D:** botones, rueda, pellizco y teclas `+ − 0`; se desplaza arrastrando el fondo con «Mover».
- **Medir:** dos toques (A y B) en 2D y 3D, o arrastrar. Modo «Radio de zona» cuenta las fichas dentro.
- **Calidad del 3D:** Auto / Alta / Media / Baja (menú Vista o Ajustes). Auto baja sola si los fotogramas van lentos. Las sombras se recalculan solo cuando algo cambia.

## Importar personajes y enemigos de la web
En **Archivo → Conectar con la web → Importar** hay tres orígenes: **Enemigos (bestiario)**, **Personajes** (los tuyos y los de las campañas que diriges, con búsqueda) y **Una campaña** (sus personajes y los enemigos asignados). Un personaje que pertenece a una de tus campañas queda enlazado para devolverle sus PG al terminar; uno sin campaña se importa igual, pero no devuelve PG. Necesita `GET /api/v1/personajes` en la web.

**Ataques y rasgos:** al importar, cada combatiente trae su ficha de consulta. Enemigos: rasgos especiales, acciones, acciones adicionales, reacciones, acciones legendarias, resistencias, inmunidades, vulnerabilidades y sentidos. Personajes: ataques, trucos y dotes. Se ve en el panel del combatiente activo (plegable) y con el icono de pergamino de cada fila de la iniciativa. Es solo del DM: no se envía a la ventana de jugadores ni a otro dispositivo. Viaja en los archivos de exportación y en los encuentros guardados.

**Editar la ficha a mano:** «Añadir/Editar ataques y rasgos» en el panel del combatiente activo, o el icono de pergamino de su fila (atenuado si aún no tiene ficha). Secciones con título y texto libres, con botones rápidos (Ataques, Acciones, Rasgos, Reacciones, Conjuros, Notas), orden y borrado; hasta 12 secciones. Sirve también para combatientes creados a mano. Se puede deshacer con ↶.

**Dados en los ataques:** en la ficha, los bonificadores de ataque («+6 al ataque», «Espada +5 ·») y los dados de daño («2d8+4») son botones. Un toque tira el d20 + bonificador o los dados de daño. El resultado sale en la bandeja «Tiradas» (abajo a la izquierda) con el desglose, 20 y 1 naturales marcados, y las últimas tiradas. La bandeja tiene **Ventaja / Desventaja** (dos d20, se queda con el mejor o el peor) y **Crítico** (duplica los dados de daño, no el bonificador). Solo la ve el DM; no se envía a los jugadores ni se guarda. Los números sueltos (CA 15, «recupera 10 PG») no se toman por tiradas.

**Dados, segunda parte:**
- **Objetivo:** en la bandeja de tiradas se elige a quién apunta el ataque. Un ataque se compara con su CA («Impacta», «Falla»; el 20 natural siempre impacta y el 1 siempre falla) y se anota en el registro.
- **Aplicar el daño:** el botón «Aplicar N de daño a …» resta PG (también hay «Curar»), una sola vez por tirada. «Aplicar daño solo» lo hace al tirar.
- **Crítico automático:** un 20 natural convierte en crítico el siguiente daño de ese mismo atacante (dados ×2, no el bonificador). «Crítico» sigue disponible a mano.
- **Salvaciones y habilidades:** «Des +3», «Constitución +6»… son botones que tiran un d20 (con ventaja o desventaja).
- **Más formas de ataque:** «+6 al ataque», «+7 contra CA», «+5 para impactar», «Ataque con arma cuerpo a cuerpo: +6», «Bonificador de ataque +4», con el signo − o -.
- **Dados libres:** d4, d6, d8, d10, d12, d20 y d100 con número de dados y modificador (**Combate → Tirar dados…**).
- **Iniciativa:** **Combate → Tirar iniciativa de todos / de los enemigos** vuelve a tirar d20 + el modificador guardado al importar de la web (los creados a mano usan 0).
- **Registro:** los ataques con objetivo y el daño aplicado se anotan solos; «Anotar todo» añade el resto. Las anotaciones no entran en el deshacer.

## Importar personajes: estadísticas completas e iniciativa fija

- **Estadísticas:** al importar un personaje de la web, su ficha de consulta trae las seis características con su modificador, las salvaciones y las habilidades con el bonificador ya sumado (la competencia incluida, marcada con `*`), la CA, la iniciativa, la velocidad, la competencia y los idiomas. «FUE 17 (+3)», «Fue +5» y «Atletismo +5» son botones de dado (d20 con ese bonificador).
- **Iniciativa:** la importación ya no tira dados. Por defecto usa solo el modificador, o 0 si prefieres escribirla tú. La tirada aleatoria sigue en **Combate → Tirar iniciativa**.
- Requiere la versión de la web con las estadísticas en la API (`ApiPresenter::estadisticas`).

## Ver la ficha de cualquier combatiente

Al pulsar el icono de un combatiente (su avatar en la lista de iniciativa, o su ficha en el mapa, en 2D o en 3D), el panel de la derecha enseña **su** ficha —estadísticas, ataques, PV y condiciones— con el rótulo «Ficha de». «Volver al turno de …» (o pulsar de nuevo al elegido) vuelve a quien tiene el turno. Los botones de daño y curación del panel actúan sobre quien se está viendo. El cambio de imagen sigue en el botón de ajustes de cada fila y en el avatar grande del panel.

## Paleta de comandos y atajos

- **Ctrl+K** abre un buscador con todas las acciones del menú, las fichas de los combatientes y los mapas. Se filtra al escribir, se mueve con ↑ ↓ y se ejecuta con Enter.
- **?** muestra los atajos: N/P turno, Ctrl+Z deshacer, V 2D/3D, + − 0 zoom, 1–7 herramientas, Esc deseleccionar.
- Al pulsar una ficha aparece una barra de acciones rápidas junto al mapa (daño, curación, condiciones, quitar).

## Detalle del 3D

- **Relieve:** suelos y muros llevan un mapa de relieve generado de su propia textura (juntas, grietas y piedras se hunden o sobresalen según la luz). La roca y el adoquín marcan más; el agua, la lava y el vacío, nada.
- **Sombras de contacto:** una franja oscura al pie de cada muro, escalón o borde más alto que la casilla.
- **Iluminación:** luz de hemisferio (cielo cálido, suelo frío) más una luz ambiente corta, para que las caras verticales se lean más oscuras que las de arriba.
- **Calidad:** el relieve y las sombras de contacto están en Alta y Media y se apagan en Baja.

## Pulido visual

`src/styles/polish.css` es una capa que va después de `app.css` y solo refina: barra superior fija y translúcida, tarjetas separadas por tono y sombra en vez de bordes, tres jerarquías de botón, pestañas con subrayado animado, turno activo con brillo suave, diálogos y menús con entrada animada, y una guía de tres pasos en la pantalla de bienvenida. Respeta `prefers-reduced-motion`.

## Modelos 3D (KayKit, CC0)

Mesas, sillas, barriles, cajas, pilares, camas, estanterías, antorchas, escombros, árboles, arbustos, rocas y cofres usan modelos reales de [KayKit](https://kaylousberg.com) (Kay Lousberg), licencia **CC0**: *Dungeon Remastered* y *Medieval Hexagon Pack*. Están en `public/models/` (con sus licencias), se cargan bajo demanda, se comparten entre copias y se guardan para usar sin conexión. Si un modelo no carga, el objeto se dibuja con formas simples. Los suelos, los muros y el resto de objetos (puertas, escaleras, altares, estatuas, hogueras…) siguen siendo procedurales.


## Créditos de iconos

Los iconos temáticos (dados, armas, mobiliario, mapas…) proceden de [game-icons.net](https://game-icons.net) (Lorc, Delapouite y colaboradores), con licencia [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Se incluyen recortados en `src/components/gameIcons.ts`. El resto de iconos de acción (flechas, cerrar, editar…) son propios.

## Editar un mapa de imagen

En **Ajustes del mapa** de un mapa subido como imagen puedes: cambiarle el **nombre**, **cambiar la imagen**, **girarla** 90°, **moverla y escalarla** bajo la cuadrícula (para que las casillas del dibujo coincidan con la rejilla) y ajustar el **brillo**. Los cambios se ven en 2D y 3D y viajan en la exportación. Sobre cualquier mapa de imagen se pueden colocar **puertas y objetos** con la herramienta «Objetos».

**Convertir en mapa editable** crea un suelo editable del mismo tamaño y deja la imagen como **plantilla semitransparente** (solo para el DM) bajo el editor, para calcar encima suelos, muros y objetos. La visibilidad de la plantilla se regula con un deslizador y se puede ajustar su encaje.

## Imágenes de los personajes de la web

El avatar de un personaje es una dirección pegada por el jugador (Pinterest, Imgur…), de otro dominio y sin CORS,
así que el navegador no puede leerla directamente. Al importar, la app la pide primero tal cual y, si el sitio
la bloquea, **a través de tu web** (`GET /api/v1/imagen?url=`, con tu sesión). El servidor solo acepta PNG, JPG, WebP
y GIF de hasta 5 MB y rechaza direcciones internas o privadas. Esa ruta existe en la web desde la solicitud de
fusión que la añade: sin ella, el mensaje de importación dirá que la imagen quedó bloqueada.

## Modo jugador: cada uno mueve su ficha

La app tiene dos modos. La **consola del DM** (tablet o portátil) lo controla todo. Cada **jugador** abre la misma app en su
móvil o tablet como pantalla de jugador y se conecta al DM (Menú → Jugadores → Mostrar en otro dispositivo; un código por
dispositivo, corto si el DM está conectado a la web).

1. El jugador elige su personaje en «¿A quién llevas?» (solo salen los personajes de jugador, y uno por dispositivo).
   El DM también puede asignarlo o quitarlo desde la lista de dispositivos.
2. Arrastra **solo su ficha**, en 2D o en 3D. El móvil no decide nada: pide el movimiento y el DM lo comprueba.
3. La ficha avanza casilla a casilla por la recta y **se detiene ante un muro** (nunca lo atraviesa), a lo sumo 30 casillas por petición.
4. El DM elige la regla: **Libre**, **Solo en su turno** (la de partida: en combate, cada jugador solo mueve en su turno y sin pasarse del movimiento que le queda; fuera de combate es libre) o **Bloqueado**.
5. Con **Visión de los jugadores** (Ajustes del mapa, junto a la niebla) la niebla se desvela sola alrededor de cada
   personaje (alcance en casillas, sin atravesar muros). Lo desvelado queda desvelado; el DM lo vuelve a tapar con el pincel.
   Dan visión los personajes y los aliados en pie, no los enemigos. La niebla se desvela al soltar la ficha (cuando se coloca o se acaba de arrastrar), no mientras se arrastra.

Limitaciones: no se controla la velocidad por turno (solo el tope por petición), las puertas cerradas no tapan la vista ni
frenan el paso, y el dispositivo del jugador recibe el estado completo de la batalla (la niebla es visual, no una barrera
contra quien abra las herramientas del navegador).


### Dibujar sobre la imagen

Un mapa que subes como imagen se puede **dibujar encima** sin convertirlo: **Mapa → Dibujar sobre la imagen** (o el botón del mismo nombre en «Ajustes del mapa → Imagen del mapa»).

- La imagen se ve **entera**; con la herramienta **Editar mapa** pintas encima muros, suelos, agua, lava, etc. Lo que no dibujas es la propia imagen.
- **Los muros dibujados cuentan:** frenan las fichas de los jugadores, tapan su vista (con «Visión de los jugadores») y las fichas nuevas no caen encima.
- **En 3D** la imagen es el suelo, los muros se levantan sobre ella y el resto de lo pintado se ve como una mancha de color traslúcida. Las alturas y los modelos de suelo no se usan en este modo.
- **Borrar** devuelve una casilla a ser solo la imagen. **Quitar el dibujo** (en «Ajustes del mapa») lo borra todo y deja la imagen como estaba.
- Viaja en la exportación. No hay plantas ni sótanos en estos mapas; para eso, usa **Convertir en mapa editable** (calcar sobre la imagen).

#### El jugador no ve el mapa

Las imágenes de los mapas y los retratos viven en el dispositivo del DM, y el jugador las pide por la conexión directa. Para que no tarden: las imágenes de más de 0,9 MB se reducen a 2048 px (WebP) antes de enviarse; el jugador ve «Cargando imágenes… N %»; la espera se renueva mientras lleguen datos (se rinde tras 20 s sin recibir nada, con hasta 3 intentos); y si al final no llega, avisa para recargar la página. Si ves el mapa del DM de otra forma (solo la barra de tu personaje y el fondo vacío), abre «Detalles técnicos» en el diálogo y mira si hay conexión.

### Pantalla de jugadores: 2D, zoom y lista

La pantalla de un jugador abre el mapa en **2D** por defecto, con zoom (rueda, pellizco o los botones +/−) y desplazamiento (arrastrar el mapa); arriba a la derecha puede pasar a **3D** (en 3D la cámara la lleva el DM). Arriba a la izquierda hay una lista compacta y plegable: antes del combate muestra a los jugadores, y durante el combate el orden de iniciativa con la ronda.

### Ajustar la cuadrícula y los metros

**Mapa → Ajustar la cuadrícula y los metros…** abre un panel flotante que no tapa el mapa: columnas, filas, cuánto mide una casilla (con cambio de unidad que conserva la distancia real), y, en mapas de imagen, «Calibrar con una medida real» y «Alinear la imagen con la cuadrícula».

### Calibrar la cuadrícula de un mapa de imagen

En **Ajustes del mapa → Calibrar la cuadrícula** (solo mapas de imagen): 1) escribe el ancho y el alto reales de lo que se ve y pulsa «Calcular las casillas» (mantiene lo que vale una casilla) o «Calcular el tamaño de casilla» (mantiene las casillas y corrige los metros); 2) o mide algo conocido con la regla y corrígelo con «La regla marca X y debería ser Y». Las columnas, las filas y los metros por casilla también se pueden poner a mano.

## Enlace de invitación (un solo enlace para todos)

En **Jugadores → Mostrar en otro dispositivo → Enlace para todos** (hace falta estar conectado a la web) el DM crea **un enlace y un QR** válidos 4 horas. Cada jugador lo abre, escribe su nombre y pide entrar; el DM lo ve en la lista y pulsa **Admitir** (o activa «Admitir automáticamente»). La conexión directa se monta sola, sin copiar códigos, y el dispositivo aparece con el nombre del jugador.

- La web solo guarda la oferta y la respuesta de conexión; la batalla sigue yendo directa entre dispositivos.
- Un jugador que no es admitido ve el aviso; al cerrar el enlace, los que lo abran después ven que ya no vale.
- Cada jugador puede pedir entrar una vez por solicitud; la web limita las solicitudes pendientes y las peticiones por minuto.
- «Conectar desde otra red» (STUN) viene activado para quien entra por enlace; el DM lo elige en el mismo diálogo.
- **Si el jugador se queda en «Conectando…»:** tras 45 segundos ve el motivo probable y un botón «Volver a intentar». Casi siempre son routers estrictos entre redes distintas, que sin un servidor de retransmisión (TURN) no dejan conectar. Para añadirlo, define al compilar la app `VITE_ICE_SERVERS` con una lista JSON, por ejemplo `[{"urls":"turn:mi.servidor:3478","username":"usuario","credential":"clave"}]`; se usa cuando «Conectar desde otra red» está activo. Lo que va en una variable `VITE_` queda visible en la app publicada: usa credenciales solo para ese fin.
- Requiere que la web tenga las rutas `/api/v1/room` y haber ejecutado `php artisan migrate` (tablas `salas` y `sala_solicitudes`).

### Pantalla de jugador: vista y cámara

La pantalla de jugador siempre arranca en 2D y su elección 2D/3D no se guarda entre sesiones. En 2D el jugador acerca con la rueda o el pellizco y desplaza arrastrando. En 3D puede orbitar, acercar y desplazar por su cuenta; si el DM mueve su cámara, la del jugador la sigue.

Cuando un jugador arrastra su ficha desde otro dispositivo, la ficha se mueve en el mapa del DM pero no desvela niebla por el camino: la visión solo se aplica donde la suelta. La barra inferior del jugador muestra solo el nombre de su personaje, la regla de movimiento y el botón «Cambiar».

### Mapa 2D, muros de visión, colocar fichas y vida del jugador

- **Mover el mapa acercado:** arrastrar en un hueco con la herramienta «Mover»; **Mayús + rueda** (o el desplazamiento lateral del trackpad) mueven de lado; mantener **Espacio** con el puntero sobre el mapa y arrastrar lo mueve con cualquier herramienta; con dos dedos en pantallas táctiles. La rueda sola y el pellizco hacen zoom.
- **Muros que bloquean la vista:** en un mapa de imagen, el botón «Muros» de la barra de herramientas prepara el dibujo sobre la imagen y activa el pincel de muro. La visión de los jugadores no atraviesa esos muros (activa «Visión de los jugadores» en los ajustes del mapa).
- **Colocar un combatiente donde quieras:** en «Colocar en el mapa», arrastra su botón hasta el punto del mapa (ratón o dedo). Un clic sin arrastrar lo coloca en el centro, ya no en la esquina; si la casilla está ocupada o es muro, usa la libre más cercana.
- **Pantalla del jugador:** una tarjeta arriba, en el centro, muestra el nombre y la vida de su personaje.

### Escenas centradas, barrera invisible y pincel

- **Escenas:** cuando el DM muestra la narración, los jugadores ven el título y el texto en una tarjeta en mitad de la pantalla, sobre el mapa atenuado (antes sustituía todo el mapa).
- **Barrera invisible:** en un mapa de imagen, el botón «Muros» dibuja por defecto con el material «Barrera invisible». Bloquea el paso y la visión como un muro, pero no se dibuja como piedra: el DM la ve como una trama punteada turquesa y los jugadores no ven nada (ni en 2D ni en 3D). Se puede cambiar a muro de ladrillo o roca en la barra del editor. Al convertir el mapa en editable completo, las barreras pasan a muros reales.
- **Pincel:** los jugadores conectados desde otro dispositivo (y el DM, con la herramienta «Pincel» de la barra) dibujan sobre el mapa 2D. Elegir color y grosor, deshacer el último trazo, borrar los propios, y el DM puede borrar todos o desactivar el pincel de los jugadores. Los trazos los valida el DM (límite de puntos, de trazos por dispositivo y de tasa) y se reparten a todos; no se guardan con la batalla. Solo se ven en 2D.

## Enemigos ocultos

Para que los jugadores no sepan dónde están los enemigos ni quiénes son hasta que los descubran:

- **Ocultar:** al añadir un enemigo o aliado, marca **«Oculto a los jugadores»**. Con uno ya añadido, pulsa el botón de la nube en su fila de iniciativa (vuelve a pulsarlo para descubrirlo). Los personajes de jugador no se pueden ocultar.
- **Qué no ven los jugadores:** ni su ficha en el mapa (2D ni 3D), ni su fila en la lista, ni su sitio en el orden de turnos. El dispositivo del jugador ni siquiera recibe sus datos. En la pantalla de presentación local también desaparecen.
- **Qué ve el DM:** la ficha atenuada con un borde discontinuo, y la fila con un fondo rayado.
- **Descubrirlos solos:** con **Visión de los jugadores** y niebla activas, un oculto se descubre en cuanto un jugador suelta su ficha donde lo ve (sin atravesar muros) y queda anotado en el registro. No se descubre mientras se arrastra, solo al soltar. Si lo vuelves a ocultar a mano estando a la vista, se respeta hasta el siguiente movimiento.
- **Importar y exportar:** el estado de oculto viaja en las exportaciones y en los encuentros guardados.
- **Niebla:** un enemigo ya descubierto sigue tapado a los jugadores si su casilla está bajo la niebla.

## Medir y áreas de conjuro para los jugadores

En su pantalla, el jugador tiene la barra **Mover · Medir · Áreas · Pincel**.

- **Medir:** línea o radio de zona, con los metros y las casillas, igual que el DM. Es solo para quien mide: no se envía a nadie.
- **Áreas:** bola de fuego, cono de frío, relámpago, etc., o una forma libre con tamaño y color. El jugador las pide, el DM las valida y todos las ven. Cada jugador puede tener **3** a la vez (la más antigua deja sitio a la nueva), y solo mueve, gira o quita **las suyas**. El DM puede quitarlas todas.
- **Control del DM:** las áreas y el pincel comparten interruptor: **«Los jugadores pueden dibujar y marcar áreas»**, en la barra del pincel del DM. Medir siempre está disponible.


## Quitar la escena

El botón **«Quitar la escena»** (en **Jugadores** y en el panel de Narración) vacía el título y el texto de la escena, y la pantalla de jugadores vuelve al mapa. Después aparece **«Restaurar»** para recuperar lo que había. Las escenas guardadas no se tocan. Elegir **Mapa** en «Qué ven los jugadores» solo cambia de modo: el título de la escena sigue bajo el mapa mientras no la quites.

## Imagen y animación en las escenas

- **Imagen:** en el panel de **Narración**, «Añadir imagen» (PNG, JPG, WebP o GIF). Se reduce a 1600 px de lado en WebP (los GIF se dejan como están). Los jugadores la ven sobre el título y el texto en el modo **Narración**, y tu vista de lectura también. «Quitar imagen» la quita de la escena.
- **Escenas guardadas:** la imagen va con la escena (guardar, actualizar y mostrar). Quitarla de la narración no la borra de las escenas guardadas que la usan.
- **Exportar e importar:** las imágenes de las escenas viajan en el archivo, tanto en las escenas guardadas como en la narración de la batalla.
- **Animación:** al aparecer la escena se desvanece el fondo, la tarjeta sube, la imagen se aclara desde un desenfoque y el título y el texto entran uno tras otro. Se repite al cambiar de escena o de imagen. Se anima aunque el sistema tenga «reducir movimiento» activado, porque la animación la elige el DM; para quitarla, elige «Sin animación».
- **Elegir la animación:** en el panel de Narración, «Animación al mostrarla» ofrece Elevar (la de siempre), Fundido lento, Acercamiento, Desde un lado, Telón, Pergamino, Destello y Sin animación. «Probar» la enseña solo en la pantalla del DM. Se guarda con cada escena y en las exportaciones.

## Guía del DM dentro de la app

**Ayuda → Guía del DM**, el botón **?** de la barra superior o `Ctrl + K` → «Guía» abren una guía con capítulos (primeros pasos, combate, dados, mapas, niebla y muros, medir y áreas, lo que ven los jugadores, narración, web, copias y ajustes, problemas frecuentes y atajos) y un buscador que no distingue tildes ni mayúsculas. La tecla `?` abre directamente los atajos. Se abre sola la primera vez que alguien usa la app en un navegador sin mapas ni combatientes. El texto está en `src/guide/guide.ts`, como datos, para corregirlo sin tocar el diálogo.

## Ocultar o eliminar mapas de golpe

**Mapa → Gestionar mapas…** lista todos los mapas con su tipo, tamaño y fichas. Cada uno se puede abrir, ocultar o eliminar, y con las casillas (o «Marcar todos») se hace con varios a la vez. En el menú **Mapa** también están **Ocultar todos los mapas**, **Mostrar todos los mapas** y **Eliminar todos los mapas…**. Un mapa oculto (`shelved`) no sale en el selector, en la paleta ni a los jugadores, pero conserva fichas, niebla y áreas y viaja en la exportación; abrirlo lo vuelve a mostrar. Al eliminar, las imágenes se borran del navegador solo si ningún otro mapa, encuentro guardado o escena las usa.

## Rediseño v3 y diseño adaptable

`src/styles/redesign.css` (se carga el último) redefine los colores, la tipografía (Cinzel solo en la marca), las superficies, los controles y la estructura para cada tamaño:

- **Escritorio (≥1200 px):** mapa y panel lateral de 23,5 rem.
- **Tablet horizontal (900–1199 px):** mapa y panel lado a lado (20 rem); el menú pasa a una fila desplazable con las acciones a la derecha.
- **Tablet vertical y móvil (≤899 px):** todo en una columna sin solaparse; las pestañas del panel quedan fijas arriba al desplazar y las listas largas del mapa se desplazan dentro.
- **Móvil (≤600 px):** barra superior compacta (ronda y turno arriba, menú y acciones debajo), menús como hoja desde abajo, diálogos a pantalla completa con cabecera fija, bandeja de dados a lo ancho y mandos del 3D abajo a la derecha.

## Economía del turno

En la pestaña **Ficha**, el panel **Su turno** muestra la acción, la acción adicional, la reacción y el movimiento del combatiente (reglas de 2024). Se recuperan al empezar su turno. Las acciones estándar (Atacar, Magia, Correr, Destrabarse, Esquivar, Ayudar, Esconderse, Influir, Buscar, Estudiar, Usar objeto y Preparar) gastan la acción y se anotan en el registro; Correr dobla el movimiento y Esquivar dura hasta su siguiente turno. Mover su ficha durante su turno descuenta el movimiento (diagonal = 1 casilla, 5 pies = 1,5 m). La velocidad es de 30 pies por defecto y se cambia en el panel; viaja en las exportaciones y en los encuentros.

## Reglas de la batalla

La ficha aplica las reglas de 2024: tipo de daño con resistencias, vulnerabilidades e inmunidades; críticos; salvaciones de muerte a 0 PV (con fallos por daño, daño masivo, estabilizar y curar para levantarse); salvación de concentración al recibir daño (CD 10 o la mitad); duración de condiciones en rondas; agotamiento (−2 a las pruebas d20 y −5 pies por nivel); inspiración heroica; espacios de conjuro; usos con recuperación (descanso corto, largo, cada turno, recarga 5–6 o 6, que se tiran solas al empezar su turno); acciones legendarias; y descansos corto y largo. Agarrado, Restringido, Paralizado, Petrificado e Inconsciente dejan la velocidad a 0. Todo viaja en las exportaciones; los encuentros guardan defensas, espacios, usos, legendarias y salvación de CON.

## Fotos de personajes que no se pueden copiar

Los avatares de los personajes de la web suelen ser direcciones de otros sitios (Pinterest, Imgur…) que no dejan que la app los descargue (CORS). La app intenta copiarlos directamente y, si no puede, a través de `/api/v1/imagen` de la web. Si ninguna de las dos funciona, guarda la dirección y muestra la foto tal cual en la lista, la ficha, el mapa 2D y la pantalla de jugadores (para verse no hace falta CORS). En el mapa 3D sale con las iniciales, porque una textura sí necesita poder leer la imagen. Los personajes importados antes de este cambio hay que volver a importarlos.

## Rendimiento

- **Guardado sin bloqueos:** la batalla se guarda en el navegador cuando la app lleva un momento quieta (y al cerrar o esconder la pestaña), no en cada clic. El historial de deshacer ya no se guarda: tras recargar se empieza con el historial vacío.
- **Ventana de jugadores:** solo recibe lo que cambia, no la batalla entera en cada cambio ni cada 2 segundos.
- **Menos repintado:** cada panel se actualiza solo cuando cambia lo que enseña.
- **3D:** un cambio de vida o de turno ya no recalcula las sombras; solo al mover, añadir o quitar fichas.
