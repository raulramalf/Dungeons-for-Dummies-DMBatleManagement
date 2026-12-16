import { create } from "zustand";

/**
 * Dibujos a pincel sobre el mapa. Los hace cada jugador desde su dispositivo (o el DM) y los ven todos.
 * No se guardan con la batalla: son anotaciones del momento («por aquí», «ese pasillo»).
 */
export interface Stroke {
  id: string;
  mapId: string;
  /** Quién lo dibujó: «dm» o el id del dispositivo del jugador (para que cada uno borre lo suyo). */
  owner: string;
  color: string;
  /** Grosor en píxeles de pantalla. */
  w: number;
  /** Puntos [x0, y0, x1, y1, …] como fracción del tablero (0–1). */
  pts: number[];
}

export const SKETCH_COLORS = ["#f0d27a", "#e5504d", "#4fb3ff", "#6fd17b", "#d78cff", "#ffffff"] as const;
export const MAX_POINTS = 300;
export const MAX_PER_OWNER = 40;
export const MAX_TOTAL = 400;
export const MIN_W = 2, MAX_W = 12;

const hex = /^#[0-9a-fA-F]{6}$/;
const q = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;

/** Valida lo que llega de un dispositivo: solo números 0–1, una cantidad limitada de puntos y un color de verdad. */
export function cleanStroke(raw: unknown, owner: string, id: string): Stroke | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.mapId !== "string" || r.mapId.length === 0 || r.mapId.length > 64) return null;
  if (!Array.isArray(r.pts) || r.pts.length < 4) return null;
  const src = r.pts.slice(0, MAX_POINTS * 2);
  const pts: number[] = [];
  for (let i = 0; i + 1 < src.length; i += 2) {
    const x = src[i], y = src[i + 1];
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    pts.push(q(x), q(y));
  }
  const color = typeof r.color === "string" && hex.test(r.color) ? r.color.toLowerCase() : SKETCH_COLORS[0];
  const w = typeof r.w === "number" && Number.isFinite(r.w) ? Math.min(MAX_W, Math.max(MIN_W, Math.round(r.w))) : 4;
  return { id, mapId: r.mapId, owner, color, w, pts };
}

/** Añade un trazo respetando los límites: cada dueño conserva los últimos 40 y en total hay 400. */
export function withStroke(list: Stroke[], s: Stroke): Stroke[] {
  const out = [...list, s];
  let own = out.filter((x) => x.owner === s.owner);
  while (own.length > MAX_PER_OWNER) { const drop = own[0]; own = own.slice(1); out.splice(out.indexOf(drop), 1); }
  while (out.length > MAX_TOTAL) out.shift();
  return out;
}

interface SketchState {
  strokes: Stroke[];
  /** ¿Pueden dibujar los jugadores? Lo decide el DM. */
  enabled: boolean;
  /** En el dispositivo de un jugador: su identificador de dueño (para borrar lo suyo). */
  me: string | null;
  /** Pincel actual de este dispositivo. */
  color: string;
  width: number;
  add(s: Stroke): void;
  /** Quita los trazos de un dueño (y, con `mapId`, solo de ese mapa). Sin dueño, todos. */
  clear(owner?: string, mapId?: string): void;
  /** Quita el último trazo de un dueño. */
  undo(owner: string): void;
  replace(strokes: Stroke[]): void;
  setEnabled(on: boolean): void;
  setMe(me: string | null): void;
  setBrush(p: { color?: string; width?: number }): void;
}

export const useSketch = create<SketchState>()((set) => ({
  strokes: [],
  enabled: true,
  me: null,
  color: SKETCH_COLORS[0],
  width: 4,
  add: (s) => set((st) => ({ strokes: withStroke(st.strokes, s) })),
  clear: (owner, mapId) => set((st) => ({ strokes: st.strokes.filter((x) => (owner !== undefined && x.owner !== owner) || (mapId !== undefined && x.mapId !== mapId)) })),
  undo: (owner) => set((st) => {
    let at = -1; st.strokes.forEach((x, i) => { if (x.owner === owner) at = i; });
    return at < 0 ? st : { strokes: st.strokes.filter((_, i) => i !== at) };
  }),
  replace: (strokes) => set({ strokes }),
  setEnabled: (enabled) => set({ enabled }),
  setMe: (me) => set({ me }),
  setBrush: (p) => set((st) => ({ color: p.color && hex.test(p.color) ? p.color : st.color, width: p.width ? Math.min(MAX_W, Math.max(MIN_W, Math.round(p.width))) : st.width })),
}));
