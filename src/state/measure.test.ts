import { describe, expect, it } from "vitest";
import { measure, cellOfToken } from "./measure";
import type { Combatant, MapDef, Token } from "./types";

const map = { id: "m", name: "t", imageKey: null, cols: 20, rows: 20, showGrid: true, cellDist: 1.5, unit: "m", diagonal: "simple", fogEnabled: false, revealed: [] } as unknown as MapDef;
const C = (id: string, name: string, revealed = true) => ({ id, name, kind: "enemy", initiative: 0, hp: 1, maxHp: 1, tempHp: 0, ac: 10, conditions: [], revealed }) as Combatant;
const T = (id: string, c: string, x: number, y: number) => ({ id, mapId: "m", combatantId: c, x, y }) as Token;

describe("medir", () => {
  it("en línea da distancia y casillas", () => {
    const m = measure({ cx: 2, cy: 2 }, { cx: 6, cy: 2 }, "line", map, [], []);
    expect(m.cells).toBe(4);
    expect(m.label).toContain("4 casillas");
    expect(m.inside).toEqual([]);
  });
  it("un radio cuenta las fichas dentro y oculta los nombres no revelados", () => {
    const cs = [C("a", "Goblin"), C("b", "Orco", false), C("c", "Lejos")];
    const ts = [T("1", "a", 4.5 / 20, 2.5 / 20), T("2", "b", 3.5 / 20, 2.5 / 20), T("3", "c", 15.5 / 20, 15.5 / 20)];
    const m = measure({ cx: 2, cy: 2 }, { cx: 6, cy: 2 }, "radius", map, ts, cs);
    expect(m.inside).toEqual(["Goblin", "?"]);
    expect(m.label).toMatch(/^Radio .* · 2 fichas$/);
  });
  it("la casilla de una ficha es la de su centro", () => {
    expect(cellOfToken(map, T("1", "a", 4.5 / 20, 7.5 / 20))).toEqual({ cx: 4, cy: 7 });
    expect(cellOfToken(map, T("1", "a", 1, 1))).toEqual({ cx: 19, cy: 19 });
  });
});
