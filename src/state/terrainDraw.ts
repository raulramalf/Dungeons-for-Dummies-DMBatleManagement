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

export function drawTerrain(t: Terrain, cols: number, rows: number, px: number, opts: { numbers?: boolean } = {}): HTMLCanvasElement {
  const cv = document.createElement("canvas"); cv.width = cols * px; cv.height = rows * px;
  const g = cv.getContext("2d")!;
  g.fillStyle = MATERIALS[0].color; g.fillRect(0, 0, cv.width, cv.height);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x, mt = matOf(t.mat[i]), h = t.h[i];
    if (mt.id === 0) continue;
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
    if (opts.numbers && px >= 18 && h !== 0 && !mt.wall) { g.fillStyle = "rgba(0,0,0,.65)"; g.font = `bold ${Math.floor(px * 0.42)}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(h > 0 ? `+${h}` : String(h), x * px + px / 2, y * px + px / 2); }
  }
  return cv;
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16); const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
