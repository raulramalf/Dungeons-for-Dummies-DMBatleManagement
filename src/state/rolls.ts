import { create } from "zustand";
import { hitOf, roll, type AdvMode, type RollResult, type RollSpec } from "./dice";
import { useBattle } from "./store";

export type Outcome = "crit" | "hit" | "miss";

export interface RollEntry extends RollResult {
  id: number; who: string; kind: RollSpec["kind"]; label?: string; at: number;
  /** Combatiente al que apunta la tirada (id y nombre) y, en un ataque, si impacta contra su CA. */
  target?: { id: string; name: string; ac: number };
  outcome?: Outcome;
  /** El daño ya se aplicó al objetivo (para no aplicarlo dos veces). */
  applied?: boolean;
}

/** Historial de tiradas de esta sesión (no se guarda): lo último arriba. */
interface Rolls {
  rolls: RollEntry[]; mode: AdvMode; crit: boolean;
  /** Objetivo de los ataques y el daño. */
  targetId: string | null;
  /** Aplica solo el daño al objetivo al tirarlo. */
  autoApply: boolean;
  /** Anota en el registro todas las tiradas (no solo las que apuntan a alguien). */
  logAll: boolean;
  /** Quien sacó un 20 natural: su siguiente tirada de daño es crítica. */
  critFor: string | null;
  visible: boolean;
  setMode: (m: AdvMode) => void; setCrit: (c: boolean) => void;
  setTarget: (id: string | null) => void; setAutoApply: (v: boolean) => void; setLogAll: (v: boolean) => void;
  show: (v: boolean) => void;
  roll: (who: string, spec: RollSpec, rng?: () => number) => RollEntry;
  /** Aplica el daño (o cura) de una tirada a su objetivo. */
  apply: (id: number, as?: "damage" | "heal") => void;
  clear: () => void;
}

let seq = 0;
export const MAX_ROLLS = 12;

const OUTCOME_TEXT: Record<Outcome, string> = { crit: "impacta (¡crítico!)", hit: "impacta", miss: "falla" };

export const useRolls = create<Rolls>()((set, get) => ({
  rolls: [], mode: "normal", crit: false, targetId: null, autoApply: false, logAll: false, critFor: null, visible: false,
  setMode: (mode) => set({ mode }),
  setCrit: (crit) => set({ crit }),
  setTarget: (targetId) => set({ targetId }),
  setAutoApply: (autoApply) => set({ autoApply }),
  setLogAll: (logAll) => set({ logAll }),
  show: (visible) => set({ visible }),
  roll: (who, spec, rng) => {
    const st = get();
    const battle = useBattle.getState();
    const t = st.targetId ? battle.combatants.find((c) => c.id === st.targetId) : undefined;
    // Un 20 natural previo de este mismo atacante convierte su siguiente daño en crítico.
    const autoCrit = spec.kind === "damage" && !!who && st.critFor === who;
    const r = roll(spec, { mode: st.mode, crit: st.crit || autoCrit }, rng);
    const target = t ? { id: t.id, name: t.name, ac: t.ac } : undefined;
    const outcome = spec.kind === "attack" && target ? hitOf(r, target.ac) : undefined;
    const e: RollEntry = {
      ...r, id: ++seq, who, kind: spec.kind, label: spec.label, at: Date.now(), target, outcome,
      expr: autoCrit && !st.crit ? r.expr.replace("(crítico)", "(crítico por 20 natural)") : r.expr,
    };
    let critFor = st.critFor;
    if (spec.kind === "attack" && who) critFor = r.nat === 20 ? who : null; // un ataque posterior borra el aviso anterior
    if (spec.kind === "damage") critFor = null;
    // Daño: solo se aplica solo si hay objetivo y está activado.
    if (spec.kind === "damage" && target && st.autoApply && r.total > 0) { battle.damage(target.id, r.total); e.applied = true; }
    set({ rolls: [e, ...st.rolls].slice(0, MAX_ROLLS), critFor });
    // Registro: lo que apunta a alguien, o todo si está activado. El daño aplicado ya lo anota la propia acción.
    const label = spec.kind === "check" ? spec.label ?? "Habilidad" : spec.kind === "attack" ? "Ataque" : spec.kind === "damage" ? "Daño" : "Dados";
    if (spec.kind === "attack" && target && outcome) battle.addLog(`${who || "Tirada"} ataca a ${target.name} (CA ${target.ac}): ${r.total} → ${OUTCOME_TEXT[outcome]}`);
    else if (st.logAll && !e.applied) battle.addLog(`${who ? who + " · " : ""}${label} ${r.expr}: ${r.total}${r.nat === 20 ? " (20 natural)" : r.nat === 1 ? " (1 natural)" : ""}`);
    return e;
  },
  apply: (id, as = "damage") => {
    const e = get().rolls.find((x) => x.id === id);
    if (!e || !e.target || e.applied || e.total <= 0) return;
    const b = useBattle.getState();
    if (!b.combatants.some((c) => c.id === e.target!.id)) return; // el objetivo ya no está en la batalla
    if (as === "heal") b.heal(e.target.id, e.total); else b.damage(e.target.id, e.total);
    set({ rolls: get().rolls.map((x) => (x.id === id ? { ...x, applied: true } : x)) });
  },
  clear: () => set({ rolls: [], critFor: null }),
}));
