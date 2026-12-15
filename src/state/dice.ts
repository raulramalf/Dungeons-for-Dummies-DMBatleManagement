/** Dados: reconoce tiradas dentro de un texto («+5 al ataque», «2d8+4») y las tira. */

export type RollKind = "attack" | "damage";
export interface RollSpec { kind: RollKind; n: number; d: number; mod: number }
export type Seg = { text: string; roll?: RollSpec };
export type AdvMode = "normal" | "adv" | "dis";

export const MAX_DICE = 50, MAX_SIDES = 1000;

// Dados: «2d8+4», «1d8 + 3», «1d4». Bonificador de ataque: «+5» seguido de «al ataque», «·», «,», «.», «)» o fin de línea.
const RE = /(\d{1,2})\s*d\s*(\d{1,4})(?:\s*([+-])\s*(\d{1,3}))?|(?<![\dd])([+-]\s?\d{1,2})(?=\s*(?:al ataque|al impacto|para impactar|to hit|·|,|\.|\)|$))/gim;

/** Parte un texto en trozos: texto normal y tiradas pulsables. */
export function tokenize(text: string): Seg[] {
  const out: Seg[] = [];
  let last = 0;
  for (const m of text.matchAll(RE)) {
    const i = m.index ?? 0;
    let roll: RollSpec | null = null;
    if (m[1] !== undefined) {
      const n = Number(m[1]), d = Number(m[2]);
      const mod = m[4] !== undefined ? (m[3] === "-" ? -1 : 1) * Number(m[4]) : 0;
      if (n >= 1 && n <= MAX_DICE && d >= 2 && d <= MAX_SIDES) roll = { kind: "damage", n, d, mod };
    } else if (m[5] !== undefined) {
      roll = { kind: "attack", n: 1, d: 20, mod: Number(m[5].replace(/\s/g, "")) };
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
 * Tira una tirada. Ataque: d20 (con ventaja o desventaja: dos dados, se queda con el mejor o el peor).
 * Daño: n dados de d caras; en crítico se duplican los dados (no el bonificador).
 */
export function roll(spec: RollSpec, opts: { mode?: AdvMode; crit?: boolean } = {}, rng: () => number = Math.random): RollResult {
  if (spec.kind === "attack") {
    const mode = opts.mode ?? "normal";
    const dice = mode === "normal" ? [die(20, rng)] : [die(20, rng), die(20, rng)];
    const keep = mode === "adv" ? Math.max(...dice) : mode === "dis" ? Math.min(...dice) : dice[0];
    return { total: keep + spec.mod, dice, kept: [keep], mod: spec.mod, nat: keep === 20 ? 20 : keep === 1 ? 1 : undefined, expr: `d20${fmtMod(spec.mod)}${mode === "adv" ? " (ventaja)" : mode === "dis" ? " (desventaja)" : ""}` };
  }
  const n = opts.crit ? spec.n * 2 : spec.n;
  const dice = Array.from({ length: Math.min(n, MAX_DICE * 2) }, () => die(spec.d, rng));
  return { total: Math.max(0, dice.reduce((a, b) => a + b, 0) + spec.mod), dice, kept: dice, mod: spec.mod, expr: `${n}d${spec.d}${fmtMod(spec.mod)}${opts.crit ? " (crítico)" : ""}` };
}
