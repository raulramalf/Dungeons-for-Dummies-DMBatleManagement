import { describe, expect, it } from "vitest";
import { brushCells, cellAt, distanceCells, formatDistance } from "./geometry";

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
