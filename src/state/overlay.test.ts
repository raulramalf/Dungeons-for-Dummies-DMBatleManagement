import { beforeEach, describe, expect, it } from "vitest";
import { useBattle } from "./store";
import { blocksSight, visibleCells } from "./vision";
import { buildExport, parseImport, type ExportSource } from "./transfer";
import { VOID, WALL, WALL_HEIGHT, idx, patchTerrain } from "./terrain";
import { nearestFreeCell } from "./floors";
import { checkMove, type PlayState } from "../remote/control";
import type { Combatant, MapDef } from "./types";

const S = () => useBattle.getState();
const get = (id: string) => S().maps.find((m) => m.id === id)!;

describe("dibujar sobre la imagen", () => {
  beforeEach(() => { S().resetBattle(); });

  it("solo vale en mapas de imagen: crea terreno vacío y conserva la imagen sin plantilla", () => {
    const img = S().addMap({ name: "Cripta", imageKey: "map-x", cols: 8, rows: 6 });
    const blank = S().addMap({ name: "Vacío", imageKey: null, cols: 8, rows: 6 });
    S().drawOnImage(img); S().drawOnImage(blank);
    expect(get(img).overlay).toBe(true);
    expect(get(img).imageKey).toBe("map-x");
    expect(new Set(get(img).terrain!.mat)).toEqual(new Set([VOID]));
    expect(get(img).underlay).toBeUndefined();
    expect(get(blank).terrain).toBeUndefined();         // un tablero sin imagen no tiene nada sobre lo que dibujar
    expect(get(blank).overlay).toBeUndefined();
  });

  it("no se repite sobre un mapa que ya es editable y «quitar el dibujo» devuelve la imagen tal cual", () => {
    const img = S().addMap({ name: "A", imageKey: "map-x", cols: 8, rows: 6 });
    S().drawOnImage(img);
    const t = patchTerrain(get(img).terrain!, [idx(8, 2, 2)], { mat: WALL, h: WALL_HEIGHT });
    S().setTerrain(img, t);
    S().drawOnImage(img);                                // ya tiene dibujo: no lo pisa
    expect(get(img).terrain!.mat[idx(8, 2, 2)]).toBe(WALL);
    S().traceImageMap(img);                              // tampoco se convierte encima
    expect(get(img).underlay).toBeUndefined();
    S().untraceMap(img);
    expect(get(img).terrain).toBeUndefined();
    expect(get(img).overlay).toBeUndefined();
    expect(get(img).imageKey).toBe("map-x");
  });

  it("sin dibujar, lo vacío es suelo libre; solo los muros tapan la vista", () => {
    const img = S().addMap({ name: "A", imageKey: "map-x", cols: 10, rows: 10 });
    S().drawOnImage(img);
    S().setTerrain(img, patchTerrain(get(img).terrain!, [idx(10, 5, 5)], { mat: WALL, h: WALL_HEIGHT }));
    const m = get(img);
    expect(blocksSight(m, 4, 5)).toBe(false);            // casilla sin dibujar: se ve y se pisa
    expect(blocksSight(m, 5, 5)).toBe(true);             // el muro dibujado
    // En un mapa de terreno normal, lo vacío sí es un hueco que tapa la vista.
    const plain: MapDef = { ...m, overlay: undefined };
    expect(blocksSight(plain, 4, 5)).toBe(true);
    const seen = visibleCells(m, 2, 5, 6).map(([x, y]) => `${x},${y}`);
    expect(seen).toContain("4,5");
    expect(seen).toContain("5,5");                       // el propio muro se ve…
    expect(seen).not.toContain("7,5");                   // …pero tapa lo que hay detrás
  });

  it("las fichas nuevas caen en una casilla libre, nunca encima de un muro", () => {
    const img = S().addMap({ name: "A", imageKey: "map-x", cols: 8, rows: 8 });
    S().drawOnImage(img);
    S().setTerrain(img, patchTerrain(get(img).terrain!, [idx(8, 4, 4)], { mat: WALL, h: WALL_HEIGHT }));
    const c = nearestFreeCell(get(img), [], 4, 4);
    expect(`${c.cx},${c.cy}`).not.toBe("4,4");
    expect(Math.abs(c.cx - 4) + Math.abs(c.cy - 4)).toBeLessThanOrEqual(2);
  });

  it("viaja en el archivo y un archivo hostil no activa el dibujo sin terreno o sin imagen", () => {
    const img = S().addMap({ name: "A", imageKey: "map-x", cols: 6, rows: 4 });
    S().drawOnImage(img);
    const st = S();
    const src = { combatants: [], turnIndex: 0, round: 1, started: false, log: [], narration: { title: "", text: "" }, maps: st.maps, activeMapId: img, tokens: [], templates: [] } as unknown as ExportSource;
    const file = buildExport(src, "maps", { "map-x": "data:image/png;base64,iVBORw0KGgo=" });
    expect(parseImport(JSON.stringify(file)).data.maps![0].overlay).toBe(true);
    const noTerrain = JSON.parse(JSON.stringify(file)); delete noTerrain.maps[0].terrain;
    expect(parseImport(JSON.stringify(noTerrain)).data.maps![0].overlay).toBeUndefined();
    const noImage = JSON.parse(JSON.stringify(file)); noImage.maps[0].imageKey = null;
    expect(parseImport(JSON.stringify(noImage)).data.maps![0].overlay).toBeUndefined();
    const weird = JSON.parse(JSON.stringify(file)); weird.maps[0].overlay = "sí";
    expect(parseImport(JSON.stringify(weird)).data.maps![0].overlay).toBeUndefined();
  });

  it("los muros dibujados frenan a un jugador y lo demás no", () => {
    const img = S().addMap({ name: "A", imageKey: "map-x", cols: 20, rows: 20 });
    S().drawOnImage(img);
    S().setTerrain(img, patchTerrain(get(img).terrain!, [idx(20, 10, 10)], { mat: WALL, h: WALL_HEIGHT }));
    const pc = { id: "a", name: "a", kind: "pc", initiative: 10, hp: 10, maxHp: 10, tempHp: 0, ac: 12, conditions: [], revealed: true } as unknown as Combatant;
    const st = { combatants: [pc], maps: [get(img)], activeMapId: img, started: false, turnIndex: 0, tokens: [{ id: "t", mapId: img, combatantId: "a", x: 5.5 / 20, y: 10.5 / 20 }] } as unknown as PlayState;
    const free = checkMove(st, "a", "free", 8.5 / 20, 10.5 / 20);
    expect(free).toMatchObject({ ok: true, stopped: false });
    const blocked = checkMove(st, "a", "free", 14.5 / 20, 10.5 / 20);
    expect(blocked).toMatchObject({ ok: true, stopped: true });
    expect((blocked as { x: number }).x * 20).toBeLessThan(10);
  });

  it("convertir en mapa editable completo conserva lo dibujado, rellena lo vacío con suelo y deja la imagen de plantilla", () => {
    const img = S().addMap({ name: "C", imageKey: "map-x", cols: 8, rows: 6 });
    S().drawOnImage(img);
    S().setTerrain(img, patchTerrain(get(img).terrain!, [idx(8, 1, 1)], { mat: WALL }));
    S().convertOverlay(img);
    const m = get(img);
    expect(m.overlay).toBeUndefined();
    expect(m.imageKey).toBe("map-x");
    expect(m.underlay).toBe(0.5);
    expect(m.terrain!.mat[idx(8, 1, 1)]).toBe(WALL);
    expect(m.terrain!.h[idx(8, 1, 1)]).toBe(WALL_HEIGHT);
    expect(m.terrain!.mat[idx(8, 0, 0)]).toBe(2);
    expect(m.terrain!.mat.includes(VOID)).toBe(false);
    S().convertOverlay(img);                                         // ya no es de dibujo: no hace nada
    expect(get(img).terrain).toEqual(m.terrain);
  });
});
