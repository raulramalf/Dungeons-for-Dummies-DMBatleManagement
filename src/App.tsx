import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useBattle } from "./state/store";
import { useScenes } from "./state/scenes";
import { SceneNav } from "./components/SceneDialog";
import { isCinematic } from "./state/presets";
import { useFullscreen } from "./fullscreen";
import { InitiativeList } from "./components/InitiativeList";
import { ActiveCombatant } from "./components/ActiveCombatant";
import { TurnBanner } from "./components/TurnBanner";
import { useUi } from "./state/ui";
import { NarrationPanel, NarrationView } from "./components/NarrationPanel";
import { LogPanel } from "./components/LogPanel";
import { MapPanel } from "./components/MapPanel";
import { AddCombatant } from "./components/AddCombatant";
import { PwaToasts } from "./pwa";
import { DataDialog } from "./components/DataDialog";
import { WebDialog } from "./components/WebDialog";
import { EncounterDialog } from "./components/EncounterDialog";
import { PlayersControl } from "./components/PlayersControl";
import { Icon } from "./components/Icon";
import { RollTray } from "./components/RollTray";
import { MenuBar, type MenuActions } from "./components/MenuBar";
import { SettingsDialog } from "./components/SettingsDialog";
import { QuickBar } from "./components/QuickBar";
import { useShortcuts } from "./components/Shortcuts";
import { GuideDialog } from "./components/GuideDialog";
import { HomeScreen, homeOnStart } from "./components/HomeScreen";
import { isConnected, useWeb } from "./api/connection";
import { launchFromHash, readLaunchHash } from "./api/launch";
import { UserChip } from "./components/UserChip";
import { MapsDialog } from "./components/MapsDialog";
import { CommandPalette } from "./components/CommandPalette";

export function App() {
  const { round, started, modules, maps, activeMapId, past, nextTurn, prevTurn, undo } = useBattle(useShallow((s) => ({ round: s.round, started: s.started, modules: s.modules, maps: s.maps, activeMapId: s.activeMapId, past: s.past, nextTurn: s.nextTurn, prevTurn: s.prevTurn, undo: s.undo })));
  const fs = useFullscreen();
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
  const [showHelp, setShowHelp] = useState(false);
  const [showMaps, setShowMaps] = useState(false);
  const [showHome, setShowHome] = useState(() => homeOnStart() || !!readLaunchHash(location.hash));
  // Solo se entra desde una campaña de la web: sin sesión, la app queda cerrada tras la pantalla de inicio.
  const locked = !useWeb((s) => isConnected(s));
  useEffect(() => {
    const go = () => { if (readLaunchHash(location.hash)) { setShowHome(true); void launchFromHash(); } };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  const [guideAt, setGuideAt] = useState<string | undefined>();
  const openGuide = (chapter?: string) => { setGuideAt(chapter); setShowHelp(true); };
  // Primera vez en este navegador y sin nada creado: se abre la guía una sola vez.
  useEffect(() => {
    if (showHome || locked || localStorage.getItem("dfd-guide-seen")) return;
    localStorage.setItem("dfd-guide-seen", "1");
    const b = useBattle.getState();
    if (b.combatants.length === 0 && b.maps.length === 0) openGuide("start");
  }, [showHome, locked]);
  const [showPalette, setShowPalette] = useState(false);
  useShortcuts({ enabled: !presentingNow, help: () => openGuide("keys"), palette: () => setShowPalette((v) => !v) });
  // Altura real de la barra superior (con el menú puede ocupar 2-3 filas): el panel lateral la descuenta para no desbordar.
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(".topbar");
    if (!bar) { document.documentElement.style.removeProperty("--top-h"); return; }
    const set = () => document.documentElement.style.setProperty("--top-h", `${bar.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, [mapOnlyNow, presentingNow]);
  type Tab = "initiative" | "sheet" | "narration" | "log";
  const [tab, setTab] = useState<Tab>("initiative");
  const selectedId = useUi((s) => s.selectedId);
  // Elegir un combatiente (lista o mapa) abre su ficha; quitar la selección vuelve a la lista.
  useEffect(() => { if (selectedId) setTab("sheet"); else setTab((t) => (t === "sheet" ? "initiative" : t)); }, [selectedId]);

  // Panel lateral: lo que esté activo en «Vista» (iniciativa, narración, registro) como pestañas; el turno activo siempre arriba.
  const tabs = ([["initiative", "Iniciativa", modules.initiative], ["sheet", "Ficha", modules.active], ["narration", "Narración", modules.narration], ["log", "Registro", modules.log]] as const).filter(([, , on]) => on);
  const curTab = tabs.some(([id]) => id === tab) ? tab : tabs[0]?.[0];
  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = tabs.findIndex(([id]) => id === curTab);
    const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    if (n) { setTab(n[0]); e.preventDefault(); }
  };
  const mapVisible = (modules.map || mapOnlyNow) && !(presentingNow && !hasMap);
  const showSide = !mapOnlyNow && (modules.active || tabs.length > 0);

  const menuActions: MenuActions = { home: () => setShowHome(true), guide: openGuide, maps: () => setShowMaps(true), presentable: cinematic, hasMap, present: () => setPresenting(true), mapOnly: () => setMapOnly(true), settings: () => setShowSettings(true), encounters: () => setShowEnc(true), web: () => setShowWeb(true), data: () => setShowData(true), fullscreen: fs };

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
          <button className="btn find-btn" onClick={() => setShowPalette(true)} title="Buscar cualquier acción (Ctrl+K)"><Icon n="target" size={16} /> Buscar <kbd>Ctrl K</kbd></button>
          <button className="btn-icon" onClick={() => openGuide()} title="Guía del DM (?)" aria-label="Guía del DM">?</button>
          <PlayersControl />
          <UserChip onOpen={() => setShowHome(true)} />
        </div>
        <MenuBar a={menuActions} />
      </header>}

      <main className={`workspace${showSide && mapVisible ? "" : " single"}${cinematic ? " cine" : ""}`}>
        {mapVisible && <section className="card col-map"><MapPanel presenting={presentingNow} />{!presentingNow && hasMap && <QuickBar />}</section>}
        {showSide && (
          <aside className="side">
            <section className="card side-card">
              {modules.active && <TurnBanner onOpen={() => setTab("sheet")} />}
              {tabs.length > 0 && (
                <div className="tabbar" role="tablist" aria-label="Panel lateral" onKeyDown={onTabKey}>
                  {tabs.map(([id, label]) => (
                    <button key={id} id={`tab-${id}`} role="tab" aria-selected={curTab === id} aria-controls="side-panel" tabIndex={curTab === id ? 0 : -1} className={`tab${curTab === id ? " on" : ""}`} onClick={() => setTab(id)}>{label}</button>
                  ))}
                </div>
              )}
              <div className="side-body" id="side-panel" role="tabpanel" aria-labelledby={curTab ? `tab-${curTab}` : undefined}>
                {curTab === "initiative" && <><InitiativeList /><AddCombatant /></>}
                {curTab === "sheet" && <ActiveCombatant />}
                {curTab === "narration" && (cinematic ? <NarrationView /> : <NarrationPanel />)}
                {curTab === "log" && <LogPanel />}
              </div>
            </section>
          </aside>
        )}
      </main>
      {showData && <DataDialog onClose={() => setShowData(false)} />}
      {showWeb && <WebDialog onClose={() => setShowWeb(false)} />}
      {showSettings && <SettingsDialog onClose={() => setShowSettings(false)} />}
      {showEnc && <EncounterDialog onClose={() => setShowEnc(false)} />}
      {showMaps && <MapsDialog onClose={() => setShowMaps(false)} />}
      {showHelp && <GuideDialog start={guideAt} onClose={() => setShowHelp(false)} />}
      {showPalette && <CommandPalette a={menuActions} onClose={() => setShowPalette(false)} />}
      {presentingNow && <div className="present-nav"><SceneNav compact /></div>}
      {presentingNow && <button className="present-exit" onClick={() => setPresenting(false)}><Icon n="close" /> Salir de la presentación</button>}
      {mapOnlyNow && <button className="btn map-only-exit" onClick={() => setMapOnly(false)}><Icon n="close" /> Salir de «Solo mapa»</button>}
      {!presentingNow && <RollTray />}
      {(showHome || locked) && <HomeScreen onEnter={() => setShowHome(false)} />}
      <PwaToasts />
    </div>
  );
}
