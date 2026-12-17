import { describe, expect, it } from "vitest";
import { adjustDamage, deathSave, healUp, rest, rulesProp, startTurn, takeDamage, opportunityAttackers } from "./rules";
import type { Combatant } from "./types";

const c = (p: Partial<Combatant> = {}): Combatant => ({ id: "1", name: "A", kind: "pc", initiative: 1, hp: 10, maxHp: 20, tempHp: 0, ac: 10, conditions: [], revealed: true, ...p });

describe("reglas", () => {
  it("resistencia, vulnerabilidad e inmunidad", () => {
    expect(adjustDamage(c({ resist: ["Fuego"] }), 9, "Fuego").amount).toBe(4);
    expect(adjustDamage(c({ vuln: ["Frío"] }), 5, "Frío").amount).toBe(10);
    expect(adjustDamage(c({ immune: ["Veneno"] }), 8, "Veneno").amount).toBe(0);
    expect(adjustDamage(c({ resist: ["Fuego"] }), 9, "Frío").amount).toBe(9);
  });
  it("caer a 0 PV, fallos por daño y daño masivo", () => {
    let r = takeDamage(c(), 12);
    expect(r.c.hp).toBe(0); expect(r.c.conditions).toContain("Inconsciente"); expect(r.c.death).toEqual({ s: 0, f: 0 });
    r = takeDamage(r.c, 3, true); expect(r.c.death!.f).toBe(2);
    r = takeDamage(r.c, 3); expect(r.c.death!.dead).toBe(true);
    expect(takeDamage(c({ hp: 5 }), 25).c.death!.dead).toBe(true);
    expect(takeDamage(c({ kind: "enemy" }), 50).c.death).toBeUndefined();
  });
  it("concentración: CD 10 o la mitad del daño", () => {
    expect(takeDamage(c({ hp: 40, maxHp: 40, conditions: ["Concentración"] }), 30).c.concDC).toBe(15);
    expect(takeDamage(c({ conditions: ["Concentración"] }), 4).c.concDC).toBe(10);
  });
  it("salvaciones de muerte", () => {
    const down = c({ hp: 0, death: { s: 2, f: 0 } });
    expect(deathSave(down, 12).c.death!.stable).toBe(true);
    expect(deathSave(down, 1).c.death!.f).toBe(2);
    expect(deathSave(down, 20).c.hp).toBe(1);
    expect(healUp(c({ hp: 0, death: { s: 1, f: 2 }, conditions: ["Inconsciente"] }), 5)).toMatchObject({ hp: 5, conditions: [] });
  });
  it("inicio de turno: duraciones, legendarias y recargas", () => {
    const r = startTurn(c({ conditions: ["Asustado", "Cegado"], condRounds: { Asustado: 1, Cegado: 3 }, legendary: { max: 3, used: 2 },
      uses: [{ id: "a", name: "Aliento", max: 1, used: 1, recharge: "r5" }] }), () => 0.9);
    expect(r.c.conditions).toEqual(["Cegado"]); expect(r.c.condRounds).toEqual({ Cegado: 2 });
    expect(r.c.legendary!.used).toBe(0); expect(r.c.uses![0].used).toBe(0);
  });
  it("descansos", () => {
    const x = c({ hp: 3, slots: [4, 2], slotsUsed: [3, 2], exhaustion: 2, uses: [{ id: "a", name: "Ki", max: 3, used: 3, recharge: "short" }, { id: "b", name: "Furia", max: 2, used: 2, recharge: "long" }] });
    expect(rest(x, "short").uses!.map((u) => u.used)).toEqual([0, 2]);
    expect(rest(x, "long")).toMatchObject({ hp: 20, slotsUsed: [0, 0], exhaustion: 1 });
  });
  it("valida lo importado", () => {
    expect(rulesProp({ resist: ["Fuego", "Lava", 3], slots: [4, 99], uses: [{ name: "  Furia ", max: 3, used: 9, recharge: "rara" }], legendary: { max: 9 } }))
      .toMatchObject({ resist: ["Fuego"], slots: [4, 9], uses: [{ name: "Furia", max: 3, used: 3, recharge: "long" }], legendary: { max: 5, used: 0 } });
  });
});

describe("ataques de oportunidad", () => {
  const mk = (id: string, kind: "pc" | "enemy", over: Partial<Combatant> = {}) => ({ id, name: id, kind, initiative: 10, hp: 10, maxHp: 10, tempHp: 0, ac: 12, conditions: [], revealed: true, ...over } as unknown as Combatant);
  const orco = { c: mk("Orco", "enemy"), cx: 5, cy: 5 };
  it("salir del alcance de un enemigo lo provoca; quedarse a su lado o alejarse desde lejos, no", () => {
    expect(opportunityAttackers(mk("Ana", "pc"), { cx: 6, cy: 5 }, { cx: 8, cy: 5 }, [orco]).map((c) => c.id)).toEqual(["Orco"]);
    expect(opportunityAttackers(mk("Ana", "pc"), { cx: 6, cy: 5 }, { cx: 6, cy: 6 }, [orco])).toEqual([]);
    expect(opportunityAttackers(mk("Ana", "pc"), { cx: 8, cy: 5 }, { cx: 9, cy: 5 }, [orco])).toEqual([]);
  });
  it("Destrabarse, la reacción gastada o un enemigo aturdido lo evitan; los aliados nunca", () => {
    expect(opportunityAttackers(mk("Ana", "pc", { turn: { action: true, bonus: false, reaction: false, moved: 0, dash: false, disengaged: true } }), { cx: 6, cy: 5 }, { cx: 8, cy: 5 }, [orco])).toEqual([]);
    expect(opportunityAttackers(mk("Ana", "pc"), { cx: 6, cy: 5 }, { cx: 8, cy: 5 }, [{ ...orco, c: mk("Orco", "enemy", { conditions: ["Aturdido"] }) }])).toEqual([]);
    expect(opportunityAttackers(mk("Ana", "pc"), { cx: 6, cy: 5 }, { cx: 8, cy: 5 }, [{ ...orco, c: mk("Orco", "enemy", { turn: { action: false, bonus: false, reaction: true, moved: 0, dash: false } }) }])).toEqual([]);
    expect(opportunityAttackers(mk("Ana", "pc"), { cx: 6, cy: 5 }, { cx: 8, cy: 5 }, [{ ...orco, c: mk("Beto", "pc") }])).toEqual([]);
  });
  it("el descanso largo devuelve los dados de golpe", () => {
    expect(rest(mk("Ana", "pc", { hitDice: { die: 10, max: 3, used: 2 } }), "long").hitDice).toEqual({ die: 10, max: 3, used: 0 });
    expect(rest(mk("Ana", "pc", { hitDice: { die: 10, max: 3, used: 2 } }), "short").hitDice).toEqual({ die: 10, max: 3, used: 2 });
  });
});
