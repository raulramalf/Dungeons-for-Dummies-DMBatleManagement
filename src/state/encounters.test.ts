import { beforeEach, describe, expect, it } from "vitest";
import { buildEncounter, instantiate, useEncounters } from "./encounters";
import { useBattle } from "./store";

const reset = () => useBattle.setState(useBattle.getInitialState(), true);

function seed() {
  const s = useBattle.getState();
  s.addCombatant({ name: "Goblin 1", kind: "enemy", initiative: 14, hp: 3, maxHp: 7, ac: 15 });
  s.addCombatant({ name: "Goblin 2", kind: "enemy", initiative: 9, hp: 7, maxHp: 7, ac: 15 });
  s.addCombatant({ name: "Thordak", kind: "pc", initiative: 17, hp: 20, maxHp: 34, ac: 17 });
  const mapId = s.addMap({ name: "Cripta", imageKey: null, cols: 10, rows: 8 });
  const st = useBattle.getState();
  st.combatants.forEach((c) => st.placeToken(c.id));
  st.updateMap(mapId, { fogEnabled: true, revealed: ["1,1", "2,1"] });
  useBattle.getState().addTemplate({ shape: "sphere", name: "Bola de fuego", size: 6, width: 6, x: 0.5, y: 0.5, angle: 0, color: "#ff0000" });
  return useBattle.getState();
}

beforeEach(() => { reset(); useEncounters.setState({ encounters: [] }); });

describe("encuentros guardados", () => {
  it("se guarda «a estrenar»: PG al máximo, sin condiciones, solo lo elegido", () => {
    const s = seed();
    s.toggleCondition(s.combatants.find((c) => c.name === "Goblin 1")!.id, "Asustado");
    const ids = useBattle.getState().combatants.filter((c) => c.kind === "enemy").map((c) => c.id);
    const enc = buildEncounter("  Emboscada  ", useBattle.getState(), ids, false);
    expect(enc.name).toBe("Emboscada");
    expect(enc.combatants.map((c) => c.name).sort()).toEqual(["Goblin 1", "Goblin 2"]);
    expect(JSON.stringify(enc)).not.toContain("Thordak");
    expect(enc.map).toBeUndefined();
    const inst = instantiate(enc, [], { initiative: "keep", withMap: false });
    expect(inst.combatants.every((c) => c.hp === c.maxHp && c.tempHp === 0 && c.conditions.length === 0)).toBe(true);
  });

  it("guarda el mapa activo con fichas, niebla y áreas, solo de los combatientes elegidos", () => {
    seed();
    const st = useBattle.getState();
    const enemies = st.combatants.filter((c) => c.kind === "enemy").map((c) => c.id);
    const enc = buildEncounter("Cripta", st, enemies, true);
    expect(enc.map?.name).toBe("Cripta");
    expect(enc.map?.revealed).toEqual(["1,1", "2,1"]);
    expect(enc.map?.tokens).toHaveLength(2); // la ficha de Thordak no se guarda
    expect(enc.map?.templates).toHaveLength(1);
    expect(enc.map?.tokens.every((t) => t.c >= 0 && t.c < 2)).toBe(true);
  });

  it("al cargar, los nombres no chocan con los que ya hay y se continúa la numeración", () => {
    seed();
    const enc = buildEncounter("x", useBattle.getState(), useBattle.getState().combatants.filter((c) => c.kind === "enemy").map((c) => c.id), false);
    const inst = instantiate(enc, ["Goblin 1", "Goblin 2", "Thordak"], { initiative: "keep", withMap: false });
    expect(inst.combatants.map((c) => c.name).sort()).toEqual(["Goblin 3", "Goblin 4"]);
  });

  it("la iniciativa se conserva o se tira de nuevo (d20)", () => {
    seed();
    const enc = buildEncounter("x", useBattle.getState(), useBattle.getState().combatants.map((c) => c.id), false);
    expect(instantiate(enc, [], { initiative: "keep", withMap: false }).combatants.map((c) => c.initiative).sort((a, b) => a - b)).toEqual([9, 14, 17]);
    const rolls = [0, 0.99, 0.5];
    let i = 0;
    const out = instantiate(enc, [], { initiative: "roll", withMap: false }, () => rolls[i++ % 3]).combatants.map((c) => c.initiative);
    expect(out).toEqual([1, 20, 11]);
  });

  it("cargar en una batalla vacía añade combatientes, mapa nuevo, fichas y áreas con ids propios, y se puede deshacer", () => {
    seed();
    const st = useBattle.getState();
    const enc = buildEncounter("Cripta", st, st.combatants.filter((c) => c.kind === "enemy").map((c) => c.id), true);
    reset();
    const inst = instantiate(enc, [], { initiative: "keep", withMap: true });
    useBattle.getState().addEncounter(inst, enc.name);
    const s = useBattle.getState();
    expect(s.combatants).toHaveLength(2);
    expect(s.maps).toHaveLength(1);
    expect(s.activeMapId).toBe(s.maps[0].id);
    expect(s.tokens).toHaveLength(2);
    expect(s.tokens.every((t) => t.mapId === s.maps[0].id && s.combatants.some((c) => c.id === t.combatantId))).toBe(true);
    expect(s.templates).toHaveLength(1);
    expect(s.maps[0].revealed).toEqual(["1,1", "2,1"]);
    expect(s.log[0].text).toContain("Cripta");
    s.undo();
    expect(useBattle.getState().combatants).toHaveLength(0);
  });

  it("cargar dos veces el mismo encuentro no pisa nada: dos mapas y nombres distintos", () => {
    seed();
    const st = useBattle.getState();
    const enc = buildEncounter("Cripta", st, st.combatants.filter((c) => c.kind === "enemy").map((c) => c.id), true);
    reset();
    for (let n = 0; n < 2; n++) {
      const names = useBattle.getState().combatants.map((c) => c.name);
      useBattle.getState().addEncounter(instantiate(enc, names, { initiative: "keep", withMap: true }), enc.name);
    }
    const s = useBattle.getState();
    expect(s.combatants.map((c) => c.name).sort()).toEqual(["Goblin 1", "Goblin 2", "Goblin 3", "Goblin 4"]);
    expect(s.maps).toHaveLength(2);
    expect(new Set(s.tokens.map((t) => t.id)).size).toBe(4);
  });

  it("mantiene el turno activo al cargar en mitad del combate", () => {
    const s0 = seed();
    s0.nextTurn(); s0.nextTurn(); // turno de Goblin 1 (14)
    const before = useBattle.getState();
    const activeName = before.combatants[before.turnIndex].name;
    const enc = buildEncounter("x", before, before.combatants.filter((c) => c.kind === "enemy").map((c) => c.id), false);
    useBattle.getState().addEncounter(instantiate(enc, before.combatants.map((c) => c.name), { initiative: "keep", withMap: false }), "x");
    const after = useBattle.getState();
    expect(after.combatants[after.turnIndex].name).toBe(activeName);
  });

  it("guardar, renombrar y borrar", () => {
    const e = buildEncounter("Uno", { combatants: [], maps: [], activeMapId: null, tokens: [], templates: [] }, [], false);
    const { save, rename, remove } = useEncounters.getState();
    save(e); rename(e.id, "  Dos  ");
    expect(useEncounters.getState().encounters[0].name).toBe("Dos");
    rename(e.id, "   ");
    expect(useEncounters.getState().encounters[0].name).toBe("Dos"); // un nombre vacío no lo borra
    remove(e.id);
    expect(useEncounters.getState().encounters).toHaveLength(0);
  });

  it("addMany da ids nuevos, no pasa de 100 y nunca borra los que ya hay", () => {
    const mk = (n: string) => buildEncounter(n, { combatants: [], maps: [], activeMapId: null, tokens: [], templates: [] }, [], false);
    const base = Array.from({ length: 98 }, (_, i) => mk(`E${i}`));
    useEncounters.setState({ encounters: base });
    const incoming = [mk("A"), mk("B"), mk("C")];
    const r = useEncounters.getState().addMany(incoming);
    expect(r).toEqual({ added: 2, skipped: 1 });
    const all = useEncounters.getState().encounters;
    expect(all).toHaveLength(100);
    expect(all.slice(2).map((e) => e.name)).toEqual(base.map((e) => e.name)); // los originales siguen intactos
    expect(new Set(all.map((e) => e.id)).size).toBe(100);
    expect(all.some((e) => incoming.some((i) => i.id === e.id))).toBe(false); // ids nuevos
  });
});
