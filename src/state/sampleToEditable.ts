import type { Feature, MapDef, Room, Terrain } from "./types";
import { CELL_PX, DEFAULT_MAPS, roomCellSet, type DefaultMap, type WallPiece } from "./defaultMaps";
import { fitRect, MAX_FEATURES } from "./features";
import { MATERIALS, ROCK, VOID, WALL, emptyTerrain, idx, isWallMat } from "./terrain";

/**
 * Convierte un mapa de ejemplo (imagen pintada + piezas sueltas) en un mapa editable: terreno por casilla,
 * objetos propios y salas. El suelo sale de mirar de qué color está pintada cada casilla, así que es una
 * aproximación fiel a la imagen, no una copia exacta.
 */

const FLOOR_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const WALL_H = 2;

const hex = (c: string): [number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const rgbOf = (id: number) => hex(MATERIALS[id].color);

/** Materiales posibles del suelo de cada ejemplo (así la piedra de la cueva no se confunde con un muro). */
const CANDIDATES: Record<string, number[]> = {
  dungeon: [2, 12, 1, 11, 10, 7],
  tavern: [3, 10, 1],
  cave: [5, 1, 7, 12],
  forest: [4, 5, 6, 7, 12, 1],
};

/** El material cuyo color se parece más a (r, g, b) entre los candidatos; un píxel casi negro es vacío. */
export function classifyColor(r: number, g: number, b: number, candidates: number[] = FLOOR_IDS): number {
  if ((r + g + b) / 3 < 24) return VOID;
  let best = candidates[0] ?? VOID, bd = Infinity;
  for (const id of candidates) {
    const p = { id, rgb: rgbOf(id) };
    const dr = r - p.rgb[0], dg = g - p.rgb[1], db = b - p.rgb[2];
    // Ojo más sensible al verde y al azul que al rojo; el negro casi puro es vacío.
    const d = dr * dr * 0.9 + dg * dg * 1.2 + db * db;
    if (d < bd) { bd = d; best = p.id; }
  }
  return best;
}

/** Filtro de la moda 3×3: quita el moteado de una casilla suelta. Con empate se queda el valor propio. */
export function smoothModes(mat: number[], cols: number, rows: number): number[] {
  const out = mat.slice();
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const cnt = new Map<number, number>();
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const xx = x + i, yy = y + j; if (xx < 0 || yy < 0 || xx >= cols || yy >= rows) continue;
      const m = mat[idx(cols, xx, yy)]; cnt.set(m, (cnt.get(m) ?? 0) + 1);
    }
    let best = mat[idx(cols, x, y)], bc = cnt.get(best) ?? 0;
    for (const [m, c] of cnt) if (c > bc) { best = m; bc = c; }
    out[idx(cols, x, y)] = best;
  }
  return out;
}

/** Un muro de piedra (o vacío) solo tiene sentido pegado a un suelo: lo demás queda vacío. */
export function wallsFromRaster(mat: number[], cols: number, rows: number, wallMat: number = WALL): Terrain {
  const t = emptyTerrain(cols, rows, VOID);
  const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows && mat[idx(cols, x, y)] !== VOID && !isWallMat(mat[idx(cols, x, y)]);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = idx(cols, x, y), m = mat[i];
    if (m !== VOID && !isWallMat(m)) { t.mat[i] = m; continue; }
    let near = false;
    for (let j = -1; j <= 1 && !near; j++) for (let k = -1; k <= 1; k++) if (isFloor(x + k, y + j)) { near = true; break; }
    if (near) { t.mat[i] = wallMat; t.h[i] = WALL_H; }
  }
  return t;
}

/** Las piezas con volumen del ejemplo, como objetos que el DM puede mover o quitar. */
export function piecesToFeatures(pieces: WallPiece[], cols: number, rows: number): Feature[] {
  const out: Feature[] = [];
  let n = 0;
  const add = (kind: Feature["kind"], name: string, x: number, y: number, w = 1, h = 1) => {
    out.push({ id: `c-x${(n++).toString(36).padStart(3, "0")}`, kind, name, ...fitRect(kind, x, y, w, h, cols, rows) });
  };
  for (const p of pieces) {
    if (p.kind === "tree") add("tree", "Árbol", Math.floor(p.x), Math.floor(p.y));
    else if (p.kind === "cyl") {
      if (p.r >= 0.55) add("table", "Mesa", Math.round(p.x - p.r), Math.round(p.y - p.r), 2, 2);
      else if (p.height >= 1) add("pillar", "Columna", Math.floor(p.x), Math.floor(p.y));
      else add("barrel", "Barril", Math.floor(p.x), Math.floor(p.y));
    } else if (p.w * p.h >= 6 && p.height < 0.9) add("table", "Barra", Math.round(p.x), Math.round(p.y), Math.round(p.w), Math.round(p.h));
    else add("brazier", "Chimenea", Math.round(p.x + p.w / 2 - 0.5), Math.round(p.y + p.h / 2 - 0.5));
  }
  return out.slice(0, 160);
}

export interface Editable {
  terrain: Terrain; features: Feature[]; rooms: Room[]; roomsOnly: boolean;
}

/** Partes del mapa que no necesitan dibujar nada (para probar sin lienzo): objetos y salas. */
export function sampleParts(def: DefaultMap): Pick<Editable, "features" | "rooms" | "roomsOnly"> {
  const fromDef = def.features();
  const extra = piecesToFeatures(def.walls(), def.cols, def.rows);
  return {
    features: [...fromDef, ...extra].slice(0, MAX_FEATURES),
    rooms: def.rooms(),
    roomsOnly: roomCellSet(def) !== null,
  };
}

/** Rasteriza el ejemplo en un lienzo pequeño y pasa cada casilla a su material. */
export function sampleToEditable(def: DefaultMap): Editable {
  const cand = CANDIDATES[def.id] ?? FLOOR_IDS;
  const mask = roomCellSet(def); // casillas de suelo conocidas (null: cuenta todo el mapa)
  const px = 8, cols = def.cols, rows = def.rows;
  const cv = document.createElement("canvas"); cv.width = cols * px; cv.height = rows * px;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.scale(px / CELL_PX, px / CELL_PX);
  def.draw(ctx, CELL_PX);
  const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
  const mat = new Array<number>(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 2; j < 6; j++) for (let i = 2; i < 6; i++) {
      const o = ((y * px + j) * cv.width + x * px + i) * 4; r += data[o]; g += data[o + 1]; b += data[o + 2];
    }
    const known = !mask || mask.has(`${x},${y}`);
    const m = classifyColor(r / 16, g / 16, b / 16, cand);
    mat[idx(cols, x, y)] = known ? (m === VOID ? cand[0] : m) : mask ? VOID : m;
  }
  const terrain = wallsFromRaster(smoothModes(mat, cols, rows), cols, rows, def.id === "cave" ? ROCK : WALL);
  return { terrain, ...sampleParts(def) };
}

/** Lo que cambia en un mapa ya existente al hacerlo editable. */
export function convertedPatch(map: Pick<MapDef, "sample" | "features">, ed: Editable): Partial<MapDef> {
  const own = (map.features ?? []).filter((f) => !ed.features.some((g) => g.id === f.id));
  return { terrain: ed.terrain, features: [...ed.features, ...own].slice(0, MAX_FEATURES), rooms: ed.rooms, roomsOnly: ed.roomsOnly };
}

export const sampleDefOf = (map: Pick<MapDef, "sample">) => DEFAULT_MAPS.find((d) => d.id === map.sample);
