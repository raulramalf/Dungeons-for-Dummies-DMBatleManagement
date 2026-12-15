import { beforeEach, describe, expect, it } from "vitest";
import { LEVELS, PROFILES, currentLevel, getPref, isSlow, median, profile, setPref, setShadows, stepDown } from "./quality";

// El entorno de pruebas no trae localStorage: uno mínimo en memoria.
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, get length() { return mem.size; },
} as Storage;
beforeEach(() => mem.clear());

describe("calidad del 3D", () => {
  it("cada nivel pide menos que el anterior", () => {
    const [h, m, l] = LEVELS.map((k) => PROFILES[k]());
    expect(h.lights).toBeGreaterThan(m.lights); expect(m.lights).toBeGreaterThan(l.lights);
    expect(h.shadowSize).toBeGreaterThan(m.shadowSize); expect(h.dpr).toBeGreaterThanOrEqual(m.dpr); expect(m.dpr).toBeGreaterThanOrEqual(l.dpr);
    expect(h.relief && m.relief && !l.relief).toBe(true);
    expect(l.shadows).toBe(false); expect(l.flicker).toBe(false); expect(l.lights).toBe(0);
  });
  it("fijar un nivel a mano lo respeta y Auto no baja", () => {
    setPref("medium"); expect(currentLevel()).toBe("medium"); expect(stepDown()).toBe(false); expect(currentLevel()).toBe("medium");
  });
  it("Auto baja un escalón cada vez hasta el mínimo y no sube solo", () => {
    setPref("auto"); const start = LEVELS.indexOf(currentLevel());
    let n = 0; while (stepDown()) n++;
    expect(currentLevel()).toBe("low"); expect(n).toBe(LEVELS.length - 1 - start); expect(getPref()).toBe("auto");
  });
  it("quitar las sombras aparte las apaga aunque el nivel las tenga", () => {
    setPref("high"); expect(profile().shadows).toBe(true); setShadows(false); expect(profile().shadows).toBe(false);
  });
  it("detecta el movimiento lento solo con suficientes muestras", () => {
    expect(median([5, 1, 9])).toBe(5);
    expect(isSlow(Array(10).fill(80))).toBe(false); // pocas muestras
    expect(isSlow(Array(40).fill(80))).toBe(true); expect(isSlow(Array(40).fill(16))).toBe(false);
  });
  it("valores raros guardados vuelven a Auto", () => {
    localStorage.setItem("dfd-quality", "ultra"); expect(getPref()).toBe("auto");
  });
});
