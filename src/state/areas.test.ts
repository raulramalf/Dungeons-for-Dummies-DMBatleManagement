import { describe, expect, it } from "vitest";
import { cleanAreaPatch, cleanAreaRequest, ownedAreas } from "./areas";
import type { Template } from "./types";

describe("áreas pedidas por un jugador", () => {
  it("acepta una bola de fuego y acota los números", () => {
    const t = cleanAreaRequest({ shape: "sphere", name: "Bola de fuego", size: 6, width: 1.5, x: 0.4, y: 2, angle: 400, color: "#FF7A3D" }, "dev3")!;
    expect(t).toMatchObject({ shape: "sphere", size: 6, x: 0.4, y: 1, angle: 40, color: "#ff7a3d", owner: "dev3" });
  });
  it("rechaza formas desconocidas y números que no lo son", () => {
    expect(cleanAreaRequest({ shape: "hexagono", size: 3, x: 0, y: 0 }, "d")).toBeNull();
    expect(cleanAreaRequest({ shape: "cone", size: "9", x: 0, y: 0 }, "d")).toBeNull();
    expect(cleanAreaRequest({ shape: "cone", size: NaN, x: 0, y: 0 }, "d")).toBeNull();
    expect(cleanAreaRequest(null, "d")).toBeNull();
  });
  it("un tamaño absurdo se recorta y un color raro vuelve al de siempre", () => {
    const t = cleanAreaRequest({ shape: "line", size: 99999, width: -4, x: 0.5, y: 0.5, color: "red;x" }, "d")!;
    expect(t.size).toBe(500); expect(t.width).toBe(0.5); expect(t.color).toBe("#ff7a3d");
  });
  it("el parche solo deja mover, girar y cambiar el tamaño", () => {
    expect(cleanAreaPatch({ x: 3, y: -1, angle: -90, size: 0, mapId: "otro", owner: "dev9" })).toEqual({ x: 1, y: 0, angle: 270, size: 0.5 });
    expect(cleanAreaPatch({ owner: "x" })).toBeNull();
  });
  it("cuenta las áreas de un dueño en un mapa", () => {
    const t = (id: string, mapId: string, owner?: string): Template => ({ id, mapId, shape: "sphere", name: "", size: 1, width: 1, x: 0, y: 0, angle: 0, color: "#fff", ...(owner ? { owner } : {}) });
    expect(ownedAreas([t("1", "m", "a"), t("2", "m"), t("3", "n", "a"), t("4", "m", "b")], "a", "m").map((x) => x.id)).toEqual(["1"]);
  });
});
