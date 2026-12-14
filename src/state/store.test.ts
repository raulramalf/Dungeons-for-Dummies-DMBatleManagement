import { beforeEach, describe, expect, it } from "vitest";

// zustand/persist necesita localStorage; en Node lo simulamos antes de importar el store.
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};

const { useBattle } = await import("./store");
const s = () => useBattle.getState();

const add = (name: string, initiative: number, hp = 10, kind: "pc" | "enemy" = "enemy") =>
  s().addCombatant({ name, kind, initiative, hp, maxHp: hp, ac: 12 });

beforeEach(() => s().resetBattle());

describe("iniciativa", () => {
  it("ordena de mayor a menor y mantiene el turno activo", () => {
    add("A", 10);
    add("B", 15);
    expect(s().combatants.map((c) => c.name)).toEqual(["B", "A"]);
    expect(s().combatants[s().turnIndex].name).toBe("B"); // antes de empezar manda la mayor iniciativa
    s().nextTurn(); // empieza el combate: turno de B
    s().nextTurn(); // turno de A
    add("C", 20); // entra por delante, el turno sigue siendo de A
    expect(s().combatants[s().turnIndex].name).toBe("A");
  });

  it("avanza ronda al volver al principio y se salta enemigos caídos", () => {
    add("A", 20, 10, "pc");
    add("B", 15, 5, "enemy");
    add("C", 10, 10, "pc");
    s().damage(s().combatants[1].id, 5);
    s().nextTurn(); // empieza: A
    s().nextTurn();
    expect(s().combatants[s().turnIndex].name).toBe("C");
    s().nextTurn();
    expect(s().round).toBe(2);
    expect(s().combatants[s().turnIndex].name).toBe("A");
  });
});

describe("PV", () => {
  it("el daño consume primero los PV temporales y nunca baja de 0", () => {
    add("A", 10, 10);
    const id = s().combatants[0].id;
    s().setTempHp(id, 4);
    s().damage(id, 6);
    expect(s().combatants[0]).toMatchObject({ tempHp: 0, hp: 8 });
    s().damage(id, 99);
    expect(s().combatants[0].hp).toBe(0);
  });

  it("la curación no supera el máximo", () => {
    add("A", 10, 10);
    const id = s().combatants[0].id;
    s().damage(id, 3);
    s().heal(id, 50);
    expect(s().combatants[0].hp).toBe(10);
  });
});

describe("deshacer", () => {
  it("revierte el último cambio", () => {
    add("A", 10, 10);
    const id = s().combatants[0].id;
    s().damage(id, 4);
    s().undo();
    expect(s().combatants[0].hp).toBe(10);
  });
});
