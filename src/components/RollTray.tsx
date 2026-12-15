import { useEffect, useState } from "react";
import { useRolls, type RollEntry } from "../state/rolls";
import type { AdvMode } from "../state/dice";
import { Icon } from "./Icon";

const MODES: { id: AdvMode; label: string }[] = [{ id: "normal", label: "Normal" }, { id: "adv", label: "Ventaja" }, { id: "dis", label: "Desventaja" }];

const detail = (r: RollEntry) => {
  const mod = r.mod === 0 ? "" : r.mod > 0 ? ` +${r.mod}` : ` ${r.mod}`;
  if (r.kind === "attack") return `${r.dice.length > 1 ? `[${r.dice.join(", ")}] → ${r.kept[0]}` : r.kept[0]}${mod}`;
  return `[${r.dice.join(" + ")}]${mod}`;
};

/** Última tirada en grande y el historial reciente, con ventaja/desventaja y crítico. Solo la ve el DM. */
export function RollTray() {
  const { rolls, mode, crit, setMode, setCrit, clear } = useRolls();
  const [open, setOpen] = useState(true);
  const last = rolls[0];
  useEffect(() => { if (last) setOpen(true); }, [last?.id]);
  if (!last) return null;
  return (
    <aside className={`roll-tray${open ? "" : " min"}`} aria-label="Tiradas" aria-live="polite">
      <header>
        <button className="btn-link" onClick={() => setOpen(!open)} aria-expanded={open}><Icon n="d20" size={16} /> Tiradas</button>
        {!open && <span className="roll-mini num">{last.total}</span>}
        <button className="btn-icon" onClick={clear} aria-label="Borrar tiradas"><Icon n="close" size={16} /></button>
      </header>
      {open && (
        <>
          <div className={`roll-big${last.nat === 20 ? " nat20" : last.nat === 1 ? " nat1" : ""}`}>
            <span className="num">{last.total}</span>
            <small>{last.who ? `${last.who} · ` : ""}{last.kind === "attack" ? "Ataque" : "Daño"} · {last.expr}{last.nat === 20 ? " · ¡20 natural!" : last.nat === 1 ? " · 1 natural" : ""}</small>
            <small className="num">{detail(last)}</small>
          </div>
          <div className="chips" role="group" aria-label="Ventaja">
            {MODES.map((m) => <button key={m.id} className="chip" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>)}
            <button className="chip" aria-pressed={crit} onClick={() => setCrit(!crit)} title="Los dados de daño se duplican">Crítico</button>
          </div>
          {rolls.length > 1 && (
            <ul className="roll-hist">
              {rolls.slice(1, 7).map((r) => <li key={r.id}><strong className="num">{r.total}</strong> <small>{r.who ? `${r.who} · ` : ""}{r.kind === "attack" ? "ataque" : "daño"} {r.expr}</small></li>)}
            </ul>
          )}
        </>
      )}
    </aside>
  );
}
