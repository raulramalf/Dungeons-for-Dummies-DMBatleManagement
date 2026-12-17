import { describe, expect, it } from "vitest";
import { attackSituation, resolveMode } from "./situation";
import type { Combatant } from "./types";

const c = (name: string, conditions: string[] = [], over: Partial<Combatant> = {}) =>
  ({ id: name, name, kind: "pc", initiative: 10, hp: 10, maxHp: 10, tempHp: 0, ac: 12, conditions, revealed: true, ...over } as unknown as Combatant);

describe("ventaja y desventaja por condiciones", () => {
  it("el atacante envenenado tiene desventaja; contra un objetivo aturdido, ventaja; juntas se anulan", () => {
    const s = attackSituation(c("Ana", ["Envenenado"]), c("Orco", ["Aturdido"]), 1);
    expect(s.dis).toHaveLength(1); expect(s.adv).toHaveLength(1);
    expect(resolveMode("normal", s)).toBe("normal");
  });
  it("derribado: ventaja cuerpo a cuerpo y desventaja de lejos", () => {
    expect(resolveMode("normal", attackSituation(c("Ana"), c("Orco", ["Derribado"]), 1))).toBe("adv");
    expect(resolveMode("normal", attackSituation(c("Ana"), c("Orco", ["Derribado"]), 6))).toBe("dis");
  });
  it("crítico automático contra paralizado a 1,5 m, no de lejos", () => {
    expect(attackSituation(c("Ana"), c("Orco", ["Paralizado"]), 1).autoCrit).toBe(true);
    expect(attackSituation(c("Ana"), c("Orco", ["Paralizado"]), 5).autoCrit).toBe(false);
  });
  it("esquivando e invisible dan desventaja; el agotamiento resta 2 por nivel", () => {
    expect(resolveMode("normal", attackSituation(c("Ana"), c("Orco", ["Esquivando"]), 1))).toBe("dis");
    expect(attackSituation(c("Ana", [], { exhaustion: 2 }), undefined, null).mod).toBe(-4);
    expect(resolveMode("adv", attackSituation(c("Ana"), c("Orco"), 1))).toBe("adv");
  });
});
