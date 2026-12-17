import type { Attack } from "./attacks";
import { AREA_COLORS, fromFeet } from "./geometry";
import { useBattle } from "./store";
import { toFeet } from "./turn";

/** Casilla de la ficha de un combatiente en el mapa activo (null si no está). */
function cellOf(id: string) {
  const s = useBattle.getState();
  const map = s.maps.find((m) => m.id === s.activeMapId);
  const t = map && s.tokens.find((k) => k.mapId === map.id && k.combatantId === id);
  return map && t ? { map, t, cx: Math.floor(t.x * map.cols), cy: Math.floor(t.y * map.rows) } : null;
}

/** Distancia en pies entre las fichas de dos combatientes (casillas, la diagonal cuenta una), o null. */
export function distFeet(a: string, b: string): number | null {
  const p = cellOf(a), q = cellOf(b);
  if (!p || !q) return null;
  return Math.max(Math.abs(p.cx - q.cx), Math.abs(p.cy - q.cy)) * toFeet(p.map.cellDist, p.map.unit);
}

/** ¿Llega? «ok», «long» (a distancia larga: con desventaja) o «far» (fuera de alcance). null si no se sabe. */
export function reachOf(atk: Attack, attackerId: string, targetId: string | null): "ok" | "long" | "far" | null {
  if (!targetId) return null;
  const d = distFeet(attackerId, targetId);
  if (d === null) return null;
  if (d <= atk.range) return "ok";
  if (atk.long && d <= atk.long) return "long";
  return "far";
}

/**
 * Coloca el área del conjuro en el mapa activo: esfera y cubo sobre el objetivo (o delante del lanzador si no hay),
 * cono y línea saliendo del lanzador y apuntando al objetivo. Devuelve el id de la plantilla.
 */
export function placeArea(atk: Attack, casterId: string, targetId: string | null): string | null {
  if (!atk.area) return null;
  const s = useBattle.getState();
  const me = cellOf(casterId), tg = targetId ? cellOf(targetId) : null;
  const map = (me ?? tg)?.map ?? s.maps.find((m) => m.id === s.activeMapId);
  if (!map) return null;
  const from = me?.t ?? tg?.t ?? { x: 0.5, y: 0.5 };
  const to = tg?.t ?? { x: from.x + 1 / map.cols * 3, y: from.y };
  const angle = (Math.atan2((to.y - from.y) * map.rows, (to.x - from.x) * map.cols) * 180) / Math.PI;
  const atOrigin = atk.area.shape === "cone" || atk.area.shape === "line";
  const at = atOrigin ? from : to;
  const color = /fuego|ardient/i.test(atk.name + (atk.type ?? "")) ? AREA_COLORS[0] : /fr[íi]o|hielo/i.test(atk.name + (atk.type ?? "")) ? AREA_COLORS[1] : AREA_COLORS[4];
  return s.addTemplate({ shape: atk.area.shape, name: atk.name, size: fromFeet(atk.area.size, map.unit), width: fromFeet(5, map.unit), x: at.x, y: at.y, angle: Math.round(angle), color }, map.id);
}

/** Texto corto del alcance: «1,5 m», «24/96 m». */
export function rangeText(atk: Attack, unit: "m" | "ft"): string {
  const f = (ft: number) => (unit === "m" ? `${String(Math.round(ft * 0.3 * 10) / 10).replace(".", ",")}` : `${ft}`);
  return `${f(atk.range)}${atk.long ? `/${f(atk.long)}` : ""} ${unit === "m" ? "m" : "pies"}`;
}
