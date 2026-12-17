import type { Combatant } from "../state/types";
import type { WebCharacter, WebEnemy } from "./types";

export type InitiativeMode = "roll" | "mod" | "zero";

/** Lo que hay que crear en la batalla, ya con la imagen resuelta pero sin guardar. */
export interface ImportItem {
  name: string;
  kind: "enemy" | "pc";
  hp: number; maxHp: number; tempHp: number; ac: number;
  initMod: number;
  imageUrl: string | null;
  count: number;
  /** Ataques, rasgos… para consultar durante el combate. */
  sheet?: { t: string; x: string }[];
  /** Personaje de campaña: de dónde viene, para poder devolverle los PG. */
  web?: { campaignId: number; characterId: number };
}

export const enemyItem = (e: WebEnemy, count: number): ImportItem => ({
  name: e.nombre, kind: "enemy", hp: e.pg, maxHp: e.pg, tempHp: 0, ac: e.ca, initMod: e.iniciativa, imageUrl: e.imagenUrl, count, sheet: e.ficha,
});

export const characterItem = (c: WebCharacter, campaignId: number | null = c.campanaId ?? null): ImportItem => {
  // Sin PG máximos en la ficha (personaje sin estadísticas) se usa 1 para no crear un combatiente roto.
  const maxHp = Math.max(1, c.pgMaximos);
  return {
    name: c.nombre, kind: "pc", maxHp, hp: Math.min(maxHp, c.pgActuales), tempHp: c.pgTemporales, ac: c.ca,
    initMod: c.iniciativa, imageUrl: c.avatarUrl, count: 1, sheet: c.ficha, ...(campaignId ? { web: { campaignId, characterId: c.id } } : {}),
  };
};

export const rollInitiative = (mode: InitiativeMode, mod: number, rng: () => number = Math.random): number => {
  if (mode === "zero") return 0;
  if (mode === "mod") return mod;
  return Math.floor(rng() * 20) + 1 + mod;
};

type NewCombatant = Omit<Combatant, "id" | "tempHp" | "conditions" | "revealed"> & Partial<Pick<Combatant, "tempHp" | "imageKey" | "web" | "sheet" | "initMod">>;

/**
 * Convierte los elementos en combatientes: los duplicados se numeran («Goblin 1», «Goblin 2»…) y los que
 * ya existen en la batalla continúan la numeración, igual que hace el bestiario de la web al duplicar.
 */
export function planCombatants(
  items: ImportItem[],
  existingNames: string[],
  mode: InitiativeMode,
  imageKeys: Record<string, string | null>,
  rng: () => number = Math.random,
): NewCombatant[] {
  const taken = new Set(existingNames.map((n) => n.toLowerCase()));
  const out: NewCombatant[] = [];
  for (const it of items) {
    if (it.count <= 0) continue;
    const numbered = it.count > 1;
    for (let i = 1; i <= it.count; i++) {
      let name = numbered ? `${it.name} ${i}` : it.name;
      // Si el nombre ya está en la batalla se añade el siguiente número libre.
      if (taken.has(name.toLowerCase())) {
        let n = 2;
        while (taken.has(`${it.name} ${n}`.toLowerCase())) n++;
        name = `${it.name} ${n}`;
      }
      taken.add(name.toLowerCase());
      out.push({
        name, kind: it.kind, initiative: Math.min(99, Math.max(-99, rollInitiative(mode, it.initMod, rng))),
        hp: it.hp, maxHp: it.maxHp, tempHp: it.tempHp, ac: it.ac,
        imageKey: it.imageUrl ? (imageKeys[it.imageUrl] ?? null) : null,
        // Si no se pudo copiar, se guarda la dirección para mostrarla directamente.
        ...(it.imageUrl && !imageKeys[it.imageUrl] && /^https:\/\//i.test(it.imageUrl) ? { imageUrl: it.imageUrl.slice(0, 800) } : {}),
        ...(it.web ? { web: it.web } : {}),
        ...(it.sheet?.length ? { sheet: it.sheet } : {}),
        ...(it.initMod ? { initMod: Math.max(-20, Math.min(20, it.initMod)) } : {}),
      });
    }
  }
  return out;
}
