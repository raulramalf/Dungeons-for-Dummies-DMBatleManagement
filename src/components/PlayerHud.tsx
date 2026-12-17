import { useEffect } from "react";
import { useBattle } from "../state/store";
import { fmtDist, moveLeft } from "../state/turn";
import { claimCharacter, releaseCharacter, useViewer } from "../remote/viewer";
import { MOVE_LABEL } from "../state/play";
import { HpBar } from "./HpBar";
import { Portrait } from "./Portrait";

/**
 * Lo que añade la pantalla de un jugador conectado al DM: elegir a su personaje y, ya elegido, ver su vida,
 * quién puede moverse ahora y los avisos del DM («no es tu turno», «un muro te lo impide»).
 */
export function PlayerHud() {
  const { me, taken, rule, notice } = useViewer();
  const combatants = useBattle((s) => s.combatants);
  const turnId = useBattle((s) => (s.started ? s.combatants[s.turnIndex]?.id : null));
  const mine = combatants.find((c) => c.id === me);
  const unit = useBattle((s) => s.maps.find((m) => m.id === s.activeMapId)?.unit ?? "m");

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => useViewer.setState({ notice: null }), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  if (!mine) {
    const pcs = combatants.filter((c) => c.kind === "pc");
    return (
      <div className="pick-wrap" role="dialog" aria-modal="true" aria-labelledby="pick-title">
        <div className="pick">
          <h2 id="pick-title">¿A quién llevas?</h2>
          {pcs.length === 0
            ? <p className="hint" role="status">Conectado con el DM. Todavía no hay personajes de jugador en la batalla: el DM tiene que añadirlos o asignarte uno. Esta pantalla se actualiza sola.</p>
            : <ul>
                {pcs.map((c) => {
                  const used = taken.includes(c.id) && c.id !== me;
                  return (
                    <li key={c.id}>
                      <button type="button" className="pick-btn" disabled={used} onClick={() => claimCharacter(c.id)} aria-label={used ? `${c.name}, ya lo lleva otro jugador` : `Llevar a ${c.name}`}>
                        <span className="avatar avatar-lg kind-pc"><Portrait c={c} /></span>
                        <span className="pick-name">{c.name}</span>
                        <span className="pick-sub">{used ? "En uso" : `${c.hp}/${c.maxHp} PG · CA ${c.ac}`}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>}
          {notice && <p role="alert" className="error">{notice}</p>}
        </div>
      </div>
    );
  }

  const yourTurn = turnId === mine.id;
  return (
    <>
    <div className="player-me" role="status" aria-label={`Vida de ${mine.name}`}>
      <strong className="pm-name">{mine.name}</strong>
      <span className="pm-hp">PG</span>
      <HpBar hp={mine.hp} maxHp={mine.maxHp} tempHp={mine.tempHp} />
    </div>
    <div className="player-hud" role="region" aria-label="Tu personaje">
      <div className="ph-main">
        <strong>{mine.name}</strong>
      </div>
      <span className={`ph-rule ${rule}`} title="Quién puede mover ahora">{rule === "turn" ? (yourTurn || turnId === null ? "Tu turno" : "Espera tu turno") : MOVE_LABEL[rule]}</span>
      {rule === "turn" && yourTurn && turnId !== null && mine && (
        <span className="ph-move" title="Movimiento que te queda este turno">Te quedan {fmtDist(moveLeft(mine), unit)}</span>
      )}
      <button type="button" className="btn" onClick={releaseCharacter}>Cambiar</button>
    </div>
    {notice && <p role="status" aria-live="polite" className="ph-notice">{notice}</p>}
    </>
  );
}
