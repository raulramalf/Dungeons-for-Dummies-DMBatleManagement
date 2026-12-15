import { distanceCells, formatDistance, type Cell } from "./geometry";
import type { Combatant, MapDef, Token } from "./types";
import type { MeasureMode } from "./ui";

export interface Measurement {
  cells: number;
  /** Distancia con su unidad, p. ej. «9 m». */
  dist: string;
  /** Texto completo para la etiqueta del mapa. */
  label: string;
  /** Solo en modo radio: nombres de las fichas que quedan dentro del círculo. */
  inside: string[];
}

/** Casilla de la ficha bajo la que se hace clic: así la regla arranca y termina en el centro de la ficha, no en el suelo de detrás. */
export const cellOfToken = (map: MapDef, t: Token): Cell => ({ cx: Math.min(map.cols - 1, Math.floor(t.x * map.cols)), cy: Math.min(map.rows - 1, Math.floor(t.y * map.rows)) });

/** Mide entre dos casillas: en línea, o como radio de una zona (cuenta qué fichas caen dentro). */
export function measure(a: Cell, b: Cell, mode: MeasureMode, map: MapDef, tokens: Token[], combatants: Combatant[]): Measurement {
  const cells = distanceCells(a, b, map.diagonal);
  const dist = formatDistance(cells, map.cellDist, map.unit);
  const unit = `${cells} ${cells === 1 ? "casilla" : "casillas"}`;
  if (mode !== "radius") return { cells, dist, label: `${dist} · ${unit}`, inside: [] };
  const inside: string[] = [];
  for (const t of tokens) {
    if (Math.hypot(t.x * map.cols - (a.cx + 0.5), t.y * map.rows - (a.cy + 0.5)) <= cells + 0.001) {
      const c = combatants.find((x) => x.id === t.combatantId);
      if (c) inside.push(c.revealed ? c.name : "?");
    }
  }
  const n = inside.length ? ` · ${inside.length} ${inside.length === 1 ? "ficha" : "fichas"}` : "";
  return { cells, dist, label: `Radio ${dist} · ${unit}${n}`, inside };
}
