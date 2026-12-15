import { describe, expect, it } from "vitest";
import { DEFAULT_MAPS } from "./defaultMaps";
import { classifyColor, convertedPatch, piecesToFeatures, sampleParts, smoothModes, wallsFromRaster } from "./sampleToEditable";
import { VOID, WALL } from "./terrain";

describe("convertir ejemplos en mapas editables", () => {
  it("clasifica por color", () => {
    expect(classifyColor(79, 138, 60)).toBe(4);   // hierba
    expect(classifyColor(47, 111, 176)).toBe(7);  // agua
    expect(classifyColor(5, 5, 8)).toBe(VOID);
    expect(classifyColor(96, 80, 64, [5, 1, 7, 12])).toBe(5); // el suelo de la cueva no es un muro
  });
  it("el filtro quita una casilla suelta", () => {
    const m = new Array(9).fill(1); m[4] = 4;
    expect(smoothModes(m, 3, 3)[4]).toBe(1);
  });
  it("el muro solo sale pegado a un suelo", () => {
    const cols = 7, rows = 3;
    const m = new Array(cols * rows).fill(VOID); m[1 * cols + 1] = 1;
    const t = wallsFromRaster(m, cols, rows);
    expect(t.mat[1 * cols + 1]).toBe(1);
    expect(t.mat[0]).toBe(WALL);            // vecina del suelo
    expect(t.mat[1 * cols + 6]).toBe(VOID); // lejos
    expect(t.h[0]).toBeGreaterThan(0);
  });
  it("las piezas pasan a objetos con ids únicos", () => {
    const fs = piecesToFeatures([
      { kind: "tree", x: 3.2, y: 4.1, r: 1 }, { kind: "cyl", x: 5.5, y: 5.5, r: 0.4, height: 1.5, color: "#000", top: "#000" },
      { kind: "cyl", x: 8, y: 8, r: 0.75, height: 0.5, color: "#000", top: "#000" },
    ], 20, 20);
    expect(fs.map((f) => f.kind)).toEqual(["tree", "pillar", "table"]);
    expect(new Set(fs.map((f) => f.id)).size).toBe(3);
  });
  it("cada ejemplo conserva sus objetos y sus salas", () => {
    for (const d of DEFAULT_MAPS) {
      const p = sampleParts(d);
      expect(p.features.length).toBeGreaterThanOrEqual(d.features().length);
      expect(new Set(p.features.map((f) => f.id)).size).toBe(p.features.length);
      expect(p.rooms.length).toBe(d.rooms().length);
      expect(p.features.every((f) => f.x >= 0 && f.y >= 0 && f.x + f.w <= d.cols && f.y + f.h <= d.rows)).toBe(true);
    }
  });
  it("al convertir un mapa, sus objetos propios se conservan", () => {
    const d = DEFAULT_MAPS[0];
    const own = { id: "mio", kind: "chest" as const, name: "Mío", x: 1, y: 1, w: 1, h: 1 };
    const patch = convertedPatch({ sample: d.id, features: [own] }, { terrain: { mat: [], h: [] }, ...sampleParts(d) });
    expect(patch.features!.some((f) => f.id === "mio")).toBe(true);
    expect(patch.features!.filter((f) => f.id === d.features()[0].id)).toHaveLength(1);
  });
});

