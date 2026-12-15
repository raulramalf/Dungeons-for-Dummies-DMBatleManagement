import { DEFAULT_MAPS } from "./defaultMaps";
import type { DecorKind, Feature, FeatureKind, MapDef, OpenKind } from "./types";

export const MAX_FEATURES = 300;
export const MAX_FEATURE_LEN = 8;

export const OPEN_KINDS: OpenKind[] = ["door", "trapdoor", "chest", "gate"];
export const DECOR_KINDS: DecorKind[] = ["pillar", "table", "chair", "barrel", "crate", "tree", "bush", "rock", "bed", "bookshelf", "statue", "altar", "brazier", "well", "rug", "stairs", "torch", "campfire", "rubble", "bones", "pot", "log", "stalagmite", "mushroom", "flowers"];
export const FEATURE_KINDS: FeatureKind[] = [...OPEN_KINDS, ...DECOR_KINDS];
export const FEATURE_LABEL: Record<FeatureKind, string> = {
  door: "Puerta", trapdoor: "Trampilla", chest: "Cofre", gate: "Reja",
  pillar: "Columna", table: "Mesa", chair: "Silla", barrel: "Barril", crate: "Caja", tree: "Árbol", bush: "Arbusto", rock: "Roca", bed: "Cama",
  bookshelf: "Estantería", statue: "Estatua", altar: "Altar", brazier: "Brasero", well: "Pozo", rug: "Alfombra", stairs: "Escalera",
  torch: "Antorcha", campfire: "Hoguera", rubble: "Escombros", bones: "Huesos", pot: "Vasija", log: "Tronco", stalagmite: "Estalagmita", mushroom: "Setas", flowers: "Flores",
};
export const FEATURE_ICON: Record<FeatureKind, string> = {
  door: "door", trapdoor: "trapdoor", chest: "chest", gate: "gate",
  pillar: "pillar", table: "table", chair: "chair", barrel: "barrel", crate: "crate", tree: "tree", bush: "bush", rock: "rock", bed: "bed",
  bookshelf: "shelf", statue: "statue", altar: "altar", brazier: "brazier", well: "well", rug: "rug", stairs: "stairs",
  torch: "torch", campfire: "campfire", rubble: "rubble", bones: "bones", pot: "pot", log: "log", stalagmite: "stalagmite", mushroom: "mushroom", flowers: "flowers",
};
/** Lo que se abre y se cierra. */
export const isOpenable = (k: FeatureKind): k is OpenKind => (OPEN_KINDS as string[]).includes(k);
/** Puertas y rejas tienen largo (una tira de 1 × largo). */
export const hasLength = (k: FeatureKind) => k === "door" || k === "gate";
/** El mobiliario se puede agrandar (ancho × alto en casillas); trampillas y cofres son de una casilla. */
export const isResizable = (k: FeatureKind) => !isOpenable(k);
/** Máximo de casillas por lado del mobiliario. */
export const MAX_DECOR_SIDE = 6;
/** Tamaño inicial del mobiliario (casillas). */
export const DECOR_DEFAULT: Partial<Record<DecorKind, [number, number]>> = { table: [2, 1], bed: [1, 2], bookshelf: [2, 1], rug: [3, 2], stairs: [1, 2], altar: [1, 1], well: [2, 2], tree: [1, 1], rubble: [2, 2], log: [3, 1], flowers: [2, 2], mushroom: [1, 1], bones: [1, 1] };

const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));

/** Rectángulo válido para un objeto dentro del tablero: 1×1 (trampilla, cofre) o una tira de 1 × largo (puerta, reja). */
export function fitRect(kind: FeatureKind, x: number, y: number, w: number, h: number, cols: number, rows: number) {
  let W = 1, H = 1;
  if (hasLength(kind)) {
    const long = clampInt(Math.max(w, h), 1, Math.min(MAX_FEATURE_LEN, Math.max(cols, rows)));
    if (h > w) H = Math.min(long, rows); else W = Math.min(long, cols);
  } else if (isResizable(kind)) {
    W = Math.min(clampInt(w, 1, MAX_DECOR_SIDE), cols); H = Math.min(clampInt(h, 1, MAX_DECOR_SIDE), rows);
  }
  return { x: clampInt(x, 0, cols - W), y: clampInt(y, 0, rows - H), w: W, h: H };
}

/** Rectángulo que ocupa un objeto nuevo centrado (lo más posible) en el punto (cx, cy) en casillas. */
export function placeRect(kind: FeatureKind, cx: number, cy: number, len: number, vertical: boolean, cols: number, rows: number) {
  if (isResizable(kind)) { const [dw, dh] = DECOR_DEFAULT[kind as DecorKind] ?? [1, 1]; return fitRect(kind, Math.round(cx - dw / 2), Math.round(cy - dh / 2), dw, dh, cols, rows); }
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
