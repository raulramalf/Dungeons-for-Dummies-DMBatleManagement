import { describe, expect, it } from "vitest";
import { buildPdf, cellMmForPagesWide, layoutPages, paperSize, sheetName, sliceTerrain, type PrintOpts } from "./print";
import { edgeOf, emptyTerrain, setEdges, thinAt, validMat, matOf, setCustomMaterials, isWallMat, CUSTOM_BASE } from "./terrain";
import { guessTileSize, sliceGrid } from "./customTiles";

const o: PrintOpts = { paper: "A4", landscape: false, marginMm: 8, cellMm: 25, grid: true };

describe("imprimir por hojas", () => {
  it("reparte el mapa en hojas A4 con casillas de 25 mm", () => {
    const L = layoutPages(48, 36, o);
    expect(L.perCols).toBe(7);                 // (210 − 16) / 25 = 7,76
    expect(L.perRows).toBe(11);                // (297 − 16 − 6) / 25 = 11
    expect(L.pagesX).toBe(Math.ceil(48 / L.perCols)); expect(L.pagesY).toBe(Math.ceil(36 / L.perRows));
    expect(L.perRows).toBeGreaterThanOrEqual(10);
  });
  it("un mapa pequeño cabe en una hoja y horizontal intercambia las medidas", () => {
    expect(layoutPages(6, 8, o).pagesX * layoutPages(6, 8, o).pagesY).toBe(1);
    expect(paperSize({ paper: "A4", landscape: true })).toEqual([297, 210]);
  });
  it("ajustar a N hojas de ancho da una casilla que cabe", () => {
    const cell = cellMmForPagesWide(40, o, 2);
    expect(layoutPages(40, 10, { ...o, cellMm: cell }).pagesX).toBeLessThanOrEqual(2);
  });
  it("nombres de hoja", () => { expect(sheetName(0, 0)).toBe("A1"); expect(sheetName(2, 4)).toBe("C5"); });
  it("trocear el terreno conserva muros finos y recorta por fuera", () => {
    const t = setEdges(emptyTerrain(10, 10, 2), 10, 10, [edgeOf(10, 4, 4, 0)], 1);
    const s = sliceTerrain(t, 10, 10, 3, 3, 4, 4);
    expect(thinAt(s, 4, 1, 1, 0)).toBe(1);
    const fuera = sliceTerrain(t, 10, 10, 8, 8, 5, 5);
    expect(fuera.mat[0]).toBe(2); expect(fuera.mat[4]).toBe(0);
  });
  it("el PDF tiene cabecera, una página por imagen y tabla de referencias coherente", async () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const blob = buildPdf([{ data: jpg, w: 10, h: 10 }, { data: jpg, w: 10, h: 10 }], 210, 297);
    const txt = new TextDecoder("latin1").decode(new Uint8Array(await blob.arrayBuffer()));
    expect(txt.startsWith("%PDF-1.4")).toBe(true); expect(txt).toContain("/Count 2"); expect(txt.trimEnd().endsWith("%%EOF")).toBe(true);
    const start = Number(/startxref\n(\d+)/.exec(txt)![1]); expect(txt.slice(start, start + 4)).toBe("xref");
    const offs = [...txt.slice(start).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offs.forEach((off, i) => expect(txt.slice(off, off + 8)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  });
});

describe("tiles propios", () => {
  it("adivina el tamaño de tile y cuenta la cuadrícula", () => {
    expect(guessTileSize(256, 512)).toBe(32); expect(guessTileSize(240, 240)).toBe(48);
    expect(sliceGrid(256, 512, { size: 32, margin: 0, gap: 0, crisp: true })).toEqual({ cols: 8, rows: 16 });
    expect(sliceGrid(100, 100, { size: 32, margin: 2, gap: 2, crisp: true })).toEqual({ cols: 2, rows: 2 });
  });
  it("un tile propio se trata como un material más", () => {
    setCustomMaterials([{ id: CUSTOM_BASE, name: "x", color: "#123456", pattern: "custom", cat: "custom", rank: 0 }, { id: CUSTOM_BASE + 1, name: "m", color: "#654321", pattern: "custom", cat: "custom", rank: 0, wall: true }]);
    expect(matOf(CUSTOM_BASE).name).toBe("x"); expect(isWallMat(CUSTOM_BASE + 1)).toBe(true); expect(isWallMat(CUSTOM_BASE)).toBe(false);
    expect(validMat(CUSTOM_BASE + 7)).toBe(true); expect(validMat(60)).toBe(false); expect(validMat(-1)).toBe(false); expect(validMat(1.5)).toBe(false);
    setCustomMaterials([]); expect(matOf(CUSTOM_BASE).id).toBe(1);   // sin el tile, se ve como piedra
  });
});

import { setLayer, resizeTerrain, cleanTerrain } from "./terrain";
import { applyStroke, newStroke } from "./terrainEdit";
describe("capas 2 y 3", () => {
  const snap = { tool: "paint" as const, shape: "brush" as const, mat: 2, wallMat: 13, thinMat: 1, level: 0, brush: 1 };
  it("pinta y borra en una capa sin tocar el suelo", () => {
    const t = emptyTerrain(4, 4, 1, 0);
    const a = applyStroke("down", t, newStroke(t, 1, 1), { ...snap, layer: 2 }, 4, 4, 1, 1, 1.5, 1.5)!;
    expect(a.l2![5]).toBe(2); expect(a.mat[5]).toBe(1);
    const b = applyStroke("down", a, newStroke(a, 1, 1), { ...snap, layer: 2 }, 4, 4, 1, 1, 1.5, 1.5, true)!;
    expect(b.l2).toBeUndefined();
  });
  it("un patrón de varios tiles se repite desde donde empieza el trazo", () => {
    const t = emptyTerrain(6, 2, 1, 0), pat = { w: 2, h: 1, ids: [2, 3] };
    const st = newStroke(t, 1, 0);
    const a = applyStroke("down", t, st, { ...snap, pat }, 6, 2, 1, 0, 1.5, 0.5)!;
    const b = applyStroke("move", a, st, { ...snap, pat, shape: "rect" }, 6, 2, 4, 0, 4.5, 0.5)!;
    expect(b.mat.slice(0, 6)).toEqual([1, 2, 3, 2, 3, 1]);
  });
  it("las capas sobreviven a cambiar el tamaño y se limpian al cargar", () => {
    const t = setLayer(emptyTerrain(4, 4, 1, 0), 3, [5], 4);
    expect(resizeTerrain(t, 4, 4, 6, 6).l3![7]).toBe(4);
    expect(cleanTerrain({ mat: new Array(4).fill(1), h: new Array(4).fill(0), l2: [0, 3, 99999, -2] }, 2, 2)!.l2).toEqual([0, 3, 0, 0]);
  });
});
