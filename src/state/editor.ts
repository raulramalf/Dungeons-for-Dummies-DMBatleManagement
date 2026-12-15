import { create } from "zustand";
import type { Terrain } from "./types";

/** Estado de la interfaz del editor de mapas (no se guarda con la batalla). */
export type EditTool = "paint" | "height" | "erase" | "wall";
export type EditShape = "brush" | "rect" | "frame" | "fill";
const MAX_HISTORY = 40;

interface EditorState {
  tool: EditTool; shape: EditShape; mat: number; brush: number; level: number;
  /** Material del muro que levanta la herramienta «Muro» (ladrillo o roca). */
  wallMat: number;
  /** Cuántos pasos se pueden deshacer / rehacer en el mapa activo (los guardados viven en `history`). */
  canUndo: boolean; canRedo: boolean;
  set(p: Partial<Pick<EditorState, "tool" | "shape" | "mat" | "brush" | "level" | "wallMat">>): void;
}
export const useEditor = create<EditorState>((set) => ({
  tool: "paint", shape: "brush", mat: 2, brush: 1, level: 1, wallMat: 13, canUndo: false, canRedo: false,
  set: (p) => set(p),
}));

/** Historial de terreno por mapa, solo en memoria. */
const past = new Map<string, Terrain[]>(), future = new Map<string, Terrain[]>();
const refresh = (mapId: string | null) => useEditor.setState({ canUndo: !!mapId && (past.get(mapId)?.length ?? 0) > 0, canRedo: !!mapId && (future.get(mapId)?.length ?? 0) > 0 });

export const history = {
  /** Guarda el terreno actual antes de un trazo. */
  push(mapId: string, t: Terrain) { const a = past.get(mapId) ?? []; a.push(t); if (a.length > MAX_HISTORY) a.shift(); past.set(mapId, a); future.set(mapId, []); refresh(mapId); },
  undo(mapId: string, current: Terrain): Terrain | null { const a = past.get(mapId); const t = a?.pop(); if (!t) return null; const f = future.get(mapId) ?? []; f.push(current); future.set(mapId, f); refresh(mapId); return t; },
  redo(mapId: string, current: Terrain): Terrain | null { const f = future.get(mapId); const t = f?.pop(); if (!t) return null; const a = past.get(mapId) ?? []; a.push(current); past.set(mapId, a); refresh(mapId); return t; },
  clear(mapId: string) { past.delete(mapId); future.delete(mapId); refresh(mapId); },
  refresh,
};
