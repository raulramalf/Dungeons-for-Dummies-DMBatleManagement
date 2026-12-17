import { create } from "zustand";
import { attacksProp } from "./attacks";
import { cleanLook } from "./look";
import { imageUrlProp, initModProp, sheetProp, speedProp } from "./sheet";
import { rulesProp } from "./rules";
import { persist } from "zustand/middleware";
import type { Battle } from "./store";
import type { Combatant, Encounter, EncounterMap, Template } from "./types";

export type { Encounter, EncounterCombatant, EncounterMap } from "./types";

export const MAX_ENCOUNTERS = 100;
const uid = () => Math.random().toString(36).slice(2, 10);

type Src = Pick<Battle, "combatants" | "maps" | "activeMapId" | "tokens" | "templates">;

/** Guarda los combatientes elegidos (y el mapa activo con lo que hay en él, si se pide). */
export function buildEncounter(name: string, s: Src, selectedIds: string[], withMap: boolean): Encounter {
  const chosen = s.combatants.filter((c) => selectedIds.includes(c.id));
  const enc: Encounter = {
    id: uid(), name: name.trim().slice(0, 60) || "Encuentro", savedAt: new Date().toISOString(),
    combatants: chosen.map((c) => ({
      name: c.name, kind: c.kind, initiative: c.initiative, maxHp: c.maxHp, ac: c.ac, imageKey: c.imageKey ?? null, revealed: c.revealed, ...(c.hidden ? { hidden: true } : {}), ...cleanLook(c), ...sheetProp(c.sheet), ...initModProp(c.initMod), ...speedProp(c.speed), ...rulesProp(c), ...attacksProp(c.attacks), ...imageUrlProp(c.imageUrl),
    })),
  };
  const map = s.maps.find((m) => m.id === s.activeMapId);
  if (withMap && map) {
    const { id, ...def } = map;
    enc.map = {
      ...def, revealed: [...map.revealed],
      tokens: s.tokens.filter((t) => t.mapId === id)
        .map((t) => ({ c: chosen.findIndex((c) => c.id === t.combatantId), x: t.x, y: t.y }))
        .filter((t) => t.c >= 0),
      templates: s.templates.filter((t) => t.mapId === id).map(({ id: _i, mapId: _m, ...t }) => t),
    };
  }
  return enc;
}

export type InitiativeLoad = "keep" | "roll";

export interface Instance {
  combatants: Omit<Combatant, "id">[];
  map?: Omit<EncounterMap, "tokens" | "templates">;
  /** Fichas por índice de `combatants`. */
  tokens: { c: number; x: number; y: number }[];
  templates: Omit<Template, "id" | "mapId">[];
}

/** Prepara el encuentro para añadirlo: nombres sin chocar con los que ya hay, iniciativa guardada o d20 nuevo. */
export function instantiate(
  enc: Encounter, existingNames: string[], opts: { initiative: InitiativeLoad; withMap: boolean }, rng: () => number = Math.random,
): Instance {
  const taken = new Set(existingNames.map((n) => n.toLowerCase()));
  const combatants = enc.combatants.map((c) => {
    let name = c.name;
    if (taken.has(name.toLowerCase())) {
      // «Goblin 1» → «Goblin 2»…: se continúa la numeración en vez de repetir el nombre.
      const base = name.replace(/\s+\d+$/, "");
      let n = 2;
      while (taken.has(`${base} ${n}`.toLowerCase())) n++;
      name = `${base} ${n}`;
    }
    taken.add(name.toLowerCase());
    return {
      name, kind: c.kind, hp: c.maxHp, maxHp: c.maxHp, tempHp: 0, ac: c.ac, conditions: [], revealed: c.revealed, ...(c.hidden ? { hidden: true } : {}),
      initiative: opts.initiative === "roll" ? Math.floor(rng() * 20) + 1 : c.initiative, imageKey: c.imageKey, ...cleanLook(c), ...sheetProp(c.sheet), ...initModProp(c.initMod), ...speedProp(c.speed), ...rulesProp(c), ...attacksProp(c.attacks), ...imageUrlProp(c.imageUrl),
    };
  });
  const inst: Instance = { combatants, tokens: [], templates: [] };
  if (opts.withMap && enc.map) {
    const { tokens, templates, ...def } = enc.map;
    inst.map = { ...def, revealed: [...def.revealed] };
    inst.tokens = tokens.filter((t) => t.c >= 0 && t.c < combatants.length);
    inst.templates = templates;
  }
  return inst;
}

interface EncounterState {
  encounters: Encounter[];
  save(e: Encounter): void;
  /** Añade encuentros importados con ids nuevos, sin pasar del límite ni borrar los que hay. Devuelve cuántos entraron. */
  addMany(list: Encounter[]): { added: number; skipped: number };
  rename(id: string, name: string): void;
  remove(id: string): void;
}

export const useEncounters = create<EncounterState>()(
  persist(
    (set, get) => ({
      encounters: [],
      save: (e) => set((s) => ({ encounters: [e, ...s.encounters].slice(0, MAX_ENCOUNTERS) })),
      addMany: (list) => {
        const room = Math.max(0, MAX_ENCOUNTERS - get().encounters.length);
        const take = list.slice(0, room).map((e) => ({ ...e, id: uid() }));
        if (take.length > 0) set((s) => ({ encounters: [...take, ...s.encounters] }));
        return { added: take.length, skipped: list.length - take.length };
      },
      rename: (id, name) => set((s) => ({ encounters: s.encounters.map((e) => (e.id === id ? { ...e, name: name.trim().slice(0, 60) || e.name } : e)) })),
      remove: (id) => set((s) => ({ encounters: s.encounters.filter((e) => e.id !== id) })),
    }),
    { name: "dfd-encounters-v1", version: 1 },
  ),
);
