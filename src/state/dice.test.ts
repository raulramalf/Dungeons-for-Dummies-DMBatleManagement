import { describe, expect, it } from "vitest";
import { hitOf, roll, tokenize } from "./dice";

const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const rolls = (t: string) => tokenize(t).filter((s) => s.roll).map((s) => [s.text, s.roll!.kind, s.roll!.n, s.roll!.d, s.roll!.mod]);
const kinds = (t: string) => tokenize(t).filter((s) => s.roll).map((s) => `${s.roll!.kind}:${s.text.trim()}`);

describe("reconocer tiradas en un texto", () => {
  it("ataque y daño de un enemigo", () => {
    expect(rolls("Maza. +6 al ataque, 2d8+4 contundente")).toEqual([["+6", "attack", 1, 20, 6], ["2d8+4", "damage", 2, 8, 4]]);
  });
  it("línea de personaje: nombre, bonificador, daño", () => {
    expect(rolls("Espada larga +5 · 1d8+3 cortante")).toEqual([["+5", "attack", 1, 20, 5], ["1d8+3", "damage", 1, 8, 3]]);
  });
  it("bonificador negativo, espacios y dados sin bonificador", () => {
    expect(rolls("Daga -1 · 1d4 perforante")).toEqual([["-1", "attack", 1, 20, -1], ["1d4", "damage", 1, 4, 0]]);
    expect(rolls("1d8 + 3")).toEqual([["1d8 + 3", "damage", 1, 8, 3]]);
  });
  it("el bonificador de un dado no se toma por un ataque", () => {
    expect(rolls("2d6+3 de fuego").map((r) => r[1])).toEqual(["damage"]);
  });
  it("no toma por tirada números sueltos ni dados imposibles", () => {
    expect(rolls("Recupera 10 PG; CA 15; velocidad 9 m")).toEqual([]);
    expect(rolls("99d6 y 1d1 y 2d5000")).toEqual([]);
  });
  it("conserva el texto íntegro al volver a unir los trozos", () => {
    const t = "Mordisco +4 · 1d6+2 perforante\nGarras +4 · 2d4+2";
    expect(tokenize(t).map((s) => s.text).join("")).toBe(t);
  });
});

describe("tirar", () => {
  it("ataque: d20 + bonificador y 20/1 naturales", () => {
    expect(roll({ kind: "attack", n: 1, d: 20, mod: 5 }, {}, seq(0.5))).toMatchObject({ total: 16, nat: undefined });
    expect(roll({ kind: "attack", n: 1, d: 20, mod: 5 }, {}, seq(0.99))).toMatchObject({ total: 25, nat: 20 });
    expect(roll({ kind: "attack", n: 1, d: 20, mod: 5 }, {}, seq(0))).toMatchObject({ total: 6, nat: 1 });
  });
  it("ventaja y desventaja tiran dos dados", () => {
    const spec = { kind: "attack" as const, n: 1, d: 20, mod: 0 };
    expect(roll(spec, { mode: "adv" }, seq(0.1, 0.9)).total).toBe(19);
    expect(roll(spec, { mode: "dis" }, seq(0.1, 0.9)).total).toBe(3);
    expect(roll(spec, { mode: "adv" }, seq(0.1, 0.9)).dice).toHaveLength(2);
  });
  it("daño: suma de dados más bonificador; el crítico duplica los dados y no el bonificador", () => {
    const spec = { kind: "damage" as const, n: 2, d: 8, mod: 4 };
    expect(roll(spec, {}, seq(0.5))).toMatchObject({ total: 2 * 5 + 4, kept: [5, 5] });
    const c = roll(spec, { crit: true }, seq(0.5));
    expect(c.dice).toHaveLength(4); expect(c.total).toBe(4 * 5 + 4);
  });
  it("el daño nunca es negativo", () => {
    expect(roll({ kind: "damage", n: 1, d: 4, mod: -9 }, {}, seq(0)).total).toBe(0);
  });
});

describe("más formas de escribir un ataque", () => {
  it("contra CA, para impactar, y la forma «ataque con arma cuerpo a cuerpo: +6»", () => {
    expect(kinds("Ataque con arma cuerpo a cuerpo: +6 al ataque, alcance 1,5 m")).toEqual(["attack:+6"]);
    expect(kinds("+7 contra CA, 1d10+4")).toEqual(["attack:+7", "damage:1d10+4"]);
    expect(kinds("Bonificador de ataque +4; daño 2d6")).toEqual(["attack:+4", "damage:2d6"]);
    expect(kinds("Mordisco: +5 para impactar (1d6+3)")).toEqual(["attack:+5", "damage:1d6+3"]);
    expect(kinds("Garra −1 · 1d4")).toEqual(["attack:−1", "damage:1d4"]);
  });
  it("el bonificador de un dado sigue sin tomarse por ataque ni por habilidad", () => {
    expect(kinds("2d6+3 de fuego, Des 14")).toEqual(["damage:2d6+3"]);
  });
});

describe("salvaciones y habilidades", () => {
  it("Des +3, Constitución +6, Sab +2", () => {
    expect(kinds("Salvación: Des +3, Constitución +6, Sab +2")).toEqual(["check:Des +3", "check:Constitución +6", "check:Sab +2"]);
    expect(tokenize("Des +3").find((s) => s.roll)!.roll!.label).toBe("Destreza");
    expect(tokenize("Sabiduría +2").find((s) => s.roll)!.roll!.label).toBe("Sabiduría");
  });
  it("una habilidad se tira como un d20, con ventaja y 20 natural", () => {
    const spec = { kind: "check" as const, n: 1, d: 20, mod: 3 };
    expect(roll(spec, {}, seq(0.99))).toMatchObject({ total: 23, nat: 20 });
    expect(roll(spec, { mode: "adv" }, seq(0.1, 0.9)).total).toBe(22);
  });
  it("la tirada libre suma tal cual, también en negativo, y el crítico no la duplica", () => {
    expect(roll({ kind: "dice", n: 3, d: 6, mod: -20 }, { crit: true }, seq(0)).total).toBe(-17);
    expect(roll({ kind: "dice", n: 2, d: 6, mod: 0 }, { crit: true }, seq(0.5)).dice).toHaveLength(2);
  });
});

describe("impacto contra la CA", () => {
  it("compara el total con la CA; 20 natural siempre impacta y 1 siempre falla", () => {
    expect(hitOf({ total: 15, nat: undefined }, 15)).toBe("hit");
    expect(hitOf({ total: 14, nat: undefined }, 15)).toBe("miss");
    expect(hitOf({ total: 2, nat: 20 }, 30)).toBe("crit");
    expect(hitOf({ total: 30, nat: 1 }, 5)).toBe("miss");
  });
});
