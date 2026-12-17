import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useBattle } from "../state/store";
import { useUi } from "../state/ui";
import { HpBar } from "./HpBar";
import { PortraitPicker } from "./Portrait";
import { TokenLookDialog } from "./TokenLookDialog";
import { Icon } from "./Icon";
import { SheetDialog } from "./SheetView";

const KIND_ICON = { pc: "shield", ally: "ally", enemy: "skull" } as const;

/** Iniciativa editable: se confirma al salir del campo o con Enter (así la fila no salta de sitio al teclear). */
function InitiativeInput({ id, value }: { id: string; value: number }) {
  const setInitiative = useBattle((s) => s.setInitiative);
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const commit = () => {
    const n = parseInt(text, 10);
    if (Number.isFinite(n) && n !== value) setInitiative(id, Math.min(99, Math.max(-99, n)));
    else setText(String(value));
  };
  return (
    <input
      className="init-input num" inputMode="numeric" aria-label="Iniciativa" title="Iniciativa (toca para cambiarla)"
      value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
    />
  );
}

export function InitiativeList() {
  const { combatants, turnIndex, toggleReveal, toggleHidden, removeCombatant } = useBattle(useShallow((s) => ({ combatants: s.combatants, turnIndex: s.turnIndex, toggleReveal: s.toggleReveal, toggleHidden: s.toggleHidden, removeCombatant: s.removeCombatant })));
  const [lookId, setLookId] = useState<string | null>(null);
  const selectedId = useUi((s) => s.selectedId);
  // Pulsar a quien ya está elegido (o a quien tiene el turno) vuelve a la ficha del turno.
  const pick = (id: string) => useUi.getState().set({ selectedId: id === selectedId ? null : id });
  const [sheetId, setSheetId] = useState<string | null>(null);

  if (combatants.length === 0) {
    return <p className="empty">Sin combatientes. Añade el primero abajo.</p>;
  }

  return (
    <>
    <ol className="initiative">
      {combatants.map((c, i) => {
        const out = c.hp <= 0;
        return (
          <li
            key={c.id}
            className={`init-row kind-${c.kind} ${i === turnIndex ? "active" : ""} ${out ? "out" : ""} ${c.hidden ? "is-hidden" : ""} ${selectedId === c.id ? "picked" : ""}`}
            onClick={(e) => { if (!(e.target as HTMLElement).closest("button, input, select, a")) pick(c.id); }}
          >
            <InitiativeInput id={c.id} value={c.initiative} />
            <PortraitPicker c={c} onSelect={() => pick(c.id)} />
            <div className="init-body">
              <div className="init-title">
                <span className="init-name" title={c.revealed ? c.name : "Nombre oculto"}>
                  <span className="kind-ico" aria-hidden><Icon n={KIND_ICON[c.kind]} size={16} /></span> {c.revealed ? c.name : "???"}
                </span>
                <span className="init-ac num" title="Clase de armadura"><Icon n="shield" size={13} /> {c.ac}</span>
              </div>
              <HpBar hp={c.hp} maxHp={c.maxHp} tempHp={c.tempHp} />
              <div className="init-actions">
                <button className={`btn-icon${c.sheet?.length ? "" : " dim"}`} onClick={() => setSheetId(c.id)} aria-label={`Ataques y rasgos de ${c.name}`} title="Ataques y rasgos"><Icon n="scroll" /></button>
                <button className="btn-icon" onClick={() => setLookId(c.id)} aria-label={`Tamaño e imagen de la ficha de ${c.name}`} title="Tamaño e imagen de la ficha"><Icon n="settings" /></button>
                <button className="btn-icon" onClick={() => toggleReveal(c.id)} aria-label={c.revealed ? `Ocultar el nombre de ${c.name}` : `Mostrar el nombre de ${c.name}`} title={c.revealed ? "Ocultar nombre" : "Mostrar nombre"}>
                  <Icon n={c.revealed ? "eye" : "eyeoff"} />
                </button>
                {c.kind !== "pc" && (
                  <button className={`btn-icon${c.hidden ? " on" : ""}`} onClick={() => toggleHidden(c.id)} aria-pressed={!!c.hidden} aria-label={c.hidden ? `Mostrar a ${c.name} a los jugadores` : `Ocultar a ${c.name} a los jugadores`} title={c.hidden ? "Oculto: los jugadores no lo ven. Pulsa para descubrirlo" : "Ocultar a los jugadores (ficha y lista)"}>
                    <Icon n="cloud" />
                  </button>
                )}
                <button className="btn-icon danger" onClick={() => removeCombatant(c.id)} aria-label={`Quitar a ${c.name}`} title="Quitar de la batalla"><Icon n="close" /></button>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
    {lookId && <TokenLookDialog id={lookId} onClose={() => setLookId(null)} />}
    {sheetId && <SheetDialog id={sheetId} onClose={() => setSheetId(null)} />}
    </>
  );
}
