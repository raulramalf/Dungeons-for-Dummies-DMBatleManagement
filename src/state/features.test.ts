import { describe, expect, it } from "vitest";
import { defaultFeatureName, featureAt, fitRect, hasLength, mapFeatures, MAX_FEATURES, placeRect } from "./features";
import { useBattle } from "./store";
import type { Feature } from "./types";

const S = () => useBattle.getState();
const mk = (extra: object = {}) => S().addMap({ name: "t", imageKey: null, cols: 10, rows: 8, ...extra });
const get = (id: string) => S().maps.find((m) => m.id === id)!;

describe("rectángulos de objetos", () => {
  it("trampilla y cofre son siempre de 1×1; puerta y reja son una tira de 1 × largo", () => {
    expect(fitRect("chest", 3, 3, 4, 2, 10, 8)).toEqual({ x: 3, y: 3, w: 1, h: 1 });
    expect(fitRect("trapdoor", 3, 3, 9, 9, 10, 8)).toEqual({ x: 3, y: 3, w: 1, h: 1 });
    expect(fitRect("door", 2, 2, 3, 1, 10, 8)).toEqual({ x: 2, y: 2, w: 3, h: 1 });
    expect(fitRect("gate", 2, 2, 1, 4, 10, 8)).toEqual({ x: 2, y: 2, w: 1, h: 4 });
    expect(fitRect("door", 2, 2, 3, 3, 10, 8)).toEqual({ x: 2, y: 2, w: 3, h: 1 }); // dos lados largos: gana el ancho
    expect([hasLength("door"), hasLength("gate"), hasLength("chest"), hasLength("trapdoor")]).toEqual([true, true, false, false]);
  });

  it("se ajusta al tablero: no sale por ningún lado y el largo se acota", () => {
    expect(fitRect("door", 9, 7, 3, 1, 10, 8)).toEqual({ x: 7, y: 7, w: 3, h: 1 });
    expect(fitRect("chest", -5, 99, 1, 1, 10, 8)).toEqual({ x: 0, y: 7, w: 1, h: 1 });
    expect(fitRect("door", 0, 0, 500, 1, 10, 8).w).toBeLessThanOrEqual(8);
    expect(fitRect("gate", 0, 0, 1, 500, 10, 8).h).toBeLessThanOrEqual(8);
    expect(fitRect("door", NaN, NaN, NaN, NaN, 10, 8)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it("colocar centra el objeto en el punto pulsado", () => {
    expect(placeRect("door", 5.5, 4.5, 3, false, 10, 8)).toEqual({ x: 4, y: 4, w: 3, h: 1 });
    expect(placeRect("gate", 5.5, 4.5, 3, true, 10, 8)).toEqual({ x: 5, y: 3, w: 1, h: 3 });
    expect(placeRect("chest", 5.5, 4.5, 3, false, 10, 8)).toEqual({ x: 5, y: 4, w: 1, h: 1 }); // el largo no cuenta
  });

  it("featureAt devuelve el de más arriba y nombra sin repetir", () => {
    const fs: Feature[] = [
      { id: "a", kind: "door", name: "Puerta 1", x: 2, y: 2, w: 2, h: 1 },
      { id: "b", kind: "chest", name: "Cofre 1", x: 2, y: 2, w: 1, h: 1 },
    ];
    expect(featureAt(fs, 2.5, 2.5)?.id).toBe("b");
    expect(featureAt(fs, 3.5, 2.5)?.id).toBe("a");
    expect(featureAt(fs, 7, 7)).toBeNull();
    expect(defaultFeatureName("door", fs)).toBe("Puerta 2");
    expect(defaultFeatureName("gate", fs)).toBe("Reja 1");
  });
});

describe("objetos propios en el estado", () => {
  it("se añaden a cualquier mapa (también sin ejemplo), con nombre por defecto y recortados al tablero", () => {
    const id = mk();
    const f1 = S().addFeature(id, { kind: "door", name: "  ", x: 8, y: 7, w: 4, h: 1 })!;
    expect(f1).toMatch(/^c-/);
    expect(get(id).features).toEqual([{ id: f1, kind: "door", name: "Puerta", x: 6, y: 7, w: 4, h: 1 }]);
    expect(mapFeatures(get(id)).map((f) => f.id)).toEqual([f1]);
  });

  it("se suman a los del mapa de ejemplo", () => {
    const id = mk({ sample: "dungeon" });
    const c = S().addFeature(id, { kind: "chest", name: "Mi cofre", x: 1, y: 1, w: 1, h: 1 })!;
    const all = mapFeatures(get(id));
    expect(all.length).toBeGreaterThan(6);
    expect(all.at(-1)!.id).toBe(c);
  });

  it("se mueven, renombran y borran; los del ejemplo no se tocan", () => {
    const id = mk({ sample: "dungeon" });
    const c = S().addFeature(id, { kind: "gate", name: "Reja", x: 1, y: 1, w: 1, h: 3 })!;
    S().updateFeature(id, c, { x: 5, y: 2, name: "Reja del sótano" });
    expect(get(id).features![0]).toMatchObject({ x: 5, y: 2, w: 1, h: 3, name: "Reja del sótano" });
    S().updateFeature(id, c, { name: "   " }); // un nombre vacío no lo borra
    expect(get(id).features![0].name).toBe("Reja del sótano");
    S().updateFeature(id, "puerta-sur", { x: 0, y: 0 }); // es del ejemplo: ignorado
    expect(get(id).features!.length).toBe(1);
    S().toggleFeature(id, c);
    expect(get(id).open).toContain(c);
    S().removeFeature(id, c);
    expect(get(id).features).toEqual([]);
    expect(get(id).open ?? []).not.toContain(c);
  });

  it("límite por mapa, tipo inválido y mapa inexistente", () => {
    const id = mk();
    for (let i = 0; i < MAX_FEATURES; i++) expect(S().addFeature(id, { kind: "chest", name: `c${i}`, x: i % 10, y: 0, w: 1, h: 1 })).not.toBeNull();
    expect(S().addFeature(id, { kind: "chest", name: "uno más", x: 0, y: 0, w: 1, h: 1 })).toBeNull();
    expect(S().addFeature("no-existe", { kind: "door", name: "x", x: 0, y: 0, w: 1, h: 1 })).toBeNull();
    const id2 = mk();
    expect(S().addFeature(id2, { kind: "boom" as never, name: "x", x: 0, y: 0, w: 1, h: 1 })).toBeNull();
  });

  it("al achicar el tablero se ajustan; vaciar quita solo los propios y su estado abierto", () => {
    const id = mk({ sample: "dungeon" });
    const c = S().addFeature(id, { kind: "door", name: "Puerta", x: 6, y: 5, w: 4, h: 1 })!;
    S().toggleFeature(id, c); S().toggleFeature(id, "puerta-sur");
    S().updateMap(id, { cols: 6, rows: 6 });
    expect(get(id).features![0]).toMatchObject({ x: 2, y: 5, w: 4, h: 1 });
    S().clearFeatures(id);
    expect(get(id).features).toEqual([]);
    expect(get(id).open).toEqual(["puerta-sur"]);
  });
});
