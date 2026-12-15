import { useEffect, useState } from "react";
import { useBattle } from "./state/store";
import { useScenes } from "./state/scenes";
import { SceneNav } from "./components/SceneDialog";
import { VIEW_PRESETS, activePreset, isCinematic } from "./state/presets";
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
import { Icon } from "./components/Icon";
import { SettingsDialog } from "./components/SettingsDialog";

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
  const [showData, setShowData] = useState(false);
  const [showWeb, setShowWeb] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showEnc, setShowEnc] = useState(false);
  const [tab, setTab] = useState<"initiative" | "narration" | "log">("initiative");
  const closeMenu = (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest("button")) (e.currentTarget.parentElement as HTMLDetailsElement).open = false; };

  // Panel lateral: lo que esté activo en «Vista» (iniciativa, narración, registro) como pestañas; el turno activo siempre arriba.
  const tabs = ([["initiative", "Iniciativa", modules.initiative], ["narration", "Narración", modules.narration], ["log", "Registro", modules.log]] as const).filter(([, , on]) => on);
  const curTab = tabs.some(([id]) => id === tab) ? tab : tabs[0]?.[0];
  const mapVisible = (modules.map || mapOnlyNow) && !(presentingNow && !hasMap);
  const showSide = !mapOnlyNow && (modules.active || tabs.length > 0);

  return (
    <div className={`app${presentingNow ? " presenting" : ""}${mapOnlyNow ? " map-only" : ""}`}>
      {!mapOnlyNow && <header className="topbar">
        <h1 className="brand"><Icon n="d20" size={22} /> Gestor de batalla</h1>
        <div className="round" aria-live="polite">Ronda <strong>{round}</strong></div>
        <div className="turnctl">
          <button className="btn" onClick={prevTurn} aria-label="Turno anterior"><Icon n="prev" /></button>
          <button className="btn btn-primary btn-lg" onClick={nextTurn}>{started ? "Siguiente turno" : "Empezar combate"} <Icon n="next" /></button>
          <button className="btn" onClick={undo} disabled={past.length === 0} title="Deshacer el último cambio del combate" aria-label="Deshacer"><Icon n="undo" /></button>
        </div>
        <div className="topbar-actions">
          <PlayersControl />
          <details className="menu-more">
            <summary className="btn" aria-label="Más opciones"><Icon n="more" /> Menú</summary>
            <div className="menu-pop" onClick={closeMenu}>
              <p className="eyebrow">Qué se ve</p>
              <div className="presets" role="group" aria-label="Vista">
                {VIEW_PRESETS.map((p) => (
                  <button key={p.id} className="chip" aria-pressed={preset === p.id} title={p.hint} onClick={() => setModules(p.modules)}>{p.label}</button>
                ))}
              </div>
              <div className="menu-toggles">
                {(Object.keys(MODULE_LABELS) as ModuleId[]).map((m) => (
                  <label key={m} className="toggle"><input type="checkbox" checked={modules[m]} onChange={() => toggleModule(m)} />{MODULE_LABELS[m]}</label>
                ))}
              </div>
              <p className="eyebrow">Acciones</p>
              {cinematic && <button className="btn" onClick={() => setPresenting(true)} title="Oculta los controles (Esc para volver)"><Icon n="clapper" /> Presentar</button>}
              {hasMap && <button className="btn" onClick={() => setMapOnly(true)} title="El mapa ocupa toda la ventana (Esc para volver)"><Icon n="map" /> Solo mapa</button>}
              <button className="btn" onClick={() => setShowSettings(true)}><Icon n="settings" /> Ajustes</button>
              <button className="btn" onClick={() => setShowEnc(true)}><Icon n="book" /> Encuentros guardados</button>
              <button className="btn" onClick={() => setShowWeb(true)}><Icon n="link" /> Conectar con la web</button>
              <button className="btn" onClick={() => setShowData(true)}><Icon n="save" /> Exportar / importar</button>
              {fs.supported && <button className="btn" onClick={fs.toggle} aria-pressed={fs.active}><Icon n={fs.active ? "exitfull" : "full"} /> {fs.active ? "Salir de pantalla completa" : "Pantalla completa"}</button>}
              <InstallButton />
              <button className="btn btn-danger" onClick={() => confirm("¿Vaciar la batalla actual?") && resetBattle()}>Vaciar batalla</button>
            </div>
          </details>
        </div>
      </header>}

      <main className={`workspace${showSide && mapVisible ? "" : " single"}${cinematic ? " cine" : ""}`}>
        {mapVisible && <section className="card col-map"><MapPanel presenting={presentingNow} /></section>}
        {showSide && (
          <aside className="side">
            {modules.active && <section className="card"><ActiveCombatant /></section>}
            {tabs.length > 0 && (
              <section className="card side-tabs">
                <div className="tabbar" role="tablist" aria-label="Panel">
                  {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={curTab === id} className={`tab${curTab === id ? " on" : ""}`} onClick={() => setTab(id)}>{label}</button>)}
                </div>
                {curTab === "initiative" && <><InitiativeList /><AddCombatant /></>}
                {curTab === "narration" && (cinematic ? <NarrationView /> : <NarrationPanel />)}
                {curTab === "log" && <LogPanel />}
              </section>
            )}
          </aside>
        )}
      </main>
      {showData && <DataDialog onClose={() => setShowData(false)} />}
      {showWeb && <WebDialog onClose={() => setShowWeb(false)} />}
      {showSettings && <SettingsDialog onClose={() => setShowSettings(false)} />}
      {showEnc && <EncounterDialog onClose={() => setShowEnc(false)} />}
      {presentingNow && <div className="present-nav"><SceneNav compact /></div>}
      {presentingNow && <button className="present-exit" onClick={() => setPresenting(false)}><Icon n="close" /> Salir de la presentación</button>}
      {mapOnlyNow && <button className="btn map-only-exit" onClick={() => setMapOnly(false)}><Icon n="close" /> Salir de «Solo mapa»</button>}
      <PwaToasts />
    </div>
  );
}
