import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, accentVars, cleanSettings, onAccent } from "./settings";
import { cropSource, initialFocus } from "./images";

describe("ajustes", () => {
  it("un valor raro vuelve al de por defecto y los números se acotan", () => {
    expect(cleanSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(cleanSettings({ accent: "rojo", theme: "x", ui: "grande", tokenShape: "triangle", tokenName: "sí", railSide: 3 })).toEqual(DEFAULT_SETTINGS);
    const s = cleanSettings({ accent: "#ABCDEF", theme: "night", ui: 9, tokenScale: -3, tokenShape: "frame", tokenName: false, tokenHp: false, railSide: "right", sidePanel: "left" });
    expect(s).toMatchObject({ accent: "#abcdef", theme: "night", ui: 1.3, tokenScale: 0.7, tokenShape: "frame", tokenName: false, tokenHp: false, railSide: "right", sidePanel: "left" });
    expect(cleanSettings({ ui: NaN }).ui).toBe(1);
  });
  it("las variantes del acento son colores válidos y la claridad se ordena", () => {
    const a = accentVars("#e5504d");
    for (const c of [a.base, a.light, a.dark]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return (n >> 16) + ((n >> 8) & 255) + (n & 255); };
    expect(lum(a.light)).toBeGreaterThan(lum(a.base)); expect(lum(a.dark)).toBeLessThan(lum(a.base));
  });
  it("el texto sobre el acento es negro en colores claros y blanco en oscuros", () => {
    expect(onAccent("#ffe14d")).toBe("#14141a"); expect(onAccent("#e5504d")).toBe("#ffffff"); expect(onAccent("#4d8be5")).toBe("#ffffff");
  });
});

describe("encuadre de retratos", () => {
  it("zoom 1 muestra el lado corto entero y nunca se sale de la imagen", () => {
    expect(cropSource(800, 400, 1, 0.5, 0.5)).toEqual({ sx: 200, sy: 0, side: 400 });
    for (const [fx, fy] of [[0, 0], [1, 1], [-3, 9], [0.5, 0.5]]) {
      const { sx, sy, side } = cropSource(800, 600, 3, fx, fy);
      expect(sx).toBeGreaterThanOrEqual(0); expect(sy).toBeGreaterThanOrEqual(0);
      expect(sx + side).toBeLessThanOrEqual(800 + 1e-9); expect(sy + side).toBeLessThanOrEqual(600 + 1e-9);
    }
  });
  it("más zoom, menos imagen; valores no válidos se corrigen", () => {
    expect(cropSource(600, 600, 2, 0.5, 0.5).side).toBe(300); expect(cropSource(600, 600, 99, 0.5, 0.5).side).toBe(75);
    expect(cropSource(600, 600, 0.2, 0.5, 0.5).side).toBe(600); expect(cropSource(600, 600, NaN, NaN, NaN)).toEqual({ sx: 0, sy: 0, side: 600 });
  });
  it("una foto vertical arranca algo por encima del centro, la horizontal centrada", () => {
    expect(initialFocus(400, 800).fy).toBeLessThan(0.5); expect(initialFocus(800, 400)).toEqual({ fx: 0.5, fy: 0.5 });
  });
});
