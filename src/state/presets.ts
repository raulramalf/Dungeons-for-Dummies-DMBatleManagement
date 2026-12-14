import type { ModuleId } from "./types";

export type PresetId = "explore" | "combat" | "cinematic" | "all";

export interface Preset { id: PresetId; label: string; hint: string; modules: Record<ModuleId, boolean> }

const on = (...ids: ModuleId[]): Record<ModuleId, boolean> => ({
  map: ids.includes("map"), initiative: ids.includes("initiative"), active: ids.includes("active"),
  narration: ids.includes("narration"), log: ids.includes("log"),
});

export const VIEW_PRESETS: Preset[] = [
  { id: "explore", label: "Exploración", hint: "Mapa, narración y registro", modules: on("map", "narration", "log") },
  { id: "combat", label: "Combate", hint: "Mapa, iniciativa, combatiente activo y registro", modules: on("map", "initiative", "active", "log") },
  { id: "cinematic", label: "Cinemática", hint: "Solo mapa y narración, con el texto grande", modules: on("map", "narration") },
  { id: "all", label: "Todo", hint: "Todos los paneles", modules: on("map", "initiative", "active", "narration", "log") },
];

/** El preset que coincide exactamente con los paneles visibles, o null si el DM los ha personalizado. */
export function activePreset(modules: Record<ModuleId, boolean>): PresetId | null {
  const ids = Object.keys(modules) as ModuleId[];
  return VIEW_PRESETS.find((p) => ids.every((m) => !!p.modules[m] === !!modules[m]))?.id ?? null;
}

/** Columnas de la fila bajo el mapa (el mapa ocupa siempre una fila entera): iniciativa, activo y la lateral (narración/registro). */
export function visibleColumns(m: Record<ModuleId, boolean>): number {
  return [m.initiative, m.active, m.narration || m.log].filter(Boolean).length;
}

/** La vista «cinemática»: solo mapa y/o narración, sin paneles de combate. */
export const isCinematic = (m: Record<ModuleId, boolean>) => m.narration && !m.initiative && !m.active && !m.log;

/** Tamaños del texto de la narración en la vista de lectura (rem). */
export const READ_SIZES = [1.25, 1.6, 2, 2.6, 3.4] as const;
/** Índice de `READ_SIZES` por defecto. */
export const DEFAULT_READ_SIZE = 2;

/** Sube o baja un escalón el tamaño; no sale de la escala y un valor desconocido vuelve al de por defecto. */
export function stepReadSize(index: number, delta: -1 | 1): number {
  const i = Number.isInteger(index) && index >= 0 && index < READ_SIZES.length ? index : DEFAULT_READ_SIZE;
  return Math.min(READ_SIZES.length - 1, Math.max(0, i + delta));
}

/** Lee el tamaño guardado: ausente (null), vacío o fuera de la escala → el de por defecto (Number(null) sería 0). */
export function parseReadSize(raw: string | null): number {
  if (raw === null || raw.trim() === "") return DEFAULT_READ_SIZE;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n < READ_SIZES.length ? n : DEFAULT_READ_SIZE;
}
