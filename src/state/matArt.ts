import type { Material } from "./terrain";

/**
 * Arte procedural de los suelos: cada material se dibuja en una baldosa con varias variantes, para que el suelo
 * no repita siempre el mismo dibujo. Lo usan el 3D (texturas) y el 2D (miniaturas y vista plana).
 */
export const TILE_VARIANTS = 4;

const rngOf = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

type RGB = [number, number, number];
const toRgb = (hex: string): RGB => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (c: RGB, k: number, a = 1) => `rgba(${Math.max(0, Math.min(255, Math.round(c[0] * k)))},${Math.max(0, Math.min(255, Math.round(c[1] * k)))},${Math.max(0, Math.min(255, Math.round(c[2] * k)))},${a})`;

/** Manchas grandes y suaves: rompen la uniformidad del color base. */
function mottle(g: CanvasRenderingContext2D, c: RGB, S: number, r: () => number, n: number, spread: number) {
  for (let i = 0; i < n; i++) {
    const x = r() * S, y = r() * S, rad = S * (0.12 + r() * 0.3), k = 1 + (r() - 0.5) * spread;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, mix(c, k, 0.5)); gr.addColorStop(1, mix(c, k, 0));
    g.fillStyle = gr;
    // se dibuja también desplazada una vuelta, para que la baldosa encaje con sus vecinas
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.save(); g.translate(ox, oy); g.fillRect(x - rad, y - rad, rad * 2, rad * 2); g.restore(); }
  }
}
const speckle = (g: CanvasRenderingContext2D, c: RGB, S: number, r: () => number, n: number, k0: number, k1: number, sz: number) => {
  for (let i = 0; i < n; i++) { g.fillStyle = mix(c, k0 + r() * (k1 - k0), 0.8); g.fillRect(r() * S, r() * S, 1 + r() * sz, 1 + r() * sz); }
};
const crack = (g: CanvasRenderingContext2D, _S: number, r: () => number, x: number, y: number, len: number, a: number) => {
  g.strokeStyle = `rgba(20,16,14,${a})`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y);
  let ang = r() * 6.28; for (let i = 0; i < len; i++) { ang += (r() - 0.5) * 1.1; x += Math.cos(ang) * (4 + r() * 6); y += Math.sin(ang) * (4 + r() * 6); g.lineTo(x, y); } g.stroke();
};
/** Losa con bisel: luz arriba a la izquierda, sombra abajo a la derecha. */
function slab(g: CanvasRenderingContext2D, c: RGB, x: number, y: number, w: number, h: number, k: number, gap: number) {
  g.fillStyle = mix(c, 0.42); g.fillRect(x, y, w, h);
  g.fillStyle = mix(c, k); g.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
  const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, "rgba(255,255,255,.10)"); gr.addColorStop(1, "rgba(0,0,0,.14)");
  g.fillStyle = gr; g.fillRect(x + gap, y + gap, w - gap * 2, h - gap * 2);
  g.fillStyle = "rgba(255,255,255,.16)"; g.fillRect(x + gap, y + gap, w - gap * 2, 1.5); g.fillRect(x + gap, y + gap, 1.5, h - gap * 2);
  g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(x + gap, y + h - gap - 1.5, w - gap * 2, 1.5); g.fillRect(x + w - gap - 1.5, y + gap, 1.5, h - gap * 2);
}

/** Pinta la cara superior de un material en una baldosa de S×S. `variant` elige una de las TILE_VARIANTS. */
export function paintTile(g: CanvasRenderingContext2D, mt: Material, variant: number, S: number, grid = false): void {
  const r = rngOf(mt.id * 7919 + variant * 104729 + 17), c = toRgb(mt.color), u = S / 128;
  g.fillStyle = mix(c, 1); g.fillRect(0, 0, S, S);
  switch (mt.pattern) {
    case "noise": {
      mottle(g, c, S, r, 14, 0.34); speckle(g, c, S, r, 420 * u * u, 0.72, 1.22, 2.2 * u);
      if (mt.id === 1) { // piedra: grietas y líquenes
        for (let i = 0; i < (variant % 2 ? 2 : 1); i++) crack(g, S, r, r() * S, r() * S, 5 + Math.floor(r() * 5), 0.5);
        for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(86,120,70,${0.18 + r() * 0.2})`; g.beginPath(); g.ellipse(r() * S, r() * S, (2 + r() * 5) * u, (1.5 + r() * 3) * u, r() * 3, 0, 7); g.fill(); }
      } else if (mt.id === 5) { // tierra: guijarros y surcos
        for (let i = 0; i < 16; i++) { const x = r() * S, y = r() * S, w = (2 + r() * 4) * u; g.fillStyle = mix(c, 0.65 + r() * 0.3); g.beginPath(); g.ellipse(x, y, w, w * 0.7, r() * 3, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x - w * 0.4, y - w * 0.4, w * 0.5, 1); }
        g.strokeStyle = mix(c, 0.7, 0.35); g.lineWidth = 1.5; for (let i = 0; i < 3; i++) { const y = r() * S; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.3, y - 6, S * 0.6, y + 6, S, y); g.stroke(); }
      } else if (mt.id === 6) { // arena: ondulaciones
        g.lineWidth = 1.6; for (let i = 0; i < 8; i++) { const y = (i + r()) * S / 8; g.strokeStyle = i % 2 ? "rgba(255,245,210,.22)" : "rgba(120,90,40,.2)"; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.3, y - 5, S * 0.65, y + 5, S, y); g.stroke(); }
      } else if (mt.id === 9) { // nieve: brillos y sombras azuladas
        for (let i = 0; i < 40; i++) { g.fillStyle = "rgba(255,255,255,.85)"; g.fillRect(r() * S, r() * S, 1.5, 1.5); }
        for (let i = 0; i < 6; i++) { g.fillStyle = "rgba(150,175,215,.22)"; g.beginPath(); g.ellipse(r() * S, r() * S, (6 + r() * 10) * u, (3 + r() * 5) * u, r() * 3, 0, 7); g.fill(); }
      }
      break;
    }
    case "flags": {
      const jx = S * (0.4 + r() * 0.2), jy = S * (0.4 + r() * 0.2), jy2 = S * (0.4 + r() * 0.2), gap = Math.max(1.5, 2.2 * u);
      const rows: [number, number, number, number][] = [[0, 0, jx, jy], [jx, 0, S - jx, jy2], [0, jy, S - jx * 0.8, S - jy], [S - jx * 0.8, jy2, jx * 0.8, S - jy2]];
      for (const [x, y, w, h] of rows) slab(g, c, x, y, w, h, 0.86 + r() * 0.26, gap);
      if (mt.id === 11) { // mármol: vetas
        g.lineWidth = 1; for (let i = 0; i < 6; i++) { g.strokeStyle = `rgba(110,110,125,${0.2 + r() * 0.25})`; g.beginPath(); let x = r() * S, y = r() * S; g.moveTo(x, y); for (let j = 0; j < 5; j++) { x += (r() - 0.3) * 24; y += (r() - 0.5) * 18; g.lineTo(x, y); } g.stroke(); }
      } else { speckle(g, c, S, r, 120 * u, 0.8, 1.1, 2 * u); if (variant % 2 === 0) crack(g, S, r, r() * S, r() * S, 4, 0.4); }
      break;
    }
    case "planks": {
      const n = 5, h = S / n; g.fillStyle = mix(c, 0.35); g.fillRect(0, 0, S, S);
      for (let i = 0; i < n; i++) {
        const y = i * h, k = 0.82 + r() * 0.34, cut = (0.2 + r() * 0.6) * S;
        for (const [x0, x1] of [[0, cut], [cut, S]] as const) { // dos tablas por fila: juntas a tope escalonadas
          g.fillStyle = mix(c, k * (x0 ? 0.94 + r() * 0.12 : 1)); g.fillRect(x0 + 1, y + 1, x1 - x0 - 2, h - 2);
          g.fillStyle = "rgba(255,255,255,.10)"; g.fillRect(x0 + 1, y + 1, x1 - x0 - 2, 1.3);
          g.strokeStyle = mix(c, 0.5, 0.35); g.lineWidth = 1;
          for (let j = 0; j < 5; j++) { const yy = y + 3 + r() * (h - 6); g.beginPath(); g.moveTo(x0 + 2, yy); g.bezierCurveTo(x0 + (x1 - x0) * 0.3, yy - 2, x0 + (x1 - x0) * 0.7, yy + 2, x1 - 2, yy + (r() - 0.5) * 2); g.stroke(); }
          g.fillStyle = "rgba(30,20,10,.45)"; for (const nx of [x0 + 5, x1 - 5]) { g.fillRect(nx, y + 4, 1.6, 1.6); g.fillRect(nx, y + h - 6, 1.6, 1.6); }
          if (r() < 0.35) { const kx = x0 + 8 + r() * (x1 - x0 - 16), ky = y + h / 2; g.strokeStyle = mix(c, 0.4, 0.6); g.beginPath(); g.ellipse(kx, ky, 3.5 * u, 2.2 * u, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(kx, ky, 1.5 * u, 1 * u, 0, 0, 7); g.stroke(); }
        }
      }
      break;
    }
    case "grass": {
      mottle(g, c, S, r, 16, 0.5);
      for (let i = 0; i < 700 * u * u; i++) {
        const x = r() * S, y = r() * S, len = (3 + r() * 6) * u, a = -1.57 + (r() - 0.5) * 1.1, k = 0.65 + r() * 0.75;
        g.strokeStyle = mix(c, k, 0.9); g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
      }
      if (variant % 2) for (let i = 0; i < 4; i++) { const x = r() * S, y = r() * S; g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.9)" : "rgba(255,215,90,.9)"; g.fillRect(x, y, 2 * u + 1, 2 * u + 1); }
      break;
    }
    case "water": {
      const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, mix(c, 1.15)); gr.addColorStop(1, mix(c, 0.8)); g.fillStyle = gr; g.fillRect(0, 0, S, S);
      mottle(g, c, S, r, 8, 0.4);
      g.lineWidth = 1.6; for (let i = 0; i < 6; i++) { const y = (i + r() * 0.8) * S / 6; g.strokeStyle = `rgba(255,255,255,${0.14 + r() * 0.2})`; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.25, y - 6, S * 0.5, y + 6, S * 0.75, y - 4); g.lineTo(S, y); g.stroke(); }
      for (let i = 0; i < 8; i++) { g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(r() * S, r() * S, 2, 1); }
      break;
    }
    case "lava": {
      mottle(g, [60, 20, 10], S, r, 12, 0.8);
      g.fillStyle = "rgba(30,10,6,.55)"; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(r() * S, r() * S, (8 + r() * 14) * u, (5 + r() * 9) * u, r() * 3, 0, 7); g.fill(); }
      for (let i = 0; i < 6; i++) { g.strokeStyle = i % 2 ? "#ffd060" : "#ff7a1c"; g.lineWidth = 1.5 + r() * 2; g.beginPath(); let x = r() * S, y = r() * S; g.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (r() - 0.5) * 36; y += (r() - 0.5) * 36; g.lineTo(x, y); } g.stroke(); }
      break;
    }
    case "carpet": {
      mottle(g, c, S, r, 6, 0.2);
      g.strokeStyle = "#d9b13b"; g.lineWidth = 4 * u; g.strokeRect(7 * u, 7 * u, S - 14 * u, S - 14 * u);
      g.strokeStyle = "rgba(217,177,59,.6)"; g.lineWidth = 1.5; g.strokeRect(14 * u, 14 * u, S - 28 * u, S - 28 * u);
      g.fillStyle = mix(c, 0.72); g.beginPath(); g.moveTo(S / 2, S * 0.3); g.lineTo(S * 0.7, S / 2); g.lineTo(S / 2, S * 0.7); g.lineTo(S * 0.3, S / 2); g.closePath(); g.fill();
      g.strokeStyle = "rgba(217,177,59,.7)"; g.lineWidth = 1.5; g.stroke();
      g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 1; for (let y = 0; y < S; y += 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
      break;
    }
    case "cobble": {
      g.fillStyle = mix(c, 0.4); g.fillRect(0, 0, S, S);
      const n = 4, cw = S / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const cx = (i + 0.5 + (j % 2 ? 0.5 : 0) + (r() - 0.5) * 0.2) * cw, cy = (j + 0.5 + (r() - 0.5) * 0.2) * cw, rx = cw * (0.4 + r() * 0.08), ry = cw * (0.36 + r() * 0.08), k = 0.8 + r() * 0.4;
        for (const ox of [-S, 0, S]) {
          const gr = g.createRadialGradient(cx + ox - rx * 0.3, cy - ry * 0.3, 1, cx + ox, cy, rx * 1.1); gr.addColorStop(0, mix(c, k * 1.25)); gr.addColorStop(1, mix(c, k * 0.7));
          g.fillStyle = gr; g.beginPath(); g.ellipse(cx + ox, cy, rx, ry, (r() - 0.5) * 0.5, 0, 7); g.fill();
        }
      }
      speckle(g, c, S, r, 80 * u, 0.7, 1.1, 1.5 * u);
      break;
    }
    case "bricks": {
      g.fillStyle = mix(c, 0.38); g.fillRect(0, 0, S, S);
      const bh = S / 8, bw = S / 4;
      for (let j = 0; j < 8; j++) { const off = j % 2 ? bw / 2 : 0; for (let i = -1; i < 5; i++) {
        const x = i * bw + off, y = j * bh, k = 0.78 + r() * 0.36; g.fillStyle = mix(c, k); g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
        g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(x + 1.5, y + 1.5, bw - 3, 1.3); g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(x + 1.5, y + bh - 3, bw - 3, 1.3);
        if (r() < 0.12) crack(g, S, r, x + bw * r(), y + 2, 3, 0.35);
        if (r() < 0.14) { g.fillStyle = "rgba(80,115,66,.35)"; g.fillRect(x + 2 + r() * (bw - 8), y + bh - 5, 4 + r() * 6, 3); }
      } }
      break;
    }
    case "rock": {
      // Roca natural: facetas angulosas de distinto tono sobre un fondo de fisuras oscuras, estratos y grietas.
      g.fillStyle = mix(c, 0.5); g.fillRect(0, 0, S, S);
      const facets: { cx: number; cy: number; pts: [number, number][]; k: number }[] = [];
      for (let i = 0; i < 11; i++) {
        const cx = r() * S, cy = r() * S, rad = S * (0.13 + r() * 0.2), n = 5 + Math.floor(r() * 3), a0 = r() * 6.28, pts: [number, number][] = [];
        for (let q = 0; q < n; q++) { const a = a0 + (q / n) * 6.283 + (r() - 0.5) * 0.45, rr = rad * (0.7 + r() * 0.45); pts.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.82]); }
        facets.push({ cx, cy, pts, k: 0.72 + r() * 0.55 });
      }
      for (const f of facets) for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        g.beginPath(); f.pts.forEach(([dx, dy], q) => (q ? g.lineTo(f.cx + ox + dx, f.cy + oy + dy) : g.moveTo(f.cx + ox + dx, f.cy + oy + dy))); g.closePath();
        g.fillStyle = mix(c, f.k); g.fill();
        g.strokeStyle = "rgba(255,255,255,.1)"; g.lineWidth = 1.4 * u + 0.4; g.stroke();
        g.strokeStyle = "rgba(0,0,0,.28)"; g.lineWidth = 1; g.beginPath(); g.moveTo(f.cx + ox + f.pts[2][0], f.cy + oy + f.pts[2][1]); g.lineTo(f.cx + ox + f.pts[3 % f.pts.length][0], f.cy + oy + f.pts[3 % f.pts.length][1]); g.stroke();
      }
      mottle(g, c, S, r, 8, 0.3);
      g.lineWidth = 1.2; for (let i = 0; i < 4; i++) { const y = r() * S; g.strokeStyle = `rgba(20,16,12,${0.15 + r() * 0.15})`; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.3, y - 7, S * 0.6, y + 7, S, y + (r() - 0.5) * 10); g.stroke(); }
      for (let i = 0; i < (variant % 2 ? 3 : 2); i++) crack(g, S, r, r() * S, r() * S, 4 + Math.floor(r() * 4), 0.55);
      speckle(g, c, S, r, 220 * u * u, 0.6, 1.2, 2 * u);
      if (r() < 0.5) for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(70,105,60,${0.16 + r() * 0.16})`; g.beginPath(); g.ellipse(r() * S, r() * S, (3 + r() * 6) * u, (2 + r() * 3) * u, r() * 3, 0, 7); g.fill(); }
      break;
    }
    default: break;
  }
  if (grid) { g.strokeStyle = mt.id === 0 ? "rgba(255,255,255,.1)" : "rgba(255,255,255,.22)"; g.lineWidth = 2; g.strokeRect(0, 0, S, S); }
}

/** Cara lateral de un material (la que se ve en una tarima, un foso o un muro): estratos y desgaste, sin repetir el dibujo de arriba. */
export function paintSide(g: CanvasRenderingContext2D, mt: Material, S: number): void {
  const r = rngOf(mt.id * 31337 + 5), c = toRgb(mt.color);
  if (mt.wall) { paintTile(g, mt, 1, S); return; }
  const base: RGB = mt.pattern === "grass" ? [96, 70, 44] : mt.pattern === "planks" ? [88, 56, 28] : mt.pattern === "water" ? c : [c[0] * 0.72, c[1] * 0.72, c[2] * 0.72];
  g.fillStyle = mix(base, 1); g.fillRect(0, 0, S, S);
  mottle(g, base, S, r, 10, 0.4);
  for (let i = 0; i < 9; i++) { const y = r() * S; g.fillStyle = mix(base, 0.72 + r() * 0.5, 0.5); g.fillRect(0, y, S, 1 + r() * 4); }
  for (let i = 0; i < 60; i++) { g.fillStyle = mix(base, 0.6 + r() * 0.7, 0.8); g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 5); }
  if (mt.pattern === "grass") { g.fillStyle = mix(c, 0.95); g.fillRect(0, 0, S, S * 0.14); for (let i = 0; i < 40; i++) { g.fillStyle = mix(c, 0.7 + r() * 0.6); g.fillRect(r() * S, S * 0.08, 2, S * (0.06 + r() * 0.1)); } }
}

/** Variante de una casilla, estable para unas mismas coordenadas. */
export const variantOf = (x: number, y: number) => (Math.imul(x * 73856093 ^ y * 19349663, 2654435761) >>> 28) % TILE_VARIANTS;
/** Brillo individual de una casilla (0.92–1.08), para romper bordes de color entre vecinas. */
export const tintOf = (x: number, y: number) => 0.92 + ((Math.imul(x * 83492791 ^ y * 2971215073, 2246822519) >>> 24) / 255) * 0.16;
