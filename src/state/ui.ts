import { create } from "zustand";
import { isPlayerView } from "../view";

export type Tool = "move" | "reveal" | "hide" | "measure" | "area" | "feature" | "terrain" | "sketch";
export type MeasureMode = "line" | "radius";
export type WallMode = "high" | "low" | "off";
export type MapView = "3d" | "2d";

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 8;
export const clampZoom = (z: number) => (Number.isFinite(z) ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) : 1);

/** Estado de la interfaz del mapa que comparten el propio mapa y el menú superior. No es parte de la batalla. */
interface Ui {
  tool: Tool; view: MapView; snap: boolean; playerView: boolean; brush: number; walls: WallMode; measureMode: MeasureMode;
  /** Zoom del mapa 2D: 1 = ajustado a la ventana. */
  zoom: number;
  /** Se incrementa para pedir «ajustar» (volver a zoom 1 y centrar). */
  fitTick: number;
  newMap: boolean; samples: boolean; /** Diálogo para importar un tileset. */ tilesets: boolean; /** Diálogo de impresión por hojas. */ printMap: boolean;
  /** Panel flotante «Cuadrícula y metros». */
  gridPanel: boolean;
  /** Combatiente elegido al pulsar su icono: el panel de la derecha enseña su ficha en vez de la del turno. */
  selectedId: string | null;
  /** Alcance que se enseña en el mapa alrededor de un combatiente (solo en la pantalla del DM). */
  rangeRing: { combatantId: string; feet: number; long?: number } | null;
  /** Contadores para pedirle al mapa que abra el selector de archivos o cree un tablero vacío. */
  uploadTick: number; blankTick: number;
  set: (p: Partial<Omit<Ui, "set">>) => void;
}

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };

export const useUi = create<Ui>()((set) => ({
  tool: "move",
  // En la pantalla de jugadores se empieza siempre en 2D (zoom y desplazamiento propios) y su elección no se guarda; el DM sigue con lo que prefiera.
  view: isPlayerView ? "2d" : ((v) => (v === "2d" || v === "3d" ? v : "3d"))(read("dfd-map-view")),
  snap: read("dfd-snap") !== "0",
  playerView: false,
  brush: 2,
  walls: ((v) => (v === "low" || v === "off" ? v : "high"))(read("dfd-walls")),
  measureMode: read("dfd-measure") === "radius" ? "radius" : "line",
  zoom: 1, fitTick: 0, newMap: false, samples: false, tilesets: false, printMap: false, gridPanel: false, selectedId: null, rangeRing: null, uploadTick: 0, blankTick: 0,
  set: (p) => {
    if (p.view && !isPlayerView) write("dfd-map-view", p.view);
    if (p.walls) write("dfd-walls", p.walls);
    if (p.snap !== undefined) write("dfd-snap", p.snap ? "1" : "0");
    if (p.measureMode) write("dfd-measure", p.measureMode);
    set({ ...p, ...(p.zoom !== undefined ? { zoom: clampZoom(p.zoom) } : {}) });
  },
}));
