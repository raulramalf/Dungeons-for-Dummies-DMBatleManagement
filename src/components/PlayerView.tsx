import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { animOf } from "../state/sceneAnim";
import { useBattle } from "../state/store";
import { useUi } from "../state/ui";
import { useScreen } from "../sync";
import { MapPanel } from "./MapPanel";
import { Portrait, usePortraitUrl } from "./Portrait";
import { SketchBar } from "./SketchBar";
import { useSketch } from "../state/sketch";
import { Icon } from "./Icon";
import { SceneArt } from "./NarrationPanel";
import { RemoteJoin } from "./RemoteJoin";
import { PlayerHud } from "./PlayerHud";
import { useViewer } from "../remote/viewer";
import { parseJoin, parseRoom } from "../remote/protocol";

/** Lo que ven los jugadores: solo lectura, sin herramientas, siguiendo en vivo la consola del DM. */
export function PlayerView() {
  const { combatants, turnIndex, started, round, narration, maps, activeMapId } = useBattle(useShallow((s) => ({ combatants: s.combatants, turnIndex: s.turnIndex, started: s.started, round: s.round, narration: s.narration, maps: s.maps, activeMapId: s.activeMapId })));
  const mode = useScreen((s) => s.mode);
  const hasMap = maps.some((m) => m.id === activeMapId);
  const status = useViewer((s) => s.status);
  const loading = useViewer((s) => s.loading);
  const pending = Object.values(loading);
  const pct = pending.length ? Math.round((pending.reduce((a, b) => a + b, 0) / pending.length) * 100) : null;
  const [joining, setJoining] = useState(() => parseJoin(location.search) !== null || parseRoom(location.search) !== null);
  const showJoin = status !== "connected" && (joining || status === "lost" || status === "connecting");
  useEffect(() => { document.title = "Dungeons for Dummies · Jugadores"; }, []);
  const list = (started ? combatants : combatants.filter((c) => c.kind === "pc")).filter((c) => !c.hidden);
  const turnId = combatants[turnIndex]?.id;
  usePortraitUrl(narration.imageKey);                      // la imagen de la escena se pide en cuanto el DM la pone, para que ya esté al mostrarla
  const [openList, setOpenList] = useState(true);
  const view = useUi((s) => s.view);
  const tool = useUi((s) => s.tool);
  const canSketch = useSketch((s) => s.enabled);
  // Si el DM quita el pincel mientras se usa, se vuelve a «mover».
  useEffect(() => { const t = useUi.getState().tool; if (!canSketch && (t === "sketch" || t === "area")) useUi.getState().set({ tool: "move" }); }, [canSketch]);

  return (
    <div className="app players">
      {showJoin && <RemoteJoin onClose={status === "connecting" ? undefined : () => setJoining(false)} />}
      {status !== "connected" && !hasMap && !showJoin && <button type="button" className="btn remote-open" onClick={() => setJoining(true)}>Conectar con otro dispositivo</button>}
      {status === "connected" && mode !== "blank" && <PlayerHud />}
      {status === "connected" && pct !== null && <p className="players-loading" role="status" aria-live="polite">Cargando imágenes… {pct} %</p>}
      {mode === "blank" && <div className="players-blank" aria-label="Pantalla en pausa"><span><Icon n="d20" size={72} /></span></div>}
      {mode === "live" && (
        <>
          {list.length > 0 && (
            <aside className={`players-card${openList ? "" : " shut"}`} aria-label={started ? "Orden de iniciativa" : "Jugadores"}>
              <button type="button" className="pc-head" aria-expanded={openList} onClick={() => setOpenList(!openList)}>
                <strong>{started ? `Ronda ${round}` : "Jugadores"}</strong>
                <Icon n="down" size={16} />
              </button>
              {openList && (
                <ol>
                  {list.map((c) => (
                    <li key={c.id} className={`${started && c.id === turnId ? "now" : ""} ${c.kind} ${c.hp <= 0 ? "down" : ""}`}>
                      <span className={`avatar avatar-sm kind-${c.kind}`}><Portrait c={c} /></span>
                      <span className="pc-name">{c.revealed ? c.name : "???"}</span>
                      {c.kind === "pc" && c.revealed && c.maxHp > 0 && <span className="pc-hp num" title="Puntos de golpe">{Math.max(0, c.hp)}/{c.maxHp}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </aside>
          )}
          {hasMap && (
            <div className="players-view seg" role="group" aria-label="Vista del mapa">
              <button type="button" className={`btn${view === "2d" ? " on" : ""}`} aria-pressed={view === "2d"} onClick={() => useUi.getState().set({ view: "2d" })}><Icon n="grid" size={16} /> 2D</button>
              <button type="button" className={`btn${view === "3d" ? " on" : ""}`} aria-pressed={view === "3d"} onClick={() => useUi.getState().set({ view: "3d", tool: "move" })}><Icon n="cube" size={16} /> 3D</button>
            </div>
          )}
          {status === "connected" && hasMap && (
            <div className="player-sketch">
              <div className="player-tools seg" role="group" aria-label="Herramientas">
                <button type="button" className="btn pt-btn" aria-pressed={tool === "move"} onClick={() => useUi.getState().set({ tool: "move" })}><Icon n="hand" size={16} /> Mover</button>
                <button type="button" className="btn pt-btn" aria-pressed={tool === "measure"} onClick={() => useUi.getState().set({ tool: tool === "measure" ? "move" : "measure" })}><Icon n="ruler" size={16} /> Medir</button>
                {canSketch && <button type="button" className="btn pt-btn" aria-pressed={tool === "area"} onClick={() => useUi.getState().set({ tool: tool === "area" ? "move" : "area" })}><Icon n="blast" size={16} /> Áreas</button>}
                {canSketch && <button type="button" className="btn ps-toggle pt-btn" aria-pressed={tool === "sketch"} onClick={() => useUi.getState().set(tool === "sketch" ? { tool: "move" } : { tool: "sketch", view: "2d" })}><Icon n="brush" size={16} /> Pincel</button>}
              </div>
              {tool === "sketch" && canSketch && <SketchBar />}
            </div>
          )}
          {hasMap ? <section className="players-map"><MapPanel presenting /></section> : <div className="players-blank"><span><Icon n="d20" size={72} /></span></div>}
          {narration.title && (
            <div className="players-caption"><strong>{narration.title}</strong></div>
          )}
        </>
      )}
      {mode === "narration" && (
        <>
          {hasMap && <section className="players-map" aria-hidden="true"><MapPanel presenting /></section>}
          <div className="players-narration" data-anim={animOf(narration)} role="dialog" aria-modal="true" aria-label={narration.title || "Escena"}>
            <div className="pn-card" key={`${narration.title}|${narration.imageKey ?? ""}|${animOf(narration)}`}>
              <SceneArt imageKey={narration.imageKey} alt={narration.title} />
              {narration.title && <h1>{narration.title}</h1>}
              {narration.text && <p>{narration.text}</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
