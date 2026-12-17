import { DAMAGE_TYPES } from "./rules";
import type { Section } from "./sheet";
import type { Shape } from "./types";

/**
 * Ataques y conjuros de un combatiente, con lo necesario para usarlos sobre el mapa: bonificador, daño, tipo,
 * alcance (en pies), y si es un conjuro de área, su forma y tamaño. Se sacan del texto de la ficha (la web la manda
 * como «Espada larga +5 · 1d8+3 cortante»; el bestiario, con frases como «+4 al ataque, alcance 1,5 m») y el DM
 * los corrige a mano.
 */
export interface Attack {
  id: string;
  name: string;
  /** Bonificador al ataque (null si no tira ataque, p. ej. un conjuro con salvación). */
  bonus: number | null;
  /** Daño como «1d8+3» (vacío si no hace daño). */
  damage: string;
  type?: string;
  /** Alcance en pies: 5 = cuerpo a cuerpo. */
  range: number;
  /** Alcance largo (a distancia, con desventaja), en pies. */
  long?: number;
  area?: { shape: Shape; size: number };
  /** Salvación que pide: característica y CD. */
  save?: { ability: string; dc: number };
}

const ATTACK_SECTIONS = /^(ataques?|acciones|acciones adicionales|reacciones|acciones legendarias|conjuros|trucos)/i;
const NUM = (s: string) => Number(s.replace(",", "."));
/** Pies a partir de «1,5 m», «9 m», «30 pies», «30 ft». */
const toFt = (v: number, unit: string) => (/^m/i.test(unit) ? Math.round((v / 1.5) * 5) : Math.round(v));
const uid = () => Math.random().toString(36).slice(2, 10);

const TYPE_STEMS: [RegExp, string][] = [
  [/[áa]cid/i, "Ácido"], [/contundent/i, "Contundente"], [/cortant/i, "Cortante"], [/perforant/i, "Perforante"],
  [/fr[íi]o/i, "Frío"], [/fuego|ígneo/i, "Fuego"], [/fuerza/i, "Fuerza"], [/necr[óo]tic/i, "Necrótico"],
  [/ps[íi]quic/i, "Psíquico"], [/radiant/i, "Radiante"], [/rel[áa]mpago|el[ée]ctric/i, "Relámpago"],
  [/trueno/i, "Trueno"], [/venen/i, "Veneno"],
];
export const typeOf = (text: string): string | undefined => TYPE_STEMS.find(([re]) => re.test(text))?.[1];
const ABIL: Record<string, string> = { fue: "Fuerza", des: "Destreza", con: "Constitución", int: "Inteligencia", sab: "Sabiduría", car: "Carisma" };

/** Un ataque a partir de una línea o frase; null si no tiene ni bonificador, ni daño, ni salvación. */
export function parseAttackLine(line: string): Attack | null {
  const text = line.replace(/\s+/g, " ").trim();
  if (text.length < 3) return null;
  const name = (text.split(/[.:·(]|\s[+\-−]\d/)[0] ?? "").trim().slice(0, 40) || "Ataque";
  const bm = /(?:^|[\s(:,])([+\-−]\d{1,2})(?=\s*(?:al ataque|para impactar|a impactar|·|,|\s|$))/.exec(text);
  const bonus = bm ? Number(bm[1].replace("−", "-")) : null;
  const dm = /(\d{1,2})\s*d\s*(\d{1,3})(?:\s*([+\-−])\s*(\d{1,3}))?/i.exec(text);
  const damage = dm ? `${dm[1]}d${dm[2]}${dm[4] ? `${dm[3] === "+" ? "+" : "-"}${dm[4]}` : ""}` : "";
  const sm = /salvaci[óo]n de (\p{L}{3})\p{L}*[^.\d]{0,20}CD\s*(\d{1,2})|CD\s*(\d{1,2})[^.]{0,30}?(Fue|Des|Con|Int|Sab|Car)\p{L}*/iu.exec(text);
  const save = sm ? { ability: ABIL[(sm[1] ?? sm[4]).slice(0, 3).toLowerCase()] ?? (sm[1] ?? sm[4]), dc: Number(sm[2] ?? sm[3]) } : undefined;
  if (bonus === null && !damage && !save) return null;
  // Alcance: «alcance 1,5 m», «a distancia 24/96 m», «alcance 18 m», «(30 pies)».
  let range = 5, long: number | undefined;
  const rm = /distancia\s*(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)\s*(m|pies|ft)?/i.exec(text);
  const am = /alcance\s*(?:de\s*)?(\d+(?:[.,]\d+)?)\s*(m\b|metros|pies|ft)/i.exec(text);
  if (rm) { const u = rm[3] ?? "m"; range = toFt(NUM(rm[1]), u); long = toFt(NUM(rm[2]), u); }
  else if (am) range = toFt(NUM(am[1]), am[2]);
  // Área: «esfera de 6 m», «cono de 4,5 m», «línea de 30 m», «cubo de 3 m», «radio de 6 m».
  const ar = /(esfera|radio|cono|l[íi]nea|cubo|cilindro)\s*(?:de\s*)?(\d+(?:[.,]\d+)?)\s*(m\b|metros|pies|ft)/i.exec(text);
  const area = ar ? {
    shape: (/cono/i.test(ar[1]) ? "cone" : /l[íi]nea/i.test(ar[1]) ? "line" : /cubo/i.test(ar[1]) ? "cube" : "sphere") as Shape,
    size: toFt(NUM(ar[2]), ar[3]),
  } : undefined;
  const type = typeOf(text.slice(dm ? dm.index : 0));
  return { id: uid(), name, bonus, damage, ...(type ? { type } : {}), range, ...(long ? { long } : {}), ...(area ? { area } : {}), ...(save ? { save } : {}) };
}

/** Ataques de las secciones de la ficha que los contienen (Ataques, Acciones, Conjuros…). */
export function attacksFromSheet(sheet: Section[] | undefined): Attack[] {
  const out: Attack[] = [];
  for (const s of sheet ?? []) {
    if (!ATTACK_SECTIONS.test(s.t.trim())) continue;
    // Una entrada por línea; el bestiario a veces junta varias en un párrafo: «Cimitarra. Ataque…. Arco corto. …».
    for (const raw of s.x.split(/\n+/)) {
      const a = parseAttackLine(raw);
      if (a && !/^multiataque/i.test(a.name)) out.push(a);
      if (out.length >= 20) return out;
    }
  }
  return out;
}

/** Datos de combate que la ficha trae en texto: velocidad, Constitución, salvación de CON, defensas y dados de golpe. */
export interface SheetStats { speed?: number; conMod?: number; conSave?: number; resist?: string[]; immune?: string[]; vuln?: string[]; hitDice?: number }

const typesIn = (text: string) => [...new Set(text.split(/[,;y]/).map((p) => typeOf(p)).filter((x): x is string => !!x))]
  .filter((t) => (DAMAGE_TYPES as readonly string[]).includes(t));

export function statsFromSheet(sheet: Section[] | undefined, speedText?: string | null): SheetStats {
  const out: SheetStats = {};
  const all = (sheet ?? []).map((s) => `${s.t}: ${s.x}`).join("\n");
  const sp = /velocidad\s*(\d+(?:[.,]\d+)?)\s*(m\b|metros|pies|ft)/i.exec(all) ?? (speedText ? /(\d+(?:[.,]\d+)?)\s*(m\b|metros|pies|ft)/i.exec(speedText) : null);
  if (sp) out.speed = toFt(NUM(sp[1]), sp[2]);
  const con = /\bCON\s+\d{1,2}\s*\(([+\-−]\d{1,2})\)/.exec(all);
  if (con) out.conMod = Number(con[1].replace("−", "-"));
  const cs = /\bCon\s*([+\-−]\d{1,2})\*?/.exec((sheet ?? []).find((s) => /salvaci/i.test(s.t))?.x ?? "");
  if (cs) out.conSave = Number(cs[1].replace("−", "-"));
  else if (out.conMod !== undefined) out.conSave = out.conMod;
  for (const s of sheet ?? []) {
    if (/^resistencias?/i.test(s.t)) out.resist = typesIn(s.x);
    else if (/^inmunidades?/i.test(s.t)) out.immune = typesIn(s.x);
    else if (/^vulnerabilidad/i.test(s.t)) out.vuln = typesIn(s.x);
  }
  const hd = /dados de golpe\s*(\d{1,2})/i.exec(all);
  if (hd) out.hitDice = Number(hd[1]);
  return out;
}

/** Validación para guardar, importar y exportar. */
export function cleanAttacks(raw: unknown): Attack[] {
  if (!Array.isArray(raw)) return [];
  const shapes = ["sphere", "cone", "line", "cube"];
  return raw.slice(0, 20).flatMap((x): Attack[] => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const name = typeof o.name === "string" ? o.name.trim().slice(0, 40) : "";
    if (!name) return [];
    const n = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
    const damage = typeof o.damage === "string" && /^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/.test(o.damage) ? o.damage : "";
    const a = o.area as Record<string, unknown> | undefined;
    const sv = o.save as Record<string, unknown> | undefined;
    const type = typeof o.type === "string" && (DAMAGE_TYPES as readonly string[]).includes(o.type) ? o.type : undefined;
    const long = n(o.long, 5, 2000);
    return [{
      id: typeof o.id === "string" ? o.id.slice(0, 20) : uid(), name, bonus: n(o.bonus, -10, 30), damage, range: n(o.range, 5, 2000) ?? 5,
      ...(type ? { type } : {}), ...(long ? { long } : {}),
      ...(a && shapes.includes(a.shape as string) && n(a.size, 5, 500) ? { area: { shape: a.shape as Shape, size: n(a.size, 5, 500)! } } : {}),
      ...(sv && typeof sv.ability === "string" && n(sv.dc, 1, 40) ? { save: { ability: sv.ability.slice(0, 20), dc: n(sv.dc, 1, 40)! } } : {}),
    }];
  });
}

export const attacksProp = (raw: unknown): { attacks?: Attack[] } => { const a = cleanAttacks(raw); return a.length ? { attacks: a } : {}; };
