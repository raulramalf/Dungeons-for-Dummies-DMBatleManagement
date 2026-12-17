import { describe, expect, it } from "vitest";
import { animOf, animProp, DEFAULT_SCENE_ANIM } from "./sceneAnim";

describe("animación de escena", () => {
  it("por defecto es «Elevar» y no se guarda", () => {
    expect(animOf({})).toBe(DEFAULT_SCENE_ANIM);
    expect(animProp("rise")).toEqual({});
  });
  it("acepta solo animaciones conocidas", () => {
    expect(animProp("curtain")).toEqual({ anim: "curtain" });
    expect(animProp("explotar")).toEqual({});
    expect(animProp(3)).toEqual({});
    expect(animOf({ anim: "raro" })).toBe("rise");
  });
});
