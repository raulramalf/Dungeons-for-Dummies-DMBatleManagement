import { describe, expect, it } from "vitest";
import { attacksFromSheet, cleanAttacks, parseAttackLine, statsFromSheet } from "./attacks";

describe("ataques desde la ficha", () => {
  it("formato de la web: «Espada larga +5 · 1d8+3 cortante»", () => {
    expect(parseAttackLine("Espada larga +5 · 1d8+3 cortante")).toMatchObject({ name: "Espada larga", bonus: 5, damage: "1d8+3", type: "Cortante", range: 5 });
  });
  it("formato del bestiario, con alcance a distancia", () => {
    const a = parseAttackLine("Arco corto. Ataque con arma a distancia: +4 al ataque, distancia 24/96 m, un objetivo. Impacto: 5 (1d6 + 2) de daño perforante.");
    expect(a).toMatchObject({ name: "Arco corto", bonus: 4, damage: "1d6+2", type: "Perforante", range: 80, long: 320 });
  });
  it("conjuro de área con salvación", () => {
    const a = parseAttackLine("Bola de fuego: esfera de 6 m, alcance 45 m, salvación de Destreza CD 15, 8d6 de fuego");
    expect(a).toMatchObject({ bonus: null, damage: "8d6", type: "Fuego", range: 150, area: { shape: "sphere", size: 20 }, save: { ability: "Destreza", dc: 15 } });
  });
  it("solo de las secciones de ataques, sin «Multiataque»", () => {
    const list = attacksFromSheet([
      { t: "Combate", x: "CA 15 · Iniciativa +2 · Velocidad 9 m" },
      { t: "Ataques", x: "Espada larga +5 · 1d8+3 cortante\nArco largo +4 · 1d8+2 perforante" },
      { t: "Acciones", x: "Multiataque. Hace dos ataques con +5." },
    ]);
    expect(list.map((a) => a.name)).toEqual(["Espada larga", "Arco largo"]);
  });
  it("valida lo importado", () => {
    expect(cleanAttacks([{ name: "X", bonus: 99, damage: "rm -rf", range: 1 }, { name: "" }, 3])).toEqual([expect.objectContaining({ name: "X", bonus: 30, damage: "", range: 5 })]);
  });
});

describe("estadísticas desde la ficha", () => {
  it("velocidad, CON, salvación y dados de golpe del personaje", () => {
    expect(statsFromSheet([
      { t: "Características", x: "FUE 16 (+3) · DES 12 (+1) · CON 14 (+2)" },
      { t: "Salvaciones (* competente)", x: "Fue +5* · Des +1 · Con +4*" },
      { t: "Combate", x: "CA 16 · Velocidad 9 m · Dados de golpe 3" },
    ])).toEqual({ speed: 30, conMod: 2, conSave: 4, hitDice: 3 });
  });
  it("defensas del bestiario y velocidad en texto aparte", () => {
    expect(statsFromSheet([{ t: "Resistencias", x: "frío; contundente, perforante y cortante de ataques no mágicos" }, { t: "Inmunidades", x: "veneno" }], "12 m, volar 18 m"))
      .toMatchObject({ speed: 40, resist: ["Frío", "Contundente", "Perforante", "Cortante"], immune: ["Veneno"] });
  });
});
