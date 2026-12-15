import type { Feature, FeatureKind, Terrain } from "./types";
import { seeded } from "./defaultMaps";
import { VOID, WALL, WALL_HEIGHT, clampSize, emptyTerrain, idx, patchTerrain, rectIdx } from "./terrain";
import { fitRect, isResizable } from "./features";

/** Mapas de partida del editor, generados por código y con semilla: el mismo tamaño y semilla dan siempre el mismo mapa. */
export type GenKind = "blank" | "room" | "dungeon" | "cave" | "forest" | "tavern";
export interface GenOption { id: GenKind; name: string; desc: string; cols: number; rows: number }
export const GEN_OPTIONS: GenOption[] = [
  { id: "blank", name: "En blanco", desc: "Todo vacío: lo dibujas tú desde cero.", cols: 30, rows: 20 },
  { id: "room", name: "Sala", desc: "Una sala de losas con muros de piedra alrededor.", cols: 24, rows: 18 },
  { id: "dungeon", name: "Mazmorra", desc: "Salas y pasillos con puertas, columnas, cofres y tarimas.", cols: 40, rows: 30 },
  { id: "cave", name: "Cueva", desc: "Cavernas irregulares con charcas y rocas.", cols: 44, rows: 32 },
  { id: "forest", name: "Bosque", desc: "Claros, camino de tierra, arroyo y árboles.", cols: 44, rows: 32 },
  { id: "tavern", name: "Taberna", desc: "Salón con barra, mesas, chimenea, bodega y escalera.", cols: 30, rows: 22 },
];
/** Tamaños sugeridos para la mazmorra. */
export const DUNGEON_SIZES: { name: string; cols: number; rows: number }[] = [
  { name: "Pequeña (32×24)", cols: 32, rows: 24 },
  { name: "Mediana (48×36)", cols: 48, rows: 36 },
  { name: "Grande (64×48)", cols: 64, rows: 48 },
  { name: "Enorme (96×72)", cols: 96, rows: 72 },
];

export interface Generated { terrain: Terrain; features: Feature[] }

export function generateMap(kind: GenKind, cols: number, rows: number, seed = 1): Generated {
  cols = clampSize(cols); rows = clampSize(rows);
  const rng = seeded(seed * 7919 + cols * 31 + rows);
  switch (kind) {
    case "blank": return { terrain: emptyTerrain(cols, rows, VOID), features: [] };
    case "room": return room(cols, rows);
    case "dungeon": return dungeon(cols, rows, rng);
    case "cave": return cave(cols, rows, rng);
    case "forest": return forest(cols, rows, rng);
    case "tavern": return tavern(cols, rows);
  }
}

// ------------------------------------------------------------------------------------------------ utilidades
class Builder {
  t: Terrain; features: Feature[] = []; private n = 0;
  constructor(public cols: number, public rows: number, mat = VOID) { this.t = emptyTerrain(cols, rows, mat); }
  set(x: number, y: number, mat: number, h = 0) { if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return; const i = idx(this.cols, x, y); this.t.mat[i] = mat; this.t.h[i] = h; }
  mat(x: number, y: number) { return x < 0 || y < 0 || x >= this.cols || y >= this.rows ? VOID : this.t.mat[idx(this.cols, x, y)]; }
  fill(x: number, y: number, w: number, h: number, mat: number, lvl = 0) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, mat, lvl); }
  /** Coloca un objeto; id estable (no aleatorio) para que el mapa sea reproducible. */
  add(kind: FeatureKind, name: string, x: number, y: number, w = 1, h = 1, extra: Partial<Feature> = {}) {
    if (this.features.length >= 280) return;
    const r = fitRect(kind, x, y, w, h, this.cols, this.rows);
    this.features.push({ id: `c-g${(this.n++).toString(36).padStart(3, "0")}`, kind, name, ...r, ...extra });
  }
  done(): Generated { return { terrain: this.t, features: this.features }; }
}
const ri = (rng: () => number, a: number, b: number) => a + Math.floor(rng() * (b - a + 1));
const pick = <T,>(rng: () => number, xs: T[]) => xs[Math.floor(rng() * xs.length)];

// ------------------------------------------------------------------------------------------------ sala
function room(cols: number, rows: number): Generated {
  const b = new Builder(cols, rows);
  b.fill(0, 0, cols, rows, WALL, WALL_HEIGHT);
  b.fill(1, 1, cols - 2, rows - 2, 2, 0);
  b.add("door", "Puerta", Math.floor(cols / 2) - 1, rows - 1, 2, 1, { double: true });
  const cx = Math.floor(cols / 2), cy = Math.floor(rows / 2);
  for (const [dx, dy] of [[-4, -3], [3, -3], [-4, 3], [3, 3]]) if (cx + dx > 1 && cy + dy > 1 && cx + dx < cols - 2 && cy + dy < rows - 2) b.add("pillar", "Columna", cx + dx, cy + dy);
  return b.done();
}

// ------------------------------------------------------------------------------------------------ mazmorra (BSP: salas + pasillos de 2 casillas)
interface Rect { x: number; y: number; w: number; h: number }
function dungeon(cols: number, rows: number, rng: () => number): Generated {
  const b = new Builder(cols, rows);
  const rooms: Rect[] = [];
  const leaves: { r: Rect; room?: Rect }[] = [];
  const split = (r: Rect, depth: number): { r: Rect; room?: Rect; a?: any; b?: any } => {
    const minW = 12, minH = 10;
    const canH = r.w >= minW * 2, canV = r.h >= minH * 2;
    if (depth > 6 || (!canH && !canV) || (depth > 1 && rng() < 0.12)) {
      const w = ri(rng, 6, Math.max(6, r.w - 4)), h = ri(rng, 5, Math.max(5, r.h - 4));
      const x = r.x + ri(rng, 2, Math.max(2, r.w - w - 2)), y = r.y + ri(rng, 2, Math.max(2, r.h - h - 2));
      const room = { x, y, w: Math.min(w, r.w - 3), h: Math.min(h, r.h - 3) };
      rooms.push(room); const leaf = { r, room }; leaves.push(leaf); return leaf;
    }
    const horizontal = canH && (!canV || rng() < 0.5);
    if (horizontal) { const cut = ri(rng, minW, r.w - minW); return { r, a: split({ x: r.x, y: r.y, w: cut, h: r.h }, depth + 1), b: split({ x: r.x + cut, y: r.y, w: r.w - cut, h: r.h }, depth + 1) }; }
    const cut = ri(rng, minH, r.h - minH);
    return { r, a: split({ x: r.x, y: r.y, w: r.w, h: cut }, depth + 1), b: split({ x: r.x, y: r.y + cut, w: r.w, h: r.h - cut }, depth + 1) };
  };
  const tree = split({ x: 0, y: 0, w: cols, h: rows }, 0);

  const roomMat = rooms.map((r) => (r.w * r.h >= 70 && rng() < 0.5 ? 11 : pick(rng, [1, 2, 2, 12])));
  const inRoom = (x: number, y: number) => rooms.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  rooms.forEach((r, i) => b.fill(r.x, r.y, r.w, r.h, roomMat[i], 0));

  // Pasillos de 2 casillas entre salas hermanas (centro a centro, en L); una puerta (doble) donde el pasillo toca cada sala.
  const centerOf = (n: any): Rect => { if (n.room) return n.room; const c = centerOf(rng() < 0.5 ? n.a : n.b); return c; };
  const doorKeys = new Set<string>();
  const door = (x: number, y: number, vertical: boolean) => {
    const k = `${x},${y}`; if (doorKeys.has(k)) return; doorKeys.add(k);
    if (vertical) b.add("door", "Puerta", x, y, 1, 2, { double: true }); else b.add("door", "Puerta", x, y, 2, 1, { double: true });
  };
  const corridor = (A: Rect, B: Rect) => {
    const ax = A.x + Math.floor(A.w / 2), ay = A.y + Math.floor(A.h / 2), bx = B.x + Math.floor(B.w / 2), by = B.y + Math.floor(B.h / 2);
    const dirX = Math.sign(bx - ax) || 1, dirY = Math.sign(by - ay) || 1;
    const carve = (x: number, y: number) => { for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (!inRoom(x + dx, y + dy) && b.mat(x + dx, y + dy) === VOID) b.set(x + dx, y + dy, 12, 0); };
    // tramo horizontal a la altura de A y luego vertical hasta B
    let x = ax; const y = ay;
    for (; x !== bx; x += dirX) carve(x, y);
    for (let yy = y; yy !== by; yy += dirY) carve(bx, yy);
    carve(bx, by);
    // puertas: primera casilla fuera de A por el tramo horizontal y primera fuera de B por el vertical
    for (let xx = ax; xx !== bx; xx += dirX) if (!inRoom(xx, ay) && inRoom(xx - dirX, ay)) { door(dirX > 0 ? xx : xx, ay, true); break; }
    for (let yy = by; yy !== ay; yy -= dirY) if (!inRoom(bx, yy) && inRoom(bx, yy + dirY)) { door(bx, dirY > 0 ? yy : yy, false); break; }
  };
  const link = (n: any): Rect => {
    if (n.room) return n.room;
    const A = link(n.a), B = link(n.b); corridor(A, B); return rng() < 0.5 ? A : B;
  };
  link(tree);

  // Muros alrededor de todo lo transitable
  const walk = (x: number, y: number) => { const m = b.mat(x, y); return m !== VOID && m !== WALL; };
  const wallCells: [number, number][] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (b.mat(x, y) !== VOID) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && walk(x + dx, y + dy)) { near = true; break; }
    if (near) wallCells.push([x, y]);
  }
  for (const [x, y] of wallCells) b.set(x, y, WALL, WALL_HEIGHT);

  // Decorado por sala
  const biggest = rooms.reduce((m, r, i) => (r.w * r.h > rooms[m].w * rooms[m].h ? i : m), 0);
  rooms.forEach((r, i) => {
    const area = r.w * r.h;
    if (i === biggest && r.w >= 8 && r.h >= 6) { // tarima elevada con dos escalones
      b.fill(r.x + Math.floor(r.w / 2) - 2, r.y + 1, 5, 3, 11, 2); b.fill(r.x + Math.floor(r.w / 2) - 1, r.y + 1, 3, 2, 11, 3);
      b.add("altar", "Altar", r.x + Math.floor(r.w / 2), r.y + 1);
    } else if (area >= 48 && rng() < 0.3) { b.fill(r.x + 1, r.y + 1, r.w - 2, r.h - 2, roomMat[i], -1); } // sala hundida
    if (area >= 40) for (const [px, py] of [[r.x + 1, r.y + 1], [r.x + r.w - 2, r.y + 1], [r.x + 1, r.y + r.h - 2], [r.x + r.w - 2, r.y + r.h - 2]]) b.add("pillar", "Columna", px, py);
    if (rng() < 0.4) b.add("chest", "Cofre", r.x + ri(rng, 1, r.w - 2), r.y + r.h - 2, 1, 1, { hidden: rng() < 0.25 });
    if (rng() < 0.35) { b.add("barrel", "Barril", r.x + r.w - 1 - ri(rng, 0, 1), r.y + ri(rng, 0, 1)); b.add("crate", "Caja", r.x + r.w - 2, r.y); }
    if (rng() < 0.3) b.add("brazier", "Brasero", r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2));
    // ambiente: antorchas en los muros, escombros, huesos, vasijas, charcos y alfombra
    if (area >= 30) {
      for (const tx of [r.x + Math.floor(r.w / 3), r.x + Math.floor((2 * r.w) / 3)]) { b.add("torch", "Antorcha", tx, r.y); if (r.h >= 7) b.add("torch", "Antorcha", tx, r.y + r.h - 1); }
      if (r.h >= 8) { b.add("torch", "Antorcha", r.x, r.y + Math.floor(r.h / 2)); b.add("torch", "Antorcha", r.x + r.w - 1, r.y + Math.floor(r.h / 2)); }
    }
    if (rng() < 0.45) b.add("rubble", "Escombros", r.x, r.y + r.h - 1 - ri(rng, 0, 1), ri(rng, 1, 2), ri(rng, 1, 2));
    if (rng() < 0.4) b.add("bones", "Huesos", r.x + ri(rng, 1, r.w - 2), r.y + ri(rng, 2, r.h - 2));
    if (rng() < 0.4) { b.add("pot", "Vasija", r.x + r.w - 1, r.y + r.h - 1); if (rng() < 0.5) b.add("pot", "Vasija", r.x + r.w - 2, r.y + r.h - 1); }
    if (i !== biggest && area >= 40 && rng() < 0.25) { const px = r.x + ri(rng, 2, r.w - 4), py = r.y + ri(rng, 2, r.h - 4); b.fill(px, py, 2, 2, 7, -1); }
    if (i === biggest && r.w >= 8 && r.h >= 7) b.fill(r.x + Math.floor(r.w / 2) - 1, r.y + 4, 2, r.h - 5, 10, 0);
  });
  return b.done();
}

// ------------------------------------------------------------------------------------------------ cueva (autómata celular)
function cave(cols: number, rows: number, rng: () => number): Generated {
  const b = new Builder(cols, rows);
  let open = Array.from({ length: cols * rows }, (_, i) => { const x = i % cols, y = Math.floor(i / cols); return x > 1 && y > 1 && x < cols - 2 && y < rows - 2 && rng() < 0.55; });
  for (let step = 0; step < 4; step++) {
    open = open.map((_, i) => {
      const x = i % cols, y = Math.floor(i / cols); let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= cols || yy >= rows || open[idx(cols, xx, yy)]) n++; }
      return n >= 5 && x > 0 && y > 0 && x < cols - 1 && y < rows - 1 ? true : n >= 5 ? false : false;
    });
  }
  // Se queda con la caverna más grande
  const seen = new Uint8Array(cols * rows); let best: number[] = [];
  for (let i = 0; i < open.length; i++) {
    if (!open[i] || seen[i]) continue;
    const comp: number[] = [], st = [i]; seen[i] = 1;
    while (st.length) { const j = st.pop()!; comp.push(j); const x = j % cols, y = (j - x) / cols; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= cols || yy >= rows) continue; const k = idx(cols, xx, yy); if (open[k] && !seen[k]) { seen[k] = 1; st.push(k); } } }
    if (comp.length > best.length) best = comp;
  }
  const floor = new Set(best);
  for (const i of best) b.t.mat[i] = rng() < 0.15 ? 5 : 1;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const i = idx(cols, x, y); if (floor.has(i)) continue; let near = false; for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < cols && yy < rows && floor.has(idx(cols, xx, yy))) { near = true; break; } } if (near) { b.t.mat[i] = WALL; b.t.h[i] = rng() < 0.5 ? WALL_HEIGHT : WALL_HEIGHT - 1; } }
  // Charcas y rocas
  const cells = best.slice(); const free = () => cells[Math.floor(rng() * cells.length)];
  for (let p = 0; p < Math.max(1, Math.floor(best.length / 220)); p++) { const c = free(); const cx = c % cols, cy = (c - cx) / cols; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= 4 && floor.has(idx(cols, cx + dx, cy + dy))) b.set(cx + dx, cy + dy, 7, -1); }
  for (let r = 0; r < Math.floor(best.length / 60); r++) { const c = free(); const x = c % cols, y = (c - x) / cols; if (b.mat(x, y) !== 7) b.add("rock", "Roca", x, y); }
  for (let k = 0; k < Math.floor(best.length / 55); k++) { const c = free(); const x = c % cols, y = (c - x) / cols; if (b.mat(x, y) !== 7) b.add("stalagmite", "Estalagmita", x, y); }
  for (let k = 0; k < Math.floor(best.length / 90); k++) { const c = free(); const x = c % cols, y = (c - x) / cols; if (b.mat(x, y) !== 7) b.add("mushroom", "Setas", x, y, 1, 1); }
  for (let k = 0; k < Math.floor(best.length / 160); k++) { const c = free(); const x = c % cols, y = (c - x) / cols; if (b.mat(x, y) !== 7) b.add(k % 2 ? "bones" : "rubble", k % 2 ? "Huesos" : "Escombros", x, y); }
  if (best.length > 40) { const c = free(); const x = c % cols, y = (c - x) / cols; if (b.mat(x, y) !== 7) b.add("campfire", "Hoguera", x, y); }
  b.add("chest", "Cofre", best.length ? best[best.length - 1] % cols : 1, best.length ? Math.floor(best[best.length - 1] / cols) : 1, 1, 1, { hidden: true });
  return b.done();
}

// ------------------------------------------------------------------------------------------------ bosque
function forest(cols: number, rows: number, rng: () => number): Generated {
  const b = new Builder(cols, rows, 4);
  // camino de tierra serpenteante de izquierda a derecha
  let y = Math.floor(rows * (0.35 + rng() * 0.3)); const path = new Set<number>();
  for (let x = 0; x < cols; x++) {
    y = Math.max(2, Math.min(rows - 4, y + ri(rng, -1, 1)));
    for (let dy = 0; dy < 2; dy++) { b.set(x, y + dy, 5, 0); path.add(idx(cols, x, y + dy)); }
  }
  // arroyo vertical que cruza el camino (con puente de madera)
  const sx = Math.floor(cols * (0.3 + rng() * 0.4)); let wx = sx;
  for (let yy = 0; yy < rows; yy++) { wx = Math.max(2, Math.min(cols - 4, wx + ri(rng, -1, 1))); for (let dx = 0; dx < 2; dx++) { const i = idx(cols, wx + dx, yy); if (path.has(i)) b.set(wx + dx, yy, 3, 0); else b.set(wx + dx, yy, 7, -1); } }
  // claros elevados y árboles
  for (let k = 0; k < Math.max(2, Math.floor((cols * rows) / 500)); k++) { const cx = ri(rng, 4, cols - 5), cy = ri(rng, 4, rows - 5); for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) if (b.mat(cx + dx, cy + dy) === 4) b.set(cx + dx, cy + dy, 4, 1); }
  const trees = Math.min(200, Math.floor(cols * rows * 0.07));
  for (let k = 0; k < trees; k++) { const x = ri(rng, 0, cols - 1), yy = ri(rng, 0, rows - 1); if (b.mat(x, yy) === 4) { const big = rng() < 0.12 && b.mat(x + 1, yy) === 4 && b.mat(x, yy + 1) === 4 && b.mat(x + 1, yy + 1) === 4; b.add("tree", big ? "Árbol grande" : "Árbol", x, yy, big ? 2 : 1, big ? 2 : 1); } }
  for (let k = 0; k < Math.floor(trees / 4); k++) { const x = ri(rng, 0, cols - 1), yy = ri(rng, 0, rows - 1); if (b.mat(x, yy) === 4) b.add("bush", "Arbusto", x, yy); }
  // orillas de arena junto al arroyo, flores, troncos, rocas y una hoguera en un claro
  for (let yy = 0; yy < rows; yy++) for (let x = 0; x < cols; x++) if (b.mat(x, yy) === 4) { let near = false; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (b.mat(x + dx, yy + dy) === 7) near = true; if (near && rng() < 0.7) b.set(x, yy, 6, 0); }
  for (let k = 0; k < Math.floor(trees / 3); k++) { const x = ri(rng, 0, cols - 2), yy = ri(rng, 0, rows - 2); if (b.mat(x, yy) === 4 && b.mat(x + 1, yy + 1) === 4) b.add("flowers", "Flores", x, yy, 2, 2); }
  for (let k = 0; k < Math.floor(trees / 10); k++) { const x = ri(rng, 0, cols - 4), yy = ri(rng, 0, rows - 1); if (b.mat(x, yy) === 4 && b.mat(x + 2, yy) === 4) b.add("log", "Tronco", x, yy, 3, 1, { rot: rng() < 0.5 ? 0 : 15 }); }
  for (let k = 0; k < Math.floor(trees / 6); k++) { const x = ri(rng, 0, cols - 1), yy = ri(rng, 0, rows - 1); if (b.mat(x, yy) === 4) b.add("rock", "Roca", x, yy); }
  for (let k = 0; k < 40; k++) { const x = ri(rng, 3, cols - 4), yy = ri(rng, 3, rows - 4); if (b.mat(x, yy) === 4 && b.mat(x + 1, yy) === 4 && b.mat(x, yy + 1) === 4) { b.add("campfire", "Hoguera", x, yy); b.add("log", "Tronco", x + 1, yy + 1, 2, 1); break; } }
  b.add("trapdoor", "Trampilla del cazador", ri(rng, 2, cols - 3), ri(rng, 2, rows - 3), 1, 1, { hidden: true });
  return b.done();
}

// ------------------------------------------------------------------------------------------------ taberna
function tavern(cols: number, rows: number): Generated {
  const b = new Builder(cols, rows);
  const x0 = 2, y0 = 2, w = cols - 4, h = rows - 4;
  b.fill(x0 - 1, y0 - 1, w + 2, h + 2, WALL, WALL_HEIGHT);
  b.fill(x0, y0, w, h, 3, 0);
  b.fill(x0 + 3, y0 + 2, Math.max(3, Math.floor(w / 3)), Math.max(3, h - 6), 10, 0);              // alfombra central
  b.add("table", "Barra", x0 + 1, y0 + 1, Math.min(8, w - 8), 1);
  b.add("brazier", "Chimenea", x0 + w - 3, y0);
  for (let i = 0; i < 3; i++) { const tx = x0 + 3 + i * 5, ty = y0 + h - 6; if (tx + 3 >= x0 + w) break; b.add("table", "Mesa", tx, ty, 2, 2); b.add("chair", "Silla", tx - 1, ty); b.add("chair", "Silla", tx + 2, ty + 1); }
  b.add("barrel", "Barril", x0, y0 + h - 1); b.add("barrel", "Barril", x0 + 1, y0 + h - 1);
  b.add("door", "Puerta principal", Math.floor(cols / 2) - 1, y0 + h, 2, 1, { double: true });
  b.add("trapdoor", "Bodega", x0 + 2, y0 + 3);
  b.add("stairs", "Escalera a los cuartos", x0 + w - 2, y0 + 3, 1, 2);
  b.add("chest", "Cofre", x0 + w - 2, y0 + h - 2);
  for (const tx of [x0 + Math.floor(w / 4), x0 + Math.floor((3 * w) / 4)]) b.add("torch", "Antorcha", tx, y0);
  for (let i = 0; i < Math.min(6, Math.floor(w / 2)); i++) b.add("chair", "Taburete", x0 + 2 + i * 2, y0 + 2);
  b.add("rug", "Alfombra del hogar", x0 + w - 5, y0 + 1, 3, 2);
  b.add("pot", "Vasija", x0 + w - 1, y0 + h - 1); b.add("pot", "Vasija", x0, y0);
  b.add("bookshelf", "Estantería", x0 + Math.floor(w / 2), y0, 2, 1);
  return b.done();
}

/** Aplica un terreno generado a unas casillas sin pasar por el almacén (útil para pruebas). */
export const _patchForTest = patchTerrain; void rectIdx; void isResizable;
