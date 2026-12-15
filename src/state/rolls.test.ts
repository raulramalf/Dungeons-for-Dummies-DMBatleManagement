import { beforeEach, describe, expect, it } from "vitest";
import { useBattle } from "./store";
import { useRolls } from "./rolls";

const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const ATK = { kind: "attack" as const, n: 1, d: 20, mod: 5 };
const DMG = { kind: "damage" as const, n: 2, d: 8, mod: 4 };
const B = () => useBattle.getState();
const R = () => useRolls.getState();

describe("tiradas contra un objetivo", () => {
  let goblin: string;
  beforeEach(() => {
    B().resetBattle();
    B().addCombatant({ name: "Goblin", kind: "enemy", initiative: 5, hp: 30, maxHp: 30, ac: 15 });
    goblin = B().combatants[0].id;
    useRolls.setState({ rolls: [], mode: "normal", crit: false, targetId: null, autoApply: false, logAll: false, critFor: null });
  });

  it("sin objetivo no hay resultado de impacto ni se toca nada", () => {
    const n = B().log.length;
    const e = R().roll("Ogro", ATK, seq(0.5));
    expect(e.target).toBeUndefined(); expect(e.outcome).toBeUndefined();
    expect(B().log).toHaveLength(n);
  });
  it("el ataque se compara con la CA del objetivo y se anota en el registro", () => {
    R().setTarget(goblin);
    expect(R().roll("Ogro", ATK, seq(0.5)).outcome).toBe("hit");   // 11+5 = 16 ≥ 15
    expect(R().roll("Ogro", ATK, seq(0.2)).outcome).toBe("miss");  // 5+5 = 10 < 15
    expect(B().log[0].text).toContain("Ogro ataca a Goblin (CA 15)");
    expect(B().log[0].text).toContain("falla");
    expect(B().log[1].text).toContain("impacta");
  });
  it("un 20 natural convierte el siguiente daño de ese atacante en crítico, una sola vez", () => {
    R().setTarget(goblin);
    R().roll("Ogro", ATK, seq(0.99));
    const d1 = R().roll("Ogro", DMG, seq(0.5));
    expect(d1.dice).toHaveLength(4); expect(d1.expr).toBe("2d8+4 (crítico por 20 natural)".replace("2d8", "4d8"));
    const d2 = R().roll("Ogro", DMG, seq(0.5));
    expect(d2.dice).toHaveLength(2);
  });
  it("el crítico automático no pasa a otro atacante y un ataque posterior lo borra", () => {
    R().roll("Ogro", ATK, seq(0.99));
    expect(R().roll("Goblin", DMG, seq(0.5)).dice).toHaveLength(2);
    R().roll("Ogro", ATK, seq(0.99));
    R().roll("Ogro", ATK, seq(0.5)); // sin 20: se pierde
    expect(R().roll("Ogro", DMG, seq(0.5)).dice).toHaveLength(2);
  });
  it("aplicar el daño resta PG una sola vez y se puede curar en su lugar", () => {
    R().setTarget(goblin);
    const e = R().roll("Ogro", DMG, seq(0.5)); // 2*5+4 = 14
    R().apply(e.id); R().apply(e.id);
    expect(B().combatants[0].hp).toBe(16);
    expect(R().rolls[0].applied).toBe(true);
    const h = R().roll("Sanador", DMG, seq(0.5));
    R().apply(h.id, "heal");
    expect(B().combatants[0].hp).toBe(30);
  });
  it("con aplicar automático el daño entra al tirar, y no se aplica dos veces", () => {
    R().setTarget(goblin); R().setAutoApply(true);
    const e = R().roll("Ogro", DMG, seq(0.5));
    expect(e.applied).toBe(true); expect(B().combatants[0].hp).toBe(16);
    R().apply(e.id);
    expect(B().combatants[0].hp).toBe(16);
  });
  it("si el objetivo ya no está, aplicar no hace nada ni falla", () => {
    R().setTarget(goblin);
    const e = R().roll("Ogro", DMG, seq(0.5));
    B().removeCombatant(goblin);
    expect(() => R().apply(e.id)).not.toThrow();
  });
  it("«anotar todas» registra también las tiradas sin objetivo; por defecto no", () => {
    const n = B().log.length;
    R().roll("Ogro", { kind: "check", n: 1, d: 20, mod: 3, label: "Destreza" }, seq(0.5));
    expect(B().log).toHaveLength(n);
    R().setLogAll(true);
    R().roll("Ogro", { kind: "check", n: 1, d: 20, mod: 3, label: "Destreza" }, seq(0.99));
    expect(B().log[0].text).toContain("Destreza"); expect(B().log[0].text).toContain("20 natural");
  });
  it("anotar en el registro no toca el deshacer", () => {
    R().setTarget(goblin);
    const before = B().past.length;
    R().roll("Ogro", ATK, seq(0.5));
    expect(B().past.length).toBe(before);
  });
});

describe("tirar iniciativa", () => {
  it("d20 + modificador guardado, ordena y mantiene el turno", () => {
    B().resetBattle();
    B().addCombatant({ name: "Elfa", kind: "pc", initiative: 1, hp: 10, maxHp: 10, ac: 12, initMod: 3 });
    B().addCombatant({ name: "Orco", kind: "enemy", initiative: 2, hp: 10, maxHp: 10, ac: 12, initMod: -1 });
    B().rollInitiative("all", seq(0.95, 0.0));
    const by = Object.fromEntries(B().combatants.map((c) => [c.name, c.initiative]));
    // Se recorre por orden de iniciativa previo (Orco, Elfa): Orco 1+19-1 = 19 y Elfa 1+0+3 = 4.
    expect(by.Orco).toBe(19); expect(by.Elfa).toBe(4);
    expect(B().combatants[0].initiative).toBeGreaterThanOrEqual(B().combatants[1].initiative);
  });
  it("«solo enemigos» no toca a los jugadores", () => {
    B().resetBattle();
    B().addCombatant({ name: "Elfa", kind: "pc", initiative: 7, hp: 10, maxHp: 10, ac: 12, initMod: 3 });
    B().addCombatant({ name: "Orco", kind: "enemy", initiative: 2, hp: 10, maxHp: 10, ac: 12 });
    B().rollInitiative("enemies", seq(0.5));
    expect(B().combatants.find((c) => c.name === "Elfa")!.initiative).toBe(7);
    expect(B().combatants.find((c) => c.name === "Orco")!.initiative).toBe(11);
  });
});
