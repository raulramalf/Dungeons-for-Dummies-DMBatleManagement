import { useEffect, useState } from "react";
import { useRolls, type RollEntry } from "../state/rolls";
import { useBattle } from "../state/store";
import type { AdvMode } from "../state/dice";
import { Icon } from "./Icon";

const MODES: { id: AdvMode; label: string }[] = [{ id: "normal", label: "Normal" }, { id: "adv", label: "Ventaja" }, { id: "dis", label: "Desventaja" }];
const FREE = [4, 6, 8, 10, 12, 20, 100];
const KIND: Record<RollEntry["kind"], string> = { attack: "Ataque", damage: "Daño", check: "Habilidad", dice: "Dados" };
const OUT = { crit: "¡Impacta! Crítico", hit: "Impacta", miss: "Falla" } as const;

const detail = (r: RollEntry) => {
  const mod = r.mod === 0 ? "" : r.mod > 0 ? ` +${r.mod}` : ` ${r.mod}`;
  if (r.kind === "attack" || r.kind === "check") return `${r.dice.length > 1 ? `[${r.dice.join(", ")}] → ${r.kept[0]}` : r.kept[0]}${mod}`;
  return `[${r.dice.join(" + ")}]${mod}`;
};
const title = (r: RollEntry) => (r.kind === "check" && r.label ? r.label : KIND[r.kind]);

/** Dados siempre a mano en la ficha del combatiente: un toque tira, y la bandeja enseña el resultado. */
export function QuickDice({ who, initMod }: { who: string; initMod?: number }) {
  const roll = useRolls((s) => s.roll);
  return (
    <div className="quick-dice" role="group" aria-label={`Dados de ${who}`}>
      <p className="eyebrow">Dados</p>
      <div className="chips">
        {FREE.map((d) => <button key={d} className="chip" onClick={() => roll(who, { kind: "dice", n: 1, d, mod: 0 })} aria-label={`Tirar un d${d}`}>d{d}</button>)}
        {initMod !== undefined && <button className="chip" onClick={() => roll(who, { kind: "check", n: 1, d: 20, mod: initMod, label: "Iniciativa" })} aria-label={`Tirar iniciativa, ${initMod >= 0 ? "+" : ""}${initMod}`}>Iniciativa {initMod >= 0 ? "+" : ""}{initMod}</button>}
      </div>
    </div>
  );
}

/** Dados libres: n d(caras) + modificador. */
function FreeDice() {
  const roll = useRolls((s) => s.roll);
  const [n, setN] = useState(1);
  const [mod, setMod] = useState(0);
  return (
    <div className="free-dice">
      <div className="chips" role="group" aria-label="Dados libres">
        {FREE.map((d) => <button key={d} className="chip" onClick={() => roll("", { kind: "dice", n, d, mod })}>d{d}</button>)}
      </div>
      <label>Dados <input className="num" type="number" min={1} max={20} value={n} onChange={(e) => setN(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} /></label>
      <label>Mod. <input className="num" type="number" min={-30} max={30} value={mod} onChange={(e) => setMod(Math.max(-30, Math.min(30, Number(e.target.value) || 0)))} /></label>
    </div>
  );
}

/** Tiradas del DM: última en grande, objetivo, impacto contra su CA, aplicar el daño, historial y dados libres. */
export function RollTray() {
  const { rolls, mode, crit, targetId, autoApply, logAll, visible, setMode, setCrit, setTarget, setAutoApply, setLogAll, apply, clear, show } = useRolls();
  const combatants = useBattle((s) => s.combatants);
  const [open, setOpen] = useState(true);
  const last = rolls[0];
  useEffect(() => { if (last) setOpen(true); }, [last?.id]);
  useEffect(() => { if (targetId && !combatants.some((c) => c.id === targetId)) setTarget(null); }, [combatants, targetId, setTarget]);
  if (!last && !visible) return null;
  const close = () => { clear(); show(false); };
  const canApply = !!last?.target && last.kind === "damage" && last.total > 0;
  return (
    <aside className={`roll-tray${open ? "" : " min"}`} aria-label="Tiradas" aria-live="polite">
      <header>
        <button className="btn-link" onClick={() => setOpen(!open)} aria-expanded={open}><Icon n="d20" size={16} /> Tiradas</button>
        {!open && last && <span className="roll-mini num">{last.total}</span>}
        <button className="btn-icon" onClick={close} aria-label="Cerrar las tiradas"><Icon n="close" size={16} /></button>
      </header>
      {open && (
        <>
          {last ? (
            <div className={`roll-big${last.nat === 20 ? " nat20" : last.nat === 1 ? " nat1" : ""}`}>
              <span className="num">{last.total}</span>
              <small>{last.who ? `${last.who} · ` : ""}{title(last)} · {last.expr}{last.nat === 20 ? " · ¡20 natural!" : last.nat === 1 ? " · 1 natural" : ""}</small>
              <small className="num">{detail(last)}</small>
              {last.outcome && last.target && <strong className={`hit-${last.outcome}`}>{OUT[last.outcome]} contra {last.target.name} (CA {last.target.ac})</strong>}
              {canApply && (
                <div className="apply">
                  {last.applied
                    ? <small>✔ Aplicado a {last.target!.name}</small>
                    : <>
                      <button className="btn btn-danger" onClick={() => apply(last.id)}>Aplicar {last.total} de daño a {last.target!.name}</button>
                      <button className="btn" onClick={() => apply(last.id, "heal")}>Curar</button>
                    </>}
                </div>
              )}
            </div>
          ) : <p className="hint">Tira un dado o pulsa una tirada de la ficha.</p>}
          <label className="target">Objetivo
            <select value={targetId ?? ""} onChange={(e) => setTarget(e.target.value || null)}>
              <option value="">— sin objetivo —</option>
              {combatants.map((c) => <option key={c.id} value={c.id}>{c.name} (CA {c.ac}, {c.hp}/{c.maxHp} PV)</option>)}
            </select>
          </label>
          <div className="chips" role="group" aria-label="Ventaja">
            {MODES.map((m) => <button key={m.id} className="chip" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>)}
            <button className="chip" aria-pressed={crit} onClick={() => setCrit(!crit)} title="Los dados de daño se duplican (también sale solo tras un 20 natural)">Crítico</button>
          </div>
          <div className="chips" role="group" aria-label="Opciones">
            <button className="chip" aria-pressed={autoApply} onClick={() => setAutoApply(!autoApply)} title="El daño se resta al objetivo al tirarlo">Aplicar daño solo</button>
            <button className="chip" aria-pressed={logAll} onClick={() => setLogAll(!logAll)} title="Anota todas las tiradas en el registro (las que apuntan a alguien ya se anotan)">Anotar todo</button>
          </div>
          <FreeDice />
          {rolls.length > 1 && (
            <ul className="roll-hist">
              {rolls.slice(1, 7).map((r) => <li key={r.id}><strong className="num">{r.total}</strong> <small>{r.who ? `${r.who} · ` : ""}{title(r).toLowerCase()} {r.expr}{r.outcome ? ` · ${OUT[r.outcome].toLowerCase()}` : ""}</small></li>)}
            </ul>
          )}
        </>
      )}
    </aside>
  );
}
