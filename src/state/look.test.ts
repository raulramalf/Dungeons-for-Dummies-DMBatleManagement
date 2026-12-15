import { describe, expect, it } from "vitest";
import { cleanLook, imgScaleOf, sizeOf, snapCenter } from "./look";

describe("aspecto de la ficha", () => {
  it("sin valores: 1×1 y la imagen sin tocar", () => {
    expect(sizeOf(undefined)).toBe(1); expect(imgScaleOf({})).toBe(1);
    expect(cleanLook({})).toEqual({});
  });
  it("acota y redondea el tamaño a medias casillas", () => {
    expect(sizeOf({ size: 99 })).toBe(6); expect(sizeOf({ size: 0 })).toBe(0.5); expect(sizeOf({ size: 2.3 })).toBe(2.5);
    expect(sizeOf({ size: NaN })).toBe(1);
  });
  it("cleanLook guarda solo lo que se sale de lo normal y descarta basura", () => {
    expect(cleanLook({ size: 1, imgScale: 1, imgX: 0, imgY: 0 })).toEqual({});
    expect(cleanLook({ size: 2, imgScale: 1.5, imgX: 0.4, imgY: -0.2 })).toEqual({ size: 2, imgScale: 1.5, imgX: 0.4, imgY: -0.2 });
    expect(cleanLook({ size: "enorme", imgScale: 1e9, imgX: -50 })).toEqual({ imgScale: 3, imgX: -1 });
    expect(cleanLook(null)).toEqual({}); expect(cleanLook("x")).toEqual({});
  });
  it("un tamaño impar se centra en la casilla y uno par en la esquina entre casillas", () => {
    expect(snapCenter(0.33, 0.52, 10, 10, 1)).toEqual({ x: 0.35, y: 0.55 });
    const g = snapCenter(0.33, 0.52, 10, 10, 2);
    expect(g.x).toBeCloseTo(0.3); expect(g.y).toBeCloseTo(0.5);
  });
  it("las fichas grandes no se salen del mapa", () => {
    const a = snapCenter(0, 0, 10, 10, 2); expect(a.x).toBeCloseTo(0.1); expect(a.y).toBeCloseTo(0.1);
    const b = snapCenter(1, 1, 10, 10, 2); expect(b.x).toBeCloseTo(0.9);
    const c = snapCenter(0, 0, 10, 10, 3); expect(c.x).toBeCloseTo(0.15);
    const d = snapCenter(1, 1, 10, 10, 3); expect(d.x).toBeCloseTo(0.85);
  });
});
