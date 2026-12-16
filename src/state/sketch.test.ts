import { beforeEach, describe, expect, it } from "vitest";
import { MAX_PER_OWNER, MAX_POINTS, cleanStroke, useSketch, withStroke, type Stroke } from "./sketch";

const mk = (owner: string, id: string): Stroke => ({ id, mapId: "m", owner, color: "#ffffff", w: 4, pts: [0, 0, 1, 1] });

describe("dibujos a pincel", () => {
  beforeEach(() => useSketch.setState({ strokes: [], enabled: true }));

  it("valida lo que manda un dispositivo", () => {
    expect(cleanStroke({ mapId: "m", pts: [0.1, 0.2, 0.3, 0.4], color: "#E5504D", w: 6 }, "d1", "s1")).toEqual({ id: "s1", mapId: "m", owner: "d1", color: "#e5504d", w: 6, pts: [0.1, 0.2, 0.3, 0.4] });
    expect(cleanStroke(null, "d", "s")).toBeNull();
    expect(cleanStroke({ mapId: "m", pts: [0.1, 0.2] }, "d", "s")).toBeNull();                 // un solo punto
    expect(cleanStroke({ mapId: "m", pts: [0, 0, "x", 1] }, "d", "s")).toBeNull();               // no numérico
    expect(cleanStroke({ mapId: "m", pts: [0, 0, Number.NaN, 1] }, "d", "s")).toBeNull();
    expect(cleanStroke({ pts: [0, 0, 1, 1] }, "d", "s")).toBeNull();                              // sin mapa
  });

  it("recorta lo que se sale: coordenadas 0–1, color por defecto, grosor y puntos", () => {
    const s = cleanStroke({ mapId: "m", pts: [-5, 9, 0.5, 0.5], color: "rojo", w: 999 }, "d", "s")!;
    expect(s.pts).toEqual([0, 1, 0.5, 0.5]);
    expect(s.color).toBe("#f0d27a");
    expect(s.w).toBe(12);
    const long = cleanStroke({ mapId: "m", pts: new Array((MAX_POINTS + 50) * 2).fill(0.5) }, "d", "s")!;
    expect(long.pts.length).toBe(MAX_POINTS * 2);
  });

  it("cada dueño conserva sus últimos trazos y el resto no se toca", () => {
    let list: Stroke[] = [mk("dm", "d0")];
    for (let i = 0; i < MAX_PER_OWNER + 5; i++) list = withStroke(list, mk("p1", `p${i}`));
    expect(list.filter((s) => s.owner === "p1")).toHaveLength(MAX_PER_OWNER);
    expect(list.some((s) => s.id === "d0")).toBe(true);
    expect(list.some((s) => s.id === "p0")).toBe(false);          // el más antiguo se fue
    expect(list.some((s) => s.id === `p${MAX_PER_OWNER + 4}`)).toBe(true);
  });

  it("borra lo de un dueño, el último trazo o todo", () => {
    const s = useSketch.getState();
    s.add(mk("a", "1")); s.add(mk("a", "2")); s.add(mk("b", "3"));
    useSketch.getState().undo("a");
    expect(useSketch.getState().strokes.map((x) => x.id)).toEqual(["1", "3"]);
    useSketch.getState().clear("a");
    expect(useSketch.getState().strokes.map((x) => x.id)).toEqual(["3"]);
    useSketch.getState().clear();
    expect(useSketch.getState().strokes).toEqual([]);
  });
});
