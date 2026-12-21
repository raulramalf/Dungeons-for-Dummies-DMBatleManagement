import type { SceneAnim } from "./sceneAnim";
export type Kind = "pc" | "ally" | "enemy";

export interface Combatant {
  id: string;
  name: string;
  kind: Kind;
  initiative: number;
  hp: number;
  maxHp: number;
  tempHp: number;
  ac: number;
  conditions: string[];
  /** Si es false, el combatiente aparece como «???» en la vista (para sorpresas del DM). */
  revealed: boolean;
  /** Oculto a los jugadores: no aparece en su mapa ni en su lista hasta que el DM lo descubre (o lo ven con la visión de los jugadores). */
  hidden?: boolean;
  /** Retrato propio (clave en IndexedDB). Sin él, la ficha muestra las iniciales. */
  imageKey?: string | null;
  /** Casillas de lado que ocupa su ficha en el mapa (por defecto 1). */
  size?: number;
  /** Escala y desplazamiento de la imagen dentro de la ficha (1, 0, 0 por defecto). */
  imgScale?: number; imgX?: number; imgY?: number;
  /** Ficha de consulta (ataques, rasgos…). Solo la ve el DM. */
  sheet?: import("./sheet").Section[];
  /** Modificador de iniciativa (para volver a tirarla). */
  initMod?: number;
  /** Si viene de la ficha de una campaña en la web: permite devolverle los PG al terminar. Nunca se exporta. */
  web?: { campaignId: number; characterId: number } | null;
  /** Velocidad en pies (30 por defecto). */
  speed?: number;
  /** Lo gastado en su turno actual. */
  turn?: import("./turn").TurnUse;
  /** Salvaciones de muerte (solo a 0 PV). */
  death?: import("./rules").DeathSaves;
  /** CD de la salvación de concentración pendiente tras recibir daño. */
  concDC?: number | null;
  /** Bonificador de salvación de Constitución (para la concentración). */
  conSave?: number;
  resist?: string[]; vuln?: string[]; immune?: string[];
  /** Rondas que le quedan a cada condición (sin entrada: indefinida). */
  condRounds?: Record<string, number>;
  /** Agotamiento 0–6 (2024: −2 a las pruebas d20 y −5 pies de velocidad por nivel). */
  exhaustion?: number;
  /** Espacios de conjuro por nivel (1–9) y cuántos ha gastado. */
  slots?: number[]; slotsUsed?: number[];
  /** Usos de rasgos y objetos (Furia, Aliento…). */
  uses?: import("./rules").Use[];
  legendary?: { max: number; used: number };
  inspiration?: boolean;
  /** Dados de golpe: tipo de dado, cuántos tiene y cuántos ha gastado (se recuperan en el descanso largo). */
  hitDice?: { die: number; max: number; used: number };
  /** Modificador de Constitución (para curarse con los dados de golpe). */
  conMod?: number;
  /** Ataques y conjuros para usar sobre el mapa (bonificador, daño, alcance, área). */
  attacks?: import("./attacks").Attack[];
  /** Dirección pública de su foto en la web cuando no se pudo copiar: se muestra tal cual (sin copiarla). */
  imageUrl?: string;
}

export type ModuleId = "map" | "initiative" | "active" | "narration" | "log";

export interface LogEntry {
  id: string;
  round: number;
  text: string;
}

export interface Narration {
  title: string;
  text: string;
  /** Imagen de la escena (clave de IndexedDB), para enseñarla a los jugadores. */
  imageKey?: string | null;
  /** Animación de entrada para los jugadores (sin ella, «Elevar»). */
  anim?: SceneAnim;
}

export const CONDITIONS = [
  "Agarrado", "Asustado", "Aturdido", "Cegado", "Derribado", "Encantado",
  "Envenenado", "Ensordecido", "Incapacitado", "Inconsciente", "Invisible",
  "Paralizado", "Petrificado", "Restringido", "Concentración", "Esquivando",
] as const;

/** Ajustes de la imagen de un mapa subido (giro en cuartos de vuelta, desplazamiento en casillas, zoom y brillo). */
export interface ImageAdjust { rot: 0 | 1 | 2 | 3; dx: number; dy: number; zoom: number; bright: number }

export interface MapDef {
  id: string;
  name: string;
  /** Oculto: no sale en el selector ni a los jugadores, pero se conserva para volver a usarlo. */
  shelved?: boolean;
  /** Clave en IndexedDB de la imagen de fondo (null = tablero vacío). */
  imageKey: string | null;
  cols: number;
  rows: number;
  showGrid: boolean;
  /** Niebla de guerra: si está activa, solo las casillas de `revealed` («x,y») se ven sin velo. */
  fogEnabled: boolean;
  revealed: string[];
  /** Escala para medir: distancia de una casilla, en metros o pies. */
  unit: Unit;
  cellDist: number;
  /** «simple»: la diagonal cuenta como una casilla; «alterna»: 1,2,1,2… (regla opcional del DMG). */
  diagonal: Diagonal;
  /** Si viene de «Mapas de ejemplo»: de cuál (de él salen los muros 3D y las salas). */
  sample?: "dungeon" | "forest" | "tavern" | "cave";
  /** Ids de las puertas, trampillas, cofres y rejas del mapa de ejemplo que están abiertos (el resto, cerrados). */
  open?: string[];
  /** Puertas y objetos colocados por el DM en este mapa (se suman a los del mapa de ejemplo). */
  features?: Feature[];
  /** Mapa creado en el editor (suelos, materiales y alturas por casilla). Sin él, el mapa usa imagen o es de ejemplo. */
  terrain?: Terrain;
  /** Si el mapa es una planta de un edificio con varias. */
  building?: Building;
  /** Ajustes de la imagen de fondo (giro, desplazamiento, zoom, brillo). */
  imgAdj?: ImageAdjust;
  /** Mapa de imagen convertido en editable: opacidad (0–1) con que la imagen se ve bajo el editor para calcar encima. 0 = oculta. */
  underlay?: number;
  /** Mapa de imagen con dibujo encima: la imagen se ve entera y el terreno solo pinta lo que el DM dibuja (muros, agua…). Lo «vacío» es suelo libre, no un hueco. */
  overlay?: boolean;
  /** Salas propias del mapa (las de un mapa de ejemplo convertido en editable). */
  rooms?: Room[];
  /** Con salas: solo ellas deciden qué se ve bajo la niebla (si no, cuenta cualquier casilla). */
  roomsOnly?: boolean;
  /** Visión de los jugadores: con ella, la niebla se desvela sola alrededor de sus fichas (radio en casillas). */
  vision?: { radius: number };
}

/** Una sala del mapa: un conjunto de casillas que el DM puede ocultar o revelar de una vez. */
export interface Room { id: string; name: string; cells: [number, number][] }

/** Objeto que se abre y se cierra: puerta, trampilla, cofre o reja. Rectángulo en casillas (en una puerta o reja, el lado largo es el ancho). */
export type OpenKind = "door" | "trapdoor" | "chest" | "gate";
/** Mobiliario y decorado (no se abren): columna, mesa, barril, árbol, escalera… */
export type DecorKind = "pillar" | "table" | "chair" | "barrel" | "crate" | "tree" | "rock" | "bed" | "bookshelf" | "statue" | "altar" | "brazier" | "well" | "stairs" | "rug" | "bush"
  | "torch" | "campfire" | "rubble" | "bones" | "pot" | "log" | "stalagmite" | "mushroom" | "flowers";
export type FeatureKind = OpenKind | DecorKind;
export interface Feature {
  id: string; kind: FeatureKind; name: string; x: number; y: number; w: number; h: number;
  /** Oculto a los jugadores (puerta secreta, cofre escondido…): el DM lo ve en fantasma. */
  hidden?: boolean;
  /** Puerta doble (dos hojas que se abren en sentidos opuestos). */
  double?: boolean;
  /** Giro en grados (múltiplos de 15). */
  rot?: number;
  /** Escalera: a qué planta (id de otro mapa del mismo edificio) lleva. */
  link?: string;
}

/** Terreno editable: un material y una altura por casilla (fila a fila, `cols × rows`). */
export interface Terrain {
  mat: number[]; h: number[];
  /** Muros finos (en el borde de las casillas, no ocupan casilla): estilo (`THIN` de terrain.ts) de cada borde horizontal; 0 = ninguno.
   *  `eh[y * cols + x]` es el borde de arriba de la casilla (x, y); hay `rows + 1` filas de bordes. */
  eh?: number[];
  /** Ídem para los bordes verticales: `ev[y * (cols + 1) + x]` es el borde de la izquierda de la casilla (x, y); hay `cols + 1` columnas de bordes. */
  ev?: number[];
  /** Capas 2 y 3 (como en RPG Maker): un material por casilla que se dibuja ENCIMA del suelo, sin autotile; 0 = vacía. Solo decoran (no cambian altura, muros ni visión). */
  l2?: number[]; l3?: number[];
}
/** Planta de un edificio: las plantas de un mismo edificio comparten `id` y se ordenan por `level` (0 = planta baja, negativo = sótano). */
export interface Building { id: string; level: number }

export type Unit = "m" | "ft";
export type Diagonal = "simple" | "alterna";

/** Ficha en un mapa, vinculada a un combatiente. Posición del centro como fracción (0–1) del mapa. */
export interface Token {
  id: string;
  mapId: string;
  combatantId: string;
  x: number;
  y: number;
}

export type Shape = "sphere" | "cone" | "line" | "cube";

/**
 * Plantilla de área de un conjuro o efecto. `size` y `width` están en las unidades del mapa
 * (metros o pies); (x, y) es el punto de origen como fracción del mapa:
 * centro en esfera y cubo, vértice en cono y arranque en línea. `angle` en grados.
 */
export interface Template {
  id: string;
  mapId: string;
  shape: Shape;
  name: string;
  size: number;
  width: number;
  x: number;
  y: number;
  angle: number;
  color: string;
  /** Dispositivo de jugador que la ha puesto (si no lo puso el DM). */
  owner?: string;
}

/**
 * Encuentro guardado: un grupo de combatientes (con sus PG máximos, CA e imagen) y, opcionalmente, un mapa con
 * sus fichas, niebla y áreas. Se guarda «a estrenar» (PG al máximo, sin condiciones) para reutilizarlo en otra sesión.
 */
export interface EncounterCombatant {
  name: string; kind: Kind; initiative: number; maxHp: number; ac: number; imageKey: string | null; revealed: boolean; hidden?: boolean;
  size?: number; imgScale?: number; imgX?: number; imgY?: number;
  sheet?: import("./sheet").Section[];
  initMod?: number;
  speed?: number;
  resist?: string[]; vuln?: string[]; immune?: string[];
  attacks?: import("./attacks").Attack[];
  slots?: number[]; uses?: import("./rules").Use[]; legendary?: { max: number; used: number }; conSave?: number;
  imageUrl?: string;
}
export type EncounterMap = Omit<MapDef, "id"> & {
  /** Fichas: índice en `combatants` y posición (fracción 0–1). */
  tokens: { c: number; x: number; y: number }[];
  templates: Omit<Template, "id" | "mapId">[];
};
export interface Encounter {
  id: string; name: string; savedAt: string; combatants: EncounterCombatant[]; map?: EncounterMap;
}


/** Escena de narración guardada: se muestra copiándola a la narración actual. */
export interface Scene { id: string; name: string; title: string; text: string; imageKey?: string | null; anim?: SceneAnim }
