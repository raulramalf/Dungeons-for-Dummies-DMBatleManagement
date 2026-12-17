import { describe, expect, it } from "vitest";
describe("foto que no se pudo copiar", () => {
  it("guarda la dirección https para mostrarla directamente, y no si se copió", async () => {
    const { planCombatants } = await import("./importPlan");
    const base = { kind: "pc" as const, hp: 10, maxHp: 10, tempHp: 0, ac: 12, initMod: 0, count: 1 };
    const out = planCombatants([
      { ...base, name: "A", imageUrl: "https://i.pinimg.com/a.jpg" },
      { ...base, name: "B", imageUrl: "https://x.example/b.png" },
      { ...base, name: "C", imageUrl: "http://inseguro/c.png" },
    ] as never, [], "zero", { "https://i.pinimg.com/a.jpg": null, "https://x.example/b.png": "k1", "http://inseguro/c.png": null });
    expect(out.map((c) => [c.imageKey, (c as { imageUrl?: string }).imageUrl])).toEqual([[null, "https://i.pinimg.com/a.jpg"], ["k1", undefined], [null, undefined]]);
  });
});
