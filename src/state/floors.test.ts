import { beforeEach, describe, expect, it } from "vitest";
import { floorLabel, floorsOf, landingCell, nearestFreeCell, tokensOn } from "./floors";
import { useBattle } from "./store";
import { VOID, WALL } from "./terrain";
import type { MapDef } from "./types";

const S = () => useBattle.getState();
beforeEach(() => useBattle.setState(useBattle.getInitialState(), true));

/** Edificio de dos plantas (baja + planta 1) con una escalera enlazada en cada una y un personaje en la baja. */
function building() {
  const ground = S().createMap({ name: "Torre", cols: 12, rows: 10, kind: "room", seed: 1 });
  const up = S().addFloor(ground, 1)!;
  const g = () => S().maps.find((m) => m.id === ground)!;
  const u = () => S().maps.find((m) => m.id === up)!;
  S().addFeature(ground, { kind: "stairs", name: "Sube", x: 2, y: 2, w: 1, h: 1, link: up });
  S().addFeature(up, { kind: "stairs", name: "Baja", x: 8, y: 6, w: 1, h: 1, link: ground });
  S().addCombatant({ name: "Thordak", kind: "pc", initiative: 10, hp: 10, maxHp: 10, ac: 15 });
  S().placeToken(S().combatants[0].id, ground);
  return { ground, up, g, u };
}

describe("plantas de un edificio", () => {
  it("las plantas salen de arriba abajo y se etiquetan Baja / P1 / S1", () => {
    const { ground, up } = building();
    const down = S().addFloor(ground, -1)!;
    const f = floorsOf(S().maps, S().maps.find((m) => m.id === ground)!);
    expect(f.map((m) => m.id)).toEqual([up, ground, down]);
    expect(f.map(floorLabel)).toEqual(["P1", "Baja", "S1"]);
  });

  it("un mapa suelto es su propia (única) planta", () => {
    const id = S().addMap({ name: "x", imageKey: null, cols: 6, rows: 6 });
    expect(floorsOf(S().maps, S().maps.find((m) => m.id === id)!)).toHaveLength(1);
  });
});

describe("casillas de llegada", () => {
  const flat = (cols: number, rows: number, mat: number[]): MapDef => ({
    id: "m", name: "m", imageKey: null, cols, rows, showGrid: true, fogEnabled: false, revealed: [],
    unit: "m", cellDist: 1.5, diagonal: "simple", terrain: { mat, h: mat.map(() => 0) },
  });

  it("la casilla libre más cercana evita fichas, vacío y muros", () => {
    const m = flat(4, 1, [1, VOID, WALL, 1]);
    expect(nearestFreeCell(m, [], 1, 0)).toEqual({ cx: 0, cy: 0 }); // la 1 es vacío: la 0 es la más cercana
    expect(nearestFreeCell(m, [{ cx: 0, cy: 0 }], 1, 0)).toEqual({ cx: 3, cy: 0 }); // la 0 está ocupada: queda la 3
  });

  it("aterriza junto a la escalera que vuelve a la planta de origen, o en la misma casilla", () => {
    const { ground, up, u } = building();
    const dest = u();
    const back = landingCell(dest, dest.features ?? [], ground, { cx: 2, cy: 2 }, []);
    expect(back).toEqual({ cx: 8, cy: 6 });
    expect(landingCell(dest, [], ground, { cx: 3, cy: 4 }, [])).toEqual({ cx: 3, cy: 4 });
    expect(up).toBeTruthy();
  });

  it("tokensOn solo devuelve fichas de ese mapa cuyo centro cae en la huella", () => {
    const { ground, g } = building();
    const t = S().tokens[0];
    S().moveToken(t.id, 2.5 / 12, 2.5 / 10);
    expect(tokensOn(S().tokens, g(), { x: 2, y: 2, w: 1, h: 1 })).toHaveLength(1);
    expect(tokensOn(S().tokens, g(), { x: 5, y: 5, w: 1, h: 1 })).toHaveLength(0);
    expect(ground).toBeTruthy();
  });
});

describe("mover fichas entre plantas", () => {
  it("moveTokenToFloor lleva la ficha a otra planta del edificio, junto a su escalera de vuelta", () => {
    const { up } = building();
    const t = S().tokens[0];
    expect(S().moveTokenToFloor(t.id, up)).toBe(true);
    const moved = S().tokens[0];
    expect(moved.mapId).toBe(up);
    expect(Math.floor(moved.x * 12)).toBe(8);
    expect(Math.floor(moved.y * 10)).toBe(6);
  });

  it("rechaza mapas de otro edificio, el mismo mapa y fichas inexistentes", () => {
    const { ground } = building();
    const other = S().createMap({ name: "Otro", cols: 8, rows: 8, kind: "room", seed: 2 });
    const t = S().tokens[0];
    expect(S().moveTokenToFloor(t.id, other)).toBe(false);
    expect(S().moveTokenToFloor(t.id, ground)).toBe(false);
    expect(S().moveTokenToFloor("nope", ground)).toBe(false);
    expect(S().tokens[0].mapId).toBe(ground);
  });

  it("dos fichas que llegan a la vez no se apilan", () => {
    const { ground, up } = building();
    S().addCombatant({ name: "Mira", kind: "pc", initiative: 8, hp: 9, maxHp: 9, ac: 13 });
    S().placeToken(S().combatants[1].id, ground);
    S().tokens.forEach((t) => S().moveTokenToFloor(t.id, up));
    const cells = S().tokens.map((t) => `${Math.floor(t.x * 12)},${Math.floor(t.y * 10)}`);
    expect(new Set(cells).size).toBe(2);
  });

  it("travelStairs lleva a las fichas que están sobre la escalera y cambia de planta; las demás se quedan", () => {
    const { ground, up, g } = building();
    S().addCombatant({ name: "Mira", kind: "pc", initiative: 8, hp: 9, maxHp: 9, ac: 13 });
    S().placeToken(S().combatants[1].id, ground);
    const [a, b] = S().tokens;
    S().moveToken(a.id, 2.5 / 12, 2.5 / 10); // sobre la escalera
    S().moveToken(b.id, 9.5 / 12, 7.5 / 10); // lejos
    const stairs = g().features!.find((f) => f.kind === "stairs")!;
    expect(S().travelStairs(ground, stairs.id)).toBe(true);
    expect(S().activeMapId).toBe(up);
    expect(S().tokens.find((t) => t.id === a.id)!.mapId).toBe(up);
    expect(S().tokens.find((t) => t.id === b.id)!.mapId).toBe(ground);
  });

  it("travelStairs no hace nada si la escalera no está enlazada a una planta del edificio", () => {
    const { ground } = building();
    const id = S().addFeature(ground, { kind: "stairs", name: "Ciega", x: 5, y: 5, w: 1, h: 1 })!;
    expect(S().travelStairs(ground, id)).toBe(false);
    expect(S().travelStairs(ground, "nope")).toBe(false);
  });
});

describe("colocar fichas en mapas con terreno", () => {
  it("la ficha cae en una casilla transitable cerca del centro, no en la esquina vacía", () => {
    const id = S().createMap({ name: "Taberna", cols: 24, rows: 16, kind: "tavern", seed: 1 });
    S().addCombatant({ name: "A", kind: "pc", initiative: 1, hp: 5, maxHp: 5, ac: 10 });
    S().addCombatant({ name: "B", kind: "pc", initiative: 2, hp: 5, maxHp: 5, ac: 10 });
    S().combatants.forEach((c) => S().placeToken(c.id, id));
    const m = S().maps.find((x) => x.id === id)!;
    const cells = S().tokens.map((t) => ({ cx: Math.floor(t.x * m.cols), cy: Math.floor(t.y * m.rows) }));
    for (const c of cells) { const mat = m.terrain!.mat[c.cy * m.cols + c.cx]; expect(mat === VOID || mat === WALL).toBe(false); }
    expect(new Set(cells.map((c) => `${c.cx},${c.cy}`)).size).toBe(2);
  });
});
