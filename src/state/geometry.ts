import type { Diagonal, Template, Unit } from "./types";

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

/** Una plantilla en coordenadas de casilla (x, y en casillas; size y width en casillas). */
export interface Area {
  shape: Template["shape"];
  x: number;
  y: number;
  angle: number;
  size: number;
  width: number;
}

export function areaInCells(t: Pick<Template, "shape" | "x" | "y" | "angle" | "size" | "width">,
  map: { cols: number; rows: number; cellDist: number }): Area {
  return {
    shape: t.shape, angle: t.angle,
    x: t.x * map.cols, y: t.y * map.rows,
    size: t.size / map.cellDist, width: t.width / map.cellDist,
  };
}

/** Punto (px, py) en el sistema local del área: u a lo largo de su dirección, v en perpendicular. */
function toLocal(a: Area, px: number, py: number) {
  const r = (a.angle * Math.PI) / 180;
  const dx = px - a.x, dy = py - a.y;
  return { u: dx * Math.cos(r) + dy * Math.sin(r), v: -dx * Math.sin(r) + dy * Math.cos(r) };
}

/**
 * ¿Está el punto dentro del área? `tolerance` (en casillas) ensancha la zona para el toque.
 * Cono (5e/5.5e): el ancho al final es igual a su longitud.
 */
export function pointInArea(a: Area, px: number, py: number, tolerance = 0): boolean {
  const { u, v } = toLocal(a, px, py);
  const t = tolerance;
  switch (a.shape) {
    case "sphere": return Math.hypot(px - a.x, py - a.y) <= a.size + t;
    case "cube": return Math.abs(u) <= a.size / 2 + t && Math.abs(v) <= a.size / 2 + t;
    case "line": return u >= -t && u <= a.size + t && Math.abs(v) <= a.width / 2 + t;
    case "cone": return u >= -t && u <= a.size + t && Math.abs(v) <= Math.max(u, 0) / 2 + t;
  }
}

/** Posición del tirador de giro (punta del cono o la línea, lateral del cubo); null en la esfera. */
export function handlePos(a: Area): { x: number; y: number } | null {
  if (a.shape === "sphere") return null;
  const d = a.shape === "cube" ? a.size / 2 + 0.7 : a.size;
  const r = (a.angle * Math.PI) / 180;
  return { x: a.x + d * Math.cos(r), y: a.y + d * Math.sin(r) };
}

/** Presets de conjuros habituales, con medidas en pies (se convierten a la unidad del mapa). */
export interface Preset { name: string; shape: Template["shape"]; ft: number; widthFt?: number; color: string }
export const PRESETS: Preset[] = [
  { name: "Bola de fuego", shape: "sphere", ft: 20, color: "#ff7a3d" },
  { name: "Cono de frío", shape: "cone", ft: 60, color: "#7fc8ff" },
  { name: "Relámpago", shape: "line", ft: 100, widthFt: 5, color: "#ffe066" },
  { name: "Manos ardientes", shape: "cone", ft: 15, color: "#ff9f43" },
  { name: "Nube mortal", shape: "sphere", ft: 20, color: "#9ad06b" },
  { name: "Ola atronadora", shape: "cube", ft: 15, color: "#b08cff" },
];

export const AREA_COLORS = ["#ff7a3d", "#7fc8ff", "#ffe066", "#9ad06b", "#b08cff", "#f0686b"];

/** Convierte pies a la unidad del mapa (1 pie = 0,3 m, como en la tabla de 1,5 m = 5 pies). */
export const fromFeet = (ft: number, unit: Unit) => Math.round((unit === "m" ? ft * 0.3 : ft) * 10) / 10;
