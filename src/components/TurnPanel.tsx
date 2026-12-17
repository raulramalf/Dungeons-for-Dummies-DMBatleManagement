import { useBattle } from "../state/store";
import { useShallow } from "zustand/react/shallow";
import type { Combatant } from "../state/types";
import { STANDARD_ACTIONS, fmtDist, fromFeet, moveBudget, speedOf, toFeet, turnOf } from "../state/turn";
import { NumInput } from "./NumInput";

/** Economía del turno: acción, acción adicional, reacción y movimiento, con las acciones estándar de 2024. */
export function TurnPanel({ c, isTurn }: { c: Combatant; isTurn: boolean }) {
  const { spendTurn, standardAction, setSpeed, resetTurn, setMoved, started, maps, activeMapId } = useBattle(useShallow((s) => ({ spendTurn: s.spendTurn, standardAction: s.standardAction, setSpeed: s.setSpeed, resetTurn: s.resetTurn, setMoved: s.setMoved, started: s.started, maps: s.maps, activeMapId: s.activeMapId })));
  const unit = maps.find((m) => m.id === activeMapId)?.unit ?? "m";
  const t = turnOf(c);
  const budget = moveBudget(c);
  const pct = budget ? Math.min(100, (t.moved / budget) * 100) : 100;
  const over = t.moved > budget;
  const slots: { k: "action" | "bonus" | "reaction"; label: string; hint: string }[] = [
    { k: "action", label: "Acción", hint: "Una acción por turno" },
    { k: "bonus", label: "Adicional", hint: "Acción adicional: solo si un rasgo o conjuro la da" },
    { k: "reaction", label: "Reacción", hint: "Una por ronda; se recupera al empezar su turno (p. ej. ataque de oportunidad)" },
  ];
  return (
    <section className="turn-panel" aria-label={`Turno de ${c.name}`}>
      <div className="turn-head">
        <p className="eyebrow">{isTurn && started ? "Su turno" : "Recursos del turno"}</p>
        <button className="btn-link" onClick={() => resetTurn(c.id)} title="Devuelve acción, adicional, reacción y movimiento">Reiniciar</button>
      </div>
      <div className="turn-slots" role="group" aria-label="Acciones del turno">
        {slots.map((s) => (
          <button key={s.k} className={`turn-slot ${t[s.k] ? "used" : ""}`} aria-pressed={t[s.k]} title={s.hint}
            onClick={() => spendTurn(c.id, s.k)}>
            <span className="dot" aria-hidden />{s.label}<small>{t[s.k] ? "usada" : "libre"}</small>
          </button>
        ))}
      </div>
      <div className="turn-move">
        <div className="turn-move-row">
          <span>Movimiento</span>
          <strong className={`num ${over ? "over" : ""}`}>{fmtDist(t.moved, unit)} / {fmtDist(budget, unit)}{t.dash ? " · corriendo" : ""}</strong>
        </div>
        <div className="turn-bar" role="meter" aria-valuemin={0} aria-valuemax={budget} aria-valuenow={t.moved} aria-label="Movimiento usado">
          <i style={{ width: `${pct}%` }} className={over ? "over" : ""} />
        </div>
        <div className="turn-move-row small">
          <label>Velocidad <NumInput className="num" min={0} max={unit === "m" ? 90 : 300} value={Math.round(fromFeet(speedOf(c), unit) * 10) / 10}
            onValue={(v) => setSpeed(c.id, toFeet(v, unit))} aria-label="Velocidad" /> {unit === "m" ? "m" : "pies"}</label>
          {t.moved > 0 && <button className="btn-link" onClick={() => setMoved(c.id, 0)}>Devolver movimiento</button>}
        </div>
      </div>
      <p className="eyebrow">Acciones{t.last ? <span className="turn-last"> · última: {t.last}</span> : null}</p>
      <div className="turn-actions">
        {STANDARD_ACTIONS.map((a) => (
          <button key={a.id} className="chip" disabled={t.action} title={t.action ? `Ya ha usado su acción. ${a.hint}` : a.hint}
            onClick={() => standardAction(c.id, a.id)}>{a.label}</button>
        ))}
      </div>
      {t.action && <p className="turn-note">Ya ha usado su acción este turno. Si tiene más (Oleada de acción…), pulsa «Acción» para liberarla.</p>}
    </section>
  );
}
