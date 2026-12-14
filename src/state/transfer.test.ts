import { describe, expect, it } from "vitest";
import { buildExport, ImportError, parseImport, remapImageKeys, type ExportSource } from "./transfer";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

const src = (): ExportSource => ({
  combatants: [
    { id: "c1", name: "Thordak", kind: "pc", initiative: 18, hp: 20, maxHp: 34, tempHp: 0, ac: 17, conditions: ["Envenenado"], revealed: true, imageKey: "portrait-a" },
    { id: "c2", name: "Goblin", kind: "enemy", initiative: 12, hp: 7, maxHp: 7, tempHp: 0, ac: 13, conditions: [], revealed: false, imageKey: null },
  ],
  turnIndex: 1, round: 3, started: true, log: [{ id: "l1", round: 2, text: "Algo pasó" }],
  narration: { title: "Emboscada", text: "Salen del bosque" },
  maps: [{ id: "m1", name: "Mazmorra", imageKey: "map-a", cols: 10, rows: 8, showGrid: true, fogEnabled: true, revealed: ["0,0", "3,2"], unit: "m", cellDist: 1.5, diagonal: "simple" }],
  activeMapId: "m1",
  tokens: [{ id: "t1", mapId: "m1", combatantId: "c1", x: 0.25, y: 0.5 }],
  templates: [{ id: "p1", mapId: "m1", shape: "cone", name: "Cono de frío", size: 18, width: 1.5, x: 0.5, y: 0.5, angle: 45, color: "#7fc8ff" }],
});
const imgs = { "portrait-a": PNG, "map-a": PNG, "huerfana": PNG };
const roundtrip = (scope: "all" | "maps" | "battle") => parseImport(JSON.stringify(buildExport(src(), scope, imgs)));

describe("exportar / importar", () => {
  it("ida y vuelta completa conserva combatientes, mapas, fichas y plantillas", () => {
    const { data, summary } = roundtrip("all");
    expect(summary).toEqual({ combatants: 2, maps: 1, tokens: 1, templates: 1, images: 2 });
    expect(data.battle!.combatants.map((c) => c.name)).toEqual(["Thordak", "Goblin"]);
    expect(data.battle!.turnIndex).toBe(1);               // el turno sigue siendo del goblin
    expect(data.battle!.combatants[1].revealed).toBe(false);
    expect(data.maps![0].revealed).toEqual(["0,0", "3,2"]);
    expect(data.battle!.templates[0]).toMatchObject({ shape: "cone", angle: 45 });
  });

  it("solo mapas: sin batalla; solo batalla: sin mapas ni fichas, y solo las imágenes que usa", () => {
    const m = roundtrip("maps");
    expect(m.data.battle).toBeUndefined();
    expect(Object.keys(m.images)).toEqual(["map-a"]);
    const b = roundtrip("battle");
    expect(b.data.maps).toBeUndefined();
    expect(b.data.battle!.tokens).toHaveLength(0);
    expect(Object.keys(b.images)).toEqual(["portrait-a"]);
  });

  it("rechaza archivos ajenos, rotos o de versión futura", () => {
    expect(() => parseImport("no es json")).toThrow(ImportError);
    expect(() => parseImport(JSON.stringify({ app: "otra", version: 1, maps: [] }))).toThrow(/No es un archivo/);
    expect(() => parseImport(JSON.stringify({ app: "dfd-battle", version: 99, maps: [] }))).toThrow(/versión más nueva/);
    expect(() => parseImport(JSON.stringify({ app: "dfd-battle", version: 1 }))).toThrow(/ni mapas/);
  });

  it("sanea datos hostiles: rangos, tipos, SVG y referencias inexistentes", () => {
    const evil = {
      app: "dfd-battle", version: 1,
      images: { a: "data:image/svg+xml;base64,PHN2Zz4=", b: "javascript:alert(1)", c: PNG },
      maps: [{ id: "m1", name: "<img src=x onerror=1>", imageKey: "a", cols: 9999, rows: -5, revealed: ["99,99", "1,1", "x"], unit: "km", cellDist: -3 }, { id: "m1" }, "basura"],
      battle: {
        combatants: [{ id: "c1", name: "A", kind: "dragon", hp: 9999, maxHp: 10, initiative: 1e9, conditions: ["Hackeado", "Cegado"], imageKey: "c" }, null, 7],
        tokens: [
          { mapId: "m1", combatantId: "c1", x: 50, y: -2 },
          { mapId: "m1", combatantId: "c1" },            // duplicada
          { mapId: "nope", combatantId: "c1" },          // mapa inexistente
          { mapId: "m1", combatantId: "fantasma" },      // combatiente inexistente
        ],
        templates: [{ mapId: "m1", shape: "tornado", color: "rojo", angle: -90, size: 1e9 }],
      },
    };
    const { data, images } = parseImport(JSON.stringify(evil));
    expect(Object.keys(images)).toEqual(["c"]);                    // sin SVG ni javascript:
    const m = data.maps![0];
    expect(data.maps).toHaveLength(1);                             // id duplicado y basura fuera
    expect(m).toMatchObject({ cols: 80, rows: 4, unit: "m", imageKey: null });
    expect(m.cellDist).toBeGreaterThan(0);
    expect(m.revealed).toEqual(["1,1"]);
    const c = data.battle!.combatants[0];
    expect(c).toMatchObject({ kind: "enemy", maxHp: 10, hp: 10, initiative: 99, conditions: ["Cegado"], imageKey: "c" });
    expect(data.battle!.tokens).toEqual([expect.objectContaining({ x: 1, y: 0 })]);
    expect(data.battle!.templates[0]).toMatchObject({ shape: "sphere", color: "#ff7a3d", angle: 270 });
    expect(data.battle!.templates[0].size).toBeLessThanOrEqual(10000);
  });

  it("ordena por iniciativa aunque el archivo no lo esté, sin perder el turno activo", () => {
    const s = src();
    s.combatants = [s.combatants[1], s.combatants[0]]; // desordenado: goblin(12), thordak(18)
    s.turnIndex = 0;                                    // turno del goblin
    const { data } = parseImport(JSON.stringify(buildExport(s, "battle", imgs)));
    expect(data.battle!.combatants.map((c) => c.name)).toEqual(["Thordak", "Goblin"]);
    expect(data.battle!.combatants[data.battle!.turnIndex].name).toBe("Goblin");
  });

  it("remapImageKeys deja sin imagen lo que no se pudo restaurar", () => {
    const { data } = roundtrip("all");
    const r = remapImageKeys(data, { "map-a": "map-NUEVA" });
    expect(r.maps![0].imageKey).toBe("map-NUEVA");
    expect(r.battle!.combatants[0].imageKey).toBeNull();
  });
});
