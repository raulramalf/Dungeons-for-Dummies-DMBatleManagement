import { describe, expect, it } from "vitest";
import { fmtDist, fromFeet, moveLeft, toFeet } from "./turn";
import type { Combatant } from "./types";

const c = (p: Partial<Combatant>): Combatant => ({ id: "1", name: "A", kind: "pc", initiative: 1, hp: 1, maxHp: 1, tempHp: 0, ac: 10, conditions: [], revealed: true, ...p });

describe("turno", () => {
  it("convierte pies y metros (5 pies = 1,5 m)", () => {
    expect(toFeet(9, "m")).toBe(30); expect(fromFeet(30, "m")).toBe(9); expect(fmtDist(30, "ft")).toBe("30 pies");
  });
  it("calcula el movimiento restante, con Correr", () => {
    expect(moveLeft(c({}))).toBe(30);
    expect(moveLeft(c({ speed: 25, turn: { action: true, bonus: false, reaction: false, moved: 20, dash: true } }))).toBe(30);
  });
});
