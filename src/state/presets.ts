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
