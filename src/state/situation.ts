import type { AdvMode } from "./dice";
import type { Combatant } from "./types";

/**
 * Ventaja, desventaja y crítico automático de un ataque según las condiciones de quien ataca y de su objetivo
 * (reglas de 2024). `dist` es la distancia en casillas entre las dos fichas (null si alguna no está en el mapa):
 * sirve para «Derribado» (ventaja cuerpo a cuerpo, desventaja a distancia) y para el crítico automático a 1,5 m.
 */
export interface Situation { adv: string[]; dis: string[]; autoCrit: boolean; mod: number; modWhy?: string }

const has = (c: Combatant | undefined, k: string) => !!c?.conditions.includes(k);

export function attackSituation(att: Combatant | undefined, tgt: Combatant | undefined, dist: number | null): Situation {
  const adv: string[] = [], dis: string[] = [];
  const near = dist !== null && dist <= 1;
  if (att) {
    if (has(att, "Cegado")) dis.push(`${att.name} está cegado`);
    if (has(att, "Asustado")) dis.push(`${att.name} está asustado`);
    if (has(att, "Envenenado")) dis.push(`${att.name} está envenenado`);
    if (has(att, "Derribado")) dis.push(`${att.name} está derribado`);
    if (has(att, "Restringido")) dis.push(`${att.name} está restringido`);
    if (has(att, "Invisible")) adv.push(`${att.name} es invisible`);
  }
  if (tgt) {
    for (const [k, txt] of [["Cegado", "cegado"], ["Paralizado", "paralizado"], ["Petrificado", "petrificado"], ["Restringido", "restringido"], ["Aturdido", "aturdido"], ["Inconsciente", "inconsciente"]] as const) {
      if (has(tgt, k)) adv.push(`${tgt.name} está ${txt}`);
    }
    if (has(tgt, "Derribado")) {
      if (dist === null || near) adv.push(`${tgt.name} está derribado${dist === null ? " (si es cuerpo a cuerpo)" : ""}`);
      else dis.push(`${tgt.name} está derribado y lejos`);
    }
    if (has(tgt, "Invisible")) dis.push(`${tgt.name} es invisible`);
    if (has(tgt, "Esquivando")) dis.push(`${tgt.name} está esquivando`);
  }
  const autoCrit = !!tgt && (has(tgt, "Paralizado") || has(tgt, "Inconsciente")) && (dist === null || near);
  const ex = att?.exhaustion ?? 0;
  return { adv, dis, autoCrit, mod: ex > 0 ? -2 * ex : 0, ...(ex > 0 ? { modWhy: `agotamiento ${ex}` } : {}) };
}

/** Combina la elección manual con la situación: ventaja y desventaja a la vez se anulan. */
export function resolveMode(manual: AdvMode, s: Pick<Situation, "adv" | "dis">): AdvMode {
  const a = manual === "adv" || s.adv.length > 0, d = manual === "dis" || s.dis.length > 0;
  return a && d ? "normal" : a ? "adv" : d ? "dis" : "normal";
}
