import type { Combatant } from "./types";

/** Reglas de combate (2024) como funciones puras sobre un combatiente. */

export const DAMAGE_TYPES = [
  "Ácido", "Contundente", "Cortante", "Perforante", "Frío", "Fuego", "Fuerza",
  "Necrótico", "Psíquico", "Radiante", "Relámpago", "Trueno", "Veneno",
] as const;
export type Recharge = "short" | "long" | "turn" | "r5" | "r6" | "none";
export const RECHARGE_LABEL: Record<Recharge, string> = {
  short: "Descanso corto", long: "Descanso largo", turn: "Cada turno", r5: "Recarga 5–6", r6: "Recarga 6", none: "No se recupera",
};
export interface Use { id: string; name: string; max: number; used: number; recharge: Recharge }
export interface DeathSaves { s: number; f: number; stable?: boolean; dead?: boolean }

/** Daño tras resistencias, vulnerabilidades e inmunidades. */
export function adjustDamage(c: Combatant, amount: number, type?: string): { amount: number; note: string } {
  if (!type) return { amount, note: "" };
  if (c.immune?.includes(type)) return { amount: 0, note: ` (inmune a ${type.toLowerCase()})` };
  let a = amount, note = "";
  if (c.resist?.includes(type)) { a = Math.floor(a / 2); note = ` (resistencia: ${type.toLowerCase()})`; }
  if (c.vuln?.includes(type)) { a = a * 2; note += ` (vulnerable: ${type.toLowerCase()})`; }
  return { amount: a, note };
}

/** Aplica daño ya ajustado: PV temporales, salvaciones de muerte a 0 PV y concentración. */
export function takeDamage(c: Combatant, amount: number, crit = false): { c: Combatant; notes: string[] } {
  const notes: string[] = [];
  if (amount <= 0) return { c, notes };
  const absorbed = Math.min(c.tempHp, amount);
  const real = amount - absorbed;
  let next: Combatant = { ...c, tempHp: c.tempHp - absorbed };
  if (c.hp <= 0 && c.kind !== "enemy") {
    // Ya a 0 PV: cada golpe es un fallo (dos si es crítico); muerte instantánea si el daño iguala sus PV máximos.
    if (real >= c.maxHp) { next.death = { s: 0, f: 3, dead: true }; notes.push("muere por daño masivo"); }
    else if (real > 0) {
      const d = c.death ?? { s: 0, f: 0 };
      const f = Math.min(3, d.f + (crit ? 2 : 1));
      next.death = { s: d.s, f, ...(f >= 3 ? { dead: true } : {}) };
      notes.push(f >= 3 ? "falla su tercera salvación y muere" : `suma un fallo de muerte (${f}/3)`);
    }
  } else {
    const left = c.hp - real;
    next.hp = Math.max(0, left);
    if (next.hp === 0 && c.kind !== "enemy") {
      if (-left >= c.maxHp) { next.death = { s: 0, f: 3, dead: true }; notes.push("muere por daño masivo"); }
      else { next.death = { s: 0, f: 0 }; notes.push("cae inconsciente"); if (!next.conditions.includes("Inconsciente")) next.conditions = [...next.conditions, "Inconsciente"]; }
    }
  }
  if (real > 0 && next.conditions.includes("Concentración")) {
    if (next.hp === 0) { next.conditions = next.conditions.filter((k) => k !== "Concentración"); next.concDC = null; notes.push("pierde la concentración"); }
    else { next.concDC = Math.min(30, Math.max(10, Math.floor(real / 2))); notes.push(`salvación de concentración CD ${next.concDC}`); }
  }
  return { c: next, notes };
}

/** Curar a alguien a 0 PV le devuelve la consciencia y borra sus salvaciones de muerte. */
export function healUp(c: Combatant, amount: number): Combatant {
  if (amount <= 0 || c.death?.dead) return c;
  const next: Combatant = { ...c, hp: Math.min(c.maxHp, c.hp + amount) };
  if (c.hp <= 0 && next.hp > 0) { delete next.death; next.conditions = next.conditions.filter((k) => k !== "Inconsciente"); }
  return next;
}

/** Salvación de muerte con el d20 ya tirado. */
export function deathSave(c: Combatant, d20: number): { c: Combatant; text: string } {
  const d = c.death ?? { s: 0, f: 0 };
  if (d.dead || d.stable || c.hp > 0) return { c, text: "" };
  if (d20 === 20) {
    const n = healUp(c, 1);
    return { c: n, text: `saca un 20 en la salvación de muerte y recupera 1 PV` };
  }
  const f = Math.min(3, d.f + (d20 === 1 ? 2 : d20 < 10 ? 1 : 0));
  const s = Math.min(3, d.s + (d20 >= 10 ? 1 : 0));
  if (f >= 3) return { c: { ...c, death: { s, f, dead: true } }, text: `saca un ${d20}: tercer fallo, muere` };
  if (s >= 3) return { c: { ...c, death: { s: 0, f: 0, stable: true } }, text: `saca un ${d20}: tercer éxito, queda estable` };
  return { c: { ...c, death: { s, f } }, text: `saca un ${d20} en la salvación de muerte (${s} éxitos, ${f} fallos)` };
}

/** Al empezar su turno: duraciones de condiciones, acciones legendarias, usos por turno y recargas. */
export function startTurn(c: Combatant, rnd: () => number = Math.random): { c: Combatant; notes: string[] } {
  const notes: string[] = [];
  let next: Combatant = { ...c };
  if (c.condRounds) {
    const left: Record<string, number> = {};
    for (const [k, n] of Object.entries(c.condRounds)) {
      if (!c.conditions.includes(k)) continue;
      if (n <= 1) { next.conditions = next.conditions.filter((x) => x !== k); notes.push(`ya no está ${k.toLowerCase()}`); }
      else left[k] = n - 1;
    }
    next.condRounds = left;
  }
  if (c.legendary) next.legendary = { ...c.legendary, used: 0 };
  if (c.uses?.length) {
    next.uses = c.uses.map((u) => {
      if (u.used <= 0) return u;
      if (u.recharge === "turn") return { ...u, used: 0 };
      if (u.recharge === "r5" || u.recharge === "r6") {
        const r = Math.floor(rnd() * 6) + 1;
        const ok = r >= (u.recharge === "r5" ? 5 : 6);
        notes.push(`${u.name}: recarga ${r}${ok ? ", recuperada" : ""}`);
        return ok ? { ...u, used: 0 } : u;
      }
      return u;
    });
  }
  return { c: next, notes };
}

/** Descanso corto o largo (2024): el largo devuelve PV, espacios, usos y quita un nivel de agotamiento. */
export function rest(c: Combatant, kind: "short" | "long"): Combatant {
  const next: Combatant = { ...c };
  if (c.uses) next.uses = c.uses.map((u) => (u.recharge === "short" || kind === "long" ? { ...u, used: 0 } : u));
  if (kind === "long") {
    if (c.death?.dead) return next;
    next.hp = c.maxHp; next.tempHp = 0; delete next.death;
    next.conditions = c.conditions.filter((k) => k !== "Inconsciente");
    if (c.slotsUsed) next.slotsUsed = c.slotsUsed.map(() => 0);
    if (c.exhaustion) next.exhaustion = c.exhaustion - 1;
    if (c.hitDice) next.hitDice = { ...c.hitDice, used: 0 };     // 2024: el descanso largo devuelve todos los dados de golpe
  }
  return next;
}

const int = (v: unknown, lo: number, hi: number, d = 0) => typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d;
const types = (v: unknown) => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && (DAMAGE_TYPES as readonly string[]).includes(x)))] : [];

/** Campos de reglas validados para exportar, importar y guardar encuentros. */
export function rulesProp(src: object): Partial<Combatant> {
  const raw = src as Record<string, unknown>;
  const out: Partial<Combatant> = {};
  for (const k of ["resist", "vuln", "immune"] as const) { const t = types(raw[k]); if (t.length) out[k] = t; }
  if (Array.isArray(raw.slots)) { const s = raw.slots.slice(0, 9).map((v) => int(v, 0, 9)); if (s.some(Boolean)) { out.slots = s; out.slotsUsed = s.map((m, i) => Math.min(m, int(Array.isArray(raw.slotsUsed) ? raw.slotsUsed[i] : 0, 0, 9))); } }
  if (Array.isArray(raw.uses)) {
    const u = raw.uses.slice(0, 20).flatMap((x): Use[] => {
      if (!x || typeof x !== "object") return [];
      const o = x as Record<string, unknown>;
      const name = typeof o.name === "string" ? o.name.trim().slice(0, 40) : "";
      if (!name) return [];
      const max = int(o.max, 1, 99, 1);
      const recharge = (Object.keys(RECHARGE_LABEL) as Recharge[]).includes(o.recharge as Recharge) ? o.recharge as Recharge : "long";
      return [{ id: typeof o.id === "string" ? o.id.slice(0, 40) : Math.random().toString(36).slice(2, 10), name, max, used: int(o.used, 0, max), recharge }];
    });
    if (u.length) out.uses = u;
  }
  if (raw.legendary && typeof raw.legendary === "object") { const l = raw.legendary as Record<string, unknown>; const max = int(l.max, 0, 5); if (max) out.legendary = { max, used: int(l.used, 0, max) }; }
  const conSave = int(raw.conSave, -10, 20); if (conSave) out.conSave = conSave;
  const ex = int(raw.exhaustion, 0, 6); if (ex) out.exhaustion = ex;
  if (raw.inspiration === true) out.inspiration = true;
  if (raw.hitDice && typeof raw.hitDice === "object") {
    const h = raw.hitDice as Record<string, unknown>; const die = [6, 8, 10, 12].includes(h.die as number) ? (h.die as number) : 0; const max = int(h.max, 0, 30);
    if (die && max) out.hitDice = { die, max, used: int(h.used, 0, max) };
  }
  const conMod = int(raw.conMod, -5, 10); if (conMod) out.conMod = conMod;
  return out;
}

/** Estados con los que no se puede reaccionar (ni hacer ataques de oportunidad). */
const NO_REACT = ["Incapacitado", "Paralizado", "Aturdido", "Inconsciente", "Petrificado"];
const hostile = (a: Combatant, b: Combatant) => (a.kind === "enemy") !== (b.kind === "enemy");

/**
 * Quién podría hacer un ataque de oportunidad a `mover` al pasar de `from` a `to` (casillas): un enemigo en pie, que pueda
 * reaccionar, que lo tuviera a su alcance (1,5 m) y deje de tenerlo. Destrabarse lo evita. Es un aviso: decide el DM.
 */
export function opportunityAttackers(mover: Combatant, from: { cx: number; cy: number }, to: { cx: number; cy: number },
  others: { c: Combatant; cx: number; cy: number }[]): Combatant[] {
  if (mover.turn?.disengaged) return [];
  const d = (a: { cx: number; cy: number }, b: { cx: number; cy: number }) => Math.max(Math.abs(a.cx - b.cx), Math.abs(a.cy - b.cy));
  return others.filter(({ c, cx, cy }) => c.id !== mover.id && hostile(c, mover) && c.hp > 0 && !c.turn?.reaction
    && !c.conditions.some((k) => NO_REACT.includes(k)) && d(from, { cx, cy }) <= 1 && d(to, { cx, cy }) > 1).map((o) => o.c);
}
