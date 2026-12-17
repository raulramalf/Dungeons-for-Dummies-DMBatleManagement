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

beforeEach(() => { s().resetBattle(); useBattle.setState({ maps: [], activeMapId: null }); });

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

describe("mapas y fichas", () => {
  const mapa = () => s().addMap({ name: "Mazmorra", imageKey: null, cols: 10, rows: 10 });

  it("coloca fichas en casillas distintas, sin duplicar el mismo combatiente", () => {
    mapa();
    add("A", 10); add("B", 9);
    const [a, b] = s().combatants;
    s().placeToken(a.id); s().placeToken(b.id); s().placeToken(a.id);
    expect(s().tokens).toHaveLength(2);
    const [t0, t1] = s().tokens;
    expect(`${t0.x},${t0.y}`).not.toBe(`${t1.x},${t1.y}`);
    expect(t0.x).toBeGreaterThan(0.2); expect(t0.x).toBeLessThan(0.8);     // sin sitio elegido: hacia el centro, no en la esquina
    expect(t0.y).toBeGreaterThan(0.2); expect(t0.y).toBeLessThan(0.8);
  });

  it("coloca la ficha donde se suelta, y si está ocupado, en la casilla libre más cercana", () => {
    mapa();
    add("A", 10); add("B", 9);
    const [a, b] = s().combatants;
    s().placeToken(a.id, undefined, { x: 0.05, y: 0.05 });
    expect(s().tokens[0]).toMatchObject({ x: 0.05, y: 0.05 });         // exactamente en la casilla soltada
    s().placeToken(b.id, undefined, { x: 0.05, y: 0.05 });             // misma casilla: al lado
    expect(`${s().tokens[1].x},${s().tokens[1].y}`).not.toBe("0.05,0.05");
    expect(Math.abs(s().tokens[1].x - 0.05) + Math.abs(s().tokens[1].y - 0.05)).toBeLessThan(0.3);
  });

  it("mantiene la ficha dentro del mapa y la borra con su combatiente", () => {
    mapa();
    add("A", 10);
    const id = s().combatants[0].id;
    s().placeToken(id);
    s().moveToken(s().tokens[0].id, 5, -2);
    expect(s().tokens[0]).toMatchObject({ x: 1, y: 0 });
    s().removeCombatant(id);
    expect(s().tokens).toHaveLength(0);
  });

  it("al eliminar un mapa se eliminan sus fichas y pasa al siguiente", () => {
    const m1 = mapa(); const m2 = mapa();
    add("A", 10);
    s().placeToken(s().combatants[0].id, m2);
    s().removeMap(m2);
    expect(s().tokens).toHaveLength(0);
    expect(s().activeMapId).toBe(m1);
  });

  it("vaciar la batalla conserva los mapas pero no las fichas", () => {
    mapa(); add("A", 10); s().placeToken(s().combatants[0].id);
    s().resetBattle();
    expect(s().maps).toHaveLength(1);
    expect(s().tokens).toHaveLength(0);
  });
});

describe("niebla de guerra", () => {
  const mapa = () => s().addMap({ name: "M", imageKey: null, cols: 10, rows: 8 });
  const get = (id: string) => s().maps.find((m) => m.id === id)!;

  it("revela y oculta con un pincel recortado a los bordes", () => {
    const id = mapa();
    s().paintFog(id, 0, 0, 3, true);
    expect(get(id).revealed.sort()).toEqual(["0,0", "0,1", "1,0", "1,1"]);
    s().paintFog(id, 0, 0, 1, false);
    expect(get(id).revealed).not.toContain("0,0");
    expect(get(id).revealed).toHaveLength(3);
  });

  it("revelar/ocultar todo", () => {
    const id = mapa();
    s().setFogAll(id, true);
    expect(get(id).revealed).toHaveLength(80);
    s().setFogAll(id, false);
    expect(get(id).revealed).toHaveLength(0);
  });

  it("al reducir la cuadrícula descarta casillas fuera", () => {
    const id = mapa();
    s().setFogAll(id, true);
    s().updateMap(id, { cols: 5, rows: 5 });
    expect(get(id).revealed).toHaveLength(25);
  });
});

describe("retratos", () => {
  it("se guardan en el combatiente y se pueden quitar (y deshacer)", () => {
    add("A", 10);
    const id = s().combatants[0].id;
    s().setPortrait(id, "portrait-1");
    expect(s().combatants[0].imageKey).toBe("portrait-1");
    s().setPortrait(id, null);
    expect(s().combatants[0].imageKey).toBeNull();
    s().undo();
    expect(s().combatants[0].imageKey).toBe("portrait-1");
  });
});

describe("plantillas", () => {
  const tpl = { shape: "sphere" as const, name: "Bola de fuego", size: 6, width: 1.5, x: 0.5, y: 0.5, angle: 0, color: "#ff7a3d" };

  it("sin mapa no se puede añadir; con mapa se añade, se gira (módulo 360) y se quita", () => {
    expect(s().addTemplate(tpl)).toBeNull();
    const m = s().addMap({ name: "M", imageKey: null, cols: 10, rows: 10 });
    const id = s().addTemplate(tpl)!;
    expect(s().templates[0].mapId).toBe(m);
    s().updateTemplate(id, { angle: -90, x: 3 });
    expect(s().templates[0]).toMatchObject({ angle: 270, x: 1 });
    s().removeTemplate(id);
    expect(s().templates).toHaveLength(0);
  });

  it("se borran al eliminar el mapa y al vaciar la batalla", () => {
    const m = s().addMap({ name: "M", imageKey: null, cols: 10, rows: 10 });
    s().addTemplate(tpl);
    s().removeMap(m);
    expect(s().templates).toHaveLength(0);
    s().addMap({ name: "N", imageKey: null, cols: 10, rows: 10 });
    s().addTemplate(tpl);
    s().resetBattle();
    expect(s().templates).toHaveLength(0);
  });
});

describe("importData", () => {
  const maps = [{ id: "mx", name: "Importado", imageKey: null, cols: 10, rows: 10, showGrid: true, fogEnabled: false, revealed: [], unit: "m" as const, cellDist: 1.5, diagonal: "simple" as const }];
  const battle = {
    combatants: [{ id: "c1", name: "Orco", kind: "enemy" as const, initiative: 5, hp: 9, maxHp: 15, tempHp: 0, ac: 13, conditions: [], revealed: true, imageKey: null }],
    turnIndex: 0, round: 4, started: true, log: [], narration: { title: "T", text: "x" },
    tokens: [{ id: "t", mapId: "mx", combatantId: "c1", x: 0.5, y: 0.5 }],
    templates: [{ id: "p", mapId: "mx", shape: "sphere" as const, name: "B", size: 6, width: 1.5, x: 0.5, y: 0.5, angle: 0, color: "#ff7a3d" }],
  };

  it("replace-all sustituye batalla y mapas con ids nuevos y fichas reasignadas", () => {
    s().addMap({ name: "Viejo", imageKey: null, cols: 10, rows: 10 });
    add("Viejo", 1);
    s().importData({ maps, activeMapId: "mx", battle }, "replace-all");
    expect(s().maps.map((m) => m.name)).toEqual(["Importado"]);
    expect(s().maps[0].id).not.toBe("mx");
    expect(s().activeMapId).toBe(s().maps[0].id);
    expect(s().combatants.map((c) => c.name)).toEqual(["Orco"]);
    expect(s().round).toBe(4);
    expect(s().tokens[0].mapId).toBe(s().maps[0].id);
    expect(s().templates[0].mapId).toBe(s().maps[0].id);
    expect(s().past).toHaveLength(0);
  });

  it("add-maps añade sin tocar la batalla", () => {
    add("Mio", 10);
    s().addMap({ name: "Existente", imageKey: null, cols: 10, rows: 10 });
    s().importData({ maps, activeMapId: "mx" }, "add-maps");
    expect(s().maps.map((m) => m.name)).toEqual(["Existente", "Importado"]);
    expect(s().combatants.map((c) => c.name)).toEqual(["Mio"]);
  });

  it("replace-battle conserva los mapas actuales y limpia fichas/plantillas", () => {
    s().addMap({ name: "Actual", imageKey: null, cols: 10, rows: 10 });
    s().importData({ battle }, "replace-battle");
    expect(s().maps.map((m) => m.name)).toEqual(["Actual"]);
    expect(s().combatants[0].name).toBe("Orco");
    expect(s().tokens).toHaveLength(0);
  });
});

describe("ocultar y eliminar mapas en bloque", () => {
  const nuevo = (name: string) => s().addMap({ name, imageKey: null, cols: 8, rows: 8 });
  it("ocultar todos deja sin mapa activo; mostrar los recupera", () => {
    const a = nuevo("A"), b = nuevo("B");
    s().shelveMaps([a, b], true);
    expect(s().maps.every((m) => m.shelved)).toBe(true);
    expect(s().activeMapId).toBeNull();
    s().shelveMaps([a, b], false);
    expect(s().maps.some((m) => "shelved" in m)).toBe(false);
    expect(s().activeMapId).toBe(a);
  });
  it("ocultar el activo pasa a otro visible; abrir uno oculto lo muestra", () => {
    const a = nuevo("A"), b = nuevo("B");
    s().setActiveMap(b);
    s().shelveMaps([b], true);
    expect(s().activeMapId).toBe(a);
    s().setActiveMap(b);
    expect(s().activeMapId).toBe(b);
    expect(s().maps.find((m) => m.id === b)?.shelved).toBeUndefined();
  });
  it("eliminar varios quita sus fichas y elige un mapa visible", () => {
    const a = nuevo("A"), b = nuevo("B"), c = nuevo("C");
    s().addCombatant({ name: "Orco", kind: "enemy", initiative: 10, hp: 15, maxHp: 15, ac: 13, imageKey: null });
    const id = s().combatants.at(-1)!.id;
    s().placeToken(id, a);
    s().shelveMaps([c], true);
    s().setActiveMap(a);
    s().removeMaps([a, b]);
    expect(s().maps.map((m) => m.id)).toEqual([c]);
    expect(s().tokens).toHaveLength(0);
    expect(s().activeMapId).toBeNull();
    s().removeMaps([c]);
    expect(s().maps).toHaveLength(0);
  });
});

describe("economía del turno", () => {
  it("al empezar su turno recupera acción, adicional, reacción y movimiento", () => {
    add("A", 20); add("B", 10);
    s().nextTurn();
    const a = s().combatants[0];
    s().spendTurn(a.id, "action"); s().spendTurn(a.id, "reaction");
    expect(s().combatants[0].turn).toMatchObject({ action: true, reaction: true, bonus: false });
    s().nextTurn(); s().nextTurn();
    expect(s().combatants[0].turn).toMatchObject({ action: false, reaction: false, moved: 0 });
  });
  it("mover la ficha del que tiene el turno descuenta movimiento (diagonal = 1 casilla)", () => {
    add("A", 20);
    const id = s().addMap({ name: "M", imageKey: null, cols: 10, rows: 10 });
    s().updateMap(id, { unit: "ft", cellDist: 5 });
    const c = s().combatants[0];
    s().placeToken(c.id, undefined, { x: 0.05, y: 0.05 });
    s().nextTurn();
    const t = s().tokens[0];
    s().moveToken(t.id, 0.35, 0.25);             // 3 casillas en x, 2 en y → 3 casillas
    expect(s().combatants[0].turn!.moved).toBe(15);
  });
  it("Correr dobla el movimiento y gasta la acción; Esquivar dura hasta su turno", () => {
    add("A", 20); add("B", 10);
    s().nextTurn();
    const a = s().combatants[0];
    s().standardAction(a.id, "dash");
    expect(s().combatants[0].turn).toMatchObject({ action: true, dash: true });
    s().resetTurn(a.id);
    s().standardAction(a.id, "dodge");
    expect(s().combatants[0].conditions).toContain("Esquivando");
    s().nextTurn(); expect(s().combatants[0].conditions).toContain("Esquivando");
    s().nextTurn(); expect(s().combatants[0].conditions).not.toContain("Esquivando");
  });
});
