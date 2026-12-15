import { create } from "zustand";
import { roll, type AdvMode, type RollResult, type RollSpec } from "./dice";

export interface RollEntry extends RollResult { id: number; who: string; kind: RollSpec["kind"]; at: number }

/** Historial de tiradas de esta sesión (no se guarda): lo último arriba. */
interface Rolls {
  rolls: RollEntry[]; mode: AdvMode; crit: boolean;
  setMode: (m: AdvMode) => void; setCrit: (c: boolean) => void;
  roll: (who: string, spec: RollSpec, rng?: () => number) => RollEntry;
  clear: () => void;
}

let seq = 0;
export const MAX_ROLLS = 12;

export const useRolls = create<Rolls>()((set, get) => ({
  rolls: [], mode: "normal", crit: false,
  setMode: (mode) => set({ mode }),
  setCrit: (crit) => set({ crit }),
  roll: (who, spec, rng) => {
    const { mode, crit } = get();
    const r = roll(spec, { mode, crit }, rng);
    const e: RollEntry = { ...r, id: ++seq, who, kind: spec.kind, at: Date.now() };
    set({ rolls: [e, ...get().rolls].slice(0, MAX_ROLLS) });
    return e;
  },
  clear: () => set({ rolls: [] }),
}));
