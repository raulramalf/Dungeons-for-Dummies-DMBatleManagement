import { describe, expect, it } from "vitest";
import { GUIDE, searchGuide } from "./guide";

describe("guía del DM", () => {
  it("capítulos con id único y contenido", () => {
    const ids = GUIDE.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of GUIDE) expect(c.sections.length).toBeGreaterThan(0);
  });
  it("las marcas de formato están cerradas", () => {
    for (const c of GUIDE) for (const s of c.sections) for (const t of [s.p ?? "", ...(s.steps ?? []), ...(s.tips ?? [])]) {
      expect((t.match(/\*\*/g) ?? []).length % 2, t).toBe(0);
      expect((t.match(/`/g) ?? []).length % 2, t).toBe(0);
    }
  });
  it("busca sin tildes ni mayúsculas y exige todas las palabras", () => {
    expect(searchGuide("NIEBLA").length).toBeGreaterThan(0);
    expect(searchGuide("vision muros").some((h) => h.chapter.id === "fog")).toBe(true);
    expect(searchGuide("enlace invitacion").some((h) => h.chapter.id === "players")).toBe(true);
    expect(searchGuide("zzzz")).toEqual([]);
    expect(searchGuide(" ")).toEqual([]);
  });
});
