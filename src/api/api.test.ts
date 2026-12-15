import { describe, expect, it } from "vitest";
import { normalizeBaseUrl, resolveImageUrl } from "./url";
import { parseBestiary, parseCampaign, parseCampaignList, parseCharacters } from "./parse";
import { characterItem, enemyItem, planCombatants, rollInitiative } from "./importPlan";
import { buildChronicle } from "./chronicle";
import { duplicateCharacters, hpPayload, linkedPcs } from "./hpSync";
import { buildExport } from "../state/transfer";
import type { Combatant } from "../state/types";

describe("dirección de la web", () => {
  it("añade https, se queda con el origen y rechaza lo inseguro", () => {
    expect(normalizeBaseUrl("mi-web.com/dashboard?x=1")).toBe("https://mi-web.com");
    expect(normalizeBaseUrl("  https://mi-web.com/  ")).toBe("https://mi-web.com");
    expect(normalizeBaseUrl("http://localhost:8000/x")).toBe("http://localhost:8000");
    expect(normalizeBaseUrl("http://127.0.0.1:8000")).toBe("http://127.0.0.1:8000");
    expect(normalizeBaseUrl("http://mi-web.com")).toBeNull();          // http solo en local
    expect(normalizeBaseUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeBaseUrl("https://user:pass@mi-web.com")).toBeNull();
    expect(normalizeBaseUrl("")).toBeNull();
  });

  it("las imágenes solo se aceptan por http(s) y las rutas relativas se resuelven", () => {
    expect(resolveImageUrl("https://a.com", "/archivos/x.png")).toBe("https://a.com/archivos/x.png");
    expect(resolveImageUrl("https://a.com", "https://cdn.b.com/y.png")).toBe("https://cdn.b.com/y.png");
    expect(resolveImageUrl("https://a.com", "javascript:alert(1)")).toBeNull();
    expect(resolveImageUrl("https://a.com", "data:image/svg+xml;base64,AAAA")).toBeNull();
    expect(resolveImageUrl("https://a.com", null)).toBeNull();
  });
});

describe("saneado de respuestas", () => {
  it("el bestiario descarta lo roto y acota los números", () => {
    const e = parseBestiary({ enemigos: [
      { id: 1, nombre: "Goblin", pg: 7, ca: 15, iniciativa: 2, cr: "1/4", es_boss: false, imagen_url: "/archivos/g.png" },
      { id: 2, nombre: "", pg: 5 },                       // sin nombre
      { nombre: "Sin id", pg: 5 },                        // sin id
      { id: 3, nombre: "Tarrasca", pg: 1e9, ca: -4, iniciativa: 99 },
      "basura", null,
    ] });
    expect(e.map((x) => x.nombre)).toEqual(["Goblin", "Tarrasca"]);
    expect(e[1]).toMatchObject({ pg: 9999, ca: 0, iniciativa: 20 });
    expect(parseBestiary(null)).toEqual([]);
  });

  it("la campaña trae personajes, enemigos y sesiones saneados", () => {
    const c = parseCampaign({ id: 5, nombre: "Barovia",
      personajes: [{ id: 1, nombre: "Thordak", clase: "Guerrero", raza: "Enano", nivel: 3, pg_actuales: 20, pg_maximos: 34, pg_temporales: 2, ca: 17, iniciativa: 2 }],
      enemigos: [{ id: 9, nombre: "Zombi", pg: 22, ca: 8, iniciativa: -2, notas_dm: "Puerta norte" }],
      sesiones: [{ id: 1, numero_sesion: 4, titulo: "Cripta", estado: "completada" }, { titulo: "sin id" }] });
    expect(c!.personajes[0]).toMatchObject({ nombre: "Thordak", pgActuales: 20, pgMaximos: 34 });
    expect(c!.enemigos[0].notasDm).toBe("Puerta norte");
    expect(c!.sesiones).toHaveLength(1);
    expect(parseCampaign({ nombre: "sin id" })).toBeNull();
    expect(parseCampaignList({ campanas: [{ id: 1, nombre: "A", estado: "activa", personajes: 2 }, { id: 2 }] })).toHaveLength(1);
  });
});

describe("plan de importación", () => {
  const goblin = enemyItem({ id: 1, nombre: "Goblin", tipo: "", cr: "1/4", pg: 7, ca: 15, iniciativa: 2, esBoss: false, imagenUrl: "https://a.com/g.png" }, 3);

  it("numera las copias y comparte la imagen", () => {
    const r = planCombatants([goblin], [], "mod", { "https://a.com/g.png": "portrait-1" });
    expect(r.map((c) => c.name)).toEqual(["Goblin 1", "Goblin 2", "Goblin 3"]);
    expect(r.every((c) => c.imageKey === "portrait-1" && c.hp === 7 && c.initiative === 2 && c.kind === "enemy")).toBe(true);
  });

  it("continúa la numeración si ya hay goblins y no duplica nombres", () => {
    const r = planCombatants([{ ...goblin, count: 2 }], ["Goblin 1", "Goblin 2"], "zero", {});
    expect(r.map((c) => c.name)).toEqual(["Goblin 3", "Goblin 4"]);
    expect(r[0].initiative).toBe(0);
    expect(r[0].imageKey).toBeNull();                          // sin imagen copiada, sin imagen
  });

  it("un solo enemigo no lleva número; si ya existe, pasa al siguiente libre", () => {
    expect(planCombatants([{ ...goblin, count: 1 }], [], "zero", {})[0].name).toBe("Goblin");
    expect(planCombatants([{ ...goblin, count: 1 }], ["goblin"], "zero", {})[0].name).toBe("Goblin 2");
  });

  it("los personajes llevan sus PG actuales, temporales y CA; sin PG máximos no se rompen", () => {
    const pj = characterItem({ id: 1, nombre: "Thordak", clase: "", raza: "", nivel: 3, pgActuales: 20, pgMaximos: 34, pgTemporales: 3, ca: 17, iniciativa: 2, avatarUrl: null }, 5);
    const c = planCombatants([pj], [], "zero", {})[0];
    expect(c).toMatchObject({ kind: "pc", hp: 20, maxHp: 34, tempHp: 3, ac: 17 });
    const roto = characterItem({ id: 2, nombre: "Nuevo", clase: "", raza: "", nivel: 1, pgActuales: 0, pgMaximos: 0, pgTemporales: 0, ca: 10, iniciativa: 0, avatarUrl: null }, 5);
    expect(roto).toMatchObject({ maxHp: 1, hp: 0 });
  });

  it("la iniciativa se tira con d20 + mod, solo mod, o a cero", () => {
    expect(rollInitiative("roll", 3, () => 0)).toBe(4);           // d20 = 1
    expect(rollInitiative("roll", 3, () => 0.999)).toBe(23);      // d20 = 20
    expect(rollInitiative("mod", 3)).toBe(3);
    expect(rollInitiative("zero", 3)).toBe(0);
  });
});

describe("crónica", () => {
  it("ordena el registro por rondas y resume el estado final", () => {
    const text = buildChronicle({
      started: true, round: 2,
      narration: { title: "Emboscada", text: "Salen del bosque." },
      log: [
        { id: "3", round: 2, text: "Goblin 1 recibe 7 de daño" },
        { id: "2", round: 1, text: "Thordak recibe 5 de daño" },
        { id: "1", round: 1, text: "Thordak entra en combate" },
      ],
      combatants: [
        { id: "a", name: "Thordak", kind: "pc", initiative: 18, hp: 29, maxHp: 34, tempHp: 0, ac: 17, conditions: ["Envenenado"], revealed: true },
        { id: "b", name: "Goblin 1", kind: "enemy", initiative: 12, hp: 0, maxHp: 7, tempHp: 0, ac: 13, conditions: [], revealed: false },
      ],
    });
    expect(text).toBe([
      "Escena: Emboscada", "Salen del bosque.", "",
      "Combate · 2 rondas",
      "", "Ronda 1", "- Thordak entra en combate", "- Thordak recibe 5 de daño",
      "", "Ronda 2", "- Goblin 1 recibe 7 de daño",
      "", "Estado final",
      "- Thordak (jugador): 29/34 PV · Envenenado",
      "- Goblin 1 (enemigo): caído",
    ].join("\n"));
  });

  it("sin combate empezado ni escena es un texto mínimo", () => {
    expect(buildChronicle({ started: false, round: 1, narration: { title: "", text: "" }, log: [], combatants: [] })).toBe("Combate");
  });
});

describe("PG finales → ficha de la web", () => {
  const pj = (id: string, name: string, web: Combatant["web"], hp = 10): Combatant => ({
    id, name, kind: "pc", initiative: 0, hp, maxHp: 34, tempHp: 2, ac: 15, conditions: [], revealed: true, web,
  });

  it("un personaje importado de una campaña guarda de dónde viene", () => {
    const item = characterItem({ id: 7, nombre: "Thordak", clase: "", raza: "", nivel: 3, pgActuales: 20, pgMaximos: 34, pgTemporales: 0, ca: 17, iniciativa: 2, avatarUrl: null }, 5);
    expect(item.web).toEqual({ campaignId: 5, characterId: 7 });
    expect(planCombatants([item], [], "zero", {})[0].web).toEqual({ campaignId: 5, characterId: 7 });
    // Un enemigo del bestiario nunca lleva vínculo.
    expect(planCombatants([enemyItem({ id: 1, nombre: "Orco", tipo: "", cr: "1", pg: 15, ca: 13, iniciativa: 1, esBoss: false, imagenUrl: null }, 1)], [], "zero", {})[0].web).toBeUndefined();
  });

  it("solo ofrece los personajes vinculados a la campaña elegida", () => {
    const cs = [
      pj("a", "Thordak", { campaignId: 5, characterId: 7 }),
      pj("b", "Lyra", { campaignId: 9, characterId: 8 }),
      pj("c", "Manual", null),
      { ...pj("d", "Orco", { campaignId: 5, characterId: 9 }), kind: "enemy" as const },
    ];
    expect(linkedPcs(cs, 5).map((r) => r.name)).toEqual(["Thordak"]);
    expect(linkedPcs(cs, null)).toEqual([]);
  });

  it("el envío limita a enteros no negativos y los caídos van a 0", () => {
    const rows = linkedPcs([pj("a", "Thordak", { campaignId: 5, characterId: 7 }, -8)], 5);
    expect(hpPayload(rows)).toEqual([{ id: 7, pg_actuales: 0, pg_temporales: 2 }]);
  });

  it("detecta dos combatientes de la misma ficha", () => {
    const rows = linkedPcs([pj("a", "Thordak", { campaignId: 5, characterId: 7 }), pj("b", "Thordak 2", { campaignId: 5, characterId: 7 })], 5);
    expect(duplicateCharacters(rows)).toEqual(["Thordak", "Thordak 2"]);
    expect(duplicateCharacters(rows.slice(0, 1))).toEqual([]);
  });

  it("el vínculo con la web no viaja en los archivos de exportación", () => {
    const src = { combatants: [pj("a", "Thordak", { campaignId: 5, characterId: 7 })], turnIndex: 0, round: 1, started: false, log: [], narration: { title: "", text: "" }, tokens: [], templates: [], maps: [], activeMapId: null };
    const file = buildExport(src, "all", {});
    expect(JSON.stringify(file)).not.toContain("characterId");
    expect(file.battle?.combatants[0].name).toBe("Thordak");
  });
});

describe("personajes propios", () => {
  const raw = { personajes: [
    { id: 1, nombre: "Orlo", nivel: 2, pg_maximos: 12, pg_actuales: 12, ca: 11, campana_id: null },
    { id: 2, nombre: "Thordak", nivel: 3, pg_maximos: 34, pg_actuales: 20, ca: 17, campana_id: 5 },
    { id: "x", nombre: "roto" }, { id: 3, nombre: "" },
  ] };
  it("filtra entradas rotas y conserva la campaña", () => {
    const l = parseCharacters(raw);
    expect(l.map((c) => c.nombre)).toEqual(["Orlo", "Thordak"]);
    expect(l[0].campanaId).toBeNull();
    expect(l[1].campanaId).toBe(5);
    expect(parseCharacters(null)).toEqual([]);
  });
  it("solo enlaza con la ficha si pertenece a una campaña", () => {
    const [orlo, thordak] = parseCharacters(raw);
    expect(characterItem(orlo).web).toBeUndefined();
    expect(characterItem(thordak).web).toEqual({ campaignId: 5, characterId: 2 });
  });
});

describe("ficha de ataques y rasgos", () => {
  it("llega a la batalla como secciones saneadas", () => {
    const [e] = parseBestiary({ enemigos: [{ id: 1, nombre: "Ogro", pg: 59, ca: 11, ficha: [
      { t: "Acciones", x: "Maza. +6, 2d8+4" }, { t: "", x: "sin título" }, { t: "Vacía", x: "  " }, { t: 5, x: "malo" }, "roto",
    ] }] });
    expect(e.ficha).toEqual([{ t: "Acciones", x: "Maza. +6, 2d8+4" }]);
    const [c] = planCombatants([enemyItem(e, 1)], [], "zero", {});
    expect(c.sheet).toEqual([{ t: "Acciones", x: "Maza. +6, 2d8+4" }]);
  });
  it("sin ficha no añade la clave", () => {
    const [e] = parseBestiary({ enemigos: [{ id: 2, nombre: "Rata", pg: 1, ca: 10 }] });
    const [c] = planCombatants([enemyItem(e, 1)], [], "zero", {});
    expect("sheet" in c).toBe(false);
  });
  it("acota el número de secciones y su tamaño", () => {
    const [e] = parseBestiary({ enemigos: [{ id: 3, nombre: "X", pg: 1, ficha: Array.from({ length: 30 }, (_, i) => ({ t: `T${i}`, x: "y".repeat(5000) })) }] });
    expect(e.ficha).toHaveLength(12);
    expect(e.ficha![0].x).toHaveLength(1800);
  });
});
