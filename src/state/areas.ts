import type { Shape, Template } from "./types";

/** Áreas que ponen los jugadores desde su dispositivo: el DM las valida y las reparte como cualquier plantilla. */
export const MAX_AREAS_PER_PLAYER = 3;
const SHAPES: readonly Shape[] = ["sphere", "cone", "line", "cube"];
const hex = /^#[0-9a-fA-F]{6}$/;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

type Draft = Omit<Template, "id" | "mapId">;

/** Una plantilla nueva pedida por un jugador (solo formas conocidas, números acotados, color de verdad). */
export function cleanAreaRequest(raw: unknown, owner: string): Draft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.shape !== "string" || !SHAPES.includes(r.shape as Shape)) return null;
  if (!finite(r.size) || !finite(r.x) || !finite(r.y)) return null;
  return {
    shape: r.shape as Shape,
    name: typeof r.name === "string" ? r.name.slice(0, 40) : "Área",
    size: clamp(r.size, 0.5, 500),
    width: finite(r.width) ? clamp(r.width, 0.5, 500) : 1.5,
    x: clamp(r.x, 0, 1), y: clamp(r.y, 0, 1),
    angle: finite(r.angle) ? ((r.angle % 360) + 360) % 360 : 0,
    color: typeof r.color === "string" && hex.test(r.color) ? r.color.toLowerCase() : "#ff7a3d",
    owner,
  };
}

/** Cambios permitidos a una plantilla propia: moverla, girarla o cambiar su tamaño. */
export function cleanAreaPatch(raw: unknown): Partial<Pick<Template, "x" | "y" | "angle" | "size" | "width">> | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>, out: Partial<Pick<Template, "x" | "y" | "angle" | "size" | "width">> = {};
  if (finite(r.x)) out.x = clamp(r.x, 0, 1);
  if (finite(r.y)) out.y = clamp(r.y, 0, 1);
  if (finite(r.angle)) out.angle = ((r.angle % 360) + 360) % 360;
  if (finite(r.size)) out.size = clamp(r.size, 0.5, 500);
  if (finite(r.width)) out.width = clamp(r.width, 0.5, 500);
  return Object.keys(out).length ? out : null;
}

/** Plantillas de un dueño en un mapa. */
export const ownedAreas = (list: Template[], owner: string, mapId: string) => list.filter((t) => t.owner === owner && t.mapId === mapId);
