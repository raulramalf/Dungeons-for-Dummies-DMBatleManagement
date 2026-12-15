import { describe, expect, it } from "vitest";
import { CAVE_BLOBS, DEFAULT_MAPS, DUNGEON_FLOOR, FOREST_CLEARING, FOREST_PATH, forestFree, forestTrees, seeded } from "./defaultMaps";
import { useBattle } from "./store";

describe("mapas por defecto", () => {
  it("son los cuatro pedidos, con ids únicos y tamaños válidos para la app (4–80 casillas)", () => {
    expect(DEFAULT_MAPS.map((m) => m.id)).toEqual(["dungeon", "forest", "tavern", "cave"]);
    expect(new Set(DEFAULT_MAPS.map((m) => m.id)).size).toBe(4);
    for (const m of DEFAULT_MAPS) {
      expect(m.cols).toBeGreaterThanOrEqual(4); expect(m.cols).toBeLessThanOrEqual(80);
      expect(m.rows).toBeGreaterThanOrEqual(4); expect(m.rows).toBeLessThanOrEqual(80);
      expect(m.name.length).toBeGreaterThan(0); expect(typeof m.draw).toBe("function");
    }
  });

  it("la semilla fija da siempre la misma secuencia y distintas semillas dan otras", () => {
    const a = seeded(42), b = seeded(42), c = seeded(43);
    const sa = [a(), a(), a()], sb = [b(), b(), b()];
    expect(sa).toEqual(sb);
    expect(sa).not.toEqual([c(), c(), c()]);
    expect(sa.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it("la mazmorra cabe en su tablero (28×18)", () => {
    for (const [x, y, w, h] of DUNGEON_FLOOR) { expect(x).toBeGreaterThanOrEqual(0); expect(y).toBeGreaterThanOrEqual(0); expect(x + w).toBeLessThanOrEqual(28); expect(y + h).toBeLessThanOrEqual(18); }
  });

  it("las cámaras de la cueva caen dentro del tablero y son siempre las mismas", () => {
    expect(CAVE_BLOBS.length).toBeGreaterThan(20);
    expect(CAVE_BLOBS.every(([x, y, r]) => x - r > -1 && y - r > -1 && x + r < 29 && y + r < 19)).toBe(true);
  });

  it("el bosque deja despejados el claro y el camino (por ahí se mueven las fichas)", () => {
    expect(forestFree(FOREST_CLEARING.x, FOREST_CLEARING.y)).toBe(false);
    for (const [x, y] of FOREST_PATH.slice(1, -1)) expect(forestFree(x, y)).toBe(false);
    expect(forestFree(1, 1)).toBe(true); // una esquina: bosque
  });

  const get = (id: string) => DEFAULT_MAPS.find((m) => m.id === id)!;
  const key = ([x, y]: [number, number]) => `${x},${y}`;

  it("las salas caben en el tablero, no están vacías y no se solapan", () => {
    for (const m of DEFAULT_MAPS) {
      const rooms = m.rooms();
      expect(rooms.length, m.id).toBeGreaterThanOrEqual(2);
      expect(new Set(rooms.map((r) => r.id)).size, m.id).toBe(rooms.length);
      const seen = new Set<string>();
      for (const r of rooms) {
        expect(r.cells.length, `${m.id}/${r.id}`).toBeGreaterThan(0);
        for (const c of r.cells) {
          expect(c[0] >= 0 && c[0] < m.cols && c[1] >= 0 && c[1] < m.rows, `${m.id}/${r.id} fuera`).toBe(true);
          expect(seen.has(key(c)), `${m.id}: casilla ${key(c)} en dos salas`).toBe(false);
          seen.add(key(c));
        }
      }
    }
  });

  it("los muros de la mazmorra y la cueva no pisan el suelo; los de la taberna rodean el salón dejando la puerta", () => {
    for (const id of ["dungeon", "cave"]) {
      const m = get(id), floor = new Set(m.rooms().flatMap((r) => r.cells.map(key)));
      const pieces = m.walls();
      expect(pieces.length).toBeGreaterThan(10);
      for (const w of pieces) {
        if (w.kind !== "box") continue;
        for (let i = 0; i < w.w; i++) expect(floor.has(`${w.x + i},${w.y}`), `${id}: muro sobre suelo en ${w.x + i},${w.y}`).toBe(false);
      }
    }
    const tav = get("tavern").walls().filter((w) => w.kind === "box" && w.height > 1);
    const bottom = tav.filter((w) => w.kind === "box" && w.y === 15) as { x: number; w: number }[];
    expect(bottom.length).toBe(2); // dos tramos: la puerta (x 11–12) queda libre
    expect(bottom[0].x + bottom[0].w).toBeLessThanOrEqual(11); expect(bottom[1].x).toBeGreaterThanOrEqual(13);
  });

  it("todo cabe en el tablero y las piezas son siempre las mismas", () => {
    for (const m of DEFAULT_MAPS) {
      const a = m.walls(), b = m.walls();
      expect(a).toEqual(b);
      for (const w of a) {
        if (w.kind === "box") { expect(w.x).toBeGreaterThanOrEqual(0); expect(w.y).toBeGreaterThanOrEqual(0); expect(w.x + w.w).toBeLessThanOrEqual(m.cols); expect(w.y + w.h).toBeLessThanOrEqual(m.rows); expect(w.height).toBeGreaterThan(0); }
        else { expect(w.x).toBeGreaterThan(0); expect(w.x).toBeLessThan(m.cols); expect(w.y).toBeGreaterThan(0); expect(w.y).toBeLessThan(m.rows); expect(w.r).toBeGreaterThan(0); }
      }
    }
  });

  it("los árboles 3D son los mismos que los de la imagen y dejan libres el claro y el camino", () => {
    const trees = forestTrees();
    expect(trees.length).toBeGreaterThan(40);
    expect(trees).toEqual(forestTrees());
    expect(trees.every(([x, y]) => forestFree(x, y))).toBe(true);
    expect(get("forest").walls().filter((w) => w.kind === "tree").length).toBe(trees.length);
  });
});

describe("ocultar y revelar salas", () => {
  const setup = () => {
    const id = useBattle.getState().addMap({ name: "t", imageKey: null, cols: 10, rows: 8, sample: "dungeon" });
    const m = () => useBattle.getState().maps.find((x) => x.id === id)!;
    return { id, m };
  };

  it("ocultar con la niebla apagada la enciende con todo lo demás visible", () => {
    const { id, m } = setup();
    expect(m().sample).toBe("dungeon");
    const room = ["2,2", "3,2", "2,3"];
    useBattle.getState().setRoomVisible(id, room, false);
    expect(m().fogEnabled).toBe(true);
    expect(m().revealed.length).toBe(80 - 3);
    for (const k of room) expect(m().revealed).not.toContain(k);
    expect(m().revealed).toContain("0,0");
  });

  it("revelar la sala la devuelve, y revelar sin niebla no cambia nada", () => {
    const { id, m } = setup();
    const before = m();
    useBattle.getState().setRoomVisible(id, ["1,1"], true);
    expect(m()).toBe(before); // sin niebla ya se ve todo
    useBattle.getState().setRoomVisible(id, ["1,1", "1,2"], false);
    useBattle.getState().setRoomVisible(id, ["1,1", "1,2"], true);
    expect(m().revealed).toContain("1,1"); expect(m().revealed).toContain("1,2"); expect(m().revealed.length).toBe(80);
  });

  it("ignora casillas fuera del mapa", () => {
    const { id, m } = setup();
    useBattle.getState().setRoomVisible(id, ["99,99", "0,0"], false);
    expect(m().revealed).not.toContain("99,99"); expect(m().revealed).not.toContain("0,0");
  });
});
