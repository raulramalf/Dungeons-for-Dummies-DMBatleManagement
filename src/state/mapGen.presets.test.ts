import { describe, expect, it } from "vitest";
import { GEN_OPTIONS, generateMap, type GenKind } from "./mapGen";
import { MAX_FEATURES } from "./features";
import { VOID, WALL, idx } from "./terrain";

const NEW: GenKind[] = ["castle", "crypt", "temple"];

describe("presets de castillo, cripta y templo", () => {
  it("aparecen en la lista con su tamaño por defecto", () => {
    for (const k of NEW) { const o = GEN_OPTIONS.find((x) => x.id === k)!; expect(o).toBeTruthy(); expect(o.cols).toBeGreaterThanOrEqual(30); }
  });
  it("son reproducibles y distintos según la semilla", () => {
    for (const k of NEW) {
      const o = GEN_OPTIONS.find((x) => x.id === k)!;
      const a = generateMap(k, o.cols, o.rows, 5), b = generateMap(k, o.cols, o.rows, 5), c = generateMap(k, o.cols, o.rows, 6);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(JSON.stringify(a.features)).not.toBe(JSON.stringify(c.features));
    }
  });
  it("de cualquier tamaño: sin errores, objetos dentro del mapa, ids únicos y dentro del límite", () => {
    for (const k of NEW) for (const [c, r] of [[4, 4], [20, 16], [30, 28], [44, 34], [56, 44], [100, 100], [100, 30]]) {
      const g = generateMap(k, c, r, 3);
      expect(g.terrain.mat.length).toBe(c * r);
      expect(g.features.length).toBeLessThanOrEqual(MAX_FEATURES);
      expect(new Set(g.features.map((f) => f.id)).size).toBe(g.features.length);
      expect(g.features.every((f) => f.x >= 0 && f.y >= 0 && f.x + f.w <= c && f.y + f.h <= r)).toBe(true);
    }
  });
  it("un tamaño demasiado pequeño cae a una sala en vez de romperse", () => {
    const g = generateMap("castle", 20, 16, 1);
    expect(g.terrain.mat.some((m) => m === WALL)).toBe(true);
    expect(g.features.some((f) => f.name === "Portón")).toBe(false);
  });
  it("el castillo tiene foso, portón y trono; la cripta, una puerta secreta oculta; el templo, altar y agua", () => {
    const cs = generateMap("castle", 56, 44, 1);
    expect(cs.terrain.mat.includes(7)).toBe(true);
    expect(cs.features.some((f) => f.name === "Portón")).toBe(true);
    expect(cs.features.some((f) => f.name === "Trono")).toBe(true);
    for (let s = 1; s <= 6; s++) {
      const cr = generateMap("crypt", 44, 36, s);
      expect(cr.features.some((f) => f.name === "Puerta secreta" && f.hidden)).toBe(true);
      expect(cr.features.some((f) => f.name === "Sarcófago del señor")).toBe(true);
    }
    const tp = generateMap("temple", 48, 36, 1);
    expect(tp.features.some((f) => f.name === "Altar mayor")).toBe(true);
    expect(tp.terrain.mat.includes(7)).toBe(true);
  });
  it("la cripta está rodeada de muros: ninguna casilla transitable toca el vacío", () => {
    const g = generateMap("crypt", 44, 36, 2); const c = 44, r = 36;
    for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) {
      const m = g.terrain.mat[idx(c, x, y)]; if (m === VOID || m === WALL) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= c || yy >= r) continue;
        expect(g.terrain.mat[idx(c, xx, yy)]).not.toBe(VOID);
      }
    }
  });
});
