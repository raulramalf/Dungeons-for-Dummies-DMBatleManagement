import { useBattle } from "../state/store";
import { useShallow } from "zustand/react/shallow";
import { useUi } from "../state/ui";
import { HpBar } from "./HpBar";
import { Icon } from "./Icon";

/** Resumen compacto del turno: siempre visible arriba del panel; pulsarlo abre su ficha completa. */
export function TurnBanner({ onOpen }: { onOpen: () => void }) {
  const { combatants, turnIndex, round, started } = useBattle(useShallow((s) => ({ combatants: s.combatants, turnIndex: s.turnIndex, round: s.round, started: s.started })));
    const c = combatants[turnIndex];
  if (!c) return <p className="empty turn-empty">Cuando haya combatientes, aquí verás al que tiene el turno.</p>;
  return (
    <button className={`turn-banner kind-${c.kind}`} onClick={() => { useUi.getState().set({ selectedId: c.id }); onOpen(); }} aria-label={`Turno de ${c.name}. Abrir su ficha`}>
      <span className="turn-top">
        <span className="eyebrow">{started ? `Turno · Ronda ${round}` : "Primer turno"}</span>
        <span className="turn-ac num" title="Clase de armadura"><Icon n="shield" size={13} /> {c.ac}</span>
      </span>
      <span className="turn-name" title={c.name}>{c.name}</span>
      <HpBar hp={c.hp} maxHp={c.maxHp} tempHp={c.tempHp} />
    </button>
  );
}
