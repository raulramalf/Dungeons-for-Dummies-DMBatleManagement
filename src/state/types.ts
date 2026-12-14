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

export type ModuleId = "initiative" | "active" | "narration" | "log";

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
