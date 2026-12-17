import { create } from "zustand";
import { hitOf, roll, type AdvMode, type RollResult, type RollSpec } from "./dice";
import { useBattle } from "./store";
import { attackSituation, resolveMode } from "./situation";

export type Outcome = "crit" | "hit" | "miss";

export interface RollEntry extends RollResult {
  id: number; who: string; kind: RollSpec["kind"]; label?: string; at: number;
  /** Combatiente al que apunta la tirada (id y nombre) y, en un ataque, si impacta contra su CA. */
  target?: { id: string; name: string; ac: number };
  outcome?: Outcome;
  /** El daño ya se aplicó al objetivo (para no aplicarlo dos veces). */
  applied?: boolean;
  /** Por qué se tiró con ventaja o desventaja, o con un ajuste (condiciones, agotamiento). */
  note?: string;
  /** Tipo de daño de la tirada (para resistencias al aplicarlo). */
  dtype?: string;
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
  /** `ctx`: motivos de ventaja o desventaja que la app ya sabe (p. ej. alcance largo). */
  roll: (who: string, spec: RollSpec, rng?: () => number, ctx?: { adv?: string[]; dis?: string[] }) => RollEntry;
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
  roll: (who, spec, rng, ctx) => {
    const st = get();
    const battle = useBattle.getState();
    const t = st.targetId ? battle.combatants.find((c) => c.id === st.targetId) : undefined;
    // Un 20 natural previo de este mismo atacante convierte su siguiente daño en crítico.
    const autoCrit = spec.kind === "damage" && !!who && st.critFor === who;
    // Quien tira: por nombre (el combatiente en turno si hay varios iguales).
    const active = battle.combatants[battle.turnIndex];
    const att = active?.name === who ? active : battle.combatants.find((c) => c.name === who);
    let mode = st.mode, extra = 0, note: string | undefined, forceCrit = false;
    if (spec.kind === "attack" || spec.kind === "check") {
      // Las condiciones del atacante y del objetivo deciden ventaja o desventaja (solo en ataques), y el
      // agotamiento resta 2 por nivel a toda prueba de d20.
      const map = battle.maps.find((m) => m.id === battle.activeMapId);
      const ta = att && map ? battle.tokens.find((k) => k.mapId === map.id && k.combatantId === att.id) : undefined;
      const tt = t && map ? battle.tokens.find((k) => k.mapId === map.id && k.combatantId === t.id) : undefined;
      const dist = ta && tt && map ? Math.max(Math.abs(Math.floor(ta.x * map.cols) - Math.floor(tt.x * map.cols)), Math.abs(Math.floor(ta.y * map.rows) - Math.floor(tt.y * map.rows))) : null;
      const sit = attackSituation(att, spec.kind === "attack" ? t : undefined, dist);
      if (spec.kind === "check") { sit.adv.length = 0; sit.dis.length = 0; sit.autoCrit = false; }
      if (ctx?.adv) sit.adv.push(...ctx.adv);
      if (ctx?.dis) sit.dis.push(...ctx.dis);
      mode = resolveMode(st.mode, sit); extra = sit.mod;
      const why = [...sit.adv.map((x) => `ventaja: ${x}`), ...sit.dis.map((x) => `desventaja: ${x}`), ...(sit.modWhy ? [`${sit.mod} por ${sit.modWhy}`] : [])];
      if (sit.adv.length && sit.dis.length) why.push("ventaja y desventaja se anulan");
      note = why.length ? why.join(" · ") : undefined;
      forceCrit = sit.autoCrit;
    }
    const r = roll(extra ? { ...spec, mod: spec.mod + extra } : spec, { mode, crit: st.crit || autoCrit }, rng);
    const target = t ? { id: t.id, name: t.name, ac: t.ac } : undefined;
    let outcome = spec.kind === "attack" && target ? hitOf(r, target.ac) : undefined;
    // Contra un objetivo paralizado o inconsciente a 1,5 m, todo impacto es crítico.
    if (outcome === "hit" && forceCrit) { outcome = "crit"; note = [note, "crítico: objetivo paralizado o inconsciente a 1,5 m"].filter(Boolean).join(" · "); }
    const e: RollEntry = {
      ...r, id: ++seq, who, kind: spec.kind, label: spec.label, at: Date.now(), target, outcome, ...(note ? { note } : {}), ...(spec.dtype ? { dtype: spec.dtype } : {}),
      expr: autoCrit && !st.crit ? r.expr.replace("(crítico)", "(crítico por 20 natural)") : r.expr,
    };
    let critFor = st.critFor;
    if (spec.kind === "attack" && who) critFor = r.nat === 20 || outcome === "crit" ? who : null; // un ataque posterior borra el aviso anterior
    if (spec.kind === "damage") critFor = null;
    // Daño: solo se aplica solo si hay objetivo y está activado.
    if (spec.kind === "damage" && target && st.autoApply && r.total > 0) { battle.damage(target.id, r.total, spec.dtype); e.applied = true; }
    set({ rolls: [e, ...st.rolls].slice(0, MAX_ROLLS), critFor });
    // Registro: lo que apunta a alguien, o todo si está activado. El daño aplicado ya lo anota la propia acción.
    const label = spec.kind === "check" ? spec.label ?? "Habilidad" : spec.kind === "attack" ? "Ataque" : spec.kind === "damage" ? "Daño" : "Dados";
    if (spec.kind === "attack" && target && outcome) battle.addLog(`${who || "Tirada"} ataca a ${target.name} (CA ${target.ac}): ${r.total}${mode !== "normal" ? (mode === "adv" ? " con ventaja" : " con desventaja") : ""} → ${OUTCOME_TEXT[outcome]}${note ? ` (${note})` : ""}`);
    else if (st.logAll && !e.applied) battle.addLog(`${who ? who + " · " : ""}${label} ${r.expr}: ${r.total}${r.nat === 20 ? " (20 natural)" : r.nat === 1 ? " (1 natural)" : ""}`);
    return e;
  },
  apply: (id, as = "damage") => {
    const e = get().rolls.find((x) => x.id === id);
    if (!e || !e.target || e.applied || e.total <= 0) return;
    const b = useBattle.getState();
    if (!b.combatants.some((c) => c.id === e.target!.id)) return; // el objetivo ya no está en la batalla
    if (as === "heal") b.heal(e.target.id, e.total); else b.damage(e.target.id, e.total, e.dtype);
    set({ rolls: get().rolls.map((x) => (x.id === id ? { ...x, applied: true } : x)) });
  },
  clear: () => set({ rolls: [], critFor: null }),
}));
