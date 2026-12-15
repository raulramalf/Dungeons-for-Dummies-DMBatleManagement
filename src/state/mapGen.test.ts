import { describe, expect, it } from "vitest";
import { DUNGEON_SIZES, GEN_OPTIONS, generateMap } from "./mapGen";
import { MATERIAL_COUNT, MAX_H, MIN_H, VOID, WALL } from "./terrain";

describe("generador de mapas", () => {
  it("es reproducible con la misma semilla y distinto con otra", () => {
    const a = generateMap("dungeon", 40, 30, 5), b = generateMap("dungeon", 40, 30, 5), c = generateMap("dungeon", 40, 30, 6);
    expect(a).toEqual(b);
    expect(a.terrain.mat).not.toEqual(c.terrain.mat);
  });
  for (const o of GEN_OPTIONS) {
    it(`«${o.name}» genera un terreno válido del tamaño pedido`, () => {
      const g = generateMap(o.id, o.cols, o.rows, 3);
      expect(g.terrain.mat).toHaveLength(o.cols * o.rows);
      expect(g.terrain.h).toHaveLength(o.cols * o.rows);
      expect(g.terrain.mat.every((m) => Number.isInteger(m) && m >= 0 && m < MATERIAL_COUNT)).toBe(true);
      expect(g.terrain.h.every((h) => h >= MIN_H && h <= MAX_H)).toBe(true);
      const ids = g.features.map((f) => f.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.every((id) => /^c-[a-z0-9]{3,12}$/.test(id))).toBe(true);
      expect(g.features.every((f) => f.x >= 0 && f.y >= 0 && f.x + f.w <= o.cols && f.y + f.h <= o.rows)).toBe(true);
      expect(g.features.length).toBeLessThanOrEqual(280);
    });
  }
  it("la mazmorra tiene suelo transitable, muros, puertas dobles y varias salas", () => {
    const g = generateMap("dungeon", 64, 48, 2);
    const walk = g.terrain.mat.filter((m) => m !== VOID && m !== WALL).length;
    expect(walk).toBeGreaterThan(300);
    expect(g.terrain.mat.some((m) => m === WALL)).toBe(true);
    expect(g.features.filter((f) => f.kind === "door" && f.double).length).toBeGreaterThan(2);
    expect(g.features.filter((f) => f.kind === "pillar").length).toBeGreaterThan(3);
  });
  it("todos los tamaños sugeridos funcionan, incluida la enorme", () => {
    for (const s of DUNGEON_SIZES) { const g = generateMap("dungeon", s.cols, s.rows, 9); expect(g.terrain.mat).toHaveLength(s.cols * s.rows); }
  });
  it("acota tamaños fuera de rango", () => {
    const g = generateMap("room", 1, 9999, 1);
    expect(g.terrain.mat).toHaveLength(4 * 100);
  });
});
