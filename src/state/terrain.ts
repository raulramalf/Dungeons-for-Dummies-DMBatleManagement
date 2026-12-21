import type { Terrain } from "./types";

export type MatPattern = "none" | "noise" | "flags" | "planks" | "grass" | "water" | "lava" | "carpet" | "cobble" | "bricks" | "rock" | "path" | "gravel" | "checker" | "mud" | "leaves" | "ice" | "moss" | "ash" | "tallgrass" | "swamp" | "hedge" | "slate" | "custom";
/** Familia del material en la paleta del editor. */
export type MatCat = "suelo" | "camino" | "naturaleza" | "agua" | "muro" | "custom";
export const MAT_CATS: { id: MatCat; label: string }[] = [
  { id: "suelo", label: "Suelos" }, { id: "camino", label: "Caminos" }, { id: "naturaleza", label: "Naturaleza" }, { id: "agua", label: "Agua y lava" }, { id: "muro", label: "Muros" }, { id: "custom", label: "Mis tiles" },
];
/**
 * Materiales del editor. El número de cada uno se guarda en los archivos: NO se reordena ni se reutiliza (solo se añaden al final).
 * `smooth`: suelo «autotile» (como en RPG Maker): sus bordes se redondean y se funden con lo que tiene al lado si eso tiene menos `rank`.
 * Un material de más `rank` se dibuja por encima de los de menos (hierba < tierra < arena < camino < agua < lava).
 */
export interface Material { id: number; name: string; color: string; pattern: MatPattern; cat: MatCat; liquid?: boolean; glow?: boolean; wall?: boolean; /** Barrera: bloquea paso y vista como un muro, pero no se ve ni se levanta en 3D (solo el DM la ve). */ invisible?: boolean; smooth?: boolean; rank: number }
const M = (id: number, name: string, color: string, pattern: MatPattern, cat: MatCat, o: Partial<Material> = {}): Material => ({ id, name, color, pattern, cat, rank: 0, ...o });
export const MATERIALS: Material[] = [
  M(0, "Vacío", "#0b0b0e", "none", "suelo"),
  M(1, "Piedra", "#7c7a80", "noise", "suelo"),
  M(2, "Losas", "#8a8378", "flags", "suelo"),
  M(3, "Madera", "#8b5a2b", "planks", "suelo"),
  M(4, "Hierba", "#4f8a3c", "grass", "naturaleza", { smooth: true, rank: 10 }),
  M(5, "Tierra", "#7a5a3a", "noise", "naturaleza", { smooth: true, rank: 20 }),
  M(6, "Arena", "#d2b774", "noise", "naturaleza", { smooth: true, rank: 30 }),
  M(7, "Agua", "#2f6fb0", "water", "agua", { liquid: true, smooth: true, rank: 61 }),
  M(8, "Lava", "#d4501a", "lava", "agua", { liquid: true, glow: true, smooth: true, rank: 70 }),
  M(9, "Nieve", "#e8eef5", "noise", "naturaleza", { smooth: true, rank: 35 }),
  M(10, "Alfombra", "#8f1d2a", "carpet", "suelo"),
  M(11, "Mármol", "#d8d4cc", "flags", "suelo"),
  M(12, "Adoquín", "#6b6a6e", "cobble", "suelo"),
  M(13, "Muro", "#55535a", "bricks", "muro", { wall: true }),
  M(14, "Roca", "#6e655a", "rock", "muro", { wall: true }),
  M(15, "Barrera invisible", "#35c4c9", "none", "muro", { wall: true, invisible: true }),
  // ---- añadidos (suelos)
  M(16, "Camino de tierra", "#9a7448", "path", "camino", { smooth: true, rank: 40 }),
  M(17, "Camino de grava", "#a09a8c", "gravel", "camino", { smooth: true, rank: 41 }),
  M(18, "Sendero empedrado", "#8d8780", "cobble", "camino", { smooth: true, rank: 45 }),
  M(19, "Camino de losas", "#b0a898", "flags", "camino", { smooth: true, rank: 46 }),
  M(20, "Barro", "#5b4630", "mud", "naturaleza", { smooth: true, rank: 21 }),
  M(21, "Hierba alta", "#3f7a2e", "tallgrass", "naturaleza", { smooth: true, rank: 11 }),
  M(22, "Hierba seca", "#a39a52", "grass", "naturaleza", { smooth: true, rank: 12 }),
  M(23, "Musgo", "#4c6a3a", "moss", "naturaleza", { smooth: true, rank: 13 }),
  M(24, "Hojarasca", "#8a5a2a", "leaves", "naturaleza", { smooth: true, rank: 22 }),
  M(25, "Ceniza", "#4a4648", "ash", "naturaleza", { smooth: true, rank: 23 }),
  M(26, "Hielo", "#a9d6ee", "ice", "naturaleza", { smooth: true, rank: 36 }),
  M(27, "Agua poco profunda", "#4f95c9", "water", "agua", { liquid: true, smooth: true, rank: 60 }),
  M(28, "Agua profunda", "#1d4f8c", "water", "agua", { liquid: true, smooth: true, rank: 62 }),
  M(29, "Pantano", "#4f6b3a", "swamp", "agua", { liquid: true, smooth: true, rank: 58 }),
  M(30, "Losas oscuras", "#4d4a55", "flags", "suelo"),
  M(31, "Parqué", "#5e3a1c", "planks", "suelo"),
  M(32, "Ajedrez", "#bdb7aa", "checker", "suelo"),
  M(33, "Pizarra", "#51565e", "slate", "suelo"),
  M(34, "Suelo de cueva", "#5e564c", "rock", "suelo"),
  M(35, "Ladrillo rojo", "#8e4a3a", "bricks", "suelo"),
  // ---- añadidos (muros de casilla entera)
  M(36, "Muro de madera", "#6e4a26", "planks", "muro", { wall: true }),
  M(37, "Muro de ladrillo rojo", "#8a3f33", "bricks", "muro", { wall: true }),
  M(38, "Muro de piedra clara", "#a39e92", "bricks", "muro", { wall: true }),
  M(39, "Seto", "#2f5f28", "hedge", "muro", { wall: true }),
  M(40, "Roca oscura", "#4b4540", "rock", "muro", { wall: true }),
];
export const MATERIAL_COUNT = MATERIALS.length;
/**
 * Tiles propios (subidos desde un tileset): ids desde 100, fuera de la tabla fija. Viven en `customTiles.ts`;
 * aquí solo se registran para que `matOf` y el resto los traten como un material más.
 */
export const CUSTOM_BASE = 100, CUSTOM_MAX = 4000;
const customMats = new Map<number, Material>();
let customRev = 0;
export const customRevision = () => customRev;
export const customMaterials = (): Material[] => [...customMats.values()];
export function setCustomMaterials(list: Material[]): void { customMats.clear(); for (const m of list) customMats.set(m.id, m); customRev++; }
/** ¿Es un número de material que un archivo puede traer? (los propios pueden faltar si el archivo viene de otro equipo: se dibujan como piedra.) */
export const validMat = (m: unknown): m is number => typeof m === "number" && Number.isInteger(m) && m >= 0 && (m < MATERIAL_COUNT || (m >= CUSTOM_BASE && m < CUSTOM_BASE + CUSTOM_MAX));
const anyMat = (id: number): Material | undefined => MATERIALS[id] ?? customMats.get(id);
export const VOID = 0;
export const WALL = 13;
export const ROCK = 14;
/** ¿Es un muro (de ladrillo o de roca)? Se camina por el resto de materiales con suelo. */
export const isWallMat = (id: number): boolean => anyMat(id)?.wall === true;
/** Barrera invisible: bloquea como un muro, pero sin dibujo ni volumen para los jugadores. */
export const BARRIER = 15;
export const isBarrierMat = (id: number): boolean => anyMat(id)?.invisible === true;
/** Muro que se ve (ladrillo o roca). */
export const isVisibleWallMat = (id: number): boolean => { const m = anyMat(id); return m?.wall === true && m.invisible !== true; };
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
export const matOf = (id: number): Material => anyMat(id) ?? (id >= CUSTOM_BASE ? MATERIALS[1] : MATERIALS[0]);

export const idx = (cols: number, x: number, y: number) => y * cols + x;

export function emptyTerrain(cols: number, rows: number, mat = 1, h = 0): Terrain {
  return { mat: new Array(cols * rows).fill(mat), h: new Array(cols * rows).fill(h) };
}

/** Cambia el tamaño recortando o ampliando desde la esquina de arriba a la izquierda (lo nuevo queda vacío). */
export function resizeTerrain(t: Terrain, oc: number, or: number, nc: number, nr: number): Terrain {
  const out = emptyTerrain(nc, nr, VOID, 0);
  for (let y = 0; y < Math.min(or, nr); y++) for (let x = 0; x < Math.min(oc, nc); x++) { out.mat[idx(nc, x, y)] = t.mat[idx(oc, x, y)]; out.h[idx(nc, x, y)] = t.h[idx(oc, x, y)]; }
  for (const k of ["l2", "l3"] as const) {
    const src = t[k]; if (!src) continue;
    const a = new Array<number>(nc * nr).fill(0);
    for (let y = 0; y < Math.min(or, nr); y++) for (let x = 0; x < Math.min(oc, nc); x++) a[idx(nc, x, y)] = src[idx(oc, x, y)] ?? 0;
    if (a.some(Boolean)) out[k] = a;
  }
  if (t.eh || t.ev) {
    const { eh, ev } = emptyEdges(nc, nr);
    for (let y = 0; y <= Math.min(or, nr); y++) for (let x = 0; x < Math.min(oc, nc); x++) eh[y * nc + x] = t.eh?.[y * oc + x] ?? 0;
    for (let y = 0; y < Math.min(or, nr); y++) for (let x = 0; x <= Math.min(oc, nc); x++) ev[y * (nc + 1) + x] = t.ev?.[y * (oc + 1) + x] ?? 0;
    if (eh.some(Boolean) || ev.some(Boolean)) { out.eh = eh; out.ev = ev; }
  }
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
    const m = Number(r.mat[i]); mat[i] = validMat(m) ? m : VOID;
    h[i] = clampH(Number(r.h[i]));
  }
  const out: Terrain = { mat, h };
  for (const k of ["l2", "l3"] as const) {
    const src = r[k]; if (!Array.isArray(src)) continue;
    const a = new Array<number>(n).fill(0); let any = false;
    for (let i = 0; i < n; i++) { const m = Number(src[i]); if (m > 0 && validMat(m)) { a[i] = m; any = true; } }
    if (any) out[k] = a;
  }
  const eh = cleanEdges(r.eh, cols * (rows + 1)), ev = cleanEdges(r.ev, (cols + 1) * rows);
  if (eh || ev) { out.eh = eh ?? new Array(cols * (rows + 1)).fill(0); out.ev = ev ?? new Array((cols + 1) * rows).fill(0); }
  return out;
}
function cleanEdges(raw: unknown, n: number): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = new Array<number>(n).fill(0); let any = false;
  for (let i = 0; i < n; i++) { const v = Number(raw[i]); if (Number.isInteger(v) && v > 0 && v < THIN.length) { out[i] = v; any = true; } }
  return any ? out : undefined;
}

// ------------------------------------------------------------------ muros finos (en el borde de las casillas)
/** Estilos de muro fino. El número se guarda en los archivos: solo se añaden al final. */
export interface ThinStyle { id: number; name: string; color: string; kind: "stone" | "brick" | "wood" | "fence" | "bars" | "hedge" | "low" | "curtain" | "glass"; /** Alto en casillas. */ h: number; /** Grosor en casillas. */ th: number; /** Tapa la vista (y la visión de los jugadores). */ blocksSight: boolean }
export const THIN: ThinStyle[] = [
  { id: 0, name: "Quitar", color: "#000000", kind: "stone", h: 0, th: 0, blocksSight: false },
  { id: 1, name: "Muro fino de piedra", color: "#8a8790", kind: "stone", h: 1.6, th: 0.14, blocksSight: true },
  { id: 2, name: "Muro fino de ladrillo", color: "#8a4a3a", kind: "brick", h: 1.6, th: 0.14, blocksSight: true },
  { id: 3, name: "Tabique de madera", color: "#7a5230", kind: "wood", h: 1.6, th: 0.1, blocksSight: true },
  { id: 4, name: "Valla de madera", color: "#8b6234", kind: "fence", h: 0.6, th: 0.08, blocksSight: false },
  { id: 5, name: "Reja de hierro", color: "#3a3d44", kind: "bars", h: 1.4, th: 0.06, blocksSight: false },
  { id: 6, name: "Seto", color: "#2f6a2a", kind: "hedge", h: 0.9, th: 0.3, blocksSight: true },
  { id: 7, name: "Muro bajo de piedra", color: "#9a968c", kind: "low", h: 0.5, th: 0.16, blocksSight: false },
  { id: 8, name: "Cortina", color: "#7a1f2c", kind: "curtain", h: 1.5, th: 0.05, blocksSight: true },
  { id: 9, name: "Cristal", color: "#9fd3e6", kind: "glass", h: 1.4, th: 0.04, blocksSight: false },
];
export const thinOf = (id: number): ThinStyle | undefined => (id > 0 ? THIN[id] : undefined);
export const emptyEdges = (cols: number, rows: number) => ({ eh: new Array<number>(cols * (rows + 1)).fill(0), ev: new Array<number>((cols + 1) * rows).fill(0) });
/** Borde de una casilla: 0 arriba, 1 derecha, 2 abajo, 3 izquierda → [orientación, índice]. */
export type EdgeRef = { o: "h" | "v"; i: number };
export function edgeOf(cols: number, x: number, y: number, side: 0 | 1 | 2 | 3): EdgeRef {
  return side === 0 ? { o: "h", i: y * cols + x } : side === 2 ? { o: "h", i: (y + 1) * cols + x } : side === 3 ? { o: "v", i: y * (cols + 1) + x } : { o: "v", i: y * (cols + 1) + x + 1 };
}
/** Estilo de muro fino en un lado de una casilla (0 si no hay). */
export function thinAt(t: Terrain | undefined, cols: number, x: number, y: number, side: 0 | 1 | 2 | 3): number {
  if (!t || (!t.eh && !t.ev)) return 0;
  const e = edgeOf(cols, x, y, side);
  return (e.o === "h" ? t.eh?.[e.i] : t.ev?.[e.i]) ?? 0;
}
export const hasThin = (t: Terrain | undefined): boolean => !!t && (!!t.eh?.some(Boolean) || !!t.ev?.some(Boolean));
/** Borde más cercano al punto (px, py) dado en casillas (con decimales); null fuera del tablero. */
export function nearestEdge(cols: number, rows: number, px: number, py: number): EdgeRef | null {
  const x = Math.floor(px), y = Math.floor(py);
  if (x < 0 || y < 0 || x >= cols || y >= rows) return null;
  const fx = px - x, fy = py - y, d = [fy, 1 - fx, 1 - fy, fx], side = d.indexOf(Math.min(...d)) as 0 | 1 | 2 | 3;
  return edgeOf(cols, x, y, side);
}
/** Posición (en el cuadrado de bordes) de un borde: para ordenar y dibujar. */
export function edgeCoords(cols: number, e: EdgeRef): { x: number; y: number } { return e.o === "h" ? { x: e.i % cols, y: Math.floor(e.i / cols) } : { x: e.i % (cols + 1), y: Math.floor(e.i / (cols + 1)) }; }
/** Bordes de una recta de muro: desde el borde `a` hasta el punto (px, py), sobre la misma línea de la cuadrícula y con su misma orientación. */
export function lineEdges(cols: number, rows: number, a: EdgeRef, px: number, py: number): EdgeRef[] {
  const c = edgeCoords(cols, a), out: EdgeRef[] = [];
  if (a.o === "h") {
    const to = Math.max(0, Math.min(cols - 1, Math.floor(px))), lo = Math.min(c.x, to), hi = Math.max(c.x, to);
    for (let x = lo; x <= hi; x++) out.push({ o: "h", i: c.y * cols + x });
  } else {
    const to = Math.max(0, Math.min(rows - 1, Math.floor(py))), lo = Math.min(c.y, to), hi = Math.max(c.y, to);
    for (let y = lo; y <= hi; y++) out.push({ o: "v", i: y * (cols + 1) + c.x });
  }
  return out;
}
/** Bordes del contorno de un rectángulo de casillas. */
export function frameEdges(cols: number, rows: number, ax: number, ay: number, bx: number, by: number): EdgeRef[] {
  const x0 = clamp(Math.min(ax, bx), 0, cols - 1), x1 = clamp(Math.max(ax, bx), 0, cols - 1), y0 = clamp(Math.min(ay, by), 0, rows - 1), y1 = clamp(Math.max(ay, by), 0, rows - 1), out: EdgeRef[] = [];
  for (let x = x0; x <= x1; x++) { out.push({ o: "h", i: y0 * cols + x }, { o: "h", i: (y1 + 1) * cols + x }); }
  for (let y = y0; y <= y1; y++) { out.push({ o: "v", i: y * (cols + 1) + x0 }, { o: "v", i: y * (cols + 1) + x1 + 1 }); }
  return out;
}
/** Pone (o quita, con estilo 0) muros finos en unos bordes y devuelve un terreno nuevo. */
export function setEdges(t: Terrain, cols: number, rows: number, edges: EdgeRef[], style: number): Terrain {
  const st = style > 0 && style < THIN.length ? style : 0;
  const base = t.eh && t.ev ? { eh: t.eh, ev: t.ev } : emptyEdges(cols, rows);
  const eh = base.eh.slice(), ev = base.ev.slice();
  for (const e of edges) { const a = e.o === "h" ? eh : ev; if (e.i >= 0 && e.i < a.length) a[e.i] = st; }
  return { ...t, ...(eh.some(Boolean) || ev.some(Boolean) ? { eh, ev } : { eh: undefined, ev: undefined }) };
}

export interface CellPatch { mat?: number; h?: number; dh?: number }
/** Aplica un cambio a unas casillas y devuelve un terreno nuevo (el original no se toca). */
export function patchTerrain(t: Terrain, cells: number[], p: CellPatch): Terrain {
  const mat = t.mat.slice(), h = t.h.slice();
  for (const i of cells) {
    if (i < 0 || i >= mat.length) continue;
    if (p.mat !== undefined && validMat(p.mat)) mat[i] = p.mat;
    if (p.h !== undefined) h[i] = clampH(p.h);
    if (p.dh !== undefined) h[i] = clampH(h[i] + p.dh);
  }
  return { ...t, mat, h };
}

/** Pone (o quita, con 0) un material en la capa 2 o 3 de unas casillas. `mats` puede ser un número o uno por casilla. Devuelve un terreno nuevo. */
export function setLayer(t: Terrain, layer: 2 | 3, cells: number[], mats: number | number[]): Terrain {
  const key = layer === 2 ? "l2" : "l3", a = (t[key] ?? new Array<number>(t.mat.length).fill(0)).slice();
  cells.forEach((i, k) => { if (i < 0 || i >= a.length) return; const m = typeof mats === "number" ? mats : mats[k] ?? 0; a[i] = m === 0 || validMat(m) ? m : 0; });
  return { ...t, [key]: a.some(Boolean) ? a : undefined };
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

/** Descripción de la altura para el DM: «+2 (3 m)» según la escala del mapa (un nivel = medio paso de casilla). */
export function heightLabel(h: number, cellDist: number, unit: "m" | "ft"): string {
  const d = h * 0.5 * cellDist;
  const n = Number.isInteger(d) ? String(d) : d.toFixed(1).replace(".", ",");
  return `${h > 0 ? "+" : ""}${h} (${n} ${unit})`;
}
