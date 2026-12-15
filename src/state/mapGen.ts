import type { Feature, FeatureKind, Terrain } from "./types";
import { seeded } from "./defaultMaps";
import { VOID, WALL, ROCK, WALL_HEIGHT, isWallMat, clampSize, emptyTerrain, idx, patchTerrain, rectIdx } from "./terrain";
import { fitRect, isResizable } from "./features";

/** Mapas de partida del editor, generados por código y con semilla: el mismo tamaño y semilla dan siempre el mismo mapa. */
export type GenKind = "blank" | "room" | "dungeon" | "cave" | "forest" | "tavern" | "castle" | "crypt" | "temple";
export interface GenOption { id: GenKind; name: string; desc: string; cols: number; rows: number }
export const GEN_OPTIONS: GenOption[] = [
  { id: "blank", name: "En blanco", desc: "Todo vacío: lo dibujas tú desde cero.", cols: 30, rows: 20 },
  { id: "room", name: "Sala", desc: "Una sala de losas con muros de piedra alrededor.", cols: 24, rows: 18 },
  { id: "dungeon", name: "Mazmorra", desc: "Salas y pasillos con puertas, columnas, cofres y tarimas.", cols: 40, rows: 30 },
  { id: "cave", name: "Cueva", desc: "Cavernas irregulares con charcas y rocas.", cols: 44, rows: 32 },
  { id: "forest", name: "Bosque", desc: "Claros, camino de tierra, arroyo y árboles.", cols: 44, rows: 32 },
  { id: "tavern", name: "Taberna", desc: "Salón con barra, mesas, chimenea, bodega y escalera.", cols: 30, rows: 22 },
  { id: "castle", name: "Castillo", desc: "Foso, murallas con torres, patio de armas y un torreón con sala del trono (mín. 44×34).", cols: 56, rows: 44 },
  { id: "crypt", name: "Cripta", desc: "Nave con criptas laterales, sarcófagos, una puerta secreta y la cámara del señor (mín. 30×28).", cols: 44, rows: 36 },
  { id: "temple", name: "Templo", desc: "Pórtico con columnas, nave con alfombra, altar elevado, pilas de agua y sacristías (mín. 40×28).", cols: 48, rows: 36 },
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
    case "castle": return cols >= 44 && rows >= 34 ? castle(cols, rows, rng) : room(cols, rows);
    case "crypt": return cols >= 30 && rows >= 28 ? crypt(cols, rows, rng) : room(cols, rows);
    case "temple": return cols >= 40 && rows >= 28 ? temple(cols, rows, rng) : room(cols, rows);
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
  const walk = (x: number, y: number) => { const m = b.mat(x, y); return m !== VOID && !isWallMat(m); };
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
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const i = idx(cols, x, y); if (floor.has(i)) continue; let near = false; for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < cols && yy < rows && floor.has(idx(cols, xx, yy))) { near = true; break; } } if (near) { b.t.mat[i] = ROCK; b.t.h[i] = rng() < 0.5 ? WALL_HEIGHT : WALL_HEIGHT - 1; } }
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
// ------------------------------------------------------------------------------------------------ castillo, cripta y templo
/** Muro alrededor de todo lo transitable: las casillas vacías pegadas a un suelo pasan a muro. */
function wrapWalls(b: Builder, h = WALL_HEIGHT) {
  const walk = (x: number, y: number) => { const m = b.mat(x, y); return m !== VOID && !isWallMat(m); };
  const cells: [number, number][] = [];
  for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) {
    if (b.mat(x, y) !== VOID) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && walk(x + dx, y + dy)) { near = true; break; }
    if (near) cells.push([x, y]);
  }
  for (const [x, y] of cells) b.set(x, y, WALL, h);
}
const clampN = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function castle(cols: number, rows: number, rng: () => number): Generated {
  const b = new Builder(cols, rows, 4);                               // hierba
  const m = clampN(Math.floor(Math.min(cols, rows) / 10), 1, 4), moat = 2;
  b.fill(m, m, cols - 2 * m, rows - 2 * m, 7, -1);                    // foso
  const wx = m + moat, wy = m + moat, ww = cols - 2 * (m + moat), wh = rows - 2 * (m + moat);
  b.fill(wx, wy, ww, wh, WALL, 6);                                    // muralla
  const ix = wx + 2, iy = wy + 2, iw = ww - 4, ih = wh - 4;
  b.fill(ix, iy, iw, ih, 12, 0);                                      // patio de armas
  const cx = Math.floor(cols / 2);
  // Portón: paso por la muralla, rastrillo y puente de madera sobre el foso.
  b.fill(cx - 2, wy + wh - 2, 4, 2, 12, 0); b.fill(cx - 2, wy + wh, 4, moat, 3, 0);
  b.add("door", "Portón", cx - 2, wy + wh - 2, 4, 1, { double: true });
  b.add("gate", "Rastrillo", cx - 2, wy + wh - 1, 4, 1);
  // Cuatro torres de esquina con una estancia dentro y su puerta al patio.
  const t = 8;
  const towers: [number, number, boolean][] = [[wx, wy, true], [wx + ww - t, wy, false], [wx, wy + wh - t, true], [wx + ww - t, wy + wh - t, false]];
  towers.forEach(([tx, ty, left], i) => {
    b.fill(tx, ty, t, t, WALL, 8); b.fill(tx + 2, ty + 2, t - 4, t - 4, 2, 0);
    const dx = left ? tx + t - 2 : tx;
    b.fill(dx, ty + 3, 2, 1, 2, 0); b.add("door", "Puerta de la torre", left ? dx + 1 : dx, ty + 3, 1, 1);
    b.add("brazier", "Brasero", tx + 3, ty + 3);
    if (i % 2 === 0) b.add("chest", "Cofre de la torre", tx + 2, ty + 2, 1, 1, { hidden: rng() < 0.4 });
    else b.add("barrel", "Barril", tx + 2, ty + t - 3);
  });
  // Torreón al norte: sala del trono en el centro, armería y biblioteca a los lados.
  const kw = clampN(Math.round(iw * 0.5), 20, iw - 2 * (t + 1)), kh = clampN(Math.round(ih * 0.5), 14, ih - 6);
  const kx = cx - Math.floor(kw / 2), ky = iy + 1;
  b.fill(kx, ky, kw, kh, WALL, 5); b.fill(kx + 1, ky + 1, kw - 2, kh - 2, 11, 0);
  b.fill(cx - 1, ky + kh - 1, 2, 1, 11, 0); b.add("door", "Puertas del torreón", cx - 1, ky + kh - 1, 2, 1, { double: true });
  b.fill(cx - 3, ky + 1, 6, 4, 11, 1); b.fill(cx - 2, ky + 1, 4, 2, 11, 2);   // estrado en dos escalones
  b.add("altar", "Trono", cx - 1, ky + 1, 2, 1);
  b.fill(cx - 1, ky + 5, 2, kh - 6, 10, 0);                                 // alfombra hasta el trono
  for (let y = ky + 4; y < ky + kh - 3; y += 4) { b.add("pillar", "Columna", kx + 3, y); b.add("pillar", "Columna", kx + kw - 4, y); }
  b.add("brazier", "Brasero", cx - 4, ky + 5); b.add("brazier", "Brasero", cx + 3, ky + 5);
  for (let x = kx + 5; x < kx + kw - 4; x += 5) b.add("torch", "Antorcha", x, ky + 1);
  if (kw >= 26) {
    const lx = kx + 7, rx = kx + kw - 8, my = ky + Math.floor(kh / 2);
    b.fill(lx, ky + 1, 1, kh - 2, WALL, 5); b.fill(rx, ky + 1, 1, kh - 2, WALL, 5);
    b.fill(lx, my, 1, 2, 11, 0); b.fill(rx, my, 1, 2, 11, 0);
    b.add("door", "Puerta de la armería", lx, my, 1, 2); b.add("door", "Puerta de la biblioteca", rx, my, 1, 2);
    b.add("crate", "Caja", kx + 1, ky + 1); b.add("crate", "Caja", kx + 2, ky + 1); b.add("barrel", "Barril", kx + 1, ky + kh - 2);
    b.add("chest", "Arcón de armas", kx + 3, ky + kh - 2);
    b.add("bookshelf", "Estantería", rx + 1, ky + 1, 2, 1); b.add("bookshelf", "Estantería", rx + 4, ky + 1, 2, 1);
    b.add("table", "Mesa de estudio", rx + 2, ky + kh - 4, 2, 2); b.add("chair", "Silla", rx + 1, ky + kh - 4);
  }
  // Patio: pozo, puestos de mercado, barriles y antorchas en la muralla.
  const py = ky + kh + 2;
  b.add("well", "Pozo", cx - 1, py + 1);
  for (const sx of [ix + 10, ix + iw - 13]) { b.add("table", "Puesto", sx, py + 2, 3, 1); b.add("crate", "Caja", sx, py + 3); b.add("barrel", "Barril", sx + 2, py + 3); }
  for (let x = ix + t + 2; x < ix + iw - t - 2; x += 6) { b.add("torch", "Antorcha", x, iy); b.add("torch", "Antorcha", x, iy + ih - 1); }
  for (let i = 0; i < 4; i++) b.add("rubble", "Escombros", ix + ri(rng, t + 1, iw - t - 3), iy + ih - 2 - ri(rng, 0, 1));
  // Fuera del foso: árboles y arbustos.
  if (m >= 2) for (let i = 0; i < 34; i++) {
    const side = ri(rng, 0, 3), a = ri(rng, 0, side < 2 ? cols - 1 : rows - 1), d = ri(rng, 0, m - 1);
    const x = side === 0 ? a : side === 1 ? a : side === 2 ? d : cols - 1 - d, y = side === 0 ? d : side === 1 ? rows - 1 - d : a;
    b.add(rng() < 0.7 ? "tree" : "bush", "Árbol", x, y);
  }
  return b.done();
}

function crypt(cols: number, rows: number, rng: () => number): Generated {
  const b = new Builder(cols, rows);
  const cx = Math.floor(cols / 2), nx = cx - 3;
  // Cámara del señor al norte, con estrado y sarcófago.
  const fx = cx - 7, fy = 2, fw = 15, fh = 9;
  b.fill(fx, fy, fw, fh, 2, 0);
  b.fill(cx - 3, fy + 1, 7, 4, 11, 2); b.fill(cx - 2, fy + 1, 5, 3, 11, 3);
  b.add("table", "Sarcófago del señor", cx, fy + 1, 1, 2);
  b.add("brazier", "Brasero", cx - 3, fy + 5); b.add("brazier", "Brasero", cx + 3, fy + 5);
  b.add("statue", "Estatua", fx + 1, fy + 1); b.add("statue", "Estatua", fx + fw - 2, fy + 1);
  b.add("chest", "Tesoro del señor", fx + 2, fy + fh - 2, 1, 1, { hidden: true });
  b.add("trapdoor", "Pozo a la cripta inferior", fx + fw - 3, fy + fh - 2);
  b.add("bones", "Huesos", fx + 1, fy + fh - 2); b.add("rubble", "Escombros", fx + fw - 2, fy + 5, 1, 2);
  // Nave central con alfombra, columnas y la escalera de entrada al sur.
  const ny = fy + fh;
  b.fill(nx, ny, 6, rows - 3 - ny, 2, 0);
  b.fill(cx - 1, ny, 2, rows - 4 - ny, 10, 0);
  b.add("gate", "Reja del sepulcro", nx, ny, 6, 1);
  b.add("stairs", "Escalera de entrada", cx - 1, rows - 4, 2, 1);
  for (let y = ny + 3; y < rows - 6; y += 5) { b.add("pillar", "Columna", nx, y); b.add("pillar", "Columna", nx + 5, y); if (rng() < 0.5) b.add("brazier", "Brasero", nx + 1, y); }
  // Criptas laterales: una puerta por sala y, en una de ellas, una puerta secreta.
  const n = clampN(Math.floor((rows - ny - 6) / 8), 1, 6), secret = ri(rng, 0, n * 2 - 1);
  for (let i = 0; i < n; i++) for (const left of [true, false]) {
    const y = ny + 2 + i * 8, rw = 7, rx = left ? nx - 1 - rw : nx + 7;
    if (rx < 1 || rx + rw >= cols - 1 || y + 6 >= rows - 3) continue;
    b.fill(rx, y, rw, 6, rng() < 0.2 ? 1 : 2, 0);
    const dx = left ? nx - 1 : nx + 6;
    b.fill(dx, y + 2, 1, 2, 2, 0);
    const isSecret = i * 2 + (left ? 0 : 1) === secret;
    b.add("door", isSecret ? "Puerta secreta" : "Puerta del sepulcro", dx, y + 2, 1, 2, isSecret ? { hidden: true } : {});
    const count = ri(rng, 2, 3);
    for (let k = 0; k < count; k++) b.add("table", "Sarcófago", rx + 1 + k * 2, y + 1, 1, 2);
    if (rng() < 0.7) b.add("statue", "Estatua", left ? rx : rx + rw - 1, y + 5);
    if (rng() < 0.5) b.add("bones", "Huesos", rx + ri(rng, 1, rw - 2), y + 4);
    if (rng() < 0.4) b.add("pot", "Urna", rx + rw - 1 - (left ? 0 : rw - 1), y + 1);
    if (rng() < 0.3) b.add("chest", "Ofrenda", rx + ri(rng, 1, rw - 2), y + 5, 1, 1, { hidden: rng() < 0.5 });
    if (rng() < 0.35) b.add("rubble", "Escombros", rx + ri(rng, 0, rw - 2), y + 5);
    b.add("torch", "Antorcha", rx + Math.floor(rw / 2), y);
  }
  wrapWalls(b);
  return b.done();
}

function temple(cols: number, rows: number, rng: () => number): Generated {
  const b = new Builder(cols, rows, 4);
  const m = clampN(Math.floor(cols / 8), 3, 8), cx = Math.floor(cols / 2);
  const bx = m, by = 3, bw = cols - 2 * m, bh = rows - by - 5;
  b.fill(bx, by, bw, bh, WALL, 5); b.fill(bx + 1, by + 1, bw - 2, bh - 2, 11, 1);
  // Pórtico con columnas, puertas dobles y un camino de adoquín hasta el borde.
  b.fill(bx, by + bh, bw, 2, 11, 1);
  b.fill(cx - 2, by + bh - 1, 4, 1, 11, 1); b.add("door", "Puertas del templo", cx - 2, by + bh - 1, 4, 1, { double: true });
  for (let x = bx + 2; x < bx + bw - 1; x += 4) if (Math.abs(x - cx) > 3) b.add("pillar", "Columna", x, by + bh);
  b.fill(cx - 2, by + bh + 2, 4, rows - (by + bh + 2), 12, 0);
  b.add("brazier", "Brasero", cx - 4, by + bh + 1); b.add("brazier", "Brasero", cx + 3, by + bh + 1);
  // Ábside con altar sobre tres niveles; alfombra por la nave; pilas de agua.
  b.fill(cx - 6, by + 1, 12, 5, 11, 2); b.fill(cx - 4, by + 1, 8, 3, 11, 3);
  b.add("altar", "Altar mayor", cx - 1, by + 1, 2, 1);
  b.add("brazier", "Brasero", cx - 5, by + 5); b.add("brazier", "Brasero", cx + 4, by + 5);
  b.fill(cx - 1, by + 6, 2, bh - 7, 10, 1);
  b.fill(cx - 4, by + bh - 5, 2, 2, 7, 0); b.fill(cx + 2, by + bh - 5, 2, 2, 7, 0);
  for (let y = by + 8; y < by + bh - 3; y += 4) {
    b.add("pillar", "Columna", cx - 5, y); b.add("pillar", "Columna", cx + 4, y);
    b.add("statue", "Estatua", bx + 1, y); b.add("statue", "Estatua", bx + bw - 2, y);
  }
  // Bancos de los fieles a los dos lados de la alfombra, entre las columnas.
  for (let y = by + 9; y < by + bh - 8; y += 2) { b.add("table", "Banco", cx - 4, y, 2, 1); b.add("table", "Banco", cx + 2, y, 2, 1); }
  // Sacristías a los lados del ábside, con su puerta a la nave.
  for (const left of [true, false]) {
    const px = left ? bx + 7 : bx + bw - 8, rx = left ? bx + 1 : bx + bw - 7;
    b.fill(px, by + 1, 1, 8, WALL, 5); b.fill(left ? bx + 1 : bx + bw - 8, by + 8, 7, 1, WALL, 5);
    b.fill(px, by + 4, 1, 2, 11, 1); b.add("door", left ? "Puerta de la sacristía" : "Puerta del archivo", px, by + 4, 1, 2);
    if (left) { b.add("chest", "Cofre de la sacristía", rx, by + 1); b.add("table", "Mesa", rx + 2, by + 3, 2, 2); b.add("chair", "Silla", rx + 1, by + 3); }
    else { b.add("bookshelf", "Estantería", rx + 1, by + 1, 2, 1); b.add("bookshelf", "Estantería", rx + 4, by + 1, 2, 1); b.add("table", "Escritorio", rx + 2, by + 4, 2, 2); }
  }
  for (let x = bx + 9; x < bx + bw - 9; x += 6) b.add("torch", "Antorcha", x, by + 7);
  // Jardín alrededor: árboles, arbustos y flores.
  for (let i = 0; i < 40; i++) {
    const x = ri(rng, 0, cols - 1), y = ri(rng, 0, rows - 1);
    if (x >= bx - 1 && x <= bx + bw && y >= by - 1 && y <= by + bh + 2) continue;
    if (b.mat(x, y) !== 4) continue;
    const r = rng();
    b.add(r < 0.5 ? "tree" : r < 0.8 ? "bush" : "flowers", r < 0.5 ? "Árbol" : r < 0.8 ? "Arbusto" : "Flores", x, y);
  }
  return b.done();
}

export const _patchForTest = patchTerrain; void rectIdx; void isResizable;
