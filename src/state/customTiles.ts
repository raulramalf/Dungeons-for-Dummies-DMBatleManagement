import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { CUSTOM_BASE, CUSTOM_MAX, setCustomMaterials, type Material } from "./terrain";

/** Un tile subido por el usuario: la imagen ya viene recortada y escalada a TILE_PX (así cabe en una casilla). */
export interface CustomTile { id: number; name: string; kind: "suelo" | "muro"; /** PNG en data URL. */ data: string; /** Color medio (para el 3D lejano y las miniaturas). */ color: string; /** Dibujo de píxeles: se amplía sin suavizar. */ crisp: boolean; /** Tileset del que viene y su posición en él (para mostrarlo como la imagen original). */ set?: string; gx?: number; gy?: number }
/** Un tileset importado: la cuadrícula de tiles de una imagen. */
export interface TileSet { id: string; name: string; cols: number; rows: number; kind: "suelo" | "muro" }
export const TILE_PX = 64;
export const MAX_CUSTOM = 1000;
/** Sube cuando acaban de decodificarse imágenes de tiles (para que lo que las usa se repinte). */
export const useTilesReady = create<{ n: number }>(() => ({ n: 0 }));

/** localStorage que no revienta si se llena (los tiles de esta sesión siguen funcionando aunque no se puedan guardar). */
const safeStorage = {
  getItem: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin sitio: no se guarda */ } },
  removeItem: (k: string) => { try { localStorage.removeItem(k); } catch { /* nada */ } },
};

const canvases = new Map<number, HTMLCanvasElement>();
/** Imagen ya decodificada de un tile propio (si aún no ha cargado, undefined: se pinta el color medio). */
export const customCanvas = (id: number): HTMLCanvasElement | undefined => canvases.get(id);
export const customCrisp = (id: number): boolean => crisp.get(id) ?? false;
const crisp = new Map<number, boolean>();

const toMat = (t: CustomTile): Material => ({ id: t.id, name: t.name, color: t.color, pattern: "custom", cat: "custom", rank: 0, ...(t.kind === "muro" ? { wall: true } : {}) });

interface TilesState {
  tiles: CustomTile[];
  sets: TileSet[];
  add(list: Omit<CustomTile, "id">[], set?: TileSet): number[];
  removeSet(id: string): void;
  remove(id: number): void;
  rename(id: number, name: string): void;
}
export const useTiles = create<TilesState>()(
  persist(
    (set, get) => ({
      tiles: [], sets: [],
      add: (list, newSet) => {
        const used = new Set(get().tiles.map((t) => t.id)); const ids: number[] = []; let next = CUSTOM_BASE;
        const room = Math.max(0, MAX_CUSTOM - get().tiles.length);
        const made: CustomTile[] = [];
        for (const t of list.slice(0, room)) { while (used.has(next) && next < CUSTOM_BASE + CUSTOM_MAX) next++; if (next >= CUSTOM_BASE + CUSTOM_MAX) break; used.add(next); ids.push(next); made.push({ ...t, id: next }); }
        set({ tiles: [...get().tiles, ...made], ...(newSet && made.length ? { sets: [...get().sets, newSet] } : {}) });
        return ids;
      },
      remove: (id) => set({ tiles: get().tiles.filter((t) => t.id !== id) }),
      removeSet: (id) => set({ tiles: get().tiles.filter((t) => t.set !== id), sets: get().sets.filter((x) => x.id !== id) }),
      rename: (id, name) => set({ tiles: get().tiles.map((t) => (t.id === id ? { ...t, name: name.trim().slice(0, 40) || t.name } : t)) }),
    }),
    { name: "dfd-tiles-v1", version: 1, partialize: (s) => ({ tiles: s.tiles, sets: s.sets }), storage: createJSONStorage(() => safeStorage) },
  ),
);

/** Registra los tiles como materiales y decodifica sus imágenes; cuando están listas vuelve a registrar (sube la «revisión») para que todo se repinte. */
function sync(tiles: CustomTile[]) {
  setCustomMaterials(tiles.map(toMat));
  for (const t of tiles) crisp.set(t.id, t.crisp);
  const pending = tiles.filter((t) => !canvases.has(t.id));
  if (!pending.length || typeof Image === "undefined") return;
  let left = pending.length;
  for (const t of pending) {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement("canvas"); cv.width = cv.height = TILE_PX; const cg = cv.getContext("2d")!; cg.imageSmoothingEnabled = !crisp.get(t.id); cg.drawImage(img, 0, 0, TILE_PX, TILE_PX);
      canvases.set(t.id, cv);
      if (--left === 0) { setCustomMaterials(useTiles.getState().tiles.map(toMat)); useTilesReady.setState((r) => ({ n: r.n + 1 })); }
    };
    img.onerror = () => { if (--left === 0) setCustomMaterials(useTiles.getState().tiles.map(toMat)); };
    img.src = t.data;
  }
}
sync(useTiles.getState().tiles);
useTiles.subscribe((s, prev) => { if (s.tiles !== prev.tiles) sync(s.tiles); });

/** Lo que se puede hacer con una imagen subida: recortarla en tiles de `size` px (con margen y separación) y escalarlos a TILE_PX. */
export interface SliceOpts { size: number; margin: number; gap: number; crisp: boolean }
export function sliceGrid(w: number, h: number, o: SliceOpts): { cols: number; rows: number } {
  const step = o.size + o.gap;
  return { cols: Math.max(0, Math.floor((w - o.margin + o.gap) / step)), rows: Math.max(0, Math.floor((h - o.margin + o.gap) / step)) };
}
/** Tamaño de tile más probable: el mayor de los habituales que divide el ancho y el alto de la imagen (RPG Maker usa 32). */
export function guessTileSize(w: number, h: number): number {
  for (const s of [32, 48, 64, 16, 24, 96, 128, 8]) if (w % s === 0 && h % s === 0 && w >= s && h >= s) return s;
  return 32;
}
/** Recorta un tile del tileset y lo devuelve escalado, con su color medio; null si es (casi) transparente. */
export function extractTile(src: CanvasImageSource, sx: number, sy: number, size: number, crispScale: boolean): { data: string; color: string } | null {
  const S = crispScale ? Math.min(TILE_PX, size) : TILE_PX;       // el pixel art se guarda a su tamaño (pesa poco) y se amplía sin suavizar al dibujarlo
  const cv = document.createElement("canvas"); cv.width = cv.height = S;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingEnabled = !crispScale; g.imageSmoothingQuality = "high";
  g.drawImage(src, sx, sy, size, size, 0, 0, S, S);
  const px = g.getImageData(0, 0, S, S).data;
  let r = 0, gg = 0, b = 0, n = 0, opaque = 0;
  for (let i = 0; i < px.length; i += 4) { const a = px[i + 3]; if (a > 16) opaque++; if (a > 128) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; n++; } }
  if (opaque < S * S * 0.04) return null;
  const hx = (v: number) => Math.round(n ? v / n : 128).toString(16).padStart(2, "0");
  return { data: cv.toDataURL("image/png"), color: `#${hx(r)}${hx(gg)}${hx(b)}` };
}
