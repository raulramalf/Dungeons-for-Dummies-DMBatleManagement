import type { Diagonal, Unit } from "./types";

export interface Cell { cx: number; cy: number }

export const cellKey = (x: number, y: number) => `${x},${y}`;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Casilla que contiene el punto (fx, fy), expresado como fracción (0–1) del mapa. */
export function cellAt(map: { cols: number; rows: number }, fx: number, fy: number): Cell {
  return {
    cx: clamp(Math.floor(fx * map.cols), 0, map.cols - 1),
    cy: clamp(Math.floor(fy * map.rows), 0, map.rows - 1),
  };
}

/** Distancia en casillas. «simple»: cada diagonal = 1 casilla (5e por defecto). «alterna»: 1, 2, 1, 2… */
export function distanceCells(a: Cell, b: Cell, rule: Diagonal): number {
  const dx = Math.abs(a.cx - b.cx);
  const dy = Math.abs(a.cy - b.cy);
  const max = Math.max(dx, dy);
  const min = Math.min(dx, dy);
  return rule === "simple" ? max : max + Math.floor(min / 2);
}

export function formatDistance(cells: number, cellDist: number, unit: Unit): string {
  const v = Math.round(cells * cellDist * 10) / 10;
  return `${String(v).replace(".", ",")} ${unit === "m" ? "m" : "pies"}`;
}

/** Casillas cubiertas por un pincel cuadrado de lado `size` centrado en (cx, cy), recortado al mapa. */
export function brushCells(cx: number, cy: number, size: number, cols: number, rows: number): [number, number][] {
  const start = -Math.floor((size - 1) / 2);
  const out: [number, number][] = [];
  for (let dy = start; dy < start + size; dy++) {
    for (let dx = start; dx < start + size; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && y >= 0 && x < cols && y < rows) out.push([x, y]);
    }
  }
  return out;
}
