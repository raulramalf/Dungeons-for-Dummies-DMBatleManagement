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
}

/** Ficha en un mapa, vinculada a un combatiente. Posición del centro como fracción (0–1) del mapa. */
export interface Token {
  id: string;
  mapId: string;
  combatantId: string;
  x: number;
  y: number;
}
