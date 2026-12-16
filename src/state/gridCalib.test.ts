import { describe, expect, it } from "vitest";
import { cellDistFor, cellsFor, rowsForWidth, scaleGrid } from "./gridCalib";

describe("calibrar la cuadrícula", () => {
  it("casillas para una medida real", () => {
    expect(cellsFor(36, 1.5)).toBe(24);
    expect(cellsFor(0, 1.5)).toBeNull();
    expect(cellsFor(10, 0)).toBeNull();
    expect(cellsFor(0.2, 1.5)).toBeNull();
    expect(cellsFor(9999, 1.5)).toBeLessThanOrEqual(80);
  });
  it("tamaño de casilla para una medida real", () => {
    expect(cellDistFor(30, 24)).toBe(1.3);
    expect(cellDistFor(36, 24)).toBe(1.5);
    expect(cellDistFor(-1, 24)).toBeNull();
  });
  it("corrección con la regla: marca 9 y son 6", () => {
    expect(scaleGrid(24, 16, 9, 6)).toEqual({ cols: 16, rows: 11 });
    expect(scaleGrid(24, 16, 6, 6)).toBeNull();
    expect(scaleGrid(24, 16, 0, 6)).toBeNull();
    expect(scaleGrid(24, 16, 1, 1000)).toEqual({ cols: 80, rows: 80 });
  });
  it("filas proporcionales a la imagen", () => {
    expect(rowsForWidth(24, 1600, 1200)).toBe(18);
    expect(rowsForWidth(24, 0, 1200)).toBeNull();
  });
});
