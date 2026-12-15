import { describe, expect, it } from "vitest";
import { adjKey, cleanAdj, isDefaultAdj, DEFAULT_ADJ } from "./imageAdjust";

describe("ajustes de la imagen del mapa", () => {
  it("lo que no cambia nada se descarta", () => {
    expect(cleanAdj(undefined)).toBeUndefined();
    expect(cleanAdj(DEFAULT_ADJ)).toBeUndefined();
    expect(cleanAdj("x")).toBeUndefined();
    expect(cleanAdj([1, 2])).toBeUndefined();
    expect(isDefaultAdj(undefined)).toBe(true);
    expect(adjKey(undefined)).toBe("");
  });

  it("acota giro, desplazamiento, zoom y brillo (un archivo hostil no se sale de rango)", () => {
    const a = cleanAdj({ rot: 7, dx: 9999, dy: -9999, zoom: 99, bright: 0 })!;
    expect(a).toEqual({ rot: 3, dx: 100, dy: -100, zoom: 4, bright: 0.3 });
    expect(cleanAdj({ rot: -1, zoom: 0.001 })).toMatchObject({ rot: 3, zoom: 0.25 });
    expect(cleanAdj({ rot: "a", dx: NaN, dy: Infinity, zoom: "2", bright: null, extra: 1 })).toBeUndefined();
  });

  it("la clave cambia cuando cambia cualquier ajuste", () => {
    const base = { rot: 1 as const, dx: 1, dy: 2, zoom: 1.5, bright: 1.2 };
    const keys = new Set([adjKey(base), adjKey({ ...base, rot: 2 }), adjKey({ ...base, dx: 2 }), adjKey({ ...base, zoom: 2 }), adjKey({ ...base, bright: 0.8 })]);
    expect(keys.size).toBe(5);
  });
});

import { beforeEach } from "vitest";
import { useBattle } from "./store";
import { buildExport, parseImport, type ExportSource } from "./transfer";

describe("mapa de imagen editable", () => {
  beforeEach(() => { useBattle.getState().resetBattle(); });

  it("convierte un mapa de imagen o un tablero vacío: suelo editable y, si hay imagen, plantilla", () => {
    const s = useBattle.getState();
    const img = s.addMap({ name: "Cripta", imageKey: "map-x", cols: 6, rows: 4 });
    const blank = s.addMap({ name: "Vacío", imageKey: null, cols: 6, rows: 4 });
    useBattle.getState().traceImageMap(img);
    useBattle.getState().traceImageMap(blank);
    const m = (id: string) => useBattle.getState().maps.find((x) => x.id === id)!;
    expect(m(img).terrain?.mat).toHaveLength(24);
    expect(new Set(m(img).terrain!.mat)).toEqual(new Set([2]));
    expect(m(img).imageKey).toBe("map-x");
    expect(m(img).underlay).toBe(0.5);
    expect(m(blank).terrain?.mat).toHaveLength(24);       // un tablero vacío también se convierte, pero sin plantilla
    expect(m(blank).underlay).toBeUndefined();
    const before = m(img).terrain;
    useBattle.getState().traceImageMap(img);              // ya editable: no se rehace
    expect(m(img).terrain).toBe(before);
  });

  it("se puede volver a la imagen: quita lo pintado y conserva fichas y objetos; un tablero vacío no vuelve", () => {
    const img = useBattle.getState().addMap({ name: "Cripta", imageKey: "map-x", cols: 6, rows: 4 });
    const blank = useBattle.getState().addMap({ name: "Vacío", imageKey: null, cols: 6, rows: 4 });
    for (const id of [img, blank]) useBattle.getState().traceImageMap(id);
    useBattle.getState().addFeature(img, { kind: "door", name: "Puerta", x: 1, y: 1, w: 1, h: 1 });
    useBattle.getState().untraceMap(img);
    useBattle.getState().untraceMap(blank);
    const m = (id: string) => useBattle.getState().maps.find((x) => x.id === id)!;
    expect(m(img).terrain).toBeUndefined();
    expect(m(img).underlay).toBeUndefined();
    expect(m(img).imageKey).toBe("map-x");
    expect(m(img).features).toHaveLength(1);
    expect(m(blank).terrain).toBeDefined();              // sin imagen no hay a qué volver
  });

  it("los ajustes y la plantilla viajan en el archivo y un archivo hostil se acota", () => {
    const b = useBattle.getState();
    b.addMap({ name: "Cripta", imageKey: "map-x", cols: 6, rows: 4 });
    const id = useBattle.getState().maps[0].id;
    useBattle.getState().updateMap(id, { imgAdj: { rot: 1, dx: 1.5, dy: -0.5, zoom: 1.2, bright: 0.8 } });
    useBattle.getState().traceImageMap(id);
    const st = useBattle.getState();
    const src = { combatants: [], turnIndex: 0, round: 1, started: false, log: [], narration: { title: "", text: "" }, maps: st.maps, activeMapId: id, tokens: [], templates: [] } as unknown as ExportSource;
    const file = buildExport(src, "maps", { "map-x": "data:image/png;base64,iVBORw0KGgo=" });
    const ok = parseImport(JSON.stringify(file)).data.maps![0];
    expect(ok.imgAdj).toEqual({ rot: 1, dx: 1.5, dy: -0.5, zoom: 1.2, bright: 0.8 });
    expect(ok.underlay).toBe(0.5);
    const hostile = JSON.parse(JSON.stringify(file)); hostile.maps[0].imgAdj = { rot: 99, dx: 1e9, zoom: -5, bright: 50 }; hostile.maps[0].underlay = 7;
    const bad = parseImport(JSON.stringify(hostile)).data.maps![0];
    expect(bad.imgAdj).toEqual({ rot: 3, dx: 100, dy: 0, zoom: 0.25, bright: 1.7 });
    expect(bad.underlay).toBe(1);
  });
});
