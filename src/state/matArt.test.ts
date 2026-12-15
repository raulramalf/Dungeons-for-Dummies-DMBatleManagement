import { describe, expect, it } from "vitest";
import { TILE_VARIANTS, tintOf, variantOf } from "./matArt";
import { generateMap } from "./mapGen";
import { FEATURE_ICON, FEATURE_KINDS, FEATURE_LABEL } from "./features";
import { hasIcon } from "../components/Icon";

describe("variación del suelo", () => {
  it("la variante y el brillo de una casilla son estables y están en rango", () => {
    const seen = new Set<number>();
    for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) {
      const v = variantOf(x, y), t = tintOf(x, y);
      expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(TILE_VARIANTS);
      expect(t).toBeGreaterThanOrEqual(0.92); expect(t).toBeLessThanOrEqual(1.08);
      expect(variantOf(x, y)).toBe(v); expect(tintOf(x, y)).toBe(t);
      seen.add(v);
    }
    expect(seen.size).toBe(TILE_VARIANTS); // se usan todas, no siempre la misma baldosa
  });
});

describe("objetos de ambiente", () => {
  it("todos los tipos de objeto tienen nombre e icono propios", () => {
    for (const k of FEATURE_KINDS) { expect(FEATURE_LABEL[k]).toBeTruthy(); expect(hasIcon(FEATURE_ICON[k])).toBe(true); }
  });
  const kinds = (g: ReturnType<typeof generateMap>) => new Set(g.features.map((f) => f.kind));
  it("la mazmorra lleva antorchas y la taberna también", () => {
    expect(kinds(generateMap("dungeon", 64, 48, 5)).has("torch")).toBe(true);
    expect(kinds(generateMap("tavern", 24, 16, 1)).has("torch")).toBe(true);
  });
  it("la cueva lleva estalagmitas y el bosque flores y troncos", () => {
    expect(kinds(generateMap("cave", 48, 36, 3)).has("stalagmite")).toBe(true);
    const f = kinds(generateMap("forest", 48, 36, 3)); expect(f.has("flowers")).toBe(true); expect(f.has("log")).toBe(true);
  });
  it("sigue siendo reproducible y cabe en el tablero", () => {
    const a = generateMap("dungeon", 48, 36, 9), b = generateMap("dungeon", 48, 36, 9);
    expect(JSON.stringify(a.features)).toBe(JSON.stringify(b.features));
    for (const f of a.features) { expect(f.x).toBeGreaterThanOrEqual(0); expect(f.x + f.w).toBeLessThanOrEqual(48); expect(f.y + f.h).toBeLessThanOrEqual(36); }
  });
});
