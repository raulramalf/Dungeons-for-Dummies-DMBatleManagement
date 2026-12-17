import type { Combatant, MapDef, Token } from "../state/types";
import { cellAt, cellKey } from "../state/geometry";
import { blocksSight } from "../state/vision";
import type { MoveMode } from "../state/play";
import { moveLeft, toFeet } from "../state/turn";

/**
 * Lo que un jugador puede pedirle a la consola del DM. Todo es puro y se comprueba aquí: el dispositivo del jugador
 * nunca decide nada, solo pide («quiero esta ficha», «quiero ir allí») y el DM lo concede o no.
 */
export const MAX_STEP = 30;           // casillas máximas por petición (el movimiento de un arrastre largo, no un salto de mapa)

export interface PlayState {
  combatants: Combatant[]; tokens: Token[]; maps: MapDef[]; activeMapId: string | null; started: boolean; turnIndex: number;
}

/** ¿Puede este dispositivo quedarse con ese personaje? null = sí; si no, el motivo. */
export function checkClaim(s: Pick<PlayState, "combatants">, claims: ReadonlyMap<number, string>, device: number, id: unknown): string | null {
  if (typeof id !== "string") return "Personaje no válido.";
  const c = s.combatants.find((x) => x.id === id);
  if (!c) return "Ese personaje ya no está en la batalla.";
  if (c.kind !== "pc") return "Solo se pueden controlar personajes de jugador.";
  for (const [d, cid] of claims) if (cid === id && d !== device) return "Otro jugador ya lleva a ese personaje.";
  return null;
}

/** Casillas de la recta de a a b, ambas incluidas (Bresenham). */
function line(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  for (let g = 0; g < 400; g++) {
    out.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return out;
}

export type MoveResult = { ok: true; tokenId: string; x: number; y: number; stopped: boolean; tired?: boolean } | { ok: false; why: string };

/**
 * Mueve la ficha de un jugador hacia (x, y) (0–1 del mapa): avanza casilla a casilla por la recta y se detiene ante un muro
 * o a MAX_STEP casillas; termina siempre en el centro de una casilla. Nunca atraviesa paredes.
 */
export function checkMove(s: PlayState, claimed: string | null, mode: MoveMode, x: unknown, y: unknown): MoveResult {
  if (!claimed) return { ok: false, why: "Elige primero tu personaje." };
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, why: "Posición no válida." };
  if (mode === "locked") return { ok: false, why: "El DM ha bloqueado el movimiento." };
  const me = s.combatants.find((c) => c.id === claimed);
  if (!me) return { ok: false, why: "Tu personaje ya no está en la batalla." };
  if (me.hp <= 0) return { ok: false, why: "Estás caído." };
  if (mode === "turn" && s.started && s.combatants[s.turnIndex]?.id !== claimed) return { ok: false, why: "No es tu turno." };
  const map = s.maps.find((m) => m.id === s.activeMapId);
  if (!map) return { ok: false, why: "No hay mapa." };
  const tok = s.tokens.find((t) => t.mapId === map.id && t.combatantId === claimed);
  if (!tok) return { ok: false, why: "Tu personaje no está en el mapa." };

  // «Solo en su turno», con el combate empezado: tampoco puede pasarse del movimiento que le queda este turno.
  const budgeted = mode === "turn" && s.started;
  const cellFt = toFeet(map.cellDist, map.unit);
  const maxCells = budgeted ? (cellFt > 0 ? Math.floor(moveLeft(me) / cellFt + 1e-6) : 0) : MAX_STEP;
  if (budgeted && maxCells <= 0) return { ok: false, why: "Ya has gastado tu movimiento de este turno." };

  const from = cellAt(map, tok.x, tok.y), to = cellAt(map, Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)));
  let at = { cx: from.cx, cy: from.cy }, steps = 0, stopped = false, tired = false;
  for (const [cx, cy] of line(from.cx, from.cy, to.cx, to.cy).slice(1)) {
    if (blocksSight(map, cx, cy) || steps >= MAX_STEP) { stopped = true; break; }
    if (steps >= maxCells) { stopped = true; tired = true; break; }
    at = { cx, cy }; steps++;
  }
  // Si ya está en esa casilla (o chocó de inmediato) no hay movimiento.
  if (cellKey(at.cx, at.cy) === cellKey(from.cx, from.cy) && Math.abs(tok.x - (from.cx + 0.5) / map.cols) < 1e-6 && Math.abs(tok.y - (from.cy + 0.5) / map.rows) < 1e-6) {
    return { ok: false, why: tired ? "Ya has gastado tu movimiento de este turno." : stopped ? "Un muro te lo impide." : "" };   // soltarla en su misma casilla no es un error: no se avisa
  }
  return { ok: true, tokenId: tok.id, x: (at.cx + 0.5) / map.cols, y: (at.cy + 0.5) / map.rows, stopped, ...(tired ? { tired } : {}) };
}
