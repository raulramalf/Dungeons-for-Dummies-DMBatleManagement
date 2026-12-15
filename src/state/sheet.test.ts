import { beforeEach, describe, expect, it } from "vitest";
import { useBattle } from "./store";
import { cleanSheet, sheetProp } from "./sheet";

describe("ficha de consulta", () => {
  beforeEach(() => { useBattle.getState().resetBattle(); });
  const add = () => { useBattle.getState().addCombatant({ name: "Ogro", kind: "enemy", initiative: 5, hp: 59, maxHp: 59, ac: 11 }); return useBattle.getState().combatants[0].id; };
  const get = (id: string) => useBattle.getState().combatants.find((c) => c.id === id)!;

  it("cleanSheet descarta lo vacío, acota y limita el número", () => {
    expect(cleanSheet([{ t: " Ataques ", x: " Maza " }, { t: "", x: "a" }, { t: "b", x: " " }, null, 3])).toEqual([{ t: "Ataques", x: "Maza" }]);
    expect(cleanSheet("x")).toEqual([]);
    expect(sheetProp([])).toEqual({});
  });
  it("setSheet escribe, sustituye y borra la ficha", () => {
    const id = add();
    useBattle.getState().setSheet(id, [{ t: "Acciones", x: "Maza +6" }]);
    expect(get(id).sheet).toEqual([{ t: "Acciones", x: "Maza +6" }]);
    useBattle.getState().setSheet(id, [{ t: "Rasgos", x: "Olfato" }, { t: "", x: "sin título" }]);
    expect(get(id).sheet).toEqual([{ t: "Rasgos", x: "Olfato" }]);
    useBattle.getState().setSheet(id, []);
    expect("sheet" in get(id)).toBe(false);
  });
  it("se puede deshacer", () => {
    const id = add();
    useBattle.getState().setSheet(id, [{ t: "Notas", x: "Cuidado" }]);
    useBattle.getState().undo();
    expect(get(id).sheet).toBeUndefined();
  });
});
