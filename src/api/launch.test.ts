import { describe, expect, it } from "vitest";
import { readLaunchHash } from "./launch";

describe("readLaunchHash", () => {
  const code = "a".repeat(24) + "B9".repeat(12);
  it("lee el código y la campaña", () => {
    expect(readLaunchHash(`#lanzar=${code}&campana=7`)).toEqual({ codigo: code, campanaId: 7 });
  });
  it("sin campaña válida, la deja en null", () => {
    expect(readLaunchHash(`#lanzar=${code}&campana=x`)).toEqual({ codigo: code, campanaId: null });
  });
  it("rechaza códigos mal formados o ausentes", () => {
    expect(readLaunchHash("#lanzar=corto")).toBeNull();
    expect(readLaunchHash(`#lanzar=${code.slice(0, 47)}!`)).toBeNull();
    expect(readLaunchHash("")).toBeNull();
    expect(readLaunchHash("#campana=7")).toBeNull();
  });
});
