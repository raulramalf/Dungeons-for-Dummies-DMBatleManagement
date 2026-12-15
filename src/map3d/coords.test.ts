import { describe, expect, it } from "vitest";
import { Object3D, Vector3 } from "three";
import { areaYaw, snapToCell, toFraction, toWorld } from "./coords";
import { KIND_COLOR, hpColor, initialsOf, tokenSignature, type TokenArt } from "./tokenArt";

const M = { cols: 24, rows: 16 };

describe("coordenadas 3D", () => {
  it("fracción ↔ suelo, con el mismo sentido que el 2D (fila 0 al fondo)", () => {
    expect(toWorld(0, 0, M)).toEqual({ x: 0, z: 0 });
    expect(toWorld(1, 1, M)).toEqual({ x: 24, z: 16 });
    expect(toWorld(0.5, 0.25, M)).toEqual({ x: 12, z: 4 });
    const f = toFraction(12, 4, M);
    expect([f.x, f.y]).toEqual([0.5, 0.25]);
  });

  it("recorta los puntos fuera del tablero", () => {
    expect(toFraction(-5, 99, M)).toEqual({ x: 0, y: 1 });
  });

  it("el ajuste a casilla centra en la casilla, también en el borde", () => {
    const s = snapToCell(0.01, 0.99, M);
    expect(s.x).toBeCloseTo(0.5 / 24); expect(s.y).toBeCloseTo(15.5 / 16);
    const e = snapToCell(1, 1, M);
    expect(e.x).toBeCloseTo(23.5 / 24); expect(e.y).toBeCloseTo(15.5 / 16);
  });

  it("el giro de las áreas lleva +x hacia (cos θ, sen θ) en (x, z)", () => {
    for (const deg of [0, 30, 90, 180, 270]) {
      const yaw = areaYaw(deg);
      const x = Math.cos(yaw), z = -Math.sin(yaw); // rotación de (1,0,0) alrededor de y
      expect(x).toBeCloseTo(Math.cos((deg * Math.PI) / 180));
      expect(z).toBeCloseTo(Math.sin((deg * Math.PI) / 180));
    }
  });
});

describe("arte de las fichas", () => {
  const art = (o: Partial<TokenArt> = {}): TokenArt => ({ name: "Goblin", kind: "enemy", hp: 5, maxHp: 10, tempHp: 0, revealed: true, showHp: true, imageKey: "p1", shape: "disc", showName: true, ...o });

  it("la barra pasa de verde a ámbar a rojo", () => {
    expect(hpColor(1)).toBe("#5fc46a"); expect(hpColor(0.5)).toBe("#e8b23c"); expect(hpColor(0.1)).toBe("#e0484c"); expect(hpColor(0)).toBe("#e0484c");
  });

  it("la firma cambia solo cuando algo visible cambia", () => {
    const s = tokenSignature(art(), true);
    expect(tokenSignature(art(), true)).toBe(s);
    expect(tokenSignature(art({ hp: 4 }), true)).not.toBe(s);
    expect(tokenSignature(art({ showHp: false }), true)).not.toBe(s);
    expect(tokenSignature(art(), false)).not.toBe(s); // llega el retrato → hay que redibujar
    expect(tokenSignature(art({ shape: "frame" }), true)).not.toBe(s); // otra forma de ficha → redibujar
    expect(tokenSignature(art({ showName: false }), true)).not.toBe(s);
    expect(tokenSignature(art({ tempHp: 2 }), true)).not.toBe(s);
  });

  it("un combatiente oculto no deja rastro de su imagen ni de su nombre real en la firma de imagen", () => {
    expect(tokenSignature(art({ revealed: false, imageKey: "a" }), true)).toBe(tokenSignature(art({ revealed: false, imageKey: "b" }), true));
  });

  it("iniciales y colores por bando", () => {
    expect(initialsOf("  Thordak")).toBe("Th"); expect(initialsOf("")).toBe("?");
    expect(new Set(Object.values(KIND_COLOR)).size).toBe(3);
  });

  it("el giro de las áreas en 3D lleva +x hacia (cos a, sin a) en (x, z), igual que el 2D", () => {
    for (const a of [0, 30, 90, 135, 180, 270, 315]) {
      const o = new Object3D(); o.rotation.y = areaYaw(a); o.updateMatrixWorld();
      const v = new Vector3(1, 0, 0).applyMatrix4(o.matrixWorld);
      const r = (a * Math.PI) / 180;
      expect(v.x).toBeCloseTo(Math.cos(r), 6); expect(v.z).toBeCloseTo(Math.sin(r), 6); expect(v.y).toBeCloseTo(0, 6);
      const w = new Vector3(0, 0, 1).applyMatrix4(o.matrixWorld); // el eje «v» local gira con él
      expect(w.x).toBeCloseTo(-Math.sin(r), 6); expect(w.z).toBeCloseTo(Math.cos(r), 6);
    }
  });
});
