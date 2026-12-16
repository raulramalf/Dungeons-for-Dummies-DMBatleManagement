import { useEffect, useState } from "react";
import { useBattle } from "../state/store";
import { useScreen } from "../sync";
import { MapPanel } from "./MapPanel";
import { Portrait } from "./Portrait";
import { Icon } from "./Icon";
import { RemoteJoin } from "./RemoteJoin";
import { PlayerHud } from "./PlayerHud";
import { useViewer } from "../remote/viewer";
import { parseJoin, parseRoom } from "../remote/protocol";

/** Lo que ven los jugadores: solo lectura, sin herramientas, siguiendo en vivo la consola del DM. */
export function PlayerView() {
  const { combatants, turnIndex, started, round, narration, maps, activeMapId } = useBattle();
  const mode = useScreen((s) => s.mode);
  const hasMap = maps.some((m) => m.id === activeMapId);
  const status = useViewer((s) => s.status);
  const loading = useViewer((s) => s.loading);
  const pending = Object.values(loading);
  const pct = pending.length ? Math.round((pending.reduce((a, b) => a + b, 0) / pending.length) * 100) : null;
  const [joining, setJoining] = useState(() => parseJoin(location.search) !== null || parseRoom(location.search) !== null);
  const showJoin = status !== "connected" && (joining || status === "lost" || status === "connecting");
  useEffect(() => { document.title = "Dungeons for Dummies · Jugadores"; }, []);
  const order = started ? combatants : [];

  return (
    <div className="app players">
      {showJoin && <RemoteJoin onClose={status === "connecting" ? undefined : () => setJoining(false)} />}
      {status !== "connected" && !hasMap && !showJoin && <button type="button" className="btn remote-open" onClick={() => setJoining(true)}>Conectar con otro dispositivo</button>}
      {status === "connected" && mode !== "blank" && <PlayerHud />}
      {status === "connected" && pct !== null && <p className="players-loading" role="status" aria-live="polite">Cargando imágenes… {pct} %</p>}
      {mode === "blank" && <div className="players-blank" aria-label="Pantalla en pausa"><span><Icon n="d20" size={72} /></span></div>}
      {mode === "live" && (
        <>
          {order.length > 0 && (
            <ol className="players-order" aria-label="Orden de iniciativa">
              <li className="round">Ronda {round}</li>
              {order.map((c, i) => (
                <li key={c.id} className={`${i === turnIndex ? "now" : ""} ${c.kind} ${c.hp <= 0 ? "down" : ""}`}>
                  <span className={`avatar avatar-sm kind-${c.kind}`}><Portrait c={c} /></span>
                  <span>{c.revealed ? c.name : "???"}</span>
                </li>
              ))}
            </ol>
          )}
          {hasMap ? <section className="players-map"><MapPanel presenting /></section> : <div className="players-blank"><span><Icon n="d20" size={72} /></span></div>}
          {narration.title && (
            <div className="players-caption"><strong>{narration.title}</strong></div>
          )}
        </>
      )}
      {mode === "narration" && (
        <div className="players-narration">
          {narration.title && <h1>{narration.title}</h1>}
          <p>{narration.text}</p>
        </div>
      )}
    </div>
  );
}
