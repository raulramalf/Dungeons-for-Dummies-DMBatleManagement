import type { Feature, MapDef, Token } from "./types";
import { VOID, idx, isWallMat } from "./terrain";

/** Las plantas del edificio de un mapa (de arriba abajo), o solo el mapa si no está en un edificio. */
export function floorsOf(maps: MapDef[], map: MapDef): MapDef[] {
  if (!map.building) return [map];
  return maps.filter((m) => m.building?.id === map.building!.id).sort((a, b) => b.building!.level - a.building!.level);
}

/** Etiqueta corta de una planta: Baja, P1, S1… */
export const floorLabel = (m: MapDef) => { const l = m.building?.level ?? 0; return l === 0 ? "Baja" : l > 0 ? `P${l}` : `S${-l}`; };

const cellOf = (m: MapDef, t: Pick<Token, "x" | "y">) => ({ cx: Math.min(m.cols - 1, Math.max(0, Math.floor(t.x * m.cols))), cy: Math.min(m.rows - 1, Math.max(0, Math.floor(t.y * m.rows))) });

/** Fichas cuyo centro está dentro de la huella de un objeto (p. ej. una escalera). */
export function tokensOn(tokens: Token[], map: MapDef, f: Pick<Feature, "x" | "y" | "w" | "h">): Token[] {
  return tokens.filter((t) => {
    if (t.mapId !== map.id) return false;
    const { cx, cy } = cellOf(map, t);
    return cx >= f.x && cx < f.x + f.w && cy >= f.y && cy < f.y + f.h;
  });
}

const walkable = (m: MapDef, cx: number, cy: number) => {
  if (cx < 0 || cy < 0 || cx >= m.cols || cy >= m.rows) return false;
  if (!m.terrain) return true;
  const mat = m.terrain.mat[idx(m.cols, cx, cy)];
  if (m.overlay) return !isWallMat(mat);
  return mat !== VOID && !isWallMat(mat);
};

/**
 * La casilla libre más cercana a (cx, cy): sin fichas encima y, si el mapa tiene terreno, sin vacío ni muro.
 * Si no queda ninguna transitable (p. ej. una planta aún sin pintar), se conforma con la más cercana sin ficha.
 */
export function nearestFreeCell(dest: MapDef, occupied: { cx: number; cy: number }[], cx: number, cy: number): { cx: number; cy: number } {
  const taken = new Set(occupied.map((o) => `${o.cx},${o.cy}`));
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < dest.cols && y < dest.rows;
  for (const strict of [true, false]) {
    for (let r = 0; r <= Math.max(dest.cols, dest.rows); r++) {
      let best: { cx: number; cy: number; d: number } | null = null;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx, y = cy + dy;
        if (!inside(x, y) || taken.has(`${x},${y}`) || (strict && !walkable(dest, x, y))) continue;
        const d = dx * dx + dy * dy; if (!best || d < best.d) best = { cx: x, cy: y, d };
      }
      if (best) return { cx: best.cx, cy: best.cy };
    }
  }
  return { cx: Math.min(dest.cols - 1, Math.max(0, cx)), cy: Math.min(dest.rows - 1, Math.max(0, cy)) };
}

/**
 * Dónde aparece una ficha al llegar a otra planta: junto a la escalera de allí que vuelve a la planta de origen;
 * si no la hay, en la misma casilla (o la libre más cercana).
 */
export function landingCell(dest: MapDef, destFeatures: Feature[], fromMapId: string, from: { cx: number; cy: number }, occupied: { cx: number; cy: number }[]): { cx: number; cy: number } {
  const back = destFeatures.find((f) => f.kind === "stairs" && f.link === fromMapId);
  const base = back ? { cx: Math.floor(back.x + back.w / 2), cy: Math.floor(back.y + back.h / 2) } : from;
  return nearestFreeCell(dest, occupied, base.cx, base.cy);
}

export const cellCenter = (m: MapDef, c: { cx: number; cy: number }) => ({ x: (c.cx + 0.5) / m.cols, y: (c.cy + 0.5) / m.rows });
export { cellOf };
