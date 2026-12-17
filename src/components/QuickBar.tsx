import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useBattle } from "../state/store";
import { useUi } from "../state/ui";
import { CONDITIONS } from "../state/types";
import { Icon } from "./Icon";
import { Portrait } from "./Portrait";
import { HpBar } from "./HpBar";
import { NumInput } from "./NumInput";

const STEPS = [1, 5, 10];

/**
 * Barra flotante sobre el mapa para quien se ha pulsado (ficha o icono): daño y curación con un toque,
 * condiciones y quitarlo del mapa, sin bajar al panel de la derecha. Solo la ve el DM (no en presentación).
 */
export function QuickBar() {
  const { combatants, tokens, activeMapId, damage, heal, toggleCondition, removeToken } = useBattle(useShallow((s) => ({ combatants: s.combatants, tokens: s.tokens, activeMapId: s.activeMapId, damage: s.damage, heal: s.heal, toggleCondition: s.toggleCondition, removeToken: s.removeToken })));
  const id = useUi((s) => s.selectedId);
  const c = id ? combatants.find((x) => x.id === id) : undefined;
  const [amount, setAmount] = useState(5);
  const [conds, setConds] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);
  // El desplegable de condiciones se cierra al cambiar de combatiente y al tocar fuera.
  useEffect(() => { setConds(false); }, [id]);
  useEffect(() => {
    if (!conds) return;
    const down = (e: PointerEvent) => { if (!popRef.current?.contains(e.target as Node)) setConds(false); };
    window.addEventListener("pointerdown", down);
    return () => window.removeEventListener("pointerdown", down);
  }, [conds]);
  if (!c) return null;
  const token = tokens.find((t) => t.combatantId === c.id && t.mapId === activeMapId);
  const close = () => { setConds(false); useUi.getState().set({ selectedId: null }); };

  return (
    <div className="quickbar" role="toolbar" aria-label={`Acciones rápidas de ${c.name}`}>
      <span className={`qb-avatar kind-${c.kind}`} aria-hidden><Portrait c={c} /></span>
      <div className="qb-id">
        <strong>{c.revealed ? c.name : "???"}</strong>
        <HpBar hp={c.hp} maxHp={c.maxHp} tempHp={c.tempHp} />
      </div>
      <div className="qb-amount" role="group" aria-label="Cantidad">
        {STEPS.map((n) => <button key={n} className="chip" aria-pressed={amount === n} onClick={() => setAmount(n)}>{n}</button>)}
        <NumInput className="num" int min={1} value={amount} aria-label="Otra cantidad" onValue={setAmount} />
      </div>
      <button className="btn btn-danger" onClick={() => damage(c.id, amount)} title={`Quitar ${amount} PV`}><Icon n="minus" size={16} /> {amount}</button>
      <button className="btn btn-heal" onClick={() => heal(c.id, amount)} title={`Curar ${amount} PV`}><Icon n="plus" size={16} /> {amount}</button>
      <div className="qb-conds" ref={popRef}>
        <button className={`btn${c.conditions.length ? " on" : ""}`} aria-expanded={conds} onClick={() => setConds(!conds)} title="Condiciones">
          <Icon n="skull" size={16} /> {c.conditions.length || ""}
        </button>
        {conds && (
          <div className="qb-pop" role="menu">
            {CONDITIONS.map((k) => (
              <button key={k} role="menuitemcheckbox" aria-checked={c.conditions.includes(k)} className={`chip${c.conditions.includes(k) ? " on" : ""}`} onClick={() => toggleCondition(c.id, k)}>{k}</button>
            ))}
          </div>
        )}
      </div>
      {token && <button className="btn-icon danger" onClick={() => { removeToken(token.id); }} title="Quitar su ficha del mapa" aria-label="Quitar su ficha del mapa"><Icon n="trash" size={16} /></button>}
      <button className="btn-icon" onClick={close} title="Cerrar (Esc)" aria-label="Cerrar"><Icon n="close" size={16} /></button>
    </div>
  );
}
