import { create } from "zustand";
import type { Terrain } from "./types";

/** Estado de la interfaz del editor de mapas (no se guarda con la batalla). */
export type EditTool = "paint" | "height" | "erase" | "wall" | "thin" | "pick" | "eraseWall" | "eraseThin" | "stamp" | "copy";
export type EditTab = "suelo" | "muros" | "gomas" | "plantillas";
export type EditShape = "brush" | "rect" | "frame" | "fill" | "line";
const MAX_HISTORY = 40;

interface EditorState {
  tool: EditTool; shape: EditShape; mat: number; brush: number; level: number;
  /** Capa activa (1 suelo, 2 y 3 decoración encima) y selección de varios tiles (se repite al pintar). */
  layer: 1 | 2 | 3; pat: { w: number; h: number; ids: number[] } | null;
  /** Material del muro que levanta la herramienta «Muro» (ladrillo o roca). */
  wallMat: number;
  /** Estilo del muro fino que dibuja la herramienta «Muro fino» (0 = quitar). */
  thinMat: number;
  /** Familia de la paleta de suelos que se está mirando. */
  cat: import("./terrain").MatCat;
  /** Pestaña de la barra de edición y maqueta elegida (id de `prefabs`, o «copiado» para la zona copiada). */
  tab: EditTab; pcat: import("./prefabs").PrefabCat; prefab: string; rot: number; mirror: boolean; clip: import("./prefabs").Prefab | null;
  /** Cuántos pasos se pueden deshacer / rehacer en el mapa activo (los guardados viven en `history`). */
  canUndo: boolean; canRedo: boolean;
  set(p: Partial<Pick<EditorState, "tool" | "shape" | "mat" | "brush" | "level" | "wallMat" | "thinMat" | "cat" | "layer" | "pat" | "tab" | "pcat" | "prefab" | "rot" | "mirror" | "clip">>): void;
}
export const useEditor = create<EditorState>((set) => ({
  tool: "paint", shape: "brush", mat: 2, brush: 1, level: 1, layer: 1, pat: null, wallMat: 13, thinMat: 1, cat: "suelo", tab: "suelo", pcat: "edificios", prefab: "casa-pequena", rot: 0, mirror: false, clip: null, canUndo: false, canRedo: false,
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
