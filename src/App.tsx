import { useState } from "react";
import { useBattle } from "./state/store";
import type { ModuleId } from "./state/types";
import { InitiativeList } from "./components/InitiativeList";
import { ActiveCombatant } from "./components/ActiveCombatant";
import { NarrationPanel } from "./components/NarrationPanel";
import { LogPanel } from "./components/LogPanel";
import { MapPanel } from "./components/MapPanel";
import { AddCombatant } from "./components/AddCombatant";
import { InstallButton, PwaToasts } from "./pwa";
import { DataDialog } from "./components/DataDialog";
import { WebDialog } from "./components/WebDialog";

const MODULE_LABELS: Record<ModuleId, string> = {
  map: "Mapa",
  initiative: "Iniciativa",
  active: "Combatiente activo",
  narration: "Narración",
  log: "Registro",
};

export function App() {
  const { round, started, modules, past, nextTurn, prevTurn, undo, toggleModule, resetBattle } = useBattle();
  const [showLayout, setShowLayout] = useState(false);
  const [showData, setShowData] = useState(false);
  const [showWeb, setShowWeb] = useState(false);

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="brand">Gestor de batalla</h1>
        <div className="round" aria-live="polite">Ronda <strong>{round}</strong></div>
        <div className="topbar-actions">
          <button className="btn" onClick={prevTurn} aria-label="Turno anterior">◀</button>
          <button className="btn btn-primary btn-lg" onClick={nextTurn}>{started ? "Siguiente turno ▶" : "Empezar combate ▶"}</button>
          <button className="btn" onClick={undo} disabled={past.length === 0}>↶ Deshacer</button>
          <InstallButton />
          <button className="btn" onClick={() => setShowWeb(true)}>🔗 Web</button>
          <button className="btn" onClick={() => setShowData(true)}>💾 Datos</button>
          <button className="btn" onClick={() => setShowLayout((v) => !v)} aria-expanded={showLayout}>
            ⚙ Vista
          </button>
        </div>
      </header>

      {showLayout && (
        <section className="layout-panel" aria-label="Qué mostrar">
          {(Object.keys(MODULE_LABELS) as ModuleId[]).map((m) => (
            <label key={m} className="toggle">
              <input type="checkbox" checked={modules[m]} onChange={() => toggleModule(m)} />
              {MODULE_LABELS[m]}
            </label>
          ))}
          <button
            className="btn btn-danger"
            onClick={() => confirm("¿Vaciar la batalla actual?") && resetBattle()}
          >
            Vaciar batalla
          </button>
        </section>
      )}

      <main className="grid">
        {modules.map && <section className="card col-map"><MapPanel /></section>}
        {modules.initiative && (
          <section className="card col-initiative">
            <InitiativeList />
            <AddCombatant />
          </section>
        )}
        {modules.active && <section className="card col-active"><ActiveCombatant /></section>}
        {(modules.narration || modules.log) && (
          <div className="col-side">
            {modules.narration && <section className="card"><NarrationPanel /></section>}
            {modules.log && <section className="card"><LogPanel /></section>}
          </div>
        )}
      </main>
      {showData && <DataDialog onClose={() => setShowData(false)} />}
      {showWeb && <WebDialog onClose={() => setShowWeb(false)} />}
      <PwaToasts />
    </div>
  );
}
