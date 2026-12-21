import { describe, expect, it } from "vitest";
import { THIN, cleanTerrain, edgeOf, emptyTerrain, frameEdges, hasThin, lineEdges, nearestEdge, patchTerrain, resizeTerrain, setEdges, thinAt } from "./terrain";
import { applyStroke, newStroke, type EditSnapshot } from "./terrainEdit";
import { visibleCells } from "./vision";
import { cellKey } from "./geometry";
import type { MapDef } from "./types";

const snap = (o: Partial<EditSnapshot> = {}): EditSnapshot => ({ tool: "thin", shape: "brush", mat: 2, wallMat: 13, thinMat: 1, level: 1, brush: 1, ...o });

describe("muros finos", () => {
  it("el borde más cercano a un punto", () => {
    expect(nearestEdge(4, 4, 1.5, 1.05)).toEqual(edgeOf(4, 1, 1, 0));   // casi arriba
    expect(nearestEdge(4, 4, 1.5, 1.95)).toEqual(edgeOf(4, 1, 1, 2));   // casi abajo
    expect(nearestEdge(4, 4, 1.02, 1.5)).toEqual(edgeOf(4, 1, 1, 3));   // casi a la izquierda
    expect(nearestEdge(4, 4, 1.98, 1.5)).toEqual(edgeOf(4, 1, 1, 1));   // casi a la derecha
    expect(nearestEdge(4, 4, -1, 2)).toBeNull();
  });
  it("un borde lo comparten las dos casillas de sus lados", () => {
    const t = setEdges(emptyTerrain(4, 4, 2), 4, 4, [edgeOf(4, 1, 1, 1)], 3);
    expect(thinAt(t, 4, 1, 1, 1)).toBe(3); expect(thinAt(t, 4, 2, 1, 3)).toBe(3);
    expect(thinAt(t, 4, 1, 1, 0)).toBe(0); expect(hasThin(t)).toBe(true);
  });
  it("poner y quitar, sin tocar el original", () => {
    const t0 = emptyTerrain(4, 4, 2), t1 = setEdges(t0, 4, 4, [edgeOf(4, 0, 0, 0)], 2);
    expect(t0.eh).toBeUndefined(); expect(hasThin(t1)).toBe(true);
    const t2 = setEdges(t1, 4, 4, [edgeOf(4, 0, 0, 0)], 0);
    expect(hasThin(t2)).toBe(false);
  });
  it("el marco rodea el rectángulo y la recta sigue la línea", () => {
    const f = frameEdges(10, 10, 2, 2, 4, 3);
    expect(f).toHaveLength(2 * 3 + 2 * 2);            // 3 de ancho ×2 + 2 de alto ×2
    const l = lineEdges(10, 10, edgeOf(10, 2, 2, 0), 5.5, 9);
    expect(l.map((e) => e.i)).toEqual([2, 3, 4, 5].map((x) => 2 * 10 + x));
    const v = lineEdges(10, 10, edgeOf(10, 3, 2, 3), 0, 5.5);
    expect(v.every((e) => e.o === "v")).toBe(true); expect(v).toHaveLength(4);
  });
  it("pintar casillas conserva los muros finos", () => {
    const t = setEdges(emptyTerrain(4, 4, 2), 4, 4, [edgeOf(4, 1, 1, 2)], 1);
    expect(patchTerrain(t, [0], { mat: 3 }).eh).toBe(t.eh);
  });
  it("al cambiar el tamaño, los muros siguen en su sitio", () => {
    const t = setEdges(emptyTerrain(4, 4, 2), 4, 4, [edgeOf(4, 1, 1, 2), edgeOf(4, 3, 3, 1)], 1);
    const big = resizeTerrain(t, 4, 4, 6, 5);
    expect(thinAt(big, 6, 1, 1, 2)).toBe(1); expect(thinAt(big, 6, 3, 3, 1)).toBe(1);
    const small = resizeTerrain(t, 4, 4, 2, 2);
    expect(thinAt(small, 2, 1, 1, 2)).toBe(1);
  });
  it("limpia un archivo hostil: estilos inexistentes fuera y tamaño exacto", () => {
    const raw = { mat: new Array(4).fill(1), h: new Array(4).fill(0), eh: [1, 99, -2, "x", 3, 0], ev: "nada" };
    const c = cleanTerrain(raw, 2, 2)!;
    expect(c.eh).toEqual([1, 0, 0, 0, 3, 0]); expect(c.ev).toHaveLength(6);
    expect(cleanTerrain({ mat: [1, 1, 1, 1], h: [0, 0, 0, 0] }, 2, 2)!.eh).toBeUndefined();
    expect(c.eh!.every((v) => v === 0 || v < THIN.length)).toBe(true);
  });
  it("un muro fino que tapa la vista corta la visión; una reja, no", () => {
    const base: MapDef = { id: "m", name: "M", imageKey: null, cols: 20, rows: 20, showGrid: true, fogEnabled: true, revealed: [], unit: "m", cellDist: 1.5, diagonal: "simple" };
    const wallLine = (style: number) => { let t = emptyTerrain(20, 20, 2); t = setEdges(t, 20, 20, Array.from({ length: 20 }, (_, y) => edgeOf(20, 12, y, 3)), style); return { ...base, terrain: t }; };
    const k1 = new Set(visibleCells(wallLine(1), 10, 10, 6).map(([x, y]) => cellKey(x, y)));
    expect(k1.has("11,10")).toBe(true); expect(k1.has("12,10")).toBe(false); expect(k1.has("14,10")).toBe(false);
    const k5 = new Set(visibleCells(wallLine(5), 10, 10, 6).map(([x, y]) => cellKey(x, y)));
    expect(k5.has("14,10")).toBe(true);
  });
});

describe("trazos del editor", () => {
  const t0 = emptyTerrain(10, 10, 2);
  it("el pincel de muro fino va borde a borde y no repite el mismo", () => {
    const st = newStroke(t0, 3, 3);
    const a = applyStroke("down", t0, st, snap(), 10, 10, 3, 3, 3.5, 3.04)!;
    expect(thinAt(a, 10, 3, 3, 0)).toBe(1);
    expect(applyStroke("move", a, st, snap(), 10, 10, 3, 3, 3.6, 3.06)).toBeNull();
    const b = applyStroke("move", a, st, snap(), 10, 10, 4, 3, 4.5, 3.05)!;
    expect(thinAt(b, 10, 4, 3, 0)).toBe(1); expect(thinAt(b, 10, 3, 3, 0)).toBe(1);
  });
  it("el marco y la recta se calculan siempre desde el terreno de antes", () => {
    const st = newStroke(t0, 2, 2);
    applyStroke("down", t0, st, snap({ shape: "frame" }), 10, 10, 2, 2, 2.5, 2.5);
    const big = applyStroke("move", t0, st, snap({ shape: "frame" }), 10, 10, 5, 5, 5.5, 5.5)!;
    const small = applyStroke("move", big, st, snap({ shape: "frame" }), 10, 10, 3, 3, 3.5, 3.5)!;
    expect(thinAt(big, 10, 5, 5, 2)).toBe(1); expect(thinAt(small, 10, 5, 5, 2)).toBe(0);   // al achicar, lo de antes desaparece
  });
  it("el pincel de suelo pinta y el bote rellena", () => {
    const st = newStroke(t0, 1, 1);
    const p = applyStroke("down", t0, st, snap({ tool: "paint", mat: 16 }), 10, 10, 1, 1, 1.5, 1.5)!;
    expect(p.mat[11]).toBe(16);
    const f = applyStroke("down", t0, newStroke(t0, 0, 0), snap({ tool: "paint", shape: "fill", mat: 4 }), 10, 10, 0, 0, 0.5, 0.5)!;
    expect(f.mat.every((m) => m === 4)).toBe(true);
    expect(applyStroke("down", t0, st, snap({ tool: "paint" }), 10, 10, -1, 0, -0.5, 0.5)).toBeNull();
  });
  it("clic derecho = goma de lo que estés poniendo", () => {
    const st = newStroke(t0, 3, 3);
    const w = applyStroke("down", t0, st, snap({ tool: "thin", thinMat: 4 }), 10, 10, 3, 3, 3.5, 3.04)!;
    const gone = applyStroke("down", w, newStroke(w, 3, 3), snap({ tool: "thin", thinMat: 4 }), 10, 10, 3, 3, 3.5, 3.04, true)!;
    expect(thinAt(w, 10, 3, 3, 0)).toBe(4); expect(thinAt(gone, 10, 3, 3, 0)).toBe(0);
  });
  it("cada goma toca solo lo suyo", () => {
    let t = patchTerrain(t0, [0], { mat: 13, h: 4 });                       // una casilla de muro; el resto, suelo
    const noWall = applyStroke("down", t, newStroke(t, 0, 0), snap({ tool: "erase", shape: "rect" }), 10, 10, 1, 0, 1.5, 0.5)!;
    expect(noWall.mat[0]).toBe(13); expect(noWall.mat[1]).toBe(0);          // la goma de suelo respeta el muro
    const noFloor = applyStroke("down", t, newStroke(t, 0, 0), snap({ tool: "eraseWall", shape: "rect" }), 10, 10, 1, 0, 1.5, 0.5)!;
    expect(noFloor.mat[0]).toBe(0); expect(noFloor.mat[1]).toBe(2);         // la de muros respeta el suelo
    const right = applyStroke("down", t, newStroke(t, 0, 0), snap({ tool: "wall", shape: "rect" }), 10, 10, 1, 0, 1.5, 0.5, true)!;
    expect(right.mat[0]).toBe(0);
  });
});

import { PREFABS, copyRegion, oriented, prefabTerrain, stamp, originFor } from "./prefabs";
describe("maquetas", () => {
  it("todas son rectángulos completos y válidas", () => {
    for (const p of PREFABS) {
      expect(p.mat).toHaveLength(p.w * p.h); expect(p.eh).toHaveLength(p.w * (p.h + 1)); expect(p.ev).toHaveLength((p.w + 1) * p.h);
      expect(p.mat.some((m) => m >= 0)).toBe(true);
    }
    for (const p of PREFABS) { const rows = p.id; expect(rows).toBeTruthy(); }
  });
  it("girar cuatro veces la deja igual, con muros finos incluidos", () => {
    const p = PREFABS.find((x) => x.id === "patio-valla")!;
    let q = p; for (let i = 0; i < 4; i++) q = oriented(q, 1, false);
    expect(q.mat).toEqual(p.mat); expect(q.eh).toEqual(p.eh); expect(q.ev).toEqual(p.ev);
    const r = oriented(p, 1, false); expect([r.w, r.h]).toEqual([p.h, p.w]);
    expect(oriented(oriented(p, 0, true), 0, true).ev).toEqual(p.ev);
  });
  it("al colocar, solo toca sus casillas y se recorta en el borde", () => {
    const casa = PREFABS.find((x) => x.id === "casa-pequena")!, t0 = emptyTerrain(20, 20, 4);
    const { ox, oy } = originFor(casa, 10, 10), t = stamp(t0, 20, 20, casa, ox, oy);
    expect(t.mat[oy * 20 + ox]).toBe(13); expect(t.mat[0]).toBe(4);
    expect(() => stamp(t0, 20, 20, casa, -3, -2)).not.toThrow(); expect(stamp(t0, 20, 20, casa, 18, 18).mat).toHaveLength(400);
    const patio = PREFABS.find((x) => x.id === "patio-valla")!, tp = stamp(t0, 20, 20, patio, 2, 2);
    expect(thinAt(tp, 20, 2, 2, 0)).toBe(4);
  });
  it("copiar una zona y pegarla reproduce lo copiado", () => {
    const casa = PREFABS.find((x) => x.id === "casa-pequena")!;
    const t = stamp(emptyTerrain(30, 30, 0), 30, 30, casa, 5, 5);
    const c = copyRegion(t, 30, 30, 5, 5, 5 + casa.w - 1, 5 + casa.h - 1), t2 = stamp(emptyTerrain(30, 30, 0), 30, 30, c, 20, 20);
    expect(t2.mat[20 * 30 + 20]).toBe(13); expect(prefabTerrain(c).mat).toHaveLength(c.w * c.h);
  });
});
