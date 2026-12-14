import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Combatant, LogEntry, ModuleId, Narration } from "./types";

type Snapshot = Pick<Battle, "combatants" | "turnIndex" | "round">;

interface Battle {
  combatants: Combatant[];
  turnIndex: number;
  round: number;
  started: boolean;
  log: LogEntry[];
  narration: Narration;
  modules: Record<ModuleId, boolean>;
  past: Snapshot[];
}

interface Actions {
  addCombatant(c: Omit<Combatant, "id" | "tempHp" | "conditions" | "revealed"> & Partial<Pick<Combatant, "tempHp" | "conditions" | "revealed">>): void;
  removeCombatant(id: string): void;
  setInitiative(id: string, value: number): void;
  damage(id: string, amount: number): void;
  heal(id: string, amount: number): void;
  setTempHp(id: string, amount: number): void;
  toggleCondition(id: string, condition: string): void;
  toggleReveal(id: string): void;
  nextTurn(): void;
  prevTurn(): void;
  setNarration(n: Narration): void;
  toggleModule(m: ModuleId): void;
  undo(): void;
  resetBattle(): void;
}

export type BattleStore = Battle & Actions;

const uid = () => Math.random().toString(36).slice(2, 10);
const MAX_UNDO = 50;

const sortByInitiative = (list: Combatant[]) =>
  [...list].sort((a, b) => b.initiative - a.initiative);

const isOut = (c: Combatant) => c.kind === "enemy" && c.hp <= 0;

const initial = (): Battle => ({
  combatants: [],
  turnIndex: 0,
  round: 1,
  started: false,
  log: [],
  narration: { title: "", text: "" },
  modules: { initiative: true, active: true, narration: true, log: true },
  past: [],
});

export const useBattle = create<BattleStore>()(
  persist(
    (set, get) => {
      /** Aplica un cambio guardando antes una instantánea para poder deshacer. */
      const commit = (fn: (s: Battle) => Partial<Battle>, logText?: string) =>
        set((s) => {
          const snap: Snapshot = { combatants: s.combatants, turnIndex: s.turnIndex, round: s.round };
          const patch = fn(s);
          const round = patch.round ?? s.round;
          const log = logText ? [{ id: uid(), round, text: logText }, ...s.log].slice(0, 200) : s.log;
          return { ...patch, log, past: [...s.past, snap].slice(-MAX_UNDO) };
        });

      const update = (id: string, fn: (c: Combatant) => Combatant) =>
        (s: Battle) => ({ combatants: s.combatants.map((c) => (c.id === id ? fn(c) : c)) });

      const find = (id: string) => get().combatants.find((c) => c.id === id);

      return {
        ...initial(),

        addCombatant: (c) =>
          commit((s) => {
            const activeId = s.combatants[s.turnIndex]?.id;
            const combatants = sortByInitiative([
              ...s.combatants,
              { tempHp: 0, conditions: [], revealed: true, ...c, id: uid() },
            ]);
            const idx = combatants.findIndex((x) => x.id === activeId);
            return { combatants, turnIndex: s.started && idx >= 0 ? idx : 0 };
          }, `${c.name} entra en combate`),

        removeCombatant: (id) =>
          commit((s) => {
            const idx = s.combatants.findIndex((c) => c.id === id);
            const combatants = s.combatants.filter((c) => c.id !== id);
            let turnIndex = s.turnIndex;
            if (idx < turnIndex) turnIndex -= 1;
            if (turnIndex >= combatants.length) turnIndex = 0;
            return { combatants, turnIndex };
          }, `${find(id)?.name ?? "?"} sale del combate`),

        setInitiative: (id, value) =>
          commit((s) => {
            const activeId = s.combatants[s.turnIndex]?.id;
            const combatants = sortByInitiative(update(id, (c) => ({ ...c, initiative: value }))(s).combatants);
            const idx = combatants.findIndex((x) => x.id === activeId);
            return { combatants, turnIndex: s.started && idx >= 0 ? idx : 0 };
          }),

        damage: (id, amount) => {
          const target = find(id);
          if (!target || amount <= 0) return;
          const absorbed = Math.min(target.tempHp, amount);
          const real = amount - absorbed;
          commit(
            update(id, (c) => ({ ...c, tempHp: c.tempHp - absorbed, hp: Math.max(0, c.hp - real) })),
            `${target.name} recibe ${amount} de daño`,
          );
        },

        heal: (id, amount) => {
          const target = find(id);
          if (!target || amount <= 0) return;
          commit(
            update(id, (c) => ({ ...c, hp: Math.min(c.maxHp, c.hp + amount) })),
            `${target.name} recupera ${amount} PV`,
          );
        },

        setTempHp: (id, amount) => commit(update(id, (c) => ({ ...c, tempHp: Math.max(0, amount) }))),

        toggleCondition: (id, condition) => {
          const target = find(id);
          if (!target) return;
          const has = target.conditions.includes(condition);
          commit(
            update(id, (c) => ({
              ...c,
              conditions: has ? c.conditions.filter((x) => x !== condition) : [...c.conditions, condition],
            })),
            `${target.name}: ${has ? "ya no está" : "queda"} ${condition.toLowerCase()}`,
          );
        },

        toggleReveal: (id) => commit(update(id, (c) => ({ ...c, revealed: !c.revealed }))),

        nextTurn: () =>
          commit((s) => {
            const n = s.combatants.length;
            if (n === 0) return {};
            // Primera pulsación: empieza el combate en el de mayor iniciativa.
            if (!s.started) return { started: true, turnIndex: 0 };
            let idx = s.turnIndex;
            let round = s.round;
            for (let i = 0; i < n; i++) {
              idx += 1;
              if (idx >= n) { idx = 0; round += 1; }
              if (!isOut(s.combatants[idx])) break;
            }
            return { turnIndex: idx, round };
          }),

        prevTurn: () =>
          commit((s) => {
            const n = s.combatants.length;
            if (n === 0) return {};
            let idx = s.turnIndex;
            let round = s.round;
            for (let i = 0; i < n; i++) {
              idx -= 1;
              if (idx < 0) { idx = n - 1; round = Math.max(1, round - 1); }
              if (!isOut(s.combatants[idx])) break;
            }
            return { turnIndex: idx, round };
          }),

        setNarration: (narration) => set({ narration }),

        toggleModule: (m) => set((s) => ({ modules: { ...s.modules, [m]: !s.modules[m] } })),

        undo: () =>
          set((s) => {
            const last = s.past[s.past.length - 1];
            if (!last) return {};
            return { ...last, past: s.past.slice(0, -1) };
          }),

        resetBattle: () => set((s) => ({ ...initial(), modules: s.modules, narration: s.narration })),
      };
    },
    { name: "dfd-battle-v1", version: 1 },
  ),
);
