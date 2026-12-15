/**
 * Coordenadas del mapa 3D. Una casilla = 1 unidad. El tablero ocupa x ∈ [0, cols], z ∈ [0, rows] (y es la altura),
 * con la misma orientación que el mapa 2D: x hacia la derecha y z hacia «abajo» (la fila 0 queda al fondo).
 * Las posiciones del estado son fracciones (0–1) del mapa, igual que en el 2D.
 */
export interface Dim { cols: number; rows: number }

export const toWorld = (fx: number, fy: number, m: Dim) => ({ x: fx * m.cols, z: fy * m.rows });

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Punto del suelo (x, z) → fracción 0–1 del mapa, recortada al tablero. */
export const toFraction = (x: number, z: number, m: Dim) => ({ x: clamp01(x / m.cols), y: clamp01(z / m.rows) });

/** Fracción → fracción centrada en su casilla (ajuste a la cuadrícula). */
export function snapToCell(fx: number, fy: number, m: Dim) {
  return {
    x: (Math.min(m.cols - 1, Math.floor(fx * m.cols)) + 0.5) / m.cols,
    y: (Math.min(m.rows - 1, Math.floor(fy * m.rows)) + 0.5) / m.rows,
  };
}

/** Ángulo (grados, como en las plantillas de área) → giro alrededor de y que lleva +x hacia (cos, sin) en (x, z). */
export const areaYaw = (angleDeg: number) => -(angleDeg * Math.PI) / 180;
