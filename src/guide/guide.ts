import type { IconName } from "../components/Icon";
/**
 * Guía del DM dentro de la app. Solo datos: el diálogo `GuideDialog` la pinta y la busca.
 * Formato del texto: **negrita** y `tecla` (se muestra como tecla). Nada de HTML.
 */
export interface GuideSection { h: string; p?: string; steps?: string[]; tips?: string[] }
export interface GuideChapter { id: string; title: string; icon: IconName; intro: string; sections: GuideSection[] }

export const GUIDE: GuideChapter[] = [
  {
    id: "start", title: "Primeros pasos", icon: "d20",
    intro: "Esta app es tu pantalla de DM: llevas el combate, el mapa y la narración, y decides qué ven los jugadores en otra ventana o en sus propios dispositivos.",
    sections: [
      {
        h: "Tu primera partida en cinco minutos",
        steps: [
          "Crea o elige un mapa: **Mapa → Mapas de ejemplo…** para empezar ya, o **Mapa → Subir una imagen…** si tienes el tuyo.",
          "Añade combatientes en la pestaña **Iniciativa** del panel derecho: nombre, tipo (**Jugador**, **Enemigo** o **Aliado**), PG, CA e iniciativa, y pulsa **Añadir**.",
          "Pon sus fichas en el mapa: en **Colocar en el mapa** pulsa un nombre (va al centro) o arrástralo hasta la casilla que quieras.",
          "Enseña el mapa a los jugadores: botón **Jugadores** de la barra superior → **Abrir pantalla de jugadores** (para una tele) o **Mostrar en otro dispositivo** (para sus móviles).",
          "Pulsa **Empezar combate**. Cada `N` pasa al siguiente turno.",
        ],
      },
      {
        h: "La pantalla de inicio",
        p: "Al abrir la app sale el **inicio**: entra con tu cuenta de Dungeons for Dummies para tener tu **biblioteca** con carpetas, o pulsa **Probar sin cuenta** para jugar solo en este dispositivo. Todo lo explica el capítulo **Inicio, cuenta y biblioteca**.",
      },
      {
        h: "Cómo está organizada la pantalla",
        steps: [
          "**Barra superior:** ronda, botones de turno, deshacer, **Buscar** (`Ctrl + K`), ayuda (`?`), **Jugadores** y el menú con todas las opciones (Archivo, Mapa, Herramientas, Vista, Pantalla, Combate, Ayuda).",
          "**Centro:** el mapa, con su columna de herramientas a la izquierda y la barra rápida del combatiente elegido.",
          "**Derecha:** el turno actual arriba y las pestañas **Iniciativa**, **Ficha**, **Narración** y **Registro**.",
        ],
        tips: ["Si no encuentras algo, pulsa `Ctrl + K` y escribe lo que quieres hacer: la paleta busca en todos los menús, combatientes y mapas."],
      },
      {
        h: "Dónde se guarda todo",
        p: "Todo se guarda solo en este navegador (no hace falta cuenta). Si cambias de dispositivo o quieres una copia, usa **Archivo → Exportar / importar…**. La app se puede instalar y funciona sin conexión.",
        tips: ["Borrar los datos del navegador borra tus batallas: exporta una copia de vez en cuando."],
      },
    ],
  },
  {
    id: "library", title: "Inicio, cuenta y biblioteca", icon: "home",
    intro: "Con tu cuenta de Dungeons for Dummies guardas partidas, mapas, encuentros y escenas en carpetas que tienes en cualquier dispositivo. La app solo se abre desde una campaña de la web, de la que seas DM.",
    sections: [
      {
        h: "Entrar desde tu campaña",
        steps: [
          "En la web de Dungeons for Dummies, entra con tu cuenta y abre **Campañas**.",
          "Entra en una campaña **de la que seas DM** (o créala).",
          "Pulsa **Abrir en el Gestor de batalla**, arriba a la derecha. La app se abre en otra pestaña con tu sesión iniciada.",
          "Ves tu **biblioteca** con la carpeta de esa campaña abierta. Si aún no tenía, se crea con su nombre. Tu nombre sale arriba a la derecha y en la barra de la batalla.",
          "Es la única forma de entrar: sin sesión, la app solo muestra la portada. El acceso del botón vale una vez y dos minutos; la sesión de la app dura 30 días en ese dispositivo.",
        ],
        tips: [
          "La contraseña no se guarda: la app recibe un permiso que caduca. **Cerrar sesión** lo anula en este dispositivo.",
          "Con la misma sesión se importan personajes, enemigos y campañas (**Archivo → Conectar con la web…**).",
        ],
      },
      {
        h: "Ir y volver entre el inicio y la batalla",
        steps: [
          "**Volver a la batalla** (arriba a la derecha del inicio) o la tecla `Esc` cierran el inicio sin tocar nada.",
          "Desde la batalla, pulsa **tu nombre** en la barra superior (o **Entrar** si no has iniciado sesión), o usa **Archivo → Inicio y biblioteca**.",
          "Dentro de una carpeta, **‹ Todas las carpetas** te devuelve a la vista con todo.",
          "Si prefieres ir directo a la batalla al abrir la app, marca **No mostrar esta pantalla al abrir la app** al pie del inicio.",
        ],
      },
      {
        h: "Carpetas",
        steps: [
          "Pulsa **Nueva carpeta**, ponle un nombre y, si quieres, elige una de tus **campañas**: la carpeta saldrá con el icono de la corona y el nombre de la campaña debajo.",
          "**Todo** muestra todo lo que tienes; **Sin carpeta**, lo que no está en ninguna.",
          "Con una carpeta abierta: **Renombrar**, cambiar su **campaña** con el desplegable, o **Borrar carpeta**. Al borrarla, lo que tenía dentro pasa a **Sin carpeta** (no se pierde).",
        ],
        tips: ["Una forma cómoda de ordenarte: una carpeta por campaña, o una por sesión con sus mapas y encuentros."],
      },
      {
        h: "Subir un mapa a una carpeta",
        steps: [
          "Abre la carpeta y pulsa **Subir imagen de mapa**. Elige la imagen (JPG, PNG o WebP).",
          "La imagen se guarda en la carpeta **y** se abre como mapa en la app, lista para usar.",
          "Ajusta sus casillas para que cuadren con el dibujo en **Mapa → Ajustar la cuadrícula y los metros…**. Después, **Guardar encima** en su tarjeta guarda el mapa ya ajustado.",
          "Si el mapa ya está en la app (de ejemplo, del editor o ya preparado), usa **Un mapa de la app**, elige cuál y ponle nombre.",
        ],
        tips: ["Cada elemento puede pesar hasta **4 MB**, imágenes incluidas. Si una imagen pesa más, el mapa se crea en la app pero no se sube: usa una versión más ligera (JPG o WebP)."],
      },
      {
        h: "Guardar en la biblioteca",
        p: "Con la carpeta elegida, la barra **Guardar aquí** sube lo que tienes ahora en la app:",
        steps: [
          "**Partida actual:** combatientes, turno y ronda, registro, narración y todos los mapas con sus fichas y su niebla, más tus encuentros y escenas guardados.",
          "**Un mapa de la app:** solo ese mapa, con sus fichas, áreas, puertas y objetos.",
          "**Mis encuentros:** todos tus encuentros guardados.",
          "**Mis escenas:** todas tus escenas de narración guardadas, con sus imágenes.",
        ],
        tips: ["Si no hay carpeta abierta (estás en **Todo**), se guarda en **Sin carpeta**; luego lo puedes mover."],
      },
      {
        h: "Cada elemento guardado",
        steps: [
          "**Miniatura:** cada tarjeta enseña una imagen pequeña del mapa (o de la primera escena con imagen). Pulsarla es lo mismo que **Abrir** o **Añadir**. Lo que guardaste antes de que hubiera miniaturas la recibe solo la primera vez que abres la biblioteca.",
          "**Abrir** (partidas): sustituye la batalla y los mapas de este dispositivo por la partida guardada. Pide confirmación.",
          "**Añadir** (mapas, encuentros y escenas): se suman a lo que ya tienes, sin borrar nada.",
          "**Guardar encima:** actualiza ese elemento con lo que tienes ahora (la partida actual, el mapa abierto, o tus encuentros o escenas).",
          "El **lápiz** lo renombra, el **desplegable** lo mueve a otra carpeta y la **papelera** lo borra (eso no se puede deshacer).",
          "Los botones **Todos · Partida · Mapa · Encuentros · Escenas** filtran lo que ves.",
        ],
      },
      {
        h: "Jugadores y sesión caducada",
        p: "Los jugadores no entran por aquí: usan el enlace o el QR que les pasas desde **Jugadores**, y la ventana para la tele tampoco pide sesión. Si tu sesión caduca o la cierras, vuelve a pulsar **Abrir en el Gestor de batalla** en tu campaña; la batalla de este navegador sigue guardada.",
      },
      {
        h: "Si la biblioteca da un error",
        steps: [
          "**«La biblioteca aún no está activada en la web»** o un **error 500**: falta ejecutar `php artisan migrate` en la base de datos de la web.",
          "**«No estás conectado» / sesión caducada:** vuelve a iniciar sesión desde la portada.",
          "**Las miniaturas no salen:** la web necesita su última migración; sin ella todo funciona, pero sin imágenes.",
        ],
      },
    ],
  },
  {
    id: "combat", title: "Combate e iniciativa", icon: "swords",
    intro: "La pestaña Iniciativa es el corazón del combate: el orden de turnos, la vida y el estado de cada combatiente.",
    sections: [
      {
        h: "El turno: acción, adicional, reacción y movimiento",
        p: "En la pestaña **Ficha**, el panel **Su turno** lleva lo que le queda al combatiente, con las reglas de 2024.",
        steps: [
          "**Acción**, **Adicional** y **Reacción**: pulsa cada una para marcarla como usada o libre. Al empezar su turno se recuperan todas.",
          "**Acciones estándar**: Atacar, Magia, Correr, Destrabarse, Esquivar, Ayudar, Esconderse, Influir, Buscar, Estudiar, Usar objeto y Preparar. Cada una gasta la acción y queda en el registro.",
          "**Correr** dobla el movimiento del turno. **Esquivar** pone «Esquivando», que se quita solo al empezar su siguiente turno.",
          "Tirar un ataque desde su ficha también gasta la acción.",
          "**Movimiento**: al mover su ficha en el mapa durante su turno se descuenta lo recorrido (en diagonal cuenta una casilla). Si se pasa, la barra se pone roja. La velocidad se cambia en el mismo panel.",
        ],
        tips: ["Si tiene más de una acción (Oleada de acción), vuelve a pulsar **Acción** para liberarla.", "**Reiniciar** le devuelve todo el turno."],
      },
      {
        h: "Reglas de la batalla",
        p: "La ficha aplica las reglas de 2024 por ti; tú siempre puedes corregirlo a mano.",
        steps: [
          "**Tipo de daño y crítico**: elige el tipo junto a la cantidad. Se aplican solas las **resistencias** (mitad), **vulnerabilidades** (doble) e **inmunidades** que pongas en **Defensas**.",
          "**A 0 PV** un personaje cae inconsciente y aparece el recuadro de **salvaciones de muerte**: tira el d20 (10+ éxito, 1 = dos fallos, 20 = 1 PV) o **Estabilizar**. Cada golpe a 0 PV suma un fallo (dos si es crítico) y el daño que iguala sus PV máximos lo mata. Curarle lo levanta.",
          "**Concentración**: si tiene la condición y recibe daño, aparece la salvación con su CD (10 o la mitad del daño). Tírala con su salvación de CON y pulsa **La mantiene** o **La pierde**.",
          "**Duración de condiciones**: pon las rondas y se quitan solas al empezar su turno.",
          "**Agotamiento** (−2 a las pruebas d20 y −5 pies por nivel) e **Inspiración heroica**.",
          "**Espacios de conjuro**, **usos** (Furia, Aliento…) con su recuperación, recargas 5–6 que se tiran solas y **acciones legendarias**.",
          "**Descanso corto** y **largo** en cada ficha; el largo devuelve PV, espacios y usos y quita un nivel de agotamiento.",
        ],
      },
      {
        h: "Añadir combatientes",
        steps: [
          "En **Iniciativa**, rellena el formulario de abajo y pulsa **Añadir**. Con **Copias** creas varios iguales (Goblin 1, Goblin 2…).",
          "Tipos: **Jugador** (lo puede llevar un jugador y ve por la niebla), **Aliado** (de tu lado, también ve) y **Enemigo**.",
          "Marca **Oculto a los jugadores** para emboscadas: no lo verán ni en el mapa ni en la lista hasta que lo descubran.",
          "También puedes traerlos de la web: **Archivo → Conectar con la web…** (ver capítulo «Web de Dungeons for Dummies»).",
        ],
      },
      {
        h: "Turnos",
        steps: [
          "**Empezar combate** ordena por iniciativa y marca al primero. `N` o **Siguiente turno** avanza; `P` retrocede. Al dar la vuelta sube la ronda.",
          "Para tirar iniciativas: **Combate → Tirar iniciativa de todos** o **de los enemigos**. Puedes escribirla a mano en cada fila.",
          "¿Te equivocaste? `Ctrl + Z` o el botón de deshacer revierte el último cambio del combate.",
        ],
      },
      {
        h: "Vida, daño y condiciones",
        steps: [
          "Pulsa un combatiente (en la lista o su ficha en el mapa) para elegirlo. Aparece la barra rápida: escribe una cantidad y pulsa daño o curación.",
          "Los PG temporales se gastan antes que los normales. A 0 PG el combatiente queda caído.",
          "Las **Condiciones** (envenenado, aturdido…) se marcan en la barra rápida o en su ficha y se ven en la ficha del mapa.",
        ],
      },
      {
        h: "La ficha",
        p: "La pestaña **Ficha** muestra todo del combatiente elegido: características, salvaciones, habilidades, ataques y rasgos. Todo se puede editar a mano. Los ataques tienen botón de dado para tirar el ataque y el daño.",
      },
      {
        h: "Encuentros guardados",
        p: "Con **Archivo → Encuentros guardados…** guardas el combate actual (con o sin mapa) y lo cargas otra sesión. Puedes conservar la iniciativa guardada o volver a tirar el d20.",
      },
    ],
  },
  {
    id: "dice", title: "Dados", icon: "d20",
    intro: "Tiradas rápidas sin salir de la app, con el resultado anotado en el Registro.",
    sections: [
      {
        h: "Tirar",
        steps: [
          "**Combate → Tirar dados…** abre la bandeja: elige dados, cantidad y modificador, y tira con o sin ventaja o desventaja.",
          "En la ficha de cada combatiente hay dados rápidos (d4 a d100) y botones de salvación, habilidad y ataque con su bonificador ya sumado.",
          "Con un **objetivo** elegido, el ataque se compara con su CA, avisa del crítico y permite **aplicar el daño** con un toque.",
        ],
        tips: ["Todas las tiradas quedan en la pestaña **Registro**, por si alguien pregunta qué salió."],
      },
    ],
  },
  {
    id: "maps", title: "Mapas", icon: "map",
    intro: "Puedes usar mapas de ejemplo, crearlos desde cero con el editor o subir tus propias imágenes.",
    sections: [
      {
        h: "Tres formas de tener un mapa",
        steps: [
          "**Mapa → Mapas de ejemplo…:** mazmorras, bosque, taberna, cueva, castillo, cripta, templo… Se pueden editar.",
          "**Mapa → Nuevo mapa editable…:** eliges el tamaño y lo pintas tú con el editor (suelos, muros, alturas, plantas).",
          "**Mapa → Subir una imagen…:** usas cualquier mapa dibujado (de un libro, de internet o tuyo). **Tablero vacío** crea una cuadrícula lisa.",
        ],
      },
      {
        h: "Ver el mapa: 2D y 3D",
        steps: [
          "`V` o **Vista → Mapa en 3D / 2D** cambia de vista. El 3D es más vistoso; el 2D es más ligero y preciso.",
          "En 2D: rueda o `+` `−` para el zoom, `0` para ajustarlo a la ventana, y arrastra en un hueco para moverlo (o `Espacio` + arrastrar, o `Mayús` + rueda para ir de lado).",
          "En 3D: arrastra para girar la cámara y usa la rueda para acercar. En **Vista** puedes poner los muros **Altos**, **Bajos** u **Ocultos**, y quitar las **Sombras** si la tablet va justa.",
        ],
      },
      {
        h: "Cuadrícula y metros",
        steps: [
          "**Mapa → Ajustar la cuadrícula y los metros…** abre el panel: columnas, filas y cuánto mide una casilla (por defecto 1,5 m).",
          "En un mapa de imagen, **Calibrar la cuadrícula** calcula las casillas a partir de una medida real, o corrige con la regla (mides una puerta y escribes lo que debería medir).",
          "**Alinear la imagen con la cuadrícula** mueve, escala y gira la imagen hasta que sus casillas coincidan con la rejilla.",
        ],
      },
      {
        h: "Editar un mapa",
        steps: [
          "Herramienta **Editar mapa** (`5`): pinta suelos y materiales, levanta muros, sube o baja alturas. **Borrar** deshace casillas.",
          "**Mapa → Planta arriba / Sótano** añade plantas; las escaleras llevan a las fichas de una planta a otra.",
          "En un mapa de imagen tienes dos caminos: **Dibujar sobre la imagen** (muros y terreno encima de la foto) o **Convertir en mapa editable** (la imagen queda de plantilla para calcar).",
        ],
      },
      {
        h: "Puertas, cofres y objetos",
        steps: [
          "Herramienta **Objetos** (`4`): coloca puertas, puertas dobles, trampillas, cofres, escaleras, mobiliario y decoración en cualquier mapa.",
          "Pulsa un objeto colocado para girarlo, abrirlo o cerrarlo, cambiar su tamaño u **ocultarlo** (puerta secreta, cofre escondido: tú lo ves en fantasma; los jugadores, no).",
        ],
      },
      {
        h: "Ocultar o eliminar mapas",
        steps: [
          "**Mapa → Gestionar mapas…** lista todos tus mapas. Desde ahí puedes ocultar, mostrar, abrir o eliminar cada uno, o marcar varios y hacerlo de golpe.",
          "Un mapa **oculto** desaparece del selector y de la pantalla de los jugadores, pero se guarda con sus fichas y su niebla. Abrirlo lo vuelve a mostrar.",
          "Atajos en el menú **Mapa**: **Ocultar todos los mapas**, **Mostrar todos los mapas** y **Eliminar todos los mapas…**.",
        ],
        tips: ["Eliminar un mapa no se puede deshacer. Si dudas, ocúltalo o exporta una copia antes con **Archivo → Exportar / importar…**."],
      },
    ],
  },
  {
    id: "fog", title: "Niebla, visión y muros", icon: "eye",
    intro: "La niebla tapa lo que los jugadores aún no han descubierto. Tú la ves semitransparente; ellos, opaca.",
    sections: [
      {
        h: "Niebla a mano",
        steps: [
          "Activa **Mapa → Niebla de guerra**. Todo queda tapado para los jugadores.",
          "**Revelar niebla** (`6`) y **Ocultar con niebla** (`7`) funcionan como pinceles: arrastra sobre las casillas.",
          "**Mapa → Revelar todo / Ocultar todo** para hacerlo de golpe.",
        ],
      },
      {
        h: "Visión automática de los jugadores",
        steps: [
          "En los ajustes del mapa activa **Visión de los jugadores** y su alcance en casillas.",
          "Cuando un personaje (o aliado) **suelta** su ficha, se desvela lo que ve desde ahí. Mientras se arrastra no se desvela nada.",
          "La visión no atraviesa muros. Lo desvelado se queda desvelado; vuelve a taparlo con **Ocultar con niebla**.",
        ],
      },
      {
        h: "Muros invisibles en mapas de imagen",
        steps: [
          "Con el mapa de imagen elegido, pulsa en la columna de herramientas el botón del ladrillo, **Muros (bloquean la vista)**.",
          "Pinta las casillas de pared. Tú las ves con una trama turquesa; los jugadores no ven nada, pero esas casillas frenan sus fichas y tapan su visión.",
          "Para quitarlas, usa **Borrar** en la misma herramienta.",
        ],
      },
      {
        h: "Enemigos ocultos",
        p: "Un enemigo oculto (botón de la nube en su fila) no aparece para los jugadores: ni ficha, ni nombre, ni turno. Se descubre solo cuando un jugador suelta su ficha donde puede verlo, o cuando tú lo muestras con el mismo botón.",
      },
    ],
  },
  {
    id: "tools", title: "Medir, áreas y pincel", icon: "line",
    intro: "Herramientas para resolver reglas sobre el mapa.",
    sections: [
      {
        h: "Medir",
        steps: [
          "Herramienta **Medir** (`2`): arrastra entre dos puntos y verás metros y casillas.",
          "En **Herramientas** eliges **Línea entre dos puntos** o **Radio de zona (esfera)**.",
        ],
      },
      {
        h: "Áreas de conjuro",
        steps: [
          "Herramienta **Áreas de conjuro** (`3`): elige forma (círculo, cono, línea, cubo) y tamaño, y pulsa en el mapa.",
          "Las áreas se pueden mover, girar, cambiar de tamaño y quitar. Las ven también los jugadores.",
        ],
      },
      {
        h: "Pincel",
        p: "**Pincel (dibujar sobre el mapa)** sirve para marcar rutas, flechas o notas rápidas. Desde su barra decides si **los jugadores pueden dibujar y marcar áreas**.",
      },
    ],
  },
  {
    id: "players", title: "Lo que ven los jugadores", icon: "monitor",
    intro: "Tienes dos formas de enseñar la partida, y puedes usar las dos a la vez. Siempre manda lo que haces tú: ellos ven los cambios al instante.",
    sections: [
      {
        h: "Una pantalla para todos (tele o segundo monitor)",
        steps: [
          "**Jugadores → Abrir pantalla de jugadores** abre otra ventana. Arrástrala a la tele y ponla a pantalla completa.",
          "Esa ventana es solo para mirar: muestra el mapa con la niebla, sin enemigos ocultos, sin PG de enemigos y sin tus herramientas.",
        ],
      },
      {
        h: "Cada jugador en su móvil o tablet",
        steps: [
          "**Jugadores → Mostrar en otro dispositivo → Enlace para todos → Crear enlace de invitación**.",
          "Comparte el enlace o el código QR por el grupo. Cada jugador lo abre, escribe su nombre y pide entrar.",
          "Tú pulsas **Admitir** (o activas **Admitir automáticamente**). Luego el jugador elige a quién lleva, o se lo asignas en **Lleva a**.",
          "Para que un jugador pueda llevar un personaje, debe existir un combatiente de tipo **Jugador** con su ficha en el mapa.",
        ],
        tips: [
          "Si estáis en redes distintas, marca **Conectar desde otra red** en los dos lados. Algunos routers muy estrictos no dejan conectar.",
          "Para probarlo tú solo, abre el enlace en una ventana privada del navegador o en tu móvil.",
        ],
      },
      {
        h: "Qué puede hacer un jugador conectado",
        steps: [
          "Mover **solo su ficha** (no atraviesa muros), medir, poner hasta 3 áreas de conjuro propias y dibujar si lo permites.",
          "Ve su vida arriba, la lista de jugadores y el orden de turnos, y puede hacer zoom y moverse por el mapa.",
          "Tú decides cuándo se mueve: **Libre**, **Solo en su turno** o **Bloqueado**, en el diálogo de dispositivos. Con **Solo en su turno** (la regla de partida), en combate cada jugador mueve solo en su turno y no puede pasarse del movimiento que le queda; su pantalla le dice cuánto le queda.",
        ],
      },
      {
        h: "Mapa, narración o pausa",
        steps: [
          "En **Jugadores → Qué ven los jugadores**: **Mapa** (mapa, iniciativa y título de la escena), **Narración** (pantalla de lectura) o **Pausa** (pantalla en negro mientras preparas algo).",
          "**Quitar la escena** vacía el texto y la imagen de la narración y vuelve al mapa.",
        ],
      },
    ],
  },
  {
    id: "story", title: "Narración y escenas", icon: "book",
    intro: "Para leer descripciones en voz alta y que los jugadores las vean con una imagen.",
    sections: [
      {
        h: "Contar una escena",
        steps: [
          "Pestaña **Narración**: escribe un título y el texto. Puedes **Añadir imagen** (un lugar, un monstruo, una carta…).",
          "Pon a los jugadores en **Narración** (botón **Jugadores**) y la escena aparecerá en su pantalla con una animación.",
          "En **Animación al mostrarla** eliges cómo aparece: Elevar, Fundido lento, Acercamiento, Desde un lado, Telón, Pergamino, Destello o Sin animación. **Probar** te la enseña solo a ti; cada escena guardada recuerda la suya.",
          "Guarda las escenas que prepares en **Escenas** para mostrarlas con un toque durante la sesión.",
        ],
      },
      {
        h: "Vistas y presentación",
        steps: [
          "**Pantalla** cambia los paneles según el momento: **Exploración**, **Combate**, **Cinemática** o **Todo**.",
          "En la vista **Cinemática**, **Pantalla → Presentar** pone el texto grande a pantalla completa en tu propio dispositivo.",
          "**Pantalla → Solo mapa** deja el mapa ocupando toda la ventana (`Esc` para volver).",
        ],
      },
    ],
  },
  {
    id: "web", title: "Web de Dungeons for Dummies", icon: "link",
    intro: "Si tu grupo usa la web, puedes traer de allí personajes, enemigos y campañas.",
    sections: [
      {
        h: "Conectar e importar",
        steps: [
          "**Archivo → Conectar con la web…** e inicia sesión con tu cuenta de la web.",
          "Pestañas **Personajes**, **Enemigos (bestiario)** y **Una campaña**: elige qué traer y cuántas copias.",
          "Llegan con sus estadísticas, ataques, rasgos e imagen. La iniciativa se toma de su ficha.",
          "Al terminar puedes devolver los **PG finales de los personajes** a la web.",
        ],
        tips: ["Si algo no carga, **Probar conexión** muestra qué parte falla."],
      },
    ],
  },
  {
    id: "data", title: "Guardar, copias y ajustes", icon: "settings",
    intro: "",
    sections: [
      {
        h: "Copias de seguridad",
        steps: [
          "**Archivo → Exportar / importar…** guarda en un archivo la batalla, los mapas (con imágenes), los encuentros y las escenas.",
          "Al importar eliges: reemplazar todo, solo la batalla, o añadir los mapas o lo guardado sin tocar lo demás.",
          "**Archivo → Vaciar batalla** empieza de cero (los mapas y lo guardado se quedan).",
        ],
      },
      {
        h: "Personalizar la app",
        p: "**Pantalla → Ajustes…**: color de acento, fondo, tamaño de la interfaz, forma y tamaño de las fichas, qué muestran (nombre, barra de vida), opciones del mapa 2D y calidad del 3D.",
      },
    ],
  },
  {
    id: "faq", title: "Problemas frecuentes", icon: "scroll",
    intro: "",
    sections: [
      {
        h: "No veo un cambio nuevo de la app",
        p: "Recarga sin caché (`Ctrl + Mayús + R`). Si la tienes instalada, ciérrala y ábrela dos veces: la primera descarga la versión nueva y la segunda la usa.",
      },
      {
        h: "El jugador no puede elegir personaje",
        p: "Solo se pueden llevar combatientes de tipo **Jugador**. Añade uno, o pulsa **Crear y asignárselo** en el diálogo de dispositivos.",
      },
      {
        h: "El jugador se queda en «Conectando…»",
        p: "Marca **Conectar desde otra red** en los dos dispositivos o pon ambos en la misma wifi. **Detalles técnicos** muestra en qué paso se queda.",
      },
      {
        h: "La niebla no se desvela al mover",
        p: "Comprueba que el mapa tiene la **Niebla de guerra** y **Visión de los jugadores** activas, que la ficha es de un Jugador o Aliado con vida, y que no hay un muro delante.",
      },
      {
        h: "Las distancias no cuadran con mi mapa",
        p: "Calibra la cuadrícula: **Mapa → Ajustar la cuadrícula y los metros…** y usa **Calibrar la cuadrícula** con una medida real.",
      },
      {
        h: "El 3D va lento",
        p: "Quita las **Sombras** en **Vista**, baja la **Calidad del 3D** en **Ajustes…** o usa la vista 2D (`V`).",
      },
    ],
  },
];

/** Texto plano de una sección (para buscar), sin marcas de formato. */
export const sectionText = (s: GuideSection) =>
  [s.h, s.p ?? "", ...(s.steps ?? []), ...(s.tips ?? [])].join(" ").replace(/\*\*|`/g, "");

const fold = (t: string) => t.toLocaleLowerCase("es").normalize("NFD").replace(/\p{M}/gu, "");

/** Secciones que contienen todas las palabras de la búsqueda (sin tildes ni mayúsculas). */
export function searchGuide(q: string): { chapter: GuideChapter; section: GuideSection }[] {
  const words = fold(q).split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  const out: { chapter: GuideChapter; section: GuideSection }[] = [];
  for (const chapter of GUIDE) for (const section of chapter.sections) {
    const t = fold(`${chapter.title} ${sectionText(section)}`);
    if (words.every((w) => t.includes(w))) out.push({ chapter, section });
  }
  return out;
}
