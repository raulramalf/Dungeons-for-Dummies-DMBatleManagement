import { describe, expect, it } from "vitest";
import { MATERIAL_COUNT, cleanTerrain, emptyTerrain, floodIdx, groundY, heightLabel, patchTerrain, rectBorderIdx, rectIdx, resizeTerrain, topY, MAX_H, MIN_H } from "./terrain";

describe("terreno", () => {
  it("crea, cambia casillas sin tocar el original y acota alturas", () => {
    const t = emptyTerrain(4, 4, 1);
    const u = patchTerrain(t, [0, 5], { mat: 3, dh: 2 });
    expect(t.mat[0]).toBe(1); expect(u.mat[0]).toBe(3); expect(u.h[5]).toBe(2);
    expect(patchTerrain(t, [0], { h: 99 }).h[0]).toBe(MAX_H);
    expect(patchTerrain(t, [0], { h: -99 }).h[0]).toBe(MIN_H);
    expect(patchTerrain(t, [0], { mat: 99999 }).mat[0]).toBe(1);   // material inexistente: se ignora
    expect(patchTerrain(t, [-1, 100], { mat: 2 }).mat.every((m) => m === 1)).toBe(true);
  });
  it("rectángulo, contorno y bote de pintura", () => {
    expect(rectIdx(10, 10, 3, 3, 1, 1)).toHaveLength(9);
    expect(rectBorderIdx(10, 10, 1, 1, 4, 4)).toHaveLength(12);
    const t = emptyTerrain(6, 1, 1); t.mat[3] = 2;
    expect(floodIdx(t, 6, 1, 0, 0)).toHaveLength(3);
    expect(floodIdx(t, 6, 1, 3, 0)).toEqual([3]);
    expect(floodIdx(t, 6, 1, 9, 9)).toEqual([]);
  });
  it("cambiar el tamaño recorta o amplía con vacío", () => {
    const t = emptyTerrain(4, 4, 2, 1);
    const big = resizeTerrain(t, 4, 4, 6, 5);
    expect(big.mat).toHaveLength(30); expect(big.mat[0]).toBe(2); expect(big.mat[4]).toBe(0); expect(big.h[0]).toBe(1);
    const small = resizeTerrain(t, 4, 4, 2, 2);
    expect(small.mat).toEqual([2, 2, 2, 2]);
  });
  it("la altura del suelo: agua hundida y vacío a 0", () => {
    const t = emptyTerrain(3, 1, 1); t.h = [2, 2, 2]; t.mat[1] = 7; t.mat[2] = 0;
    expect(groundY(t, 3, 1, 0.5, 0.5)).toBe(1);
    expect(groundY(t, 3, 1, 1.5, 0.5)).toBeCloseTo(topY(7, 2));
    expect(groundY(t, 3, 1, 2.5, 0.5)).toBe(0);
    expect(groundY(t, 3, 1, -1, 0)).toBe(0);
    expect(groundY(undefined, 3, 1, 0, 0)).toBe(0);
  });
  it("limpia un archivo hostil", () => {
    expect(cleanTerrain(null, 4, 4)).toBeUndefined();
    expect(cleanTerrain({ mat: "x", h: [] }, 4, 4)).toBeUndefined();
    const c = cleanTerrain({ mat: [1, 99, -3, "a", 1.5, 2], h: [1e9, -1e9, "x"] }, 3, 2)!;
    expect(c.mat).toEqual([1, 0, 0, 0, 0, 2]); expect(c.h).toEqual([MAX_H, MIN_H, 0, 0, 0, 0]);
    expect(c.mat.every((m) => m >= 0 && m < MATERIAL_COUNT)).toBe(true);
  });
  it("describe la altura con la escala del mapa", () => {
    expect(heightLabel(2, 1.5, "m")).toBe("+2 (1,5 m)");
    expect(heightLabel(-1, 5, "ft")).toBe("-1 (-2.5 ft)".replace(".", ","));
    expect(heightLabel(0, 1.5, "m")).toBe("0 (0 m)");
  });
});
