import { clampSize } from "./terrain";

/** Máximo que ofrece la interfaz (los campos de columnas y filas llegan a 80). */
const cap = (n: number) => Math.min(80, clampSize(n));

/** Calibrar la cuadrícula de un mapa de imagen para que las casillas midan lo que deben (metros o pies reales). */

const round1 = (n: number) => Math.round(n * 10) / 10;
const ok = (n: number) => Number.isFinite(n) && n > 0;

/** Casillas que caben en una medida real: «la imagen mide 36 m de ancho y una casilla son 1,5 m» → 24 columnas. */
export function cellsFor(real: number, cellDist: number): number | null {
  if (!ok(real) || !ok(cellDist)) return null;
  const n = Math.round(real / cellDist);
  return n >= 1 ? cap(n) : null;
}

/** Tamaño de casilla para que `cells` casillas midan `real` (mantiene el número de casillas y corrige los metros). */
export function cellDistFor(real: number, cells: number): number | null {
  if (!ok(real) || !ok(cells)) return null;
  const d = round1(real / cells);
  return d >= 0.1 ? d : null;
}

/**
 * Corrección con una medida de la regla: «la regla marca 9 m y en realidad son 6 m».
 * La cuadrícula se escala (columnas y filas a la vez, para no deformar las casillas); devuelve null si no hay cambio útil.
 */
export function scaleGrid(cols: number, rows: number, shown: number, real: number): { cols: number; rows: number } | null {
  if (!ok(shown) || !ok(real)) return null;
  const k = real / shown;
  const next = { cols: cap(Math.round(cols * k)), rows: cap(Math.round(rows * k)) };
  return next.cols === cols && next.rows === rows ? null : next;
}

/** Alto proporcional al ancho según la forma de la imagen (para que las casillas salgan cuadradas). */
export const rowsForWidth = (cols: number, imgW: number, imgH: number): number | null =>
  ok(cols) && ok(imgW) && ok(imgH) ? cap(Math.round((cols * imgH) / imgW)) : null;
