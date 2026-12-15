import { useEffect, useState } from "react";
import { useBattle } from "./state/store";
import { useScenes } from "./state/scenes";
import { SceneNav } from "./components/SceneDialog";
import { VIEW_PRESETS, activePreset, isCinematic, visibleColumns } from "./state/presets";
import { useFullscreen } from "./fullscreen";
import type { ModuleId } from "./state/types";
import { InitiativeList } from "./components/InitiativeList";
import { ActiveCombatant } from "./components/ActiveCombatant";
import { NarrationPanel, NarrationView } from "./components/NarrationPanel";
import { LogPanel } from "./components/LogPanel";
import { MapPanel } from "./components/MapPanel";
import { AddCombatant } from "./components/AddCombatant";
import { InstallButton, PwaToasts } from "./pwa";
import { DataDialog } from "./components/DataDialog";
import { WebDialog } from "./components/WebDialog";
import { EncounterDialog } from "./components/EncounterDialog";
import { PlayersControl } from "./components/PlayersControl";

const MODULE_LABELS: Record<ModuleId, string> = {
  map: "Mapa",
  initiative: "Iniciativa",
  active: "Combatiente activo",
  narration: "Narración",
  log: "Registro",
};

export function App() {
  const { round, started, modules, maps, activeMapId, past, nextTurn, prevTurn, undo, toggleModule, setModules, resetBattle } = useBattle();
  const fs = useFullscreen();
  const preset = activePreset(modules);
  const cinematic = isCinematic(modules);
  // «Presentar» oculta los controles para enseñar la pantalla; solo tiene sentido en la vista de lectura.
  const [presenting, setPresenting] = useState(false);
  const presentingNow = presenting && cinematic;
  useEffect(() => {
    if (!presentingNow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setPresenting(false); return; }
      // Flechas / AvPág / RePág pasan de escena sin tocar el ratón (no si se está escribiendo en algún campo).
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const next = e.key === "ArrowRight" || e.key === "PageDown";
      const prev = e.key === "ArrowLeft" || e.key === "PageUp";
      if ((next || prev) && useScenes.getState().step(next ? 1 : -1)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [presentingNow]);
  // «Solo mapa»: el mapa ocupa toda la ventana (sin iniciativa, narración ni registro) hasta que se sale.
  const [mapOnly, setMapOnly] = useState(false);
  const hasMap = maps.some((m) => m.id === activeMapId);
  const mapOnlyNow = mapOnly && hasMap && !presentingNow;
  useEffect(() => {
    if (!mapOnlyNow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      setMapOnly(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mapOnlyNow]);
  const [showLayout, setShowLayout] = useState(false);
  const [showData, setShowData] = useState(false);
  const [showWeb, setShowWeb] = useState(false);
  const [showEnc, setShowEnc] = useState(false);

  return (
    <div className={`app${presentingNow ? " presenting" : ""}${mapOnlyNow ? " map-only" : ""}`}>
      {!mapOnlyNow && <header className="topbar">
        <h1 className="brand">Gestor de batalla</h1>
        <div className="round" aria-live="polite">Ronda <strong>{round}</strong></div>
        <div className="presets" role="group" aria-label="Vista">
          {VIEW_PRESETS.map((p) => (
            <button key={p.id} className="chip" aria-pressed={preset === p.id} title={p.hint} onClick={() => setModules(p.modules)}>{p.label}</button>
          ))}
        </div>
        <div className="topbar-actions">
          <button className="btn" onClick={prevTurn} aria-label="Turno anterior">◀</button>
          <button className="btn btn-primary btn-lg" onClick={nextTurn}>{started ? "Siguiente turno ▶" : "Empezar combate ▶"}</button>
          <button className="btn" onClick={undo} disabled={past.length === 0}>↶ Deshacer</button>
          <InstallButton />
          {cinematic && <button className="btn" onClick={() => setPresenting(true)} title="Ocultar los controles (Esc para volver)">🎬 Presentar</button>}
          {hasMap && <button className="btn" onClick={() => setMapOnly(true)} title="El mapa ocupa toda la ventana (Esc para volver)">🗺 Solo mapa</button>}
          <PlayersControl />
          <button className="btn" onClick={() => setShowEnc(true)}>📚 Encuentros</button>
          <button className="btn" onClick={() => setShowWeb(true)}>🔗 Web</button>
          <button className="btn" onClick={() => setShowData(true)}>💾 Datos</button>
          {fs.supported && (
            <button className="btn" onClick={fs.toggle} aria-pressed={fs.active} title={fs.active ? "Salir de pantalla completa" : "Pantalla completa"}>
              {fs.active ? "⤡ Salir" : "⤢ Pantalla completa"}
            </button>
          )}
          <button className="btn" onClick={() => setShowLayout((v) => !v)} aria-expanded={showLayout}>
            ⚙ Vista
          </button>
        </div>
      </header>}

      {showLayout && !mapOnlyNow && (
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

      <main className={`grid cols-${visibleColumns(modules)}${cinematic ? " cine" : ""}`}>
        {(modules.map || mapOnlyNow) && !(presentingNow && !maps.some((m) => m.id === activeMapId)) && (
          <section className="card col-map"><MapPanel presenting={presentingNow} /></section>
        )}
        {modules.initiative && !mapOnlyNow && (
          <section className="card col-initiative">
            <InitiativeList />
            <AddCombatant />
          </section>
        )}
        {modules.active && !mapOnlyNow && <section className="card col-active"><ActiveCombatant /></section>}
        {(modules.narration || modules.log) && !mapOnlyNow && (
          <div className="col-side">
            {modules.narration && <section className="card">{cinematic ? <NarrationView /> : <NarrationPanel />}</section>}
            {modules.log && <section className="card"><LogPanel /></section>}
          </div>
        )}
      </main>
      {showData && <DataDialog onClose={() => setShowData(false)} />}
      {showWeb && <WebDialog onClose={() => setShowWeb(false)} />}
      {showEnc && <EncounterDialog onClose={() => setShowEnc(false)} />}
      {presentingNow && <div className="present-nav"><SceneNav compact /></div>}
      {presentingNow && <button className="present-exit" onClick={() => setPresenting(false)}>✕ Salir de la presentación</button>}
      {mapOnlyNow && <button className="btn map-only-exit" onClick={() => setMapOnly(false)}>✕ Salir de «Solo mapa»</button>}
      <PwaToasts />
    </div>
  );
}
