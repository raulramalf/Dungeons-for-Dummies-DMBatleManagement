import type { Terrain } from "./types";
import { MATERIALS, matOf } from "./terrain";
import { paintTile, tintOf, variantOf } from "./matArt";

/** Dibuja el terreno como imagen plana (vista 2D, miniaturas): color por material, sombreado por altura y su número. */
const tiles = new Map<string, HTMLCanvasElement>();
/** Baldosa del material (la misma que usa el 3D), en caché. */
function tileOf(id: number, v: number): HTMLCanvasElement {
  const k = `${id}|${v}`; let cv = tiles.get(k);
  if (!cv) { cv = document.createElement("canvas"); cv.width = cv.height = 96; const mt = matOf(id); paintTile(cv.getContext("2d")!, mt.wall && mt.pattern !== "rock" ? { ...mt, pattern: "bricks" } : mt, v, 96); tiles.set(k, cv); }
  return cv;
}

/**
 * Dibuja el terreno en un lienzo. Con `overlay` (dibujo sobre una imagen) el fondo queda transparente y solo se pintan las casillas dibujadas:
 * los muros casi opacos y el resto algo traslúcido, para que se siga viendo la imagen de debajo.
 */
export function drawTerrain(t: Terrain, cols: number, rows: number, px: number, opts: { numbers?: boolean; shading?: boolean; overlay?: boolean; hideBarriers?: boolean } = {}): HTMLCanvasElement {
  const cv = document.createElement("canvas"); cv.width = cols * px; cv.height = rows * px;
  const g = cv.getContext("2d")!;
  if (!opts.overlay) { g.fillStyle = MATERIALS[0].color; g.fillRect(0, 0, cv.width, cv.height); }
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x, mt = matOf(t.mat[i]), h = t.h[i];
    if (mt.id === 0) continue;
    if (mt.invisible) {                                   // barrera: el DM la ve como una trama punteada; los jugadores, nada
      if (opts.hideBarriers) continue;
      g.globalAlpha = 1; g.fillStyle = "rgba(53, 196, 201, .22)"; g.fillRect(x * px, y * px, px, px);
      g.strokeStyle = "rgba(53, 196, 201, .95)"; g.lineWidth = Math.max(1, px * 0.06); g.setLineDash([Math.max(2, px * 0.14), Math.max(2, px * 0.1)]);
      g.strokeRect(x * px + 1, y * px + 1, px - 2, px - 2); g.setLineDash([]);
      continue;
    }
    g.globalAlpha = opts.overlay ? (mt.wall ? 0.92 : mt.liquid ? 0.62 : 0.55) : 1;
    const k = Math.max(0.55, Math.min(1.5, 1 + h * 0.07));
    if (px >= 14) {
      g.drawImage(tileOf(mt.id, variantOf(x, y)), x * px, y * px, px, px);
      const tone = (mt.wall ? 0.9 : k) * tintOf(x, y);
      g.fillStyle = tone < 1 ? `rgba(0,0,0,${(1 - tone).toFixed(3)})` : `rgba(255,255,255,${Math.min(0.28, tone - 1).toFixed(3)})`; g.fillRect(x * px, y * px, px, px);
    } else {
      g.fillStyle = shade(mt.color, mt.wall ? 0.9 : k);
      g.fillRect(x * px, y * px, px, px);
    }
    if (px >= 10 && px < 14) {
      g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 1;
      if (mt.pattern === "water" || mt.pattern === "lava") { g.strokeStyle = mt.pattern === "lava" ? "rgba(255,220,120,.5)" : "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(x * px + 2, y * px + px * 0.35); g.quadraticCurveTo(x * px + px / 2, y * px + px * 0.2, x * px + px - 2, y * px + px * 0.35); g.moveTo(x * px + 2, y * px + px * 0.7); g.quadraticCurveTo(x * px + px / 2, y * px + px * 0.55, x * px + px - 2, y * px + px * 0.7); g.stroke(); }
      else if (mt.wall && mt.pattern !== "rock") { g.strokeStyle = "rgba(255,255,255,.12)"; g.strokeRect(x * px + 0.5, y * px + 0.5, px - 1, px - 1); g.beginPath(); g.moveTo(x * px, y * px + px / 2); g.lineTo(x * px + px, y * px + px / 2); g.stroke(); }
      else if (mt.pattern === "planks") { g.beginPath(); g.moveTo(x * px, y * px + px / 2); g.lineTo(x * px + px, y * px + px / 2); g.stroke(); }
      else if (mt.pattern === "flags" || mt.pattern === "cobble") g.strokeRect(x * px + 0.5, y * px + 0.5, px - 1, px - 1);
    }
    g.globalAlpha = 1;
    if (opts.numbers && px >= 18 && h !== 0 && !mt.wall) { g.fillStyle = "rgba(0,0,0,.65)"; g.font = `bold ${Math.floor(px * 0.42)}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(h > 0 ? `+${h}` : String(h), x * px + px / 2, y * px + px / 2); }
  }
  if (opts.shading !== false && px >= 14) shadePass(g, t, cols, rows, px);
  return cv;
}

/**
 * Relieve de la vista 2D: sombra de contacto de muros y desniveles sobre el suelo (la luz viene del noroeste),
 * un bisel en los muros y el borde oscuro de los acantilados. Da profundidad sin tocar los dibujos del material.
 */
function shadePass(g: CanvasRenderingContext2D, t: Terrain, cols: number, rows: number, px: number) {
  const at = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return null;
    const m = matOf(t.mat[y * cols + x]);
    return { m: m.invisible ? MATERIALS[0] : m, h: t.h[y * cols + x] }; // la barrera invisible no da relieve ni sombras
  };
  const band = (x: number, y: number, w: number, h: number, a: number) => { g.fillStyle = `rgba(6,4,10,${a.toFixed(3)})`; g.fillRect(x, y, w, h); };
  const steps = px >= 28 ? 5 : 3, depth = px * 0.42;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const me = at(x, y)!; if (me.m.id === 0) continue;
    const X = x * px, Y = y * px;
    if (me.m.wall) { // bisel: luz arriba-izquierda, sombra abajo-derecha
      const n = at(x, y - 1), w = at(x - 1, y), s = at(x, y + 1), e = at(x + 1, y);
      const open = (c: ReturnType<typeof at>) => !c || !c.m.wall;
      if (open(n)) { g.fillStyle = "rgba(255,255,255,.22)"; g.fillRect(X, Y, px, Math.max(1.5, px * 0.07)); }
      if (open(w)) { g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(X, Y, Math.max(1.5, px * 0.07), px); }
      if (open(s)) band(X, Y + px - Math.max(2, px * 0.1), px, Math.max(2, px * 0.1), 0.38);
      if (open(e)) band(X + px - Math.max(2, px * 0.1), Y, Math.max(2, px * 0.1), px, 0.28);
      continue;
    }
    const n = at(x, y - 1), w = at(x - 1, y), s = at(x, y + 1), e = at(x + 1, y);
    const casts = (o: ReturnType<typeof at>) => !!o && o.m.id !== 0 && (o.m.wall || o.h > me.h);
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
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16); const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
