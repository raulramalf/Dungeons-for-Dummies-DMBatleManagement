import { describe, expect, it } from "vitest";
import { areaInCells, brushCells, cellAt, distanceCells, formatDistance, fromFeet, handlePos, pointInArea, type Area } from "./geometry";

describe("medir", () => {
  const a = { cx: 0, cy: 0 };
  it("diagonal simple: cuenta el mayor eje", () => {
    expect(distanceCells(a, { cx: 4, cy: 3 }, "simple")).toBe(4);
    expect(distanceCells(a, { cx: 3, cy: 3 }, "simple")).toBe(3);
  });
  it("diagonal alterna: 1, 2, 1, 2…", () => {
    expect(distanceCells(a, { cx: 2, cy: 2 }, "alterna")).toBe(3); // 5-10 pies
    expect(distanceCells(a, { cx: 4, cy: 3 }, "alterna")).toBe(5);
    expect(distanceCells(a, { cx: 5, cy: 0 }, "alterna")).toBe(5);
  });
  it("formatea en metros (coma decimal) y pies", () => {
    expect(formatDistance(4, 1.5, "m")).toBe("6 m");
    expect(formatDistance(3, 1.5, "m")).toBe("4,5 m");
    expect(formatDistance(6, 5, "ft")).toBe("30 pies");
  });
  it("cellAt recorta a los bordes", () => {
    expect(cellAt({ cols: 10, rows: 10 }, 1, 1)).toEqual({ cx: 9, cy: 9 });
    expect(cellAt({ cols: 10, rows: 10 }, 0.25, 0.05)).toEqual({ cx: 2, cy: 0 });
  });
  it("pincel de tamaño 2 cubre 4 casillas", () => {
    expect(brushCells(3, 3, 2, 10, 10)).toHaveLength(4);
  });
});

describe("plantillas de área", () => {
  const base: Area = { shape: "sphere", x: 10, y: 10, angle: 0, size: 4, width: 1 };

  it("esfera: radio desde el centro", () => {
    expect(pointInArea(base, 13, 10)).toBe(true);
    expect(pointInArea(base, 15, 10)).toBe(false);
  });

  it("cono apuntando a la derecha: el ancho crece con la distancia (ancho final = longitud)", () => {
    const cone: Area = { ...base, shape: "cone", size: 6 };
    expect(pointInArea(cone, 16, 12.9)).toBe(true);   // al final, ±3 de ancho
    expect(pointInArea(cone, 16, 13.2)).toBe(false);
    expect(pointInArea(cone, 12, 11.5)).toBe(false);  // cerca del vértice es estrecho
    expect(pointInArea(cone, 8, 10)).toBe(false);     // detrás del vértice
  });

  it("el cono y la línea giran con el ángulo", () => {
    const down: Area = { ...base, shape: "line", size: 6, width: 1, angle: 90 };
    expect(pointInArea(down, 10, 15)).toBe(true);
    expect(pointInArea(down, 15, 10)).toBe(false);
  });

  it("cubo: cuadrado centrado", () => {
    const cube: Area = { ...base, shape: "cube", size: 3 };
    expect(pointInArea(cube, 11.4, 8.6)).toBe(true);
    expect(pointInArea(cube, 11.6, 10)).toBe(false);
  });

  it("la tolerancia ensancha la zona de toque", () => {
    expect(pointInArea(base, 14.3, 10, 0.5)).toBe(true);
  });

  it("convierte unidades del mapa a casillas y pies a metros", () => {
    const a = areaInCells({ shape: "sphere", x: 0.5, y: 0.5, angle: 0, size: 6, width: 1.5 }, { cols: 20, rows: 10, cellDist: 1.5 });
    expect(a).toMatchObject({ x: 10, y: 5, size: 4, width: 1 });
    expect(fromFeet(20, "m")).toBe(6);
    expect(fromFeet(60, "ft")).toBe(60);
  });

  it("la esfera no tiene tirador de giro; el cono lo tiene en la punta", () => {
    expect(handlePos(base)).toBeNull();
    expect(handlePos({ ...base, shape: "cone", size: 6 })).toEqual({ x: 16, y: 10 });
  });
});
