import type { Combatant } from "../state/types";

export interface HpRow { id: string; name: string; characterId: number; hp: number; tempHp: number; maxHp: number }

/** Personajes de la batalla que vienen de la ficha de esa campaña (los únicos a los que se puede devolver PG). */
export function linkedPcs(combatants: Combatant[], campaignId: number | null): HpRow[] {
  if (campaignId === null) return [];
  return combatants
    .filter((c) => c.kind === "pc" && c.web?.campaignId === campaignId)
    .map((c) => ({ id: c.id, name: c.name, characterId: c.web!.characterId, hp: Math.max(0, c.hp), tempHp: Math.max(0, c.tempHp), maxHp: c.maxHp }));
}

/** Dos combatientes de la misma ficha no pueden enviarse a la vez: la web los rechazaría y no se guardaría ninguno. */
export function duplicateCharacters(rows: HpRow[]): string[] {
  const seen = new Map<number, string>();
  const dup = new Set<string>();
  for (const r of rows) {
    const first = seen.get(r.characterId);
    if (first) { dup.add(first); dup.add(r.name); } else seen.set(r.characterId, r.name);
  }
  return [...dup];
}

export const hpPayload = (rows: HpRow[]) =>
  rows.map((r) => ({ id: r.characterId, pg_actuales: Math.min(99999, Math.round(r.hp)), pg_temporales: Math.min(99999, Math.round(r.tempHp)) }));
