import type { Terrain } from "./types";

/** Materiales del editor. El número de cada uno se guarda en los archivos: NO se reordena ni se reutiliza. */
export interface Material { id: number; name: string; color: string; pattern: "none" | "noise" | "flags" | "planks" | "grass" | "water" | "lava" | "carpet" | "cobble" | "bricks" | "rock"; liquid?: boolean; glow?: boolean; wall?: boolean; /** Barrera: bloquea paso y vista como un muro, pero no se ve ni se levanta en 3D (solo el DM la ve). */ invisible?: boolean }
export const MATERIALS: Material[] = [
  { id: 0, name: "Vacío", color: "#0b0b0e", pattern: "none" },
  { id: 1, name: "Piedra", color: "#7c7a80", pattern: "noise" },
  { id: 2, name: "Losas", color: "#8a8378", pattern: "flags" },
  { id: 3, name: "Madera", color: "#8b5a2b", pattern: "planks" },
  { id: 4, name: "Hierba", color: "#4f8a3c", pattern: "grass" },
  { id: 5, name: "Tierra", color: "#7a5a3a", pattern: "noise" },
  { id: 6, name: "Arena", color: "#d2b774", pattern: "noise" },
  { id: 7, name: "Agua", color: "#2f6fb0", pattern: "water", liquid: true },
  { id: 8, name: "Lava", color: "#d4501a", pattern: "lava", liquid: true, glow: true },
  { id: 9, name: "Nieve", color: "#e8eef5", pattern: "noise" },
  { id: 10, name: "Alfombra", color: "#8f1d2a", pattern: "carpet" },
  { id: 11, name: "Mármol", color: "#d8d4cc", pattern: "flags" },
  { id: 12, name: "Adoquín", color: "#6b6a6e", pattern: "cobble" },
  { id: 13, name: "Muro", color: "#55535a", pattern: "bricks", wall: true },
  { id: 14, name: "Roca", color: "#6e655a", pattern: "rock", wall: true },
  { id: 15, name: "Barrera invisible", color: "#35c4c9", pattern: "none", wall: true, invisible: true },
];
export const MATERIAL_COUNT = MATERIALS.length;
export const VOID = 0;
export const WALL = 13;
export const ROCK = 14;
/** ¿Es un muro (de ladrillo o de roca)? Se camina por el resto de materiales con suelo. */
export const isWallMat = (id: number): boolean => MATERIALS[id]?.wall === true;
/** Barrera invisible: bloquea como un muro, pero sin dibujo ni volumen para los jugadores. */
export const BARRIER = 15;
export const isBarrierMat = (id: number): boolean => MATERIALS[id]?.invisible === true;
/** Muro que se ve (ladrillo o roca). */
export const isVisibleWallMat = (id: number): boolean => { const m = MATERIALS[id]; return m?.wall === true && m.invisible !== true; };
export const WALL_HEIGHT = 4;

/** Alturas por casilla: niveles enteros; cada nivel sube medio «paso» de casilla en 3D. */
export const MIN_H = -4;
export const MAX_H = 12;
export const H_STEP = 0.5;
export const MIN_SIZE = 4;
export const MAX_SIZE = 100;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const clampH = (n: number) => clamp(Math.round(Number.isFinite(n) ? n : 0), MIN_H, MAX_H);
export const clampSize = (n: number) => clamp(Math.round(Number.isFinite(n) ? n : MIN_SIZE), MIN_SIZE, MAX_SIZE);
export const matOf = (id: number): Material => MATERIALS[id] ?? MATERIALS[0];

export const idx = (cols: number, x: number, y: number) => y * cols + x;

export function emptyTerrain(cols: number, rows: number, mat = 1, h = 0): Terrain {
  return { mat: new Array(cols * rows).fill(mat), h: new Array(cols * rows).fill(h) };
}

/** Cambia el tamaño recortando o ampliando desde la esquina de arriba a la izquierda (lo nuevo queda vacío). */
export function resizeTerrain(t: Terrain, oc: number, or: number, nc: number, nr: number): Terrain {
  const out = emptyTerrain(nc, nr, VOID, 0);
  for (let y = 0; y < Math.min(or, nr); y++) for (let x = 0; x < Math.min(oc, nc); x++) { out.mat[idx(nc, x, y)] = t.mat[idx(oc, x, y)]; out.h[idx(nc, x, y)] = t.h[idx(oc, x, y)]; }
  return out;
}

/** Terreno de un archivo no fiable: del tamaño exacto, con materiales y alturas válidos. */
export function cleanTerrain(raw: unknown, cols: number, rows: number): Terrain | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.mat) || !Array.isArray(r.h)) return undefined;
  const n = cols * rows;
  const mat = new Array<number>(n), h = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const m = Number(r.mat[i]); mat[i] = Number.isInteger(m) && m >= 0 && m < MATERIAL_COUNT ? m : VOID;
    h[i] = clampH(Number(r.h[i]));
  }
  return { mat, h };
}

/** Altura de la parte de arriba de una casilla (en unidades de casilla); el agua y la lava quedan un poco hundidas. */
export function topY(mat: number, h: number): number {
  return h * H_STEP - (matOf(mat).liquid ? 0.12 : 0);
}

/** Altura (en unidades de casilla) del suelo bajo el punto (px, py) dado en casillas; 0 fuera del tablero o en el vacío. */
export function groundY(t: Terrain | undefined, cols: number, rows: number, px: number, py: number): number {
  if (!t) return 0;
  const x = Math.floor(px), y = Math.floor(py);
  if (x < 0 || y < 0 || x >= cols || y >= rows) return 0;
  const i = idx(cols, x, y);
  return t.mat[i] === VOID ? 0 : topY(t.mat[i], t.h[i]);
}

export const maxTop = (t: Terrain) => { let m = 0; for (let i = 0; i < t.h.length; i++) if (t.mat[i] !== VOID) m = Math.max(m, topY(t.mat[i], t.h[i])); return m; };

/** Índices de las casillas de un rectángulo (esquinas en cualquier orden), recortado al tablero. */
export function rectIdx(cols: number, rows: number, ax: number, ay: number, bx: number, by: number): number[] {
  const x0 = clamp(Math.min(ax, bx), 0, cols - 1), x1 = clamp(Math.max(ax, bx), 0, cols - 1);
  const y0 = clamp(Math.min(ay, by), 0, rows - 1), y1 = clamp(Math.max(ay, by), 0, rows - 1);
  const out: number[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push(idx(cols, x, y));
  return out;
}

/** Contorno (solo el borde) de un rectángulo. */
export function rectBorderIdx(cols: number, rows: number, ax: number, ay: number, bx: number, by: number): number[] {
  const x0 = clamp(Math.min(ax, bx), 0, cols - 1), x1 = clamp(Math.max(ax, bx), 0, cols - 1);
  const y0 = clamp(Math.min(ay, by), 0, rows - 1), y1 = clamp(Math.max(ay, by), 0, rows - 1);
  return rectIdx(cols, rows, x0, y0, x1, y1).filter((i) => { const x = i % cols, y = Math.floor(i / cols); return x === x0 || x === x1 || y === y0 || y === y1; });
}

/** Casillas conectadas (4 direcciones) que tienen el mismo material que la de partida: el «bote de pintura». */
export function floodIdx(t: Terrain, cols: number, rows: number, x: number, y: number): number[] {
  if (x < 0 || y < 0 || x >= cols || y >= rows) return [];
  const want = t.mat[idx(cols, x, y)];
  const seen = new Uint8Array(cols * rows), out: number[] = [], stack = [idx(cols, x, y)];
  while (stack.length) {
    const i = stack.pop()!;
    if (seen[i] || t.mat[i] !== want) continue;
    seen[i] = 1; out.push(i);
    const cx = i % cols, cy = (i - cx) / cols;
    if (cx > 0) stack.push(i - 1); if (cx < cols - 1) stack.push(i + 1);
    if (cy > 0) stack.push(i - cols); if (cy < rows - 1) stack.push(i + cols);
  }
  return out;
}

export interface CellPatch { mat?: number; h?: number; dh?: number }
/** Aplica un cambio a unas casillas y devuelve un terreno nuevo (el original no se toca). */
export function patchTerrain(t: Terrain, cells: number[], p: CellPatch): Terrain {
  const mat = t.mat.slice(), h = t.h.slice();
  for (const i of cells) {
    if (i < 0 || i >= mat.length) continue;
    if (p.mat !== undefined && Number.isInteger(p.mat) && p.mat >= 0 && p.mat < MATERIAL_COUNT) mat[i] = p.mat;
    if (p.h !== undefined) h[i] = clampH(p.h);
    if (p.dh !== undefined) h[i] = clampH(h[i] + p.dh);
  }
  return { mat, h };
}

/** Descripción de la altura para el DM: «+2 (3 m)» según la escala del mapa (un nivel = medio paso de casilla). */
export function heightLabel(h: number, cellDist: number, unit: "m" | "ft"): string {
  const d = h * 0.5 * cellDist;
  const n = Number.isInteger(d) ? String(d) : d.toFixed(1).replace(".", ",");
  return `${h > 0 ? "+" : ""}${h} (${n} ${unit})`;
}
