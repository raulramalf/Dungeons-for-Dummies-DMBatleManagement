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
  /** Retrato propio (clave en IndexedDB). Sin él, la ficha muestra las iniciales. */
  imageKey?: string | null;
  /** Si viene de la ficha de una campaña en la web: permite devolverle los PG al terminar. Nunca se exporta. */
  web?: { campaignId: number; characterId: number } | null;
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
}

export const CONDITIONS = [
  "Agarrado", "Asustado", "Aturdido", "Cegado", "Derribado", "Encantado",
  "Envenenado", "Ensordecido", "Incapacitado", "Inconsciente", "Invisible",
  "Paralizado", "Petrificado", "Restringido", "Concentración",
] as const;

export interface MapDef {
  id: string;
  name: string;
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
}

/** Objeto que se abre y se cierra: puerta, trampilla, cofre o reja. Rectángulo en casillas (en una puerta o reja, el lado largo es el ancho). */
export type FeatureKind = "door" | "trapdoor" | "chest" | "gate";
export interface Feature { id: string; kind: FeatureKind; name: string; x: number; y: number; w: number; h: number }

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
}

/**
 * Encuentro guardado: un grupo de combatientes (con sus PG máximos, CA e imagen) y, opcionalmente, un mapa con
 * sus fichas, niebla y áreas. Se guarda «a estrenar» (PG al máximo, sin condiciones) para reutilizarlo en otra sesión.
 */
export interface EncounterCombatant {
  name: string; kind: Kind; initiative: number; maxHp: number; ac: number; imageKey: string | null; revealed: boolean;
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
export interface Scene { id: string; name: string; title: string; text: string }
