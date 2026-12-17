/** Dados: reconoce tiradas dentro de un texto («+5 al ataque», «2d8+4», «Des +3») y las tira. */

/** attack: d20 + bonificador contra CA · damage: dados de daño · check: salvación o habilidad · dice: tirada libre. */
export type RollKind = "attack" | "damage" | "check" | "dice";
export interface RollSpec { kind: RollKind; n: number; d: number; mod: number; label?: string; /** Tipo de daño (para resistencias). */ dtype?: string }
export type Seg = { text: string; roll?: RollSpec };
export type AdvMode = "normal" | "adv" | "dis";

export const MAX_DICE = 50, MAX_SIDES = 1000;

const ABILITIES: Record<string, string> = { fue: "Fuerza", des: "Destreza", con: "Constitución", int: "Inteligencia", sab: "Sabiduría", car: "Carisma" };
const abilityOf = (w: string) => ABILITIES[w.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").slice(0, 3)] ?? w;

// Habilidades de la ficha («Atletismo +5», «Percepción +3»), con la iniciativa: tiran un d20 con ese bonificador.
const SKILLS = "Atletismo|Acrobacias|Sigilo|Prestidigitaci[oó]n|Arcana|Historia|Investigaci[oó]n|Naturaleza|Religi[oó]n|Medicina|Percepci[oó]n|Perspicacia|Supervivencia|Trato con animales|Enga[ñn]o|Intimidaci[oó]n|Actuaci[oó]n|Persuasi[oó]n|Iniciativa";

const SIGN = String.raw`[+\-−]\s?\d{1,2}`;
const END = String.raw`(?=\s*(?:al ataque|al impacto|para (?:impactar|golpear|atacar)|to hit|contra (?:la )?CA|vs\.? ?CA|·|,|;|\.|\)|$))`;
// 1) dados «2d8+4»  2) característica «Des +3» (salvación o habilidad)
// 3) bonificador de ataque: «+5 al ataque», «Espada +5 ·», «ataque cuerpo a cuerpo: +6», «bonificador +4»
const RE = new RegExp(
  String.raw`(?<dn>\d{1,2})\s*d\s*(?<ds>\d{1,4})(?:\s*(?<sg>[+\-−])\s*(?<dm>\d{1,3}))?` +
  String.raw`|\b(?<ab>Fue(?:rza)?|Des(?:treza)?|Con(?:stituci[oó]n)?|Int(?:eligencia)?|Sab(?:idur[ií]a)?|Car(?:isma)?)\b\.?\s*(?<abm>${SIGN})\b` +
  // «FUE 17 (+3)»: la puntuación seguida de su modificador entre paréntesis (sección «Características»).
  String.raw`|\b(?<ab2>Fue|Des|Con|Int|Sab|Car)\s+\d{1,2}\s*\((?<ab2m>${SIGN})\)` +
  // «Competencia +2» es un dato, no una tirada: se reconoce solo para no convertirlo en bonificador de ataque.
  String.raw`|\b(?<nr>Competencia)\s*${SIGN}` +
  String.raw`|(?<![\p{L}])(?<sk>${SKILLS})\s*(?<skm>${SIGN})\b` +
  String.raw`|(?<![\dd])(?<atk>${SIGN})${END}` +
  String.raw`|(?<=(?:ataque|impactar|golpear|bonificador)[^+\-−\d\n]{0,40})(?<atk2>${SIGN})`,
  "gimu",
);

const num = (s: string) => Number(s.replace(/\s/g, "").replace("−", "-"));

/** Parte un texto en trozos: texto normal y tiradas pulsables. */
export function tokenize(text: string): Seg[] {
  const out: Seg[] = [];
  let last = 0;
  for (const m of text.matchAll(RE)) {
    const g = m.groups ?? {};
    const i = m.index ?? 0;
    let roll: RollSpec | null = null;
    if (g.dn !== undefined) {
      const n = Number(g.dn), d = Number(g.ds);
      const mod = g.dm !== undefined ? (g.sg === "+" ? 1 : -1) * Number(g.dm) : 0;
      if (n >= 1 && n <= MAX_DICE && d >= 2 && d <= MAX_SIDES) roll = { kind: "damage", n, d, mod };
    } else if (g.ab !== undefined) {
      roll = { kind: "check", n: 1, d: 20, mod: num(g.abm), label: abilityOf(g.ab) };
    } else if (g.ab2 !== undefined) {
      roll = { kind: "check", n: 1, d: 20, mod: num(g.ab2m), label: abilityOf(g.ab2) };
    } else if (g.sk !== undefined) {
      roll = { kind: "check", n: 1, d: 20, mod: num(g.skm), label: g.sk.charAt(0).toUpperCase() + g.sk.slice(1) };
    } else if (g.atk !== undefined || g.atk2 !== undefined) {
      roll = { kind: "attack", n: 1, d: 20, mod: num((g.atk ?? g.atk2)!) };
    }
    if (!roll) continue;
    if (i > last) out.push({ text: text.slice(last, i) });
    out.push({ text: m[0], roll });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export interface RollResult { total: number; dice: number[]; kept: number[]; mod: number; nat?: 1 | 20; expr: string }

const die = (sides: number, rng: () => number) => 1 + Math.floor(rng() * sides);
const fmtMod = (m: number) => (m === 0 ? "" : m > 0 ? `+${m}` : `${m}`);

/**
 * Tira una tirada. Ataque y habilidad: d20 (con ventaja o desventaja: dos dados, el mejor o el peor).
 * Daño: n dados de d caras; en crítico se duplican los dados (no el bonificador). Libre: suma tal cual.
 */
export function roll(spec: RollSpec, opts: { mode?: AdvMode; crit?: boolean } = {}, rng: () => number = Math.random): RollResult {
  if (spec.kind === "attack" || spec.kind === "check") {
    const mode = opts.mode ?? "normal";
    const dice = mode === "normal" ? [die(20, rng)] : [die(20, rng), die(20, rng)];
    const keep = mode === "adv" ? Math.max(...dice) : mode === "dis" ? Math.min(...dice) : dice[0];
    return { total: keep + spec.mod, dice, kept: [keep], mod: spec.mod, nat: keep === 20 ? 20 : keep === 1 ? 1 : undefined, expr: `d20${fmtMod(spec.mod)}${mode === "adv" ? " (ventaja)" : mode === "dis" ? " (desventaja)" : ""}` };
  }
  const crit = spec.kind === "damage" && !!opts.crit;
  const n = crit ? spec.n * 2 : spec.n;
  const dice = Array.from({ length: Math.min(n, MAX_DICE * 2) }, () => die(spec.d, rng));
  const sum = dice.reduce((a, b) => a + b, 0) + spec.mod;
  return { total: spec.kind === "damage" ? Math.max(0, sum) : sum, dice, kept: dice, mod: spec.mod, expr: `${n}d${spec.d}${fmtMod(spec.mod)}${crit ? " (crítico)" : ""}` };
}

/** Resultado de un ataque contra una CA: el 20 natural siempre impacta (y es crítico) y el 1 natural siempre falla. */
export function hitOf(r: Pick<RollResult, "total" | "nat">, ac: number): "crit" | "hit" | "miss" {
  if (r.nat === 20) return "crit";
  if (r.nat === 1) return "miss";
  return r.total >= ac ? "hit" : "miss";
}
