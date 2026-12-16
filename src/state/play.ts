import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

/**
 * Reglas del modo jugador (las decide el DM):
 *  - «free»: cada jugador mueve su ficha cuando quiere.
 *  - «turn»: con el combate empezado, solo en su turno (fuera de combate, libre).
 *  - «locked»: nadie se mueve (el DM está narrando).
 */
export type MoveMode = "free" | "turn" | "locked";
export const MOVE_MODES: readonly MoveMode[] = ["free", "turn", "locked"];
export const MOVE_LABEL: Record<MoveMode, string> = { free: "Libre", turn: "Solo en su turno", locked: "Bloqueado" };

export const usePlay = create<{ mode: MoveMode; setMode: (m: MoveMode) => void }>()(
  persist(
    (set) => ({ mode: "free", setMode: (mode) => set({ mode: MOVE_MODES.includes(mode) ? mode : "free" }) }),
    { name: "dfd-play-v1", storage: createJSONStorage(() => localStorage), partialize: (s) => ({ mode: s.mode }) },
  ),
);
