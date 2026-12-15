import { describe, expect, it } from "vitest";
import { CAVE_BLOBS, DEFAULT_MAPS, DUNGEON_FLOOR, FOREST_CLEARING, FOREST_PATH, forestFree, seeded } from "./defaultMaps";

describe("mapas por defecto", () => {
  it("son los cuatro pedidos, con ids únicos y tamaños válidos para la app (4–80 casillas)", () => {
    expect(DEFAULT_MAPS.map((m) => m.id)).toEqual(["dungeon", "forest", "tavern", "cave"]);
    expect(new Set(DEFAULT_MAPS.map((m) => m.id)).size).toBe(4);
    for (const m of DEFAULT_MAPS) {
      expect(m.cols).toBeGreaterThanOrEqual(4); expect(m.cols).toBeLessThanOrEqual(80);
      expect(m.rows).toBeGreaterThanOrEqual(4); expect(m.rows).toBeLessThanOrEqual(80);
      expect(m.name.length).toBeGreaterThan(0); expect(typeof m.draw).toBe("function");
    }
  });

  it("la semilla fija da siempre la misma secuencia y distintas semillas dan otras", () => {
    const a = seeded(42), b = seeded(42), c = seeded(43);
    const sa = [a(), a(), a()], sb = [b(), b(), b()];
    expect(sa).toEqual(sb);
    expect(sa).not.toEqual([c(), c(), c()]);
    expect(sa.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it("la mazmorra cabe en su tablero (28×18)", () => {
    for (const [x, y, w, h] of DUNGEON_FLOOR) { expect(x).toBeGreaterThanOrEqual(0); expect(y).toBeGreaterThanOrEqual(0); expect(x + w).toBeLessThanOrEqual(28); expect(y + h).toBeLessThanOrEqual(18); }
  });

  it("las cámaras de la cueva caen dentro del tablero y son siempre las mismas", () => {
    expect(CAVE_BLOBS.length).toBeGreaterThan(20);
    expect(CAVE_BLOBS.every(([x, y, r]) => x - r > -1 && y - r > -1 && x + r < 29 && y + r < 19)).toBe(true);
  });

  it("el bosque deja despejados el claro y el camino (por ahí se mueven las fichas)", () => {
    expect(forestFree(FOREST_CLEARING.x, FOREST_CLEARING.y)).toBe(false);
    for (const [x, y] of FOREST_PATH.slice(1, -1)) expect(forestFree(x, y)).toBe(false);
    expect(forestFree(1, 1)).toBe(true); // una esquina: bosque
  });
});
