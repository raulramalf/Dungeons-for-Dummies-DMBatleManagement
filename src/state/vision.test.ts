import { beforeEach, describe, expect, it } from "vitest";
import { blocksSight, clampVision, visibleCells, withVision } from "./vision";
import { useBattle, startVision, holdVision } from "./store";
import { BARRIER, VOID, emptyTerrain, idx, isBarrierMat, isVisibleWallMat, isWallMat, WALL } from "./terrain";
import { cellKey } from "./geometry";
import type { MapDef } from "./types";

const base = (over: Partial<MapDef> = {}): MapDef => ({
  id: "m", name: "M", imageKey: null, cols: 20, rows: 20, showGrid: true, fogEnabled: true, revealed: [], unit: "m", cellDist: 1.5, diagonal: "simple", ...over,
});
const withWall = (m: MapDef, cells: [number, number][]): MapDef => {
  const t = emptyTerrain(m.cols, m.rows, 2);
  for (const [x, y] of cells) t.mat[idx(m.cols, x, y)] = WALL;
  return { ...m, terrain: t };
};
const keys = (c: [number, number][]) => new Set(c.map(([x, y]) => cellKey(x, y)));

describe("visión", () => {
  it("el radio se limita a 1–30 casillas", () => {
    expect(clampVision(0)).toBe(1); expect(clampVision(99)).toBe(30); expect(clampVision(Number.NaN)).toBe(6); expect(clampVision(6.4)).toBe(6);
  });

  it("sin paredes se ve un círculo alrededor de la ficha", () => {
    const k = keys(visibleCells(base(), 10, 10, 4));
    expect(k.has("10,10")).toBe(true); expect(k.has("14,10")).toBe(true); expect(k.has("10,6")).toBe(true);
    expect(k.has("15,10")).toBe(false);          // fuera del radio
    expect(k.has("14,14")).toBe(false);          // la esquina del cuadrado queda fuera del círculo
  });

  it("no se sale del mapa", () => {
    const k = visibleCells(base(), 0, 0, 5);
    expect(k.every(([x, y]) => x >= 0 && y >= 0 && x < 20 && y < 20)).toBe(true);
  });

  it("un muro tapa lo que hay detrás, pero el propio muro se ve", () => {
    const m = withWall(base(), [[12, 8], [12, 9], [12, 10], [12, 11], [12, 12]]);
    const k = keys(visibleCells(m, 10, 10, 6));
    expect(k.has("12,10")).toBe(true);           // la cara del muro
    expect(k.has("14,10")).toBe(false);          // detrás del muro
    expect(k.has("8,10")).toBe(true);            // al otro lado, sin muro
    expect(blocksSight(m, 12, 10)).toBe(true); expect(blocksSight(m, 11, 10)).toBe(false);
  });

  it("una abertura deja pasar la vista", () => {
    const m = withWall(base(), [[12, 8], [12, 9], [12, 11], [12, 12]]);   // hueco en (12,10)
    const k = keys(visibleCells(m, 10, 10, 6));
    expect(k.has("14,10")).toBe(true);
  });

  it("sin visión activada o sin niebla, el mapa no cambia", () => {
    const tokens = [{ id: "t", mapId: "m", combatantId: "pc1", x: 0.5, y: 0.5 }];
    const pcs = [{ id: "pc1", kind: "pc", hp: 10 }] as never;
    const m = base();
    expect(withVision(m, tokens, pcs)).toBe(m);
    const sinNiebla = base({ vision: { radius: 4 }, fogEnabled: false });
    expect(withVision(sinNiebla, tokens, pcs)).toBe(sinNiebla);
  });

  it("dan visión los personajes y aliados en pie (no los enemigos ni los caídos)", () => {
    const m = base({ vision: { radius: 3 } });
    const tok = (id: string, x: number) => ({ id: "t" + id, mapId: "m", combatantId: id, x, y: 0.5 });
    const cs = [{ id: "pc", kind: "pc", hp: 8 }, { id: "en", kind: "enemy", hp: 8 }, { id: "al", kind: "ally", hp: 8 }, { id: "ko", kind: "pc", hp: 0 }] as never;
    const r = withVision(m, [tok("pc", 0.2), tok("en", 0.5), tok("al", 0.7), tok("ko", 0.9)], cs);
    const k = new Set(r.revealed);
    expect(k.has("4,10")).toBe(true);            // alrededor del personaje
    expect(k.has("10,10")).toBe(false);          // enemigo
    expect(k.has("14,10")).toBe(true);           // aliado
    expect(k.has("18,10")).toBe(false);          // caído
  });

  it("lo desvelado se conserva y no se repite", () => {
    const tokens = [{ id: "t", mapId: "m", combatantId: "pc1", x: 0.5, y: 0.5 }];
    const pcs = [{ id: "pc1", kind: "pc", hp: 10 }] as never;
    const m = base({ vision: { radius: 2 }, revealed: ["0,0"] });
    const a = withVision(m, tokens, pcs);
    expect(a.revealed).toContain("0,0");
    expect(new Set(a.revealed).size).toBe(a.revealed.length);
    expect(withVision(a, tokens, pcs)).toBe(a);   // nada nuevo: mismo objeto (no provoca más cambios)
  });
});

describe("barrera invisible (muro sin dibujo, sobre una imagen)", () => {
  it("cuenta como muro para el paso y la vista, pero no como muro visible", () => {
    expect(isWallMat(BARRIER)).toBe(true);
    expect(isBarrierMat(BARRIER)).toBe(true);
    expect(isVisibleWallMat(BARRIER)).toBe(false);
    expect(isVisibleWallMat(WALL)).toBe(true);
  });

  it("la visión no la atraviesa, aunque el mapa sea una imagen con casillas sin dibujar", () => {
    const t = emptyTerrain(20, 20, VOID);
    for (let y = 0; y < 20; y++) t.mat[idx(20, 12, y)] = BARRIER;       // una línea vertical de barrera
    const m = base({ terrain: t, overlay: true });
    const k = keys(visibleCells(m, 10, 10, 8));
    expect(k.has("11,10")).toBe(true);
    expect(k.has("12,10")).toBe(true);                                   // se ve la propia barrera
    expect(k.has("14,10")).toBe(false);                                  // pero no lo que hay detrás
  });
});

describe("la niebla se desvela al mover una ficha", () => {
  beforeEach(() => { useBattle.setState({ combatants: [], tokens: [], maps: [], activeMapId: null }); });

  it("al mover un personaje, y al activar la visión", () => {
    const stop = startVision();
    const s = useBattle.getState();
    s.addCombatant({ name: "Okombo", kind: "pc", initiative: 10, hp: 20, maxHp: 20, tempHp: 0, ac: 14 } as never);
    const pc = useBattle.getState().combatants[0];
    useBattle.setState({ maps: [base({ id: "m1", fogEnabled: false })], activeMapId: "m1" });
    s.placeToken(pc.id, "m1");
    useBattle.getState().setVision("m1", 3);
    let m = useBattle.getState().maps[0];
    expect(m.fogEnabled).toBe(true);                       // la visión activa la niebla
    expect(m.revealed.length).toBeGreaterThan(0);          // y ya desvela lo que ve
    const tok = useBattle.getState().tokens[0];
    useBattle.getState().moveToken(tok.id, 0.9, 0.9);
    m = useBattle.getState().maps[0];
    expect(m.revealed).toContain("18,18");                 // ahora también donde llegó
    useBattle.getState().setVision("m1", null);
    expect(useBattle.getState().maps[0].vision).toBeUndefined();
    stop();
  });

  it("arrastrando desde otro dispositivo no desvela por el camino, solo donde se suelta", () => {
    const stop = startVision();
    const s = useBattle.getState();
    s.addCombatant({ name: "Okombo", kind: "pc", initiative: 10, hp: 20, maxHp: 20, tempHp: 0, ac: 14 } as never);
    const pc = useBattle.getState().combatants[0];
    useBattle.setState({ maps: [base({ id: "m1", fogEnabled: false })], activeMapId: "m1" });
    s.placeToken(pc.id, "m1");
    useBattle.getState().setVision("m1", 3);
    const tok = useBattle.getState().tokens[0];
    holdVision(pc.id, true);
    useBattle.getState().moveToken(tok.id, 0.3, 0.3);          // a mitad de camino, aún arrastrando
    expect(useBattle.getState().maps[0].revealed).not.toContain("6,6");
    useBattle.getState().moveToken(tok.id, 0.9, 0.9);
    expect(useBattle.getState().maps[0].revealed).not.toContain("18,18");
    holdVision(pc.id, false);                                   // suelta: ahora sí, solo desde aquí
    const r = useBattle.getState().maps[0].revealed;
    expect(r).toContain("18,18");
    expect(r).not.toContain("6,6");
    stop();
  });
});

describe("enemigos ocultos", () => {
  beforeEach(() => { useBattle.setState({ combatants: [], tokens: [], maps: [], activeMapId: null, log: [] }); });
  it("alternar oculto, y se descubre al verlo un jugador con visión", () => {
    const stop = startVision();
    const s = useBattle.getState();
    s.addCombatant({ name: "Okombo", kind: "pc", initiative: 10, hp: 20, maxHp: 20, tempHp: 0, ac: 14 } as never);
    s.addCombatant({ name: "Ogro", kind: "enemy", initiative: 5, hp: 30, maxHp: 30, tempHp: 0, ac: 12, hidden: true } as never);
    const [pc, ogre] = useBattle.getState().combatants;
    expect(ogre.hidden).toBe(true);
    useBattle.setState({ maps: [base({ id: "m1", fogEnabled: true })], activeMapId: "m1" });
    s.placeToken(pc.id, "m1", { x: 0.05, y: 0.05 });
    s.placeToken(ogre.id, "m1", { x: 0.95, y: 0.95 });
    useBattle.getState().setVision("m1", 3);
    expect(useBattle.getState().combatants[1].hidden).toBe(true);        // lejos: sigue oculto
    const tok = useBattle.getState().tokens.find((t) => t.combatantId === pc.id)!;
    useBattle.getState().moveToken(tok.id, 0.9, 0.9);                    // el jugador se acerca
    expect(useBattle.getState().combatants[1].hidden).toBeUndefined();   // descubierto
    expect(useBattle.getState().log[0].text).toContain("Ogro");
    useBattle.getState().toggleHidden(ogre.id);
    expect(useBattle.getState().combatants[1].hidden).toBe(true);
    useBattle.getState().toggleHidden(ogre.id);
    expect(useBattle.getState().combatants[1].hidden).toBeUndefined();
    stop();
  });
  it("un jugador oculto nunca se descubre solo y sin visión no se descubre", () => {
    const stop = startVision();
    const s = useBattle.getState();
    s.addCombatant({ name: "Okombo", kind: "pc", initiative: 10, hp: 20, maxHp: 20, tempHp: 0, ac: 14 } as never);
    s.addCombatant({ name: "Ogro", kind: "enemy", initiative: 5, hp: 30, maxHp: 30, tempHp: 0, ac: 12, hidden: true } as never);
    const [pc, ogre] = useBattle.getState().combatants;
    useBattle.setState({ maps: [base({ id: "m1", fogEnabled: true })], activeMapId: "m1" });
    s.placeToken(pc.id, "m1", { x: 0.5, y: 0.5 });
    s.placeToken(ogre.id, "m1", { x: 0.5, y: 0.5 });
    expect(useBattle.getState().combatants[1].hidden).toBe(true);        // sin visión activada
    stop();
  });
});
