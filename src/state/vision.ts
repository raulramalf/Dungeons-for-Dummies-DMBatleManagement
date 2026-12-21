import type { MapDef, Token, Combatant } from "./types";
import { THIN, VOID, idx, isWallMat, thinAt } from "./terrain";
import { cellAt, cellKey } from "./geometry";

/**
 * Visión de los jugadores: al acercarse una ficha, las casillas a su alrededor se desvelan en la niebla de guerra.
 * Lo desvelado queda desvelado («explorado»); el DM lo vuelve a tapar con el pincel de niebla cuando quiera.
 */
export const DEFAULT_VISION = 6;
export const MIN_VISION = 1;
export const MAX_VISION = 30;
export const clampVision = (n: number) => Math.min(MAX_VISION, Math.max(MIN_VISION, Math.round(Number.isFinite(n) ? n : DEFAULT_VISION)));

/** ¿Tapa la vista esta casilla? Solo los muros y el vacío de un mapa de terreno; los demás mapas no tienen paredes. */
export function blocksSight(m: Pick<MapDef, "cols" | "rows" | "terrain" | "overlay">, x: number, y: number): boolean {
  if (!m.terrain) return false;
  if (x < 0 || y < 0 || x >= m.cols || y >= m.rows) return true;
  const mat = m.terrain.mat[idx(m.cols, x, y)] ?? VOID;
  if (m.overlay) return isWallMat(mat);       // sobre una imagen, lo sin dibujar es suelo libre
  return mat === VOID || isWallMat(mat);
}

/** ¿Un muro fino (de los que tapan la vista) se interpone entre dos casillas vecinas por un lado? */
function edgeBlocks(m: Pick<MapDef, "cols" | "terrain">, x: number, y: number, dx: number, dy: number): boolean {
  const side = dy < 0 ? 0 : dx > 0 ? 1 : dy > 0 ? 2 : 3;
  const st = thinAt(m.terrain, m.cols, x, y, side);
  return st > 0 && THIN[st]?.blocksSight === true;
}
/** Paso de una casilla a otra contigua (también en diagonal): ¿lo corta un muro fino? */
function stepCut(m: Pick<MapDef, "cols" | "terrain">, x0: number, y0: number, x1: number, y1: number): boolean {
  if (!m.terrain?.eh && !m.terrain?.ev) return false;
  const dx = x1 - x0, dy = y1 - y0;
  if (dx === 0 || dy === 0) return edgeBlocks(m, x0, y0, dx, dy);
  // diagonal: solo pasa si algún camino en «L» está libre
  const viaX = edgeBlocks(m, x0, y0, dx, 0) || edgeBlocks(m, x1, y0, 0, dy);
  const viaY = edgeBlocks(m, x0, y0, 0, dy) || edgeBlocks(m, x0, y1, dx, 0);
  return viaX && viaY;
}

/** Casillas por las que pasa la recta de (x0,y0) a (x1,y1), sin contar la primera ni la última (Bresenham). */
function between(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  for (let guard = 0; guard < 400; guard++) {
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === x1 && y === y1) break;
    out.push([x, y]);
  }
  return out;
}

/**
 * Casillas que ve una ficha en (cx, cy) con un radio dado (en casillas): las del círculo a las que llega la vista sin
 * que un muro se interponga. La propia casilla del muro que se ve de frente también cuenta.
 */
export function visibleCells(m: Pick<MapDef, "cols" | "rows" | "terrain" | "overlay">, cx: number, cy: number, radius: number): [number, number][] {
  const r = clampVision(radius), out: [number, number][] = [];
  for (let y = Math.max(0, cy - r); y <= Math.min(m.rows - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(m.cols - 1, cx + r); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r * r + r * 0.5) continue;                 // círculo algo redondeado
      const mid = between(cx, cy, x, y);
      if (mid.some(([bx, by]) => blocksSight(m, bx, by))) continue;
      const path: [number, number][] = [[cx, cy], ...mid, [x, y]];
      if (path.some((c, k) => k > 0 && stepCut(m, path[k - 1][0], path[k - 1][1], c[0], c[1]))) continue;
      out.push([x, y]);
    }
  }
  return out;
}

/** Fichas que dan visión: las de los personajes (jugadores) y aliados que están en pie en el mapa. */
export function seers(m: MapDef, tokens: Token[], combatants: Combatant[]): Token[] {
  const pcs = new Set(combatants.filter((c) => (c.kind === "pc" || c.kind === "ally") && c.hp > 0).map((c) => c.id));
  return tokens.filter((t) => t.mapId === m.id && pcs.has(t.combatantId));
}

/**
 * Mapa con la niebla ya desvelada alrededor de las fichas de los jugadores. Si el mapa no tiene visión activada
 * (o no tiene niebla), o no hay nada nuevo que desvelar, devuelve el mismo objeto.
 */
/**
 * Combatientes ocultos (no jugadores) que los jugadores ven ahora mismo desde donde están sus fichas:
 * quedan descubiertos. Solo con la visión de los jugadores activada en el mapa.
 */
export function discoveredIds(m: MapDef, tokens: Token[], combatants: Combatant[]): string[] {
  if (!m.vision || !m.fogEnabled) return [];
  const hidden = combatants.filter((c) => c.hidden && c.kind !== "pc");
  if (hidden.length === 0) return [];
  const seen = new Set<string>();
  for (const t of seers(m, tokens, combatants)) {
    const { cx, cy } = cellAt(m, t.x, t.y);
    for (const [x, y] of visibleCells(m, cx, cy, m.vision.radius)) seen.add(cellKey(x, y));
  }
  const out: string[] = [];
  for (const c of hidden) {
    const t = tokens.find((k) => k.mapId === m.id && k.combatantId === c.id);
    if (!t) continue;
    const { cx, cy } = cellAt(m, t.x, t.y);
    if (seen.has(cellKey(cx, cy))) out.push(c.id);
  }
  return out;
}

export function withVision(m: MapDef, tokens: Token[], combatants: Combatant[]): MapDef {
  if (!m.vision || !m.fogEnabled) return m;
  const have = new Set(m.revealed);
  let added = false;
  for (const t of seers(m, tokens, combatants)) {
    const { cx, cy } = cellAt(m, t.x, t.y);
    for (const [x, y] of visibleCells(m, cx, cy, m.vision.radius)) {
      const k = cellKey(x, y);
      if (!have.has(k)) { have.add(k); added = true; }
    }
  }
  return added ? { ...m, revealed: [...have] } : m;
}
