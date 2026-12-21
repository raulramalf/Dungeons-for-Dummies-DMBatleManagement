import type { Terrain } from "./types";
import { MATERIALS, THIN, customRevision, matOf, type Material } from "./terrain";
import { paintTile, tintOf, variantOf } from "./matArt";
import { customCanvas, customCrisp } from "./customTiles";

/**
 * Dibuja el terreno como imagen plana (vista 2D, miniaturas y textura del 3D): color por material, sombreado por altura, números,
 * suelos «autotile» (los bordes de caminos, agua, hierba… se redondean y se funden con lo de al lado, como en RPG Maker) y muros finos.
 *
 * `TerrainCanvas` guarda el lienzo entre cambios y, al editar, solo repinta las casillas que cambian y sus vecinas: pintar en un mapa
 * grande ya no repinta todo el mapa en cada trazo.
 */
export interface DrawOpts { numbers?: boolean; shading?: boolean; overlay?: boolean; hideBarriers?: boolean; /** Rejilla fina (para la textura del 3D). */ grid?: boolean }

const tiles = new Map<string, HTMLCanvasElement>();
/** Baldosa del material (la misma que usa el 3D), en caché. */
function tileOf(id: number, v: number): HTMLCanvasElement {
  const k = `${id}|${v}|${customRevision()}`; let cv = tiles.get(k);
  if (!cv) { cv = document.createElement("canvas"); cv.width = cv.height = 96; paintTile(cv.getContext("2d")!, matOf(id), v, 96); tiles.set(k, cv); }
  return cv;
}

/** Color con el que se ve el borde de un suelo «autotile» sobre lo que tiene debajo. */
const edgeColor = (mt: Material) => (mt.pattern === "lava" ? "rgba(255,206,110,.9)" : mt.liquid ? "rgba(232,246,255,.72)" : mt.pattern === "ice" ? "rgba(255,255,255,.7)" : "rgba(22,14,8,.3)");

export class TerrainCanvas {
  readonly canvas: HTMLCanvasElement = document.createElement("canvas");
  private t: Terrain | null = null;
  private key = "";
  /** Dibuja el terreno; si solo ha cambiado una parte, repinta solo esa. Devuelve cuántas casillas repintó (0 = nada nuevo). */
  update(t: Terrain, cols: number, rows: number, px: number, o: DrawOpts = {}): number {
    const key = `${cols}x${rows}@${px}|${o.numbers ? 1 : 0}${o.shading === false ? 0 : 1}${o.overlay ? 1 : 0}${o.hideBarriers ? 1 : 0}${o.grid ? 1 : 0}|${customRevision()}`;
    const prev = this.t;
    if (prev === t && key === this.key) return 0;
    const cv = this.canvas, n = cols * rows;
    let flag: Uint8Array;
    if (!prev || key !== this.key) {
      cv.width = cols * px; cv.height = rows * px; flag = new Uint8Array(n).fill(1);
    } else {
      flag = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (t.mat[i] !== prev.mat[i] || t.h[i] !== prev.h[i] || (t.l2?.[i] ?? 0) !== (prev.l2?.[i] ?? 0) || (t.l3?.[i] ?? 0) !== (prev.l3?.[i] ?? 0)) flag[i] = 1;
      const ph = prev.eh, pv = prev.ev;
      for (let i = 0, m = t.eh?.length ?? ph?.length ?? 0; i < m; i++) if ((t.eh?.[i] ?? 0) !== (ph?.[i] ?? 0)) { const x = i % cols, y = (i - x) / cols; if (y < rows) flag[y * cols + x] = 1; if (y > 0) flag[(y - 1) * cols + x] = 1; }
      for (let i = 0, m = t.ev?.length ?? pv?.length ?? 0; i < m; i++) if ((t.ev?.[i] ?? 0) !== (pv?.[i] ?? 0)) { const x = i % (cols + 1), y = (i - x) / (cols + 1); if (y < rows) { if (x < cols) flag[y * cols + x] = 1; if (x > 0) flag[y * cols + x - 1] = 1; } }
    }
    const ring = dilate(flag, cols, rows), wide = dilate(ring, cols, rows);
    const g = cv.getContext("2d")!; g.imageSmoothingQuality = "high";
    let count = 0;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (ring[y * cols + x]) { paintCell(g, t, cols, rows, x, y, px, o); count++; }
    if (t.eh || t.ev) for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (wide[y * cols + x]) paintEdges(g, t, cols, x, y, px);
    this.t = t; this.key = key;
    return count;
  }
}

function dilate(a: Uint8Array, cols: number, rows: number): Uint8Array {
  const out = new Uint8Array(a.length);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (!a[y * cols + x]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) out[ny * cols + nx] = 1; }
  }
  return out;
}

/**
 * Dibuja el terreno en un lienzo. Con `overlay` (dibujo sobre una imagen) el fondo queda transparente y solo se pintan las casillas dibujadas:
 * los muros casi opacos y el resto algo traslúcido, para que se siga viendo la imagen de debajo.
 */
export function drawTerrain(t: Terrain, cols: number, rows: number, px: number, opts: DrawOpts = {}): HTMLCanvasElement {
  const tc = new TerrainCanvas(); tc.update(t, cols, rows, px, opts); return tc.canvas;
}

interface Nb { m: Material; h: number }
const neighbour = (t: Terrain, cols: number, rows: number, x: number, y: number): Nb | null => {
  if (x < 0 || y < 0 || x >= cols || y >= rows) return null;
  const i = y * cols + x, m = matOf(t.mat[i]);
  return { m: m.invisible ? MATERIALS[0] : m, h: t.h[i] };
};

/** ¿Se funde el suelo `me` con el vecino `nb` (borde recto) o se redondea contra él? Lo vacío, los muros y lo de más `rank` lo tapan por encima. */
function joined(nb: Nb | null, me: Material, overlay: boolean): boolean {
  if (!nb) return !overlay;
  if (nb.m.id === 0) return !overlay;
  if (nb.m.wall) return true;
  return nb.m.id === me.id || nb.m.rank >= me.rank;
}

function paintCell(g: CanvasRenderingContext2D, t: Terrain, cols: number, rows: number, x: number, y: number, px: number, o: DrawOpts) {
  const X = x * px, Y = y * px, i = y * cols + x, mt = matOf(t.mat[i]), h = t.h[i], overlay = !!o.overlay;
  g.save();
  g.beginPath(); g.rect(X, Y, px, px); g.clip();
  if (overlay) g.clearRect(X, Y, px, px); else { g.fillStyle = MATERIALS[0].color; g.fillRect(X, Y, px, px); }
  if (mt.id === 0 && !overlay) { paintLayers(g, t, i, X, Y, px); g.restore(); return; }
  if (mt.id === 0) { g.restore(); return; }
  if (mt.invisible) {                                   // barrera: el DM la ve como una trama punteada; los jugadores, nada
    if (!o.hideBarriers) {
      g.fillStyle = "rgba(53, 196, 201, .22)"; g.fillRect(X, Y, px, px);
      g.strokeStyle = "rgba(53, 196, 201, .95)"; g.lineWidth = Math.max(1, px * 0.06); g.setLineDash([Math.max(2, px * 0.14), Math.max(2, px * 0.1)]);
      g.strokeRect(X + 1, Y + 1, px - 2, px - 2); g.setLineDash([]);
    }
    g.restore(); return;
  }
  g.globalAlpha = overlay ? (mt.wall ? 0.92 : mt.liquid ? 0.62 : 0.55) : 1;
  const k = Math.max(0.55, Math.min(1.5, 1 + h * 0.07));
  const src = (m: Material, nx: number, ny: number, ax: number, ay: number, w: number, hh: number) => {
    if (px >= 14) g.drawImage(tileOf(m.id, variantOf(nx, ny)), ax, ay, w, hh); else { g.fillStyle = shade(m.color, m.wall ? 0.9 : 1); g.fillRect(ax, ay, w, hh); }
  };
  if (mt.smooth && px >= 8 && !mt.wall) drawSmooth(g, t, cols, rows, x, y, px, mt, overlay, src);
  else src(mt, x, y, X, Y, px, px);
  if (px >= 14) {
    const tone = (mt.wall ? 0.9 : k) * tintOf(x, y);
    g.fillStyle = tone < 1 ? `rgba(0,0,0,${(1 - tone).toFixed(3)})` : `rgba(255,255,255,${Math.min(0.28, tone - 1).toFixed(3)})`; g.fillRect(X, Y, px, px);
  } else if (px >= 10) {
    g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 1;
    if (mt.pattern === "water" || mt.pattern === "lava") { g.strokeStyle = mt.pattern === "lava" ? "rgba(255,220,120,.5)" : "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(X + 2, Y + px * 0.4); g.lineTo(X + px - 2, Y + px * 0.4); g.stroke(); }
    else if (mt.wall) { g.strokeStyle = "rgba(255,255,255,.12)"; g.strokeRect(X + 0.5, Y + 0.5, px - 1, px - 1); g.beginPath(); g.moveTo(X, Y + px / 2); g.lineTo(X + px, Y + px / 2); g.stroke(); }
    else if (mt.pattern === "planks") { g.beginPath(); g.moveTo(X, Y + px / 2); g.lineTo(X + px, Y + px / 2); g.stroke(); }
    else if (mt.pattern === "flags" || mt.pattern === "cobble") g.strokeRect(X + 0.5, Y + 0.5, px - 1, px - 1);
  }
  g.globalAlpha = 1;
  paintLayers(g, t, i, X, Y, px);
  if (o.numbers && px >= 18 && h !== 0 && !mt.wall) { g.fillStyle = "rgba(0,0,0,.65)"; g.font = `bold ${Math.floor(px * 0.42)}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(h), X + px / 2, Y + px / 2); }
  if (o.shading !== false && px >= 14) shadeCell(g, t, cols, rows, x, y, px);
  if (o.grid) { g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(X, Y, px, 1); g.fillRect(X, Y, 1, px); }
  g.restore();
}

/** Capas 2 y 3 (decoración encima del suelo): el tile entero, sin fundirse con los vecinos; lo transparente deja ver lo de debajo. */
function paintLayers(g: CanvasRenderingContext2D, t: Terrain, i: number, X: number, Y: number, px: number) {
  if (px < 10) return;
  for (const l of [t.l2, t.l3]) {
    const m = l?.[i]; if (!m) continue;
    const mt = matOf(m); if (mt.id === 0 || mt.invisible) continue;
    const own = mt.pattern === "custom" ? customCanvas(mt.id) : undefined;      // los tiles propios se dibujan tal cual, con su transparencia
    if (own) { g.save(); g.imageSmoothingEnabled = !customCrisp(mt.id) || px < 64; g.drawImage(own, X, Y, px, px); g.restore(); }
    else g.drawImage(tileOf(mt.id, variantOf(Math.floor(X / px), Math.floor(Y / px))), X, Y, px, px);
  }
}

/**
 * Suelo «autotile»: cada cuarto de casilla se redondea según sus vecinos (el de al lado, el de arriba/abajo y el de la diagonal), igual que los autotiles de RPG Maker:
 * borde recto, esquina redondeada hacia fuera o esquina interior. Debajo se ve el suelo vecino.
 */
function drawSmooth(g: CanvasRenderingContext2D, t: Terrain, cols: number, rows: number, x: number, y: number, px: number, mt: Material, overlay: boolean, src: (m: Material, nx: number, ny: number, ax: number, ay: number, w: number, hh: number) => void) {
  const X = x * px, Y = y * px, half = px / 2, d = Math.max(1.5, px * 0.13), ext = Math.max(3, px * 0.2), rr = half - d * 0.4, rn = d;   // la muesca interior es tangente a los bordes rectos (círculo de radio d en la esquina)
  const nb = (dx: number, dy: number) => neighbour(t, cols, rows, x + dx, y + dy);
  const paths: { p: Path2D; rule: CanvasFillRule }[] = [];
  let exposed = false;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const nH = nb(sx, 0), nV = nb(0, sy), nD = nb(sx, sy);
    const cH = joined(nH, mt, overlay), cV = joined(nV, mt, overlay), cD = joined(nD, mt, overlay);
    const qx = sx < 0 ? X : X + half, qy = sy < 0 ? Y : Y + half;      // esquina de arriba a la izquierda del cuarto
    if (!cH || !cV || !cD) {                                           // algo del suelo de debajo asoma: se pinta el vecino de «fondo»
      exposed = true;
      const bg = !cH ? { n: nH, dx: sx, dy: 0 } : !cV ? { n: nV, dx: 0, dy: sy } : { n: nD, dx: sx, dy: sy };
      if (bg.n && bg.n.m.id !== 0 && !bg.n.m.invisible) src(bg.n.m, x + bg.dx, y + bg.dy, qx, qy, half, half);
    }
    // región del cuarto: los lados que se funden se estiran fuera de la casilla (para que no haya borde); los demás se meten hacia dentro
    let ax = qx, bx = qx + half, ay = qy, by = qy + half;
    if (sx < 0) ax = cH ? X - ext : X + d; else bx = cH ? X + px + ext : X + px - d;
    if (sy < 0) ay = cV ? Y - ext : Y + d; else by = cV ? Y + px + ext : Y + px - d;
    const p = new Path2D(); let rule: CanvasFillRule = "nonzero";
    const k = sx < 0 ? (sy < 0 ? 0 : 3) : (sy < 0 ? 1 : 2);             // 0 arriba-izq., 1 arriba-der., 2 abajo-der., 3 abajo-izq.
    if (!cH && !cV) {                                                  // esquina redondeada hacia fuera
      if (k === 0) { p.moveTo(ax + rr, ay); p.lineTo(bx, ay); p.lineTo(bx, by); p.lineTo(ax, by); p.lineTo(ax, ay + rr); p.arcTo(ax, ay, ax + rr, ay, rr); }
      else if (k === 1) { p.moveTo(ax, ay); p.lineTo(bx - rr, ay); p.arcTo(bx, ay, bx, ay + rr, rr); p.lineTo(bx, by); p.lineTo(ax, by); }
      else if (k === 2) { p.moveTo(ax, ay); p.lineTo(bx, ay); p.lineTo(bx, by - rr); p.arcTo(bx, by, bx - rr, by, rr); p.lineTo(ax, by); }
      else { p.moveTo(ax, ay); p.lineTo(bx, ay); p.lineTo(bx, by); p.lineTo(ax + rr, by); p.arcTo(ax, by, ax, by - rr, rr); }
      p.closePath();
    } else {
      p.rect(ax, ay, bx - ax, by - ay);
      if (cH && cV && !cD) { p.moveTo((sx < 0 ? X : X + px) + rn, sy < 0 ? Y : Y + px); p.arc(sx < 0 ? X : X + px, sy < 0 ? Y : Y + px, rn, 0, Math.PI * 2); rule = "evenodd"; } // esquina interior: un hueco en la esquina de la casilla
    }
    paths.push({ p, rule });
  }
  if (exposed) {
    g.lineJoin = "round"; g.strokeStyle = edgeColor(mt); g.lineWidth = Math.max(1.6, px * 0.06) * 2;
    for (const { p, rule } of paths) if (rule === "nonzero") g.stroke(p);   // las esquinas interiores no llevan contorno (salía un punto oscuro)                            // contorno (lo de dentro lo tapa el relleno)
  }
  for (const { p, rule } of paths) { g.save(); g.clip(p, rule); src(mt, x, y, X, Y, px, px); g.restore(); }
}

/**
 * Relieve de la vista 2D: sombra de contacto de muros y desniveles sobre el suelo (la luz viene del noroeste),
 * un bisel en los muros y el borde oscuro de los acantilados. Da profundidad sin tocar los dibujos del material.
 */
function shadeCell(g: CanvasRenderingContext2D, t: Terrain, cols: number, rows: number, x: number, y: number, px: number) {
  const at = (cx: number, cy: number) => neighbour(t, cols, rows, cx, cy);
  const band = (bx: number, by: number, w: number, h: number, a: number) => { g.fillStyle = `rgba(6,4,10,${a.toFixed(3)})`; g.fillRect(bx, by, w, h); };
  const steps = px >= 28 ? 5 : 3, depth = px * 0.42;
  const me = at(x, y)!; if (me.m.id === 0) return;
  const X = x * px, Y = y * px;
  const n = at(x, y - 1), w = at(x - 1, y), s = at(x, y + 1), e = at(x + 1, y);
  if (me.m.wall) { // bisel: luz arriba-izquierda, sombra abajo-derecha
    const open = (c: Nb | null) => !c || !c.m.wall;
    if (open(n)) { g.fillStyle = "rgba(255,255,255,.22)"; g.fillRect(X, Y, px, Math.max(1.5, px * 0.07)); }
    if (open(w)) { g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(X, Y, Math.max(1.5, px * 0.07), px); }
    if (open(s)) band(X, Y + px - Math.max(2, px * 0.1), px, Math.max(2, px * 0.1), 0.38);
    if (open(e)) band(X + px - Math.max(2, px * 0.1), Y, Math.max(2, px * 0.1), px, 0.28);
    return;
  }
  const casts = (o: Nb | null) => !!o && o.m.id !== 0 && (o.m.wall || o.h > me.h);
  for (let k = 0; k < steps; k++) { // sombra de contacto en escalones (cada banda más tenue)
    const a = 0.36 * (1 - k / steps) ** 1.6, d = depth / steps;
    if (casts(n)) band(X, Y + k * d, px, d, a);
    if (casts(w)) band(X + k * d, Y, d, px, a * 0.85);
  }
  if (s && s.m.id !== 0 && !s.m.wall && s.h < me.h) band(X, Y + px - px * 0.14, px, px * 0.14, 0.34); // borde del desnivel
  if (e && e.m.id !== 0 && !e.m.wall && e.h < me.h) band(X + px - px * 0.12, Y, px * 0.12, px, 0.26);
  if (!s || s.m.id === 0) band(X, Y + px - px * 0.1, px, px * 0.1, 0.5); // orilla del vacío
  if (!e || e.m.id === 0) band(X + px - px * 0.1, Y, px * 0.1, px, 0.4);
}

// ------------------------------------------------------------------ muros finos
/** Dibuja los muros finos de los cuatro lados de una casilla. (Cada borde lo dibujan las dos casillas que lo comparten: es el mismo dibujo, opaco.) */
function paintEdges(g: CanvasRenderingContext2D, t: Terrain, cols: number, x: number, y: number, px: number) {
  const X = x * px, Y = y * px;
  const st = (side: 0 | 1 | 2 | 3) => { const a = side === 0 ? t.eh?.[y * cols + x] : side === 2 ? t.eh?.[(y + 1) * cols + x] : side === 3 ? t.ev?.[y * (cols + 1) + x] : t.ev?.[y * (cols + 1) + x + 1]; return a ?? 0; };
  let s;
  if ((s = st(0))) thinLine(g, s, X, Y, X + px, Y, px);
  if ((s = st(2))) thinLine(g, s, X, Y + px, X + px, Y + px, px);
  if ((s = st(3))) thinLine(g, s, X, Y, X, Y + px, px);
  if ((s = st(1))) thinLine(g, s, X + px, Y, X + px, Y + px, px);
}

function thinLine(g: CanvasRenderingContext2D, id: number, x0: number, y0: number, x1: number, y1: number, px: number) {
  const st = THIN[id]; if (!st || id === 0) return;
  const horiz = y0 === y1, th = Math.max(2.5, st.th * px * (st.kind === "hedge" ? 0.9 : 1.1)), hf = th / 2;
  const ax = horiz ? x0 - hf : x0 - hf, bx = horiz ? x1 + hf : x1 + hf, ay = horiz ? y0 - hf : y0 - hf, by = horiz ? y1 + hf : y1 + hf;
  const w = bx - ax, h = by - ay, lenAlong = horiz ? w : h;
  g.save();
  g.globalAlpha = 1;
  const rect = (fx: number, fy: number, fw: number, fh: number, c: string) => { g.fillStyle = c; g.fillRect(fx, fy, fw, fh); };
  switch (st.kind) {
    case "bars": { // reja: dos largueros y barrotes
      rect(ax, ay, w, h, "rgba(0,0,0,0)");
      g.strokeStyle = st.color; g.lineWidth = Math.max(1.2, th * 0.5);
      const bars = Math.max(2, Math.round(lenAlong / Math.max(4, px * 0.13)));
      g.beginPath();
      if (horiz) { g.moveTo(ax, y0); g.lineTo(bx, y0); for (let k = 0; k <= bars; k++) { const bx2 = ax + (lenAlong * k) / bars; g.moveTo(bx2, y0 - hf); g.lineTo(bx2, y0 + hf); } }
      else { g.moveTo(x0, ay); g.lineTo(x0, by); for (let k = 0; k <= bars; k++) { const by2 = ay + (lenAlong * k) / bars; g.moveTo(x0 - hf, by2); g.lineTo(x0 + hf, by2); } }
      g.stroke(); g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1; g.stroke();
      break;
    }
    case "fence": { // valla: travesaño y postes
      rect(ax, ay, w, h, "rgba(0,0,0,0)");
      g.strokeStyle = "#4a3418"; g.lineWidth = Math.max(2, th * 0.7); g.beginPath(); g.moveTo(horiz ? ax : x0, horiz ? y0 : ay); g.lineTo(horiz ? bx : x0, horiz ? y0 : by); g.stroke();
      g.strokeStyle = st.color; g.lineWidth = Math.max(1.2, th * 0.45); g.stroke();
      const posts = Math.max(2, Math.round(lenAlong / Math.max(6, px * 0.5)));
      for (let k = 0; k <= posts; k++) { const o = (lenAlong * k) / posts, c = horiz ? [ax + o, y0] : [x0, ay + o]; rect(c[0] - th * 0.6, c[1] - th * 0.6, th * 1.2, th * 1.2, "#4a3418"); rect(c[0] - th * 0.4, c[1] - th * 0.4, th * 0.8, th * 0.8, st.color); }
      break;
    }
    case "curtain": { // cortina: tela con pliegues
      rect(ax, ay, w, h, st.color);
      g.fillStyle = "rgba(255,255,255,.22)"; const f = Math.max(3, Math.round(lenAlong / Math.max(5, px * 0.16)));
      for (let k = 0; k < f; k += 2) { const o = (lenAlong * k) / f, l = lenAlong / f; if (horiz) g.fillRect(ax + o, ay, l, h); else g.fillRect(ax, ay + o, w, l); }
      g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 1; g.strokeRect(ax + 0.5, ay + 0.5, w - 1, h - 1);
      break;
    }
    case "glass": {
      rect(ax, ay, w, h, "rgba(159,211,230,.55)");
      g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 1; g.strokeRect(ax + 0.5, ay + 0.5, w - 1, h - 1);
      break;
    }
    case "hedge": {
      rect(ax, ay, w, h, st.color);
      g.fillStyle = "#4f8f3d"; const dots = Math.round(lenAlong / Math.max(3, px * 0.1));
      for (let k = 0; k < dots; k++) { const o = (lenAlong * (k + 0.5)) / dots, c = horiz ? [ax + o, y0 + (k % 2 ? -1 : 1) * hf * 0.35] : [x0 + (k % 2 ? -1 : 1) * hf * 0.35, ay + o]; g.beginPath(); g.arc(c[0], c[1], Math.max(1.2, th * 0.28), 0, 7); g.fill(); }
      g.strokeStyle = "rgba(10,30,8,.8)"; g.lineWidth = 1; g.strokeRect(ax + 0.5, ay + 0.5, w - 1, h - 1);
      break;
    }
    default: { // piedra, ladrillo, madera y muro bajo: macizo con borde oscuro y luz arriba/izquierda
      rect(ax, ay, w, h, st.color);
      g.fillStyle = "rgba(255,255,255,.22)"; if (horiz) g.fillRect(ax, ay, w, Math.max(1, h * 0.28)); else g.fillRect(ax, ay, Math.max(1, w * 0.28), h);
      g.fillStyle = "rgba(0,0,0,.2)"; if (horiz) g.fillRect(ax, by - Math.max(1, h * 0.25), w, Math.max(1, h * 0.25)); else g.fillRect(bx - Math.max(1, w * 0.25), ay, Math.max(1, w * 0.25), h);
      if (st.kind === "brick" || st.kind === "wood" || st.kind === "stone") {
        g.strokeStyle = "rgba(0,0,0,.28)"; g.lineWidth = 1; g.beginPath();
        const seg = Math.max(4, px * (st.kind === "wood" ? 0.5 : 0.25)), nseg = Math.max(1, Math.round(lenAlong / seg));
        for (let k = 1; k < nseg; k++) { const o = (lenAlong * k) / nseg; if (horiz) { g.moveTo(ax + o, ay); g.lineTo(ax + o, by); } else { g.moveTo(ax, ay + o); g.lineTo(bx, ay + o); } }
        g.stroke();
      }
      g.strokeStyle = st.kind === "low" ? "rgba(20,16,12,.7)" : "rgba(10,8,12,.85)"; g.lineWidth = 1; g.strokeRect(ax + 0.5, ay + 0.5, w - 1, h - 1);
    }
  }
  g.restore();
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16); const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
