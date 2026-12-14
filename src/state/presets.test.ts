import { describe, expect, it } from "vitest";
import { VIEW_PRESETS, activePreset, isCinematic, visibleColumns } from "./presets";

describe("presets de vista", () => {
  it("cada preset se reconoce a sí mismo y son todos distintos", () => {
    for (const p of VIEW_PRESETS) expect(activePreset(p.modules)).toBe(p.id);
    expect(new Set(VIEW_PRESETS.map((p) => JSON.stringify(p.modules))).size).toBe(VIEW_PRESETS.length);
  });

  it("una combinación propia no coincide con ningún preset", () => {
    expect(activePreset({ map: false, initiative: true, active: false, narration: false, log: false })).toBeNull();
  });

  it("Combate no muestra la narración y Cinemática solo mapa y narración", () => {
    const get = (id: string) => VIEW_PRESETS.find((p) => p.id === id)!.modules;
    expect(get("combat")).toMatchObject({ narration: false, initiative: true, active: true });
    expect(get("cinematic")).toEqual({ map: true, narration: true, initiative: false, active: false, log: false });
  });

  it("cuenta las columnas visibles y detecta la vista cinemática", () => {
    const get = (id: string) => VIEW_PRESETS.find((p) => p.id === id)!.modules;
    // El mapa ocupa su propia fila; las columnas se cuentan debajo.
    expect(visibleColumns(get("all"))).toBe(3);
    expect(visibleColumns(get("combat"))).toBe(3); // iniciativa, activo y registro
    expect(visibleColumns(get("explore"))).toBe(1); // narración y registro comparten columna
    expect(visibleColumns(get("cinematic"))).toBe(1);
    expect(isCinematic(get("cinematic"))).toBe(true);
    expect(isCinematic(get("combat"))).toBe(false);
  });
});
