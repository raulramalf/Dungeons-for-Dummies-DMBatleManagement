/**
 * Aspecto de la ficha de un combatiente: cuántas casillas ocupa y cómo se encuadra su imagen.
 * Todo es opcional: sin valores, la ficha mide 1×1 y la imagen llena el disco.
 */
export interface Look { size?: number; imgScale?: number; imgX?: number; imgY?: number }

export const SIZE_MIN = 0.5, SIZE_MAX = 6;
export const IMG_SCALE_MIN = 0.5, IMG_SCALE_MAX = 3;

/** Tamaños de criatura de 5e y las casillas que ocupan. */
export const CREATURE_SIZES: { v: number; label: string }[] = [
  { v: 0.5, label: "Diminuto (½ casilla)" },
  { v: 1, label: "Pequeño o mediano (1×1)" },
  { v: 2, label: "Grande (2×2)" },
  { v: 3, label: "Enorme (3×3)" },
  { v: 4, label: "Gargantuesco (4×4)" },
];

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const round = (n: number, step: number) => Math.round(n / step) * step;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Casillas que ocupa (de lado) una ficha. */
export const sizeOf = (c?: Look | null): number => { const n = num(c?.size); return n === null ? 1 : clamp(round(n, 0.5), SIZE_MIN, SIZE_MAX); };
export const imgScaleOf = (c?: Look | null): number => { const n = num(c?.imgScale); return n === null ? 1 : clamp(n, IMG_SCALE_MIN, IMG_SCALE_MAX); };
export const imgXOf = (c?: Look | null): number => { const n = num(c?.imgX); return n === null ? 0 : clamp(n, -1, 1); };
export const imgYOf = (c?: Look | null): number => { const n = num(c?.imgY); return n === null ? 0 : clamp(n, -1, 1); };

/** Valores saneados; solo se guardan los que se salen de lo normal (así no engorda el estado ni los archivos). */
export function cleanLook(r: unknown): Look {
  const o = (typeof r === "object" && r !== null ? r : {}) as Record<string, unknown>;
  const out: Look = {};
  const size = sizeOf({ size: num(o.size) ?? undefined }), sc = round(imgScaleOf({ imgScale: num(o.imgScale) ?? undefined }), 0.05);
  const x = round(imgXOf({ imgX: num(o.imgX) ?? undefined }), 0.02), y = round(imgYOf({ imgY: num(o.imgY) ?? undefined }), 0.02);
  if (size !== 1) out.size = size;
  if (Math.abs(sc - 1) > 1e-9) out.imgScale = Math.round(sc * 100) / 100;
  if (Math.abs(x) > 1e-9) out.imgX = Math.round(x * 100) / 100;
  if (Math.abs(y) > 1e-9) out.imgY = Math.round(y * 100) / 100;
  return out;
}

/**
 * Posición (fracción 0–1 del centro de la ficha) ajustada a la cuadrícula. Un tamaño impar (1, 3) se centra en una
 * casilla; uno par (2, 4) en la esquina entre casillas, como en la mesa; el diminuto cabe en el centro de su casilla.
 */
export function snapCenter(fx: number, fy: number, cols: number, rows: number, size: number): { x: number; y: number } {
  const half = Math.max(0.5, size / 2);
  const axis = (f: number, n: number) => {
    const lim = Math.min(half, n / 2);
    if (Math.round(size) % 2 === 0 && size >= 2) return clamp(Math.round(f * n), lim, n - lim) / n;
    return clamp(Math.floor(clamp(f * n, 0, n - 1e-9)) + 0.5, Math.ceil(lim - 0.5) + 0.5, n - (Math.ceil(lim - 0.5) + 0.5)) / n;
  };
  return { x: axis(fx, cols), y: axis(fy, rows) };
}
