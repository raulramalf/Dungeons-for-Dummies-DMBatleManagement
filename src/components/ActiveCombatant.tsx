import { useState } from "react";
import { useBattle } from "../state/store";
import { useUi } from "../state/ui";
import { CONDITIONS } from "../state/types";
import { HpBar } from "./HpBar";
import { PortraitPicker } from "./Portrait";
import { TokenLookDialog } from "./TokenLookDialog";
import { Icon } from "./Icon";
import { SheetDialog, SheetView } from "./SheetView";

export function ActiveCombatant() {
  const { combatants, turnIndex, damage, heal, setTempHp, toggleCondition, setPortrait } = useBattle();
  const [amount, setAmount] = useState(5);
  const [look, setLook] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const selectedId = useUi((s) => s.selectedId);
  const active = combatants[turnIndex];
  const picked = selectedId ? combatants.find((x) => x.id === selectedId) : undefined;
  const c = picked ?? active;
  const other = !!picked && picked.id !== active?.id; // ficha de alguien que no tiene el turno

  if (!c) return <p className="empty">Cuando haya combatientes, aquí verás al que tiene el turno.</p>;

  return (
    <div className="active-card">
      <div className="active-head">
        <PortraitPicker c={c} size="lg" />
        <div>
          <p className="eyebrow">{other ? "Ficha de" : "Turno de"}</p>
          <h2 className="active-name">{c.name}</h2>
          {c.imageKey && <button className="btn-link" onClick={() => setPortrait(c.id, null)}>Quitar imagen</button>}
          <button className="btn-link" onClick={() => setLook(true)}><Icon n="settings" size={14} /> Tamaño e imagen de la ficha</button>
          {look && <TokenLookDialog id={c.id} onClose={() => setLook(false)} />}
        </div>
      </div>
      {other && (
        <button className="btn-link back-turn" onClick={() => useUi.getState().set({ selectedId: null })}>
          <Icon n="prev" size={14} /> Volver al turno de {active?.name}
        </button>
      )}
      <div className="stats">
        <span>CA <strong className="num">{c.ac}</strong></span>
        <span>Iniciativa <strong className="num">{c.initiative}</strong></span>
      </div>
      <HpBar hp={c.hp} maxHp={c.maxHp} tempHp={c.tempHp} />
      <SheetView sheet={c.sheet} who={c.name} />
      <button className="btn-link" onClick={() => setSheetOpen(true)}><Icon n="edit" size={14} /> {c.sheet?.length ? "Editar ataques y rasgos" : "Añadir ataques y rasgos"}</button>
      {sheetOpen && <SheetDialog id={c.id} edit onClose={() => setSheetOpen(false)} />}

      <div className="hp-controls">
        <div className="quick">
          {[1, 5, 10].map((n) => (
            <button key={n} className="btn" onClick={() => setAmount(n)} aria-pressed={amount === n}>{n}</button>
          ))}
          <input
            className="amount num"
            type="number"
            inputMode="numeric"
            min={1}
            value={amount}
            onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))}
            aria-label="Cantidad"
          />
        </div>
        <div className="quick">
          <button className="btn btn-danger btn-lg" onClick={() => damage(c.id, amount)}>− Daño {amount}</button>
          <button className="btn btn-heal btn-lg" onClick={() => heal(c.id, amount)}>+ Curar {amount}</button>
          <button className="btn" onClick={() => setTempHp(c.id, amount)}>PV temp = {amount}</button>
        </div>
      </div>

      <p className="eyebrow">Condiciones</p>
      <div className="chips">
        {CONDITIONS.map((cond) => (
          <button
            key={cond}
            className="chip"
            aria-pressed={c.conditions.includes(cond)}
            onClick={() => toggleCondition(c.id, cond)}
          >
            {cond}
          </button>
        ))}
      </div>
    </div>
  );
}
