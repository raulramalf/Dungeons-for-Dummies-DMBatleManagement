import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useBattle } from "../state/store";
import { useUi } from "../state/ui";
import { CONDITIONS } from "../state/types";
import { HpBar } from "./HpBar";
import { PortraitPicker } from "./Portrait";
import { TokenLookDialog } from "./TokenLookDialog";
import { Icon } from "./Icon";
import { SheetDialog, SheetView } from "./SheetView";
import { QuickDice } from "./RollTray";
import { NumInput } from "./NumInput";
import { TurnPanel } from "./TurnPanel";
import { RulesAlerts, RulesPanel } from "./RulesPanel";
import { DAMAGE_TYPES } from "../state/rules";

export function ActiveCombatant() {
  const { combatants, turnIndex, damage, heal, setTempHp, toggleCondition, setPortrait, spendTurn } = useBattle(useShallow((s) => ({ combatants: s.combatants, turnIndex: s.turnIndex, damage: s.damage, heal: s.heal, setTempHp: s.setTempHp, toggleCondition: s.toggleCondition, setPortrait: s.setPortrait, spendTurn: s.spendTurn })));
  const [amount, setAmount] = useState(5);
  const [look, setLook] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dmgType, setDmgType] = useState("");
  const [crit, setCrit] = useState(false);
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
        <div className="active-id">
          <p className="eyebrow">{other ? "Ficha de" : "Turno de"}</p>
          <h2 className="active-name" title={c.name}>{c.name}</h2>
          <div className="active-meta">
            <span className="stat-chip"><Icon n="shield" size={14} /> CA <strong className="num">{c.ac}</strong></span>
            <span className="stat-chip"><Icon n="d20" size={14} /> Iniciativa <strong className="num">{c.initiative}</strong></span>
          </div>
        </div>
        <div className="active-tools">
          <button className="btn-icon" onClick={() => setLook(true)} aria-label="Tamaño e imagen de la ficha" title="Tamaño e imagen de la ficha"><Icon n="settings" /></button>
          {c.imageKey && <button className="btn-icon" onClick={() => setPortrait(c.id, null)} aria-label="Quitar la imagen" title="Quitar la imagen"><Icon n="trash" /></button>}
        </div>
        {look && <TokenLookDialog id={c.id} onClose={() => setLook(false)} />}
      </div>
      {other && (
        <button className="btn-link back-turn" onClick={() => useUi.getState().set({ selectedId: null })}>
          <Icon n="prev" size={14} /> Volver al turno de {active?.name}
        </button>
      )}
      <HpBar hp={c.hp} maxHp={c.maxHp} tempHp={c.tempHp} />
      <RulesAlerts c={c} />
      <TurnPanel c={c} isTurn={!other} />
      <SheetView sheet={c.sheet} who={c.name} onAttack={() => spendTurn(c.id, "action", "Atacar", true)} />
      <button className="btn-link" onClick={() => setSheetOpen(true)}><Icon n="edit" size={14} /> {c.sheet?.length ? "Editar ataques y rasgos" : "Añadir ataques y rasgos"}</button>
      {sheetOpen && <SheetDialog id={c.id} edit onClose={() => setSheetOpen(false)} />}
      <QuickDice who={c.name} initMod={c.initMod} />

      <div className="hp-controls">
        <div className="quick">
          {[1, 5, 10].map((n) => (
            <button key={n} className="btn" onClick={() => setAmount(n)} aria-pressed={amount === n}>{n}</button>
          ))}
          <NumInput className="amount num" int inputMode="numeric" min={1} value={amount} onValue={setAmount} aria-label="Cantidad" />
        </div>
        <div className="quick dmg-kind">
          <select value={dmgType} onChange={(e) => setDmgType(e.target.value)} aria-label="Tipo de daño">
            <option value="">Daño sin tipo</option>
            {DAMAGE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <label className="chk"><input type="checkbox" checked={crit} onChange={(e) => setCrit(e.target.checked)} /> Crítico</label>
        </div>
        <div className="quick">
          <button className="btn btn-danger btn-lg" onClick={() => { damage(c.id, amount, dmgType || undefined, crit); setCrit(false); }}>− Daño {amount}</button>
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
      <RulesPanel c={c} />
    </div>
  );
}
