/**
 * Mapas por defecto, dibujados por código (sin descargar imágenes) y con semilla fija: salen siempre iguales.
 * Cada uno se rasteriza a una imagen y se añade como un mapa normal (niebla, fichas, exportación… todo igual).
 */
export const CELL_PX = 48;

/** Una pieza con volumen del mapa 3D, en casillas. Los muros y mobiliario se dibujan además en la imagen (para el 2D). */
export type WallPiece =
  | { kind: "box"; x: number; y: number; w: number; h: number; height: number; color: string; top: string }
  | { kind: "cyl"; x: number; y: number; r: number; height: number; color: string; top: string }
  | { kind: "tree"; x: number; y: number; r: number };

/** Una sala del mapa: un conjunto de casillas que el DM puede ocultar o revelar de una vez. */
export interface Room { id: string; name: string; cells: [number, number][] }

export interface DefaultMap {
  id: "dungeon" | "forest" | "tavern" | "cave";
  name: string;
  description: string;
  cols: number;
  rows: number;
  draw(ctx: CanvasRenderingContext2D, cell: number): void;
  walls(): WallPiece[];
  rooms(): Room[];
}

/** Generador pseudoaleatorio con semilla (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rect = [x: number, y: number, w: number, h: number];
const rgb = (r: number, g: number, b: number) => `rgb(${r | 0},${g | 0},${b | 0})`;

/** Ruido de grano fino: una textura pequeña de ruido ampliada sin suavizado (un solo drawImage, no miles de fillRect). */
function grain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: [number, number, number], jitter: number, rand: () => number, block = 4) {
  const gw = Math.max(1, Math.ceil(w / block)), gh = Math.max(1, Math.ceil(h / block));
  const cv = document.createElement("canvas"); cv.width = gw; cv.height = gh;
  const c = cv.getContext("2d")!;
  const img = c.createImageData(gw, gh), d = img.data;
  const ch = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let i = 0; i < gw * gh; i++) {
    const j = (rand() - 0.5) * jitter;
    d[i * 4] = ch(base[0] + j); d[i * 4 + 1] = ch(base[1] + j); d[i * 4 + 2] = ch(base[2] + j); d[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cv, 0, 0, gw, gh, x, y, gw * block, gh * block);
  ctx.restore();
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// ---------------------------------------------------------------- Mazmorra (28×18)

/** Salas y pasillos de la mazmorra, en casillas. */
export const DUNGEON_FLOOR: Rect[] = [
  [2, 2, 7, 6],      // sala de entrada
  [9, 4, 5, 2],      // pasillo
  [14, 2, 8, 7],     // sala de los pilares
  [17, 9, 2, 4],     // pasillo sur
  [13, 13, 12, 4],   // sala del tesoro
  [5, 8, 2, 6],      // pasillo oeste
  [3, 14, 7, 3],     // celda
  [10, 14, 3, 1],    // conexión celda → tesoro
];

function drawDungeon(ctx: CanvasRenderingContext2D, S: number) {
  const rand = seeded(1001);
  const W = 28 * S, H = 18 * S;
  grain(ctx, 0, 0, W, H, [26, 24, 31], 14, rand, 6);
  const floor = new Set<string>();
  for (const [x, y, w, h] of DUNGEON_FLOOR) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) floor.add(`${i},${j}`);
  // Suelo: losas con color propio
  for (const k of floor) {
    const [i, j] = k.split(",").map(Number);
    const v = (rand() - 0.5) * 18;
    ctx.fillStyle = rgb(112 + v, 106 + v, 100 + v); ctx.fillRect(i * S, j * S, S, S);
    grain(ctx, i * S, j * S, S, S, [112 + v, 106 + v, 100 + v], 10, rand, 6);
    ctx.strokeStyle = "rgba(30,26,26,.55)"; ctx.lineWidth = 1.5; ctx.strokeRect(i * S + 0.75, j * S + 0.75, S - 1.5, S - 1.5);
  }
  // Muros: sombra interior y línea oscura en cada borde que da a roca
  const has = (i: number, j: number) => floor.has(`${i},${j}`);
  for (const k of floor) {
    const [i, j] = k.split(",").map(Number);
    const x = i * S, y = j * S;
    const edge = (cond: boolean, gx0: number, gy0: number, gx1: number, gy1: number, rx: number, ry: number, rw: number, rh: number) => {
      if (!cond) return;
      const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
      g.addColorStop(0, "rgba(0,0,0,.65)"); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(rx, ry, rw, rh);
    };
    edge(!has(i, j - 1), x, y, x, y + 14, x, y, S, 14);
    edge(!has(i, j + 1), x, y + S, x, y + S - 14, x, y + S - 14, S, 14);
    edge(!has(i - 1, j), x, y, x + 14, y, x, y, 14, S);
    edge(!has(i + 1, j), x + S, y, x + S - 14, y, x + S - 14, y, 14, S);
    ctx.fillStyle = "#0b090d";
    if (!has(i, j - 1)) ctx.fillRect(x, y - 3, S, 6);
    if (!has(i, j + 1)) ctx.fillRect(x, y + S - 3, S, 6);
    if (!has(i - 1, j)) ctx.fillRect(x - 3, y, 6, S);
    if (!has(i + 1, j)) ctx.fillRect(x + S - 3, y, 6, S);
  }
  // Pilares de la sala grande
  for (const [i, j] of [[15, 3], [20, 3], [15, 7], [20, 7]]) {
    const cx = (i + 0.5) * S, cy = (j + 0.5) * S;
    ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.beginPath(); ctx.arc(cx + 5, cy + 6, S * 0.4, 0, 7); ctx.fill();
    const g = ctx.createRadialGradient(cx - 6, cy - 6, 2, cx, cy, S * 0.4);
    g.addColorStop(0, "#9b948c"); g.addColorStop(1, "#59534f");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, S * 0.4, 0, 7); ctx.fill();
    ctx.strokeStyle = "#2a2624"; ctx.lineWidth = 2; ctx.stroke();
  }
  // Antorchas en los muros (y su luz)
  for (const [i, j] of [[2, 4], [8, 2], [14, 4], [21, 5], [13, 14], [24, 14], [3, 15]]) {
    const cx = (i + 0.5) * S, cy = (j + 0.5) * S;
    glow(ctx, cx, cy, S * 2.1, "rgba(255,170,70,.38)");
    ctx.fillStyle = "#ffb454"; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, 7); ctx.fill();
    ctx.fillStyle = "#fff2c4"; ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, 7); ctx.fill();
  }
  // Puertas (entre pasillo y sala)
  ctx.fillStyle = "#6b4527"; ctx.strokeStyle = "#241609"; ctx.lineWidth = 3;
  for (const [i, j, vertical] of [[9, 4, 0], [9, 5, 0], [17, 9, 1], [18, 9, 1], [5, 8, 1], [6, 8, 1]] as [number, number, number][]) {
    if (vertical) { ctx.fillRect(i * S + 3, j * S + S / 2 - 5, S - 6, 10); ctx.strokeRect(i * S + 3, j * S + S / 2 - 5, S - 6, 10); }
    else { ctx.fillRect(i * S + S / 2 - 5, j * S + 3, 10, S - 6); ctx.strokeRect(i * S + S / 2 - 5, j * S + 3, 10, S - 6); }
  }
  // Cofre, escalera y barrotes de la celda
  ctx.fillStyle = "#7a4a22"; ctx.fillRect(22 * S + 8, 15 * S + 12, S * 1.4, S * 0.8); ctx.strokeStyle = "#e0b84a"; ctx.lineWidth = 3; ctx.strokeRect(22 * S + 8, 15 * S + 12, S * 1.4, S * 0.8);
  for (let n = 0; n < 5; n++) { ctx.fillStyle = `rgba(0,0,0,${0.12 + n * 0.08})`; ctx.fillRect(3 * S, 3 * S + n * 8, S * 1.4, 8); }
  ctx.strokeStyle = "#4b4b52"; ctx.lineWidth = 3;
  for (let n = 0; n < 6; n++) { ctx.beginPath(); ctx.moveTo(6 * S + 8 + n * 14, 14 * S + 4); ctx.lineTo(6 * S + 8 + n * 14, 15 * S - 4); ctx.stroke(); }
  // Escombros
  for (let n = 0; n < 60; n++) {
    const [x, y, w, h] = DUNGEON_FLOOR[Math.floor(rand() * DUNGEON_FLOOR.length)];
    const px = (x + rand() * w) * S, py = (y + rand() * h) * S;
    ctx.fillStyle = `rgba(70,66,62,${0.4 + rand() * 0.4})`; ctx.beginPath(); ctx.arc(px, py, 1.5 + rand() * 3, 0, 7); ctx.fill();
  }
}

// ---------------------------------------------------------------- Bosque (28×18)

/** Curva del camino (en casillas): entra por la izquierda, cruza el claro y sale por la derecha. */
export const FOREST_PATH: [number, number][] = [[-1, 12], [5, 13.5], [10, 10], [14, 9], [19, 7], [24, 5.5], [29, 6]];
export const FOREST_CLEARING = { x: 14, y: 9, rx: 5.2, ry: 3.6 };

function distToPath(px: number, py: number): number {
  let best = Infinity;
  for (let i = 0; i < FOREST_PATH.length - 1; i++) {
    const [x1, y1] = FOREST_PATH[i], [x2, y2] = FOREST_PATH[i + 1];
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)));
  }
  return best;
}

/** ¿Está libre de árboles esta posición (casillas)? El camino, el claro y el estanque quedan despejados. */
export function forestFree(px: number, py: number): boolean {
  const c = FOREST_CLEARING;
  const inClear = ((px - c.x) / (c.rx + 0.8)) ** 2 + ((py - c.y) / (c.ry + 0.8)) ** 2 < 1;
  const inPond = ((px - 6) / 3.2) ** 2 + ((py - 4.5) / 2.4) ** 2 < 1;
  return !(inClear || inPond || distToPath(px, py) < 1.5);
}

/** Árboles del bosque (x, y, radio en casillas), con semilla propia: la imagen y el 3D usan los mismos. Ordenados de arriba abajo. */
export function forestTrees(): [number, number, number][] {
  const rand = seeded(2003);
  const trees: [number, number, number][] = [];
  for (let n = 0; n < 420 && trees.length < 95; n++) {
    const x = rand() * 28, y = rand() * 18, r = 0.85 + rand() * 0.75;
    if (!forestFree(x, y)) continue;
    if (trees.some(([tx, ty, tr]) => Math.hypot(tx - x, ty - y) < (tr + r) * 0.62)) continue;
    trees.push([x, y, r]);
  }
  return trees.sort((a, b) => a[1] - b[1]);
}

function drawForest(ctx: CanvasRenderingContext2D, S: number) {
  const rand = seeded(2002);
  const W = 28 * S, H = 18 * S;
  grain(ctx, 0, 0, W, H, [66, 108, 50], 22, rand, 5);
  // Manchas de hierba más clara/oscura
  for (let n = 0; n < 40; n++) {
    const x = rand() * W, y = rand() * H, r = 40 + rand() * 90;
    glow(ctx, x, y, r, rand() < 0.5 ? "rgba(120,170,70,.22)" : "rgba(20,60,25,.25)");
  }
  // Claro
  const c = FOREST_CLEARING;
  ctx.save(); ctx.beginPath(); ctx.ellipse(c.x * S, c.y * S, c.rx * S, c.ry * S, 0, 0, 7); ctx.clip();
  grain(ctx, 0, 0, W, H, [118, 150, 70], 16, rand, 5); ctx.restore();
  // Camino de tierra
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const trace = () => { ctx.beginPath(); FOREST_PATH.forEach(([x, y], i) => (i ? ctx.lineTo(x * S, y * S) : ctx.moveTo(x * S, y * S))); };
  ctx.strokeStyle = "rgba(60,44,28,.6)"; ctx.lineWidth = S * 1.5; trace(); ctx.stroke();
  ctx.strokeStyle = rgb(146, 116, 78); ctx.lineWidth = S * 1.2; trace(); ctx.stroke();
  for (let n = 0; n < 700; n++) { // grano sobre el camino
    const t = rand() * (FOREST_PATH.length - 1), i = Math.floor(t), f = t - i;
    const [x1, y1] = FOREST_PATH[i], [x2, y2] = FOREST_PATH[i + 1];
    const px = (x1 + (x2 - x1) * f) * S + (rand() - 0.5) * S * 1.1, py = (y1 + (y2 - y1) * f) * S + (rand() - 0.5) * S * 1.1;
    ctx.fillStyle = `rgba(${90 + rand() * 60},${70 + rand() * 40},${40 + rand() * 30},.5)`; ctx.fillRect(px, py, 3, 3);
  }
  // Estanque
  ctx.save(); ctx.beginPath(); ctx.ellipse(6 * S, 4.5 * S, 3 * S, 2.1 * S, 0.2, 0, 7); ctx.clip();
  const wg = ctx.createRadialGradient(5 * S, 4 * S, 10, 6 * S, 4.5 * S, 3.2 * S); wg.addColorStop(0, "#5aa3d4"); wg.addColorStop(1, "#27598a");
  ctx.fillStyle = wg; ctx.fillRect(0, 0, W, H); ctx.restore();
  ctx.strokeStyle = "rgba(210,190,140,.7)"; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(6 * S, 4.5 * S, 3 * S, 2.1 * S, 0.2, 0, 7); ctx.stroke();
  // Rocas y flores
  for (let n = 0; n < 25; n++) {
    const x = rand() * 28, y = rand() * 18; if (!forestFree(x, y) && rand() < 0.6) continue;
    ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.beginPath(); ctx.ellipse(x * S + 3, y * S + 4, 11, 8, 0, 0, 7); ctx.fill();
    ctx.fillStyle = rgb(120 + rand() * 40, 120 + rand() * 40, 118 + rand() * 40); ctx.beginPath(); ctx.ellipse(x * S, y * S, 10, 7, rand(), 0, 7); ctx.fill();
  }
  for (let n = 0; n < 160; n++) {
    const x = rand() * W, y = rand() * H;
    ctx.fillStyle = ["#f0e060", "#f4f4f4", "#e8789a", "#9ab8ff"][Math.floor(rand() * 4)]; ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 7); ctx.fill();
  }
  // Tronco caído
  ctx.save(); ctx.translate(19.5 * S, 12 * S); ctx.rotate(-0.35);
  ctx.fillStyle = "#5a3d24"; ctx.fillRect(-S * 1.3, -9, S * 2.6, 18); ctx.fillStyle = "#8b6a44"; ctx.beginPath(); ctx.ellipse(S * 1.3, 0, 7, 9, 0, 0, 7); ctx.fill(); ctx.restore();
  // Árboles: copas con volumen, sombra y puntos de luz. Se dibujan de arriba abajo para que se solapen bien.
  const trees = forestTrees();
  for (const [x, y, r] of trees) {
    const cx = x * S, cy = y * S, R = r * S * 0.9;
    ctx.fillStyle = "rgba(0,0,0,.28)"; ctx.beginPath(); ctx.ellipse(cx + R * 0.25, cy + R * 0.3, R, R * 0.92, 0, 0, 7); ctx.fill();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + rand(), ox = Math.cos(a) * R * 0.38, oy = Math.sin(a) * R * 0.38;
      const g = ctx.createRadialGradient(cx + ox - R * 0.2, cy + oy - R * 0.2, 2, cx + ox, cy + oy, R * 0.7);
      g.addColorStop(0, rgb(86 + rand() * 30, 150 + rand() * 30, 66)); g.addColorStop(1, rgb(24, 70 + rand() * 20, 34));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx + ox, cy + oy, R * 0.62, 0, 7); ctx.fill();
    }
  }
}

// ---------------------------------------------------------------- Taberna (24×16)

function drawTavern(ctx: CanvasRenderingContext2D, S: number) {
  const rand = seeded(3003);
  const W = 24 * S, H = 16 * S;
  // Suelo de tablones
  for (let y = 0; y < H; y += 12) {
    for (let x = -((y / 12) % 3) * 40; x < W; x += 120) {
      const v = (rand() - 0.5) * 22;
      ctx.fillStyle = rgb(126 + v, 88 + v * 0.8, 52 + v * 0.5); ctx.fillRect(x, y, 120, 12);
      ctx.fillStyle = "rgba(40,24,12,.55)"; ctx.fillRect(x, y, 120, 1.5); ctx.fillRect(x, y, 1.5, 12);
    }
  }
  // Alfombra
  ctx.fillStyle = "#7a1d26"; ctx.fillRect(8 * S, 6 * S, 8 * S, 5 * S);
  ctx.strokeStyle = "#d9b13b"; ctx.lineWidth = 4; ctx.strokeRect(8 * S + 8, 6 * S + 8, 8 * S - 16, 5 * S - 16);
  ctx.strokeStyle = "rgba(217,177,59,.5)"; ctx.lineWidth = 2; ctx.strokeRect(8 * S + 18, 6 * S + 18, 8 * S - 36, 5 * S - 36);
  // Paredes (anillo exterior)
  ctx.fillStyle = "#3a2414";
  ctx.fillRect(0, 0, W, S); ctx.fillRect(0, H - S, W, S); ctx.fillRect(0, 0, S, H); ctx.fillRect(W - S, 0, S, H);
  ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(S, S, W - 2 * S, 8); ctx.fillRect(S, S, 8, H - 2 * S);
  for (let i = 0; i < 20; i++) { ctx.fillStyle = `rgba(20,10,4,${0.2 + rand() * 0.2})`; ctx.fillRect(rand() * W, 0, 2, S); }
  // Puerta (abajo) y ventanas
  ctx.fillStyle = "#c9a36a"; ctx.fillRect(11 * S, H - S, 2 * S, S); ctx.strokeStyle = "#2a170a"; ctx.lineWidth = 4; ctx.strokeRect(11 * S, H - S + 2, 2 * S, S - 4);
  ctx.fillStyle = "#9ed0e8"; for (const x of [4, 18]) { ctx.fillRect(x * S, H - S + 10, S * 1.2, S - 20); }
  // Barra con botellas y estantes
  ctx.fillStyle = "#4a2c14"; ctx.fillRect(3 * S, 1.2 * S, 11 * S, S * 1.1);
  ctx.fillStyle = "#6e4524"; ctx.fillRect(3 * S, 1.2 * S, 11 * S, S * 0.35);
  for (let i = 0; i < 14; i++) { ctx.fillStyle = ["#2e7d4f", "#a33b3b", "#c9a227", "#3b5ea3"][i % 4]; ctx.beginPath(); ctx.arc((3.4 + i * 0.75) * S, 1.55 * S, 7, 0, 7); ctx.fill(); }
  // Chimenea
  ctx.fillStyle = "#6b6760"; ctx.fillRect(W - S * 3.2, 4 * S, S * 2.2, S * 3);
  ctx.fillStyle = "#1b0d08"; ctx.fillRect(W - S * 3.0, 4.3 * S, S * 1.8, S * 2.4);
  glow(ctx, W - S * 2.1, 5.5 * S, S * 4.2, "rgba(255,140,50,.45)");
  ctx.fillStyle = "#ffb04a"; ctx.beginPath(); ctx.ellipse(W - S * 2.1, 5.6 * S, 22, 14, 0, 0, 7); ctx.fill(); ctx.fillStyle = "#fff0b0"; ctx.beginPath(); ctx.ellipse(W - S * 2.1, 5.7 * S, 10, 6, 0, 0, 7); ctx.fill();
  // Escalera (izquierda)
  for (let n = 0; n < 6; n++) { ctx.fillStyle = `rgb(${140 - n * 12},${100 - n * 9},${62 - n * 6})`; ctx.fillRect(1 * S + 4, (9 + n * 0.5) * S, S * 1.6, S * 0.5 - 2); }
  // Mesas redondas con sillas y jarras
  const table = (cx: number, cy: number, r: number, seats: number) => {
    ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.beginPath(); ctx.arc(cx + 4, cy + 6, r, 0, 7); ctx.fill();
    for (let k = 0; k < seats; k++) {
      const a = (k / seats) * Math.PI * 2 + 0.4, sx = cx + Math.cos(a) * (r + 14), sy = cy + Math.sin(a) * (r + 14);
      ctx.fillStyle = "#5b3a1e"; ctx.beginPath(); ctx.arc(sx, sy, 11, 0, 7); ctx.fill(); ctx.strokeStyle = "#2a170a"; ctx.lineWidth = 2; ctx.stroke();
    }
    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 3, cx, cy, r); g.addColorStop(0, "#a8793f"); g.addColorStop(1, "#6e4a26");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.strokeStyle = "#2a170a"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = "#e4d0a0"; ctx.beginPath(); ctx.arc(cx + 4, cy - 3, 5, 0, 7); ctx.fill();
  };
  table(5 * S, 5.5 * S, S * 0.75, 4); table(5 * S, 11.5 * S, S * 0.75, 4); table(19 * S, 10.5 * S, S * 0.75, 4); table(18 * S, 13.2 * S, S * 0.6, 3);
  table(12 * S, 8.5 * S, S * 0.8, 5);
  // Barriles
  for (const [x, y] of [[15.2, 1.7], [16.3, 1.7], [21.5, 14.2]]) {
    ctx.fillStyle = "#5e3a1c"; ctx.beginPath(); ctx.arc(x * S, y * S, 17, 0, 7); ctx.fill(); ctx.strokeStyle = "#a08a50"; ctx.lineWidth = 3; ctx.stroke(); ctx.beginPath(); ctx.arc(x * S, y * S, 9, 0, 7); ctx.stroke();
  }
  // Velas: luz cálida
  for (const [x, y] of [[5, 5.5], [5, 11.5], [19, 10.5], [12, 8.5]]) glow(ctx, x * S, y * S, S * 1.7, "rgba(255,200,110,.28)");
}

// ---------------------------------------------------------------- Cueva (28×18)

/** Cámaras y túneles de la cueva: círculos (x, y, radio) en casillas. */
export const CAVE_BLOBS: [number, number, number][] = (() => {
  const rand = seeded(4004);
  const out: [number, number, number][] = [];
  const chambers: [number, number, number][] = [[4, 14, 3.2], [10, 9, 3.6], [17, 12, 3.4], [22, 6, 3.8], [13, 3.5, 2.8], [24, 14, 2.4]];
  chambers.forEach((c) => out.push(c));
  for (let i = 0; i < chambers.length - 1; i++) { // túneles entre cámaras
    const [x1, y1] = chambers[i], [x2, y2] = chambers[i + 1];
    for (let t = 0; t <= 1; t += 0.08) out.push([x1 + (x2 - x1) * t + (rand() - 0.5), y1 + (y2 - y1) * t + (rand() - 0.5), 1.1 + rand() * 0.5]);
  }
  for (let i = 0; i < 26; i++) { const [cx, cy, cr] = chambers[Math.floor(rand() * chambers.length)]; const a = rand() * 7; out.push([cx + Math.cos(a) * cr * 0.8, cy + Math.sin(a) * cr * 0.8, 0.9 + rand() * 0.8]); }
  return out;
})();

function drawCave(ctx: CanvasRenderingContext2D, S: number) {
  const rand = seeded(4005);
  const W = 28 * S, H = 18 * S;
  grain(ctx, 0, 0, W, H, [40, 36, 42], 20, rand, 6);
  // Reborde oscuro y suelo
  ctx.fillStyle = "#14101a"; for (const [x, y, r] of CAVE_BLOBS) { ctx.beginPath(); ctx.arc(x * S, y * S, (r + 0.35) * S, 0, 7); ctx.fill(); }
  const off = document.createElement("canvas"); off.width = W; off.height = H;
  const o = off.getContext("2d")!;
  o.fillStyle = "#000"; for (const [x, y, r] of CAVE_BLOBS) { o.beginPath(); o.arc(x * S, y * S, r * S, 0, 7); o.fill(); }
  o.globalCompositeOperation = "source-in"; grain(o, 0, 0, W, H, [106, 94, 82], 24, rand, 5);
  ctx.drawImage(off, 0, 0);
  // Sombra interior suave en el borde
  ctx.save(); ctx.globalCompositeOperation = "source-atop";
  ctx.restore();
  // Charca subterránea
  ctx.save(); ctx.beginPath(); ctx.ellipse(17.2 * S, 12.4 * S, 2.3 * S, 1.6 * S, 0.3, 0, 7); ctx.clip();
  const wg = ctx.createRadialGradient(16.6 * S, 12 * S, 6, 17.2 * S, 12.4 * S, 2.4 * S); wg.addColorStop(0, "#3f89a8"); wg.addColorStop(1, "#143a52");
  ctx.fillStyle = wg; ctx.fillRect(0, 0, W, H); ctx.restore();
  ctx.strokeStyle = "rgba(160,200,210,.55)"; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(17.2 * S, 12.4 * S, 2.3 * S, 1.6 * S, 0.3, 0, 7); ctx.stroke();
  // Estalagmitas y rocas
  const inside = (x: number, y: number) => CAVE_BLOBS.some(([bx, by, br]) => Math.hypot(bx - x, by - y) < br * 0.8);
  for (let n = 0; n < 600 && n < 400; n++) {
    const x = rand() * 28, y = rand() * 18; if (!inside(x, y) || (Math.hypot(x - 17.2, y - 12.4) < 2.6)) continue;
    if (rand() < 0.88) continue;
    const px = x * S, py = y * S, r = 7 + rand() * 9;
    ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.beginPath(); ctx.ellipse(px + 4, py + 5, r, r * 0.8, 0, 0, 7); ctx.fill();
    const g = ctx.createRadialGradient(px - r * 0.3, py - r * 0.3, 1, px, py, r); g.addColorStop(0, "#9a8f84"); g.addColorStop(1, "#4d453f");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill();
  }
  // Cristales luminosos
  for (const [x, y] of [[10.6, 8.2], [12, 9.8], [22.8, 5.2], [4.4, 13.2], [13.4, 2.8], [24.4, 14.6]]) {
    glow(ctx, x * S, y * S, S * 1.6, "rgba(110,220,255,.35)");
    for (let k = 0; k < 3; k++) {
      const a = -0.5 + k * 0.5 + rand() * 0.2, len = 14 + rand() * 12;
      ctx.fillStyle = k === 1 ? "#bff2ff" : "#6fd6f0"; ctx.beginPath();
      ctx.moveTo(x * S - 4, y * S + 4); ctx.lineTo(x * S + Math.sin(a) * len, y * S - Math.cos(a) * len); ctx.lineTo(x * S + 4, y * S + 4); ctx.closePath(); ctx.fill();
    }
  }
  // Huesos
  ctx.strokeStyle = "#d8d0c0"; ctx.lineWidth = 3; ctx.lineCap = "round";
  for (const [x, y] of [[4.3, 15], [23.8, 14.6]]) { ctx.beginPath(); ctx.moveTo(x * S - 9, y * S - 3); ctx.lineTo(x * S + 9, y * S + 3); ctx.moveTo(x * S - 7, y * S + 5); ctx.lineTo(x * S + 8, y * S - 5); ctx.stroke(); ctx.beginPath(); ctx.arc(x * S + 14, y * S + 2, 5, 0, 7); ctx.stroke(); }
}

// ---------------------------------------------------------------- muros y salas (datos puros)

const cellsOfRect = ([x, y, w, h]: Rect): [number, number][] => {
  const out: [number, number][] = [];
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) out.push([i, j]);
  return out;
};

/** Anillo de casillas (8 vecinas) alrededor de un conjunto, fuera de él y dentro del tablero. */
function ringAround(inside: (x: number, y: number) => boolean, cols: number, rows: number): [number, number][] {
  const out: [number, number][] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (inside(i, j)) continue;
    let near = false;
    for (let dj = -1; dj <= 1 && !near; dj++) for (let di = -1; di <= 1 && !near; di++) if ((di || dj) && inside(i + di, j + dj)) near = true;
    if (near) out.push([i, j]);
  }
  return out;
}

/** Junta casillas contiguas de una misma fila en una sola caja. */
function mergeRows(cells: [number, number][], height: (x: number, y: number) => number, color: string, top: string): WallPiece[] {
  const set = new Set(cells.map(([x, y]) => `${x},${y}`));
  const out: WallPiece[] = [];
  for (const [x, y] of cells) {
    if (set.has(`${x - 1},${y}`) && height(x - 1, y) === height(x, y)) continue; // no es el inicio de un tramo
    let w = 1;
    while (set.has(`${x + w},${y}`) && height(x + w, y) === height(x, y)) w++;
    out.push({ kind: "box", x, y, w, h: 1, height: height(x, y), color, top });
  }
  return out;
}

const DUNGEON_ROOMS: [string, string, number[]][] = [
  ["entrada", "Entrada", [0]], ["pasillo", "Pasillo", [1]], ["pilares", "Sala de los pilares", [2]], ["sur", "Pasillo sur", [3]],
  ["tesoro", "Sala del tesoro", [4]], ["oeste", "Pasillo oeste", [5]], ["celda", "Celda", [6, 7]],
];
const dungeonFloor = (() => { const s = new Set<string>(); for (const r of DUNGEON_FLOOR) for (const [x, y] of cellsOfRect(r)) s.add(`${x},${y}`); return s; })();

function dungeonWalls(): WallPiece[] {
  return mergeRows(ringAround((x, y) => dungeonFloor.has(`${x},${y}`), 28, 18), () => 1.3, "#4b4651", "#7a7480");
}
const dungeonRooms = (): Room[] => DUNGEON_ROOMS.map(([id, name, idx]) => ({ id, name, cells: idx.flatMap((i) => cellsOfRect(DUNGEON_FLOOR[i])) }));

const TAVERN_TABLES: [number, number, number][] = [[5, 5.5, 0.75], [5, 11.5, 0.75], [19, 10.5, 0.75], [18, 13.2, 0.6], [12, 8.5, 0.8]];
function tavernWalls(): WallPiece[] {
  const wall = (x: number, y: number, w: number, h: number): WallPiece => ({ kind: "box", x, y, w, h, height: 1.35, color: "#4a2d18", top: "#7a5230" });
  const out: WallPiece[] = [wall(0, 0, 24, 1), wall(0, 15, 11, 1), wall(13, 15, 11, 1), wall(0, 1, 1, 14), wall(23, 1, 1, 14)];
  out.push({ kind: "box", x: 3, y: 1.2, w: 11, h: 1.1, height: 0.62, color: "#5b3a1e", top: "#8a5a2c" });       // barra
  out.push({ kind: "box", x: 20.8, y: 4, w: 2.2, h: 3, height: 1.1, color: "#66625b", top: "#8c8880" });          // chimenea
  for (const [x, y, r] of TAVERN_TABLES) out.push({ kind: "cyl", x, y, r, height: 0.5, color: "#8a5e2e", top: "#b88a50" });
  for (const [x, y] of [[15.2, 1.7], [16.3, 1.7], [21.5, 14.2]]) out.push({ kind: "cyl", x, y, r: 0.36, height: 0.62, color: "#5e3a1c", top: "#8a6a3a" });
  return out;
}
function tavernRooms(): Room[] {
  const barra = cellsOfRect([3, 1, 11, 2]), chim = cellsOfRect([20, 4, 3, 3]);
  const taken = new Set([...barra, ...chim].map(([x, y]) => `${x},${y}`));
  const salon = cellsOfRect([1, 1, 22, 14]).filter(([x, y]) => !taken.has(`${x},${y}`));
  return [{ id: "barra", name: "Barra", cells: barra }, { id: "chimenea", name: "Chimenea", cells: chim }, { id: "salon", name: "Salón", cells: salon }];
}

const caveInside = (x: number, y: number) => CAVE_BLOBS.some(([bx, by, br]) => Math.hypot(bx - (x + 0.5), by - (y + 0.5)) < br);
const CAVE_CHAMBERS: [number, number, string, string][] = [
  [4, 14, "sur", "Cueva del sur"], [10, 9, "cristales", "Galería de cristales"], [17, 12, "charca", "Cámara de la charca"],
  [22, 6, "gran", "Gran cámara"], [13, 3.5, "mirador", "Mirador"], [24, 14, "guarida", "Guarida"],
];
/** Casilla de muro de cueva: el centro queda fuera de las cámaras y, como mucho, una esquina dentro (así el muro es continuo y casi no tapa el suelo). */
const caveClear = (x: number, y: number) => [[0, 0], [1, 0], [0, 1], [1, 1]].filter(([dx, dy]) => CAVE_BLOBS.some(([bx, by, br]) => Math.hypot(bx - (x + dx), by - (y + dy)) < br)).length <= 1;
function caveWalls(): WallPiece[] {
  const rand = seeded(4006);
  const hs = new Map<string, number>();
  const ring = ringAround(caveInside, 28, 18).filter(([x, y]) => caveClear(x, y));
  for (const [x, y] of ring) hs.set(`${x},${y}`, [0.8, 1.05, 1.3][Math.floor(rand() * 3)]);
  return mergeRows(ring, (x, y) => hs.get(`${x},${y}`)!, "#3d3640", "#5f5766");
}
function caveRooms(): Room[] {
  const rooms: Room[] = CAVE_CHAMBERS.map(([, , id, name]) => ({ id, name, cells: [] }));
  for (let j = 0; j < 18; j++) for (let i = 0; i < 28; i++) {
    if (!caveInside(i, j)) continue;
    let best = 0, bd = Infinity;
    CAVE_CHAMBERS.forEach(([cx, cy], k) => { const d = Math.hypot(cx - (i + 0.5), cy - (j + 0.5)); if (d < bd) { bd = d; best = k; } });
    rooms[best].cells.push([i, j]);
  }
  return rooms.filter((r) => r.cells.length > 0);
}

function forestWalls(): WallPiece[] { return forestTrees().map(([x, y, r]) => ({ kind: "tree", x, y, r })); }
function forestRooms(): Room[] {
  const c = FOREST_CLEARING;
  const claro: [number, number][] = [], estanque: [number, number][] = [], camino: [number, number][] = [];
  for (let j = 0; j < 18; j++) for (let i = 0; i < 28; i++) {
    const px = i + 0.5, py = j + 0.5;
    if (((px - 6) / 3) ** 2 + ((py - 4.5) / 2.1) ** 2 < 1) estanque.push([i, j]);
    else if (((px - c.x) / c.rx) ** 2 + ((py - c.y) / c.ry) ** 2 < 1) claro.push([i, j]);
    else if (distToPath(px, py) < 1.1) camino.push([i, j]);
  }
  return [{ id: "claro", name: "Claro", cells: claro }, { id: "estanque", name: "Estanque", cells: estanque }, { id: "camino", name: "Camino", cells: camino }];
}

export const DEFAULT_MAPS: DefaultMap[] = [
  { id: "dungeon", name: "Mazmorra", description: "Salas de piedra, pilares, antorchas y una celda.", cols: 28, rows: 18, draw: drawDungeon, walls: dungeonWalls, rooms: dungeonRooms },
  { id: "forest", name: "Bosque y claro", description: "Un camino de tierra, un claro, un estanque y mucho árbol.", cols: 28, rows: 18, draw: drawForest, walls: forestWalls, rooms: forestRooms },
  { id: "tavern", name: "Taberna", description: "Barra, mesas, chimenea, escalera y una alfombra.", cols: 24, rows: 16, draw: drawTavern, walls: tavernWalls, rooms: tavernRooms },
  { id: "cave", name: "Cueva", description: "Cámaras irregulares, cristales luminosos y una charca.", cols: 28, rows: 18, draw: drawCave, walls: caveWalls, rooms: caveRooms },
];

/** Rasteriza un mapa por defecto a una imagen (WebP, o PNG si el navegador no lo admite). */
export async function renderDefaultMap(def: DefaultMap, cell = CELL_PX): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = def.cols * cell; canvas.height = def.rows * cell;
  def.draw(canvas.getContext("2d")!, cell);
  const toBlob = (type: string, q?: number) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, q));
  const webp = await toBlob("image/webp", 0.88);
  const blob = webp && webp.type === "image/webp" ? webp : await toBlob("image/png");
  if (!blob) throw new Error("No se pudo generar el mapa");
  return blob;
}

/** Miniatura (data URL) para la lista de elección. */
export function thumbnail(def: DefaultMap, widthPx = 280): string {
  const cell = widthPx / def.cols;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(def.cols * cell); canvas.height = Math.round(def.rows * cell);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(cell / CELL_PX, cell / CELL_PX);
  def.draw(ctx, CELL_PX);
  return canvas.toDataURL("image/jpeg", 0.8);
}
