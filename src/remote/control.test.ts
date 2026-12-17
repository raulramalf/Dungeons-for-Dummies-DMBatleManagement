import { describe, expect, it } from "vitest";
import { MAX_STEP, checkClaim, checkMove, type PlayState } from "./control";
import { emptyTerrain, idx, WALL } from "../state/terrain";
import type { Combatant, MapDef } from "../state/types";

const pc = (id: string, hp = 10, kind: Combatant["kind"] = "pc"): Combatant => ({ id, name: id, kind, initiative: 10, hp, maxHp: 10, tempHp: 0, ac: 12, conditions: [], revealed: true } as unknown as Combatant);
const map = (over: Partial<MapDef> = {}): MapDef => ({ id: "m", name: "M", imageKey: null, cols: 20, rows: 20, showGrid: true, fogEnabled: false, revealed: [], unit: "m", cellDist: 1.5, diagonal: "simple", ...over });
const state = (over: Partial<PlayState> = {}): PlayState => ({
  combatants: [pc("a"), pc("b"), pc("orco", 10, "enemy")], maps: [map()], activeMapId: "m", started: false, turnIndex: 0,
  tokens: [{ id: "ta", mapId: "m", combatantId: "a", x: 0.275, y: 0.525 }], ...over,   // casilla (5,10)
});
const wallAt = (cells: [number, number][]): MapDef => {
  const t = emptyTerrain(20, 20, 2);
  for (const [x, y] of cells) t.mat[idx(20, x, y)] = WALL;
  return map({ terrain: t });
};
const cx = (x: number) => (x + 0.5) / 20;

describe("quedarse con un personaje", () => {
  it("solo personajes de jugador, que existan y que nadie más lleve", () => {
    const s = state();
    expect(checkClaim(s, new Map(), 1, "a")).toBeNull();
    expect(checkClaim(s, new Map(), 1, "orco")).toMatch(/jugador/);
    expect(checkClaim(s, new Map(), 1, "nadie")).toMatch(/ya no está/);
    expect(checkClaim(s, new Map(), 1, 42)).toMatch(/no válido/);
    expect(checkClaim(s, new Map([[2, "a"]]), 1, "a")).toMatch(/Otro jugador/);
    expect(checkClaim(s, new Map([[1, "a"]]), 1, "a")).toBeNull();      // el mismo dispositivo puede repetir
  });
});

describe("mover la ficha propia", () => {
  it("avanza hasta el centro de la casilla pedida", () => {
    const r = checkMove(state(), "a", "free", cx(8) + 0.01, cx(10));
    expect(r).toMatchObject({ ok: true, tokenId: "ta", stopped: false });
    if (r.ok) { expect(r.x).toBeCloseTo(cx(8)); expect(r.y).toBeCloseTo(cx(10)); }
  });

  it("sin personaje, ficha o mapa no hay movimiento", () => {
    expect(checkMove(state(), null, "free", 0.5, 0.5)).toMatchObject({ ok: false, why: expect.stringMatching(/Elige/) });
    expect(checkMove(state({ tokens: [] }), "a", "free", 0.5, 0.5)).toMatchObject({ ok: false, why: expect.stringMatching(/no está en el mapa/) });
    expect(checkMove(state({ activeMapId: null }), "a", "free", 0.5, 0.5)).toMatchObject({ ok: false, why: expect.stringMatching(/mapa/) });
    expect(checkMove(state({ combatants: [] }), "a", "free", 0.5, 0.5)).toMatchObject({ ok: false });
  });

  it("rechaza posiciones que no son números", () => {
    for (const bad of [Number.NaN, Infinity, "0.5", null, undefined, {}]) {
      expect(checkMove(state(), "a", "free", bad, 0.5)).toMatchObject({ ok: false });
    }
  });

  it("fuera del mapa se queda en el borde", () => {
    const r = checkMove(state(), "a", "free", 5, -3);
    expect(r.ok && r.x).toBeCloseTo(cx(19));
    expect(r.ok && r.y).toBeCloseTo(cx(0));
  });

  it("bloqueado: nadie se mueve", () => {
    expect(checkMove(state(), "a", "locked", 0.5, 0.5)).toMatchObject({ ok: false, why: expect.stringMatching(/bloqueado/) });
  });

  it("solo en su turno: fuera de combate es libre, en combate solo quien tiene el turno", () => {
    expect(checkMove(state({ started: false }), "a", "turn", cx(7), cx(10)).ok).toBe(true);
    const enCombate = state({ started: true, turnIndex: 1 });          // le toca a «b»
    expect(checkMove(enCombate, "a", "turn", cx(7), cx(10))).toMatchObject({ ok: false, why: expect.stringMatching(/turno/) });
    expect(checkMove(state({ started: true, turnIndex: 0 }), "a", "turn", cx(7), cx(10)).ok).toBe(true);
    expect(checkMove(enCombate, "a", "free", cx(7), cx(10)).ok).toBe(true);   // «libre» no mira el turno
  });

  it("un personaje caído no se mueve", () => {
    expect(checkMove(state({ combatants: [pc("a", 0)] }), "a", "free", 0.5, 0.5)).toMatchObject({ ok: false, why: expect.stringMatching(/caído/) });
  });

  it("se detiene ante un muro y nunca lo atraviesa", () => {
    const s = state({ maps: [wallAt([[8, 10]])] });
    const r = checkMove(s, "a", "free", cx(12), cx(10));
    expect(r).toMatchObject({ ok: true, stopped: true });
    expect(r.ok && r.x).toBeCloseTo(cx(7));                            // la casilla anterior al muro
    const pegado = state({ maps: [wallAt([[6, 10]])] });
    expect(checkMove(pegado, "a", "free", cx(12), cx(10))).toMatchObject({ ok: false, why: expect.stringMatching(/muro/) });
  });

  it("tampoco cruza un muro en diagonal", () => {
    const s = state({ maps: [wallAt([[6, 9], [6, 10], [6, 11], [7, 9], [7, 10], [7, 11]])] });
    const r = checkMove(s, "a", "free", cx(10), cx(8));
    expect(!r.ok || r.x < cx(6)).toBe(true);
  });

  it("no avanza más de MAX_STEP casillas de una vez", () => {
    const grande = map({ cols: 100, rows: 100 });
    const s = state({ maps: [grande], tokens: [{ id: "ta", mapId: "m", combatantId: "a", x: 0.005, y: 0.505 }] });
    const r = checkMove(s, "a", "free", 0.995, 0.505);
    expect(r).toMatchObject({ ok: true, stopped: true });
    expect(r.ok && Math.round(r.x * 100 - 0.5)).toBe(MAX_STEP);
  });

  it("pedir la casilla en la que ya está no mueve nada", () => {
    expect(checkMove(state(), "a", "free", cx(5), cx(10))).toMatchObject({ ok: false });
  });
  it("soltarla en su casilla no avisa de nada; un muro sí", () => {
    // La ficha de la prueba no está centrada en su casilla: ya está en (5,10), pero «move» sí hay que recolocarla.
    const centred = state({ tokens: [{ id: "ta", mapId: "m", combatantId: "a", x: cx(5), y: cx(10) }] });
    expect(checkMove(centred, "a", "free", cx(5), cx(10))).toEqual({ ok: false, why: "" });
    const blocked = state({ maps: [wallAt([[6, 10]])], tokens: [{ id: "ta", mapId: "m", combatantId: "a", x: cx(5), y: cx(10) }] });
    expect(checkMove(blocked, "a", "free", cx(9), cx(10))).toEqual({ ok: false, why: "Un muro te lo impide." });
  });
});

describe("movimiento limitado en su turno", () => {
  // Velocidad 30 pies = 6 casillas de 1,5 m. Está en la casilla (5,10).
  it("no pasa de lo que le queda", () => {
    const r = checkMove(state({ started: true, turnIndex: 0 }), "a", "turn", cx(15), cx(10));
    expect(r).toMatchObject({ ok: true, x: cx(11), tired: true });
  });
  it("descuenta lo ya recorrido", () => {
    const yaMovido = state({ started: true, turnIndex: 0, combatants: [{ ...pc("a"), turn: { action: false, bonus: false, reaction: false, moved: 20, dash: false } } as Combatant, pc("b")] });
    expect(checkMove(yaMovido, "a", "turn", cx(15), cx(10))).toMatchObject({ ok: true, x: cx(7), tired: true });
  });
  it("sin movimiento no se mueve", () => {
    const agotado = state({ started: true, turnIndex: 0, combatants: [{ ...pc("a"), turn: { action: false, bonus: false, reaction: false, moved: 30, dash: false } } as Combatant, pc("b")] });
    expect(checkMove(agotado, "a", "turn", cx(7), cx(10))).toMatchObject({ ok: false, why: expect.stringMatching(/gastado/) });
  });
  it("«Libre» y fuera de combate no lo limitan", () => {
    expect(checkMove(state({ started: true, turnIndex: 0 }), "a", "free", cx(15), cx(10))).toMatchObject({ ok: true, x: cx(15) });
    expect(checkMove(state({ started: false }), "a", "turn", cx(15), cx(10))).toMatchObject({ ok: true, x: cx(15) });
  });
});
