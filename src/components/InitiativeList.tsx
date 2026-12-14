import { useBattle } from "../state/store";
import { HpBar } from "./HpBar";
import { PortraitPicker } from "./Portrait";

const KIND_ICON = { pc: "🛡", ally: "🤝", enemy: "☠" } as const;

export function InitiativeList() {
  const { combatants, turnIndex, toggleReveal, removeCombatant } = useBattle();

  if (combatants.length === 0) {
    return <p className="empty">Sin combatientes. Añade el primero abajo.</p>;
  }

  return (
    <ol className="initiative">
      {combatants.map((c, i) => {
        const out = c.hp <= 0;
        return (
          <li
            key={c.id}
            className={`init-row kind-${c.kind} ${i === turnIndex ? "active" : ""} ${out ? "out" : ""}`}
          >
            <span className="init-num num" title="Iniciativa">{c.initiative}</span>
            <PortraitPicker c={c} />
            <span className="init-main">
              <span className="init-name">
                <span aria-hidden>{KIND_ICON[c.kind]}</span> {c.revealed ? c.name : "???"}
              </span>
              <HpBar hp={c.hp} maxHp={c.maxHp} tempHp={c.tempHp} />
            </span>
            <span className="init-ac num" title="Clase de armadura">CA {c.ac}</span>
            <button className="btn-icon" onClick={() => toggleReveal(c.id)} aria-label={c.revealed ? "Ocultar nombre" : "Mostrar nombre"}>
              {c.revealed ? "👁" : "🙈"}
            </button>
            <button className="btn-icon danger" onClick={() => removeCombatant(c.id)} aria-label={`Quitar ${c.name}`}>✕</button>
          </li>
        );
      })}
    </ol>
  );
}
