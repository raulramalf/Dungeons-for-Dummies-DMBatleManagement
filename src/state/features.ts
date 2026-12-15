import { DEFAULT_MAPS } from "./defaultMaps";
import type { Feature, FeatureKind, MapDef } from "./types";

export const MAX_FEATURES = 100;
export const MAX_FEATURE_LEN = 8;

export const FEATURE_KINDS: FeatureKind[] = ["door", "trapdoor", "chest", "gate"];
export const FEATURE_LABEL: Record<FeatureKind, string> = { door: "Puerta", trapdoor: "Trampilla", chest: "Cofre", gate: "Reja" };
export const FEATURE_ICON: Record<FeatureKind, string> = { door: "🚪", trapdoor: "🕳", chest: "🧰", gate: "⛓" };
/** Puertas y rejas tienen largo; trampillas y cofres son de una casilla. */
export const hasLength = (k: FeatureKind) => k === "door" || k === "gate";

const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));

/** Rectángulo válido para un objeto dentro del tablero: 1×1 (trampilla, cofre) o una tira de 1 × largo (puerta, reja). */
export function fitRect(kind: FeatureKind, x: number, y: number, w: number, h: number, cols: number, rows: number) {
  let W = 1, H = 1;
  if (hasLength(kind)) {
    const long = clampInt(Math.max(w, h), 1, Math.min(MAX_FEATURE_LEN, Math.max(cols, rows)));
    if (h > w) H = Math.min(long, rows); else W = Math.min(long, cols);
  }
  return { x: clampInt(x, 0, cols - W), y: clampInt(y, 0, rows - H), w: W, h: H };
}

/** Rectángulo que ocupa un objeto nuevo centrado (lo más posible) en el punto (cx, cy) en casillas. */
export function placeRect(kind: FeatureKind, cx: number, cy: number, len: number, vertical: boolean, cols: number, rows: number) {
  const L = hasLength(kind) ? clampInt(len, 1, MAX_FEATURE_LEN) : 1;
  const w = vertical ? 1 : L, h = vertical ? L : 1;
  return fitRect(kind, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h, cols, rows);
}

/** Objetos del mapa de ejemplo (si lo es) y los colocados por el DM. */
export function mapFeatures(map: Pick<MapDef, "sample" | "features">): Feature[] {
  const sample = map.sample ? DEFAULT_MAPS.find((d) => d.id === map.sample)?.features() ?? [] : [];
  return [...sample, ...(map.features ?? [])];
}

/** El objeto más arriba (el último) que contiene el punto (px, py) en casillas, con un margen. */
export function featureAt(fs: Feature[], px: number, py: number, tol = 0.2): Feature | null {
  for (let i = fs.length - 1; i >= 0; i--) {
    const f = fs[i];
    if (px >= f.x - tol && px <= f.x + f.w + tol && py >= f.y - tol && py <= f.y + f.h + tol) return f;
  }
  return null;
}

/** Nombre por defecto para un objeto nuevo: «Puerta 3» (el siguiente número libre de su tipo). */
export function defaultFeatureName(kind: FeatureKind, existing: Feature[]): string {
  const base = FEATURE_LABEL[kind];
  const used = new Set(existing.map((f) => f.name));
  for (let n = 1; ; n++) { const name = `${base} ${n}`; if (!used.has(name)) return name; }
}
