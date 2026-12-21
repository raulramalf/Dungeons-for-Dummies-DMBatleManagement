import type { Terrain } from "./types";
import type { EditShape, EditTool } from "./editor";
import { VOID, WALL_HEIGHT, isWallMat, floodIdx, frameEdges, idx, lineEdges, nearestEdge, patchTerrain, rectBorderIdx, rectIdx, setEdges, setLayer, type EdgeRef } from "./terrain";
import { brushCells } from "./geometry";
import { originFor, stamp, type Prefab } from "./prefabs";

/** Lo que hace falta del editor para aplicar un trazo (se separa del estado de la interfaz para poder probarlo). */
export interface EditSnapshot { /** Maqueta ya orientada, para la herramienta «stamp». */ stamp?: Prefab | null; tool: EditTool; shape: EditShape; mat: number; wallMat: number; thinMat: number; level: number; brush: number; /** Capa activa: 1 = suelo, 2 y 3 = decoración encima. */ layer?: 1 | 2 | 3; /** Varios tiles seleccionados a la vez (w×h, de izquierda a derecha y de arriba abajo; 0 = hueco): se repiten al pintar. */ pat?: { w: number; h: number; ids: number[] } | null }
/** Estado de un trazo en curso: el terreno de antes de empezar y dónde empezó. */
export interface Stroke { base: Terrain; ax: number; ay: number; edge0: EdgeRef | null; lastEdge: string }
export const newStroke = (base: Terrain, ax: number, ay: number): Stroke => ({ base, ax, ay, edge0: null, lastEdge: "" });

const edgeKey = (e: EdgeRef) => `${e.o}${e.i}`;

/**
 * Aplica un paso de un trazo y devuelve el terreno resultante, o null si no cambia nada.
 * (cx, cy) es la casilla tocada y (fx, fy) el punto exacto, en casillas con decimales (para elegir el borde de un muro fino).
 * `cur` es el terreno tal como está ahora (para el pincel, que va acumulando); rectángulo, marco y línea se calculan desde el de antes del trazo.
 */
export function applyStroke(phase: "down" | "move", cur: Terrain, st: Stroke, e0: EditSnapshot, cols: number, rows: number, cx: number, cy: number, fx: number, fy: number, erase = false): Terrain | null {
  if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return null;
  // Botón derecho = la goma de lo que estés poniendo: suelo → goma de suelo, muro → goma de muros, muro fino → goma de muros finos.
  const e: EditSnapshot = erase ? { ...e0, tool: e0.tool === "thin" ? "eraseThin" : e0.tool === "wall" ? "eraseWall" : e0.tool === "pick" ? "pick" : "erase" } : e0;
  if (e.tool === "copy") return null;
  if (e.tool === "stamp") {
    if (erase || !e.stamp) return null;
    const { ox, oy } = originFor(e.stamp, cx, cy);
    const k = `${ox},${oy}`; if (phase === "move" && k === st.lastEdge) return null; st.lastEdge = k;
    return stamp(st.base, cols, rows, e.stamp, ox, oy);   // arrastrando se recoloca (siempre desde el terreno de antes)
  }
  if (e.tool === "thin" || e.tool === "eraseThin") {
    const style = e.tool === "eraseThin" ? 0 : e.thinMat;
    const edge = nearestEdge(cols, rows, fx, fy); if (!edge) return null;
    if (phase === "down") st.edge0 = edge;
    if (e.shape === "line") { const a = st.edge0 ?? edge; return setEdges(st.base, cols, rows, lineEdges(cols, rows, a, fx, fy), style); }
    if (e.shape === "frame" || e.shape === "rect") return setEdges(st.base, cols, rows, frameEdges(cols, rows, st.ax, st.ay, cx, cy), style);
    const k = edgeKey(edge); if (k === st.lastEdge) return null; st.lastEdge = k;
    return setEdges(cur, cols, rows, [edge], style);
  }
  // cada goma toca solo lo suyo: la de suelo respeta los muros y la de muros respeta el suelo
  const layer = e.layer ?? 1, deco = layer > 1 && (e.tool === "paint" || e.tool === "erase");
  const filt = (a: number[], t: Terrain = cur) => (deco ? a : e.tool === "erase" ? a.filter((i) => !isWallMat(t.mat[i])) : e.tool === "eraseWall" ? a.filter((i) => isWallMat(t.mat[i])) : a);
  const pat = e.tool === "paint" && e.pat && e.pat.ids.length === e.pat.w * e.pat.h && e.pat.ids.some(Boolean) ? e.pat : null;
  const matAt = (i: number) => { if (!pat) return e.mat; const x = i % cols, y = (i - x) / cols, px = (((x - st.ax) % pat.w) + pat.w) % pat.w, py = (((y - st.ay) % pat.h) + pat.h) % pat.h; return pat.ids[py * pat.w + px]; };
  /** Aplica el cambio a las casillas sobre el terreno `t`. */
  const put = (t: Terrain, cells: number[]): Terrain => {
    if (deco) return setLayer(t, layer as 2 | 3, cells, e.tool === "erase" ? 0 : pat ? cells.map(matAt) : e.mat);
    if (e.tool === "paint" && pat) {                              // varios tiles: cada casilla recibe el suyo (los huecos no se tocan)
      const by = new Map<number, number[]>(); for (const i of cells) { const m = matAt(i); if (m) (by.get(m) ?? by.set(m, []).get(m)!).push(i); }
      let out = t; for (const [m, c] of by) out = patchTerrain(out, c, { mat: m }); return out;
    }
    const patch = e.tool === "paint" ? { mat: e.mat } : e.tool === "wall" ? { mat: e.wallMat, h: WALL_HEIGHT } : (e.tool === "erase" || e.tool === "eraseWall") ? { mat: VOID, h: 0 } : { h: e.level };
    let out = patchTerrain(t, cells, patch);
    if (e.tool === "erase" || e.tool === "eraseWall") { const c0 = cells.filter((i) => out.mat[i] === VOID && (out.l2?.[i] || out.l3?.[i])); if (c0.length) out = setLayer(setLayer(out, 2, c0, 0), 3, c0, 0); }   // al quitar el suelo se va también lo que había encima
    return out;
  };
  if (e.shape === "fill") return phase === "down" ? put(cur, filt(floodIdx(cur, cols, rows, cx, cy))) : null;
  if (e.shape === "brush") {
    const k = `${cx},${cy}`; if (phase === "move" && k === st.lastEdge) return null; st.lastEdge = k;
    return put(cur, filt(brushCells(cx, cy, e.brush, cols, rows).map(([x, y]) => idx(cols, x, y))));
  }
  const cells = e.shape === "rect" ? rectIdx(cols, rows, st.ax, st.ay, cx, cy) : rectBorderIdx(cols, rows, st.ax, st.ay, cx, cy);
  return put(st.base, filt(cells, st.base));
}
