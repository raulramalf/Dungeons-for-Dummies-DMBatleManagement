import { useEffect, useRef, useState } from "react";
import { useBattle } from "../state/store";
import { defaultSceneName, matchesScene, useScenes } from "../state/scenes";
import { Icon } from "./Icon";

const preview = (t: string) => { const l = t.trim().replace(/\s+/g, " "); return l.length > 90 ? `${l.slice(0, 90)}…` : l; };

/** Escenas guardadas: guardar la narración actual, mostrar, reordenar, renombrar y borrar. */
export function SceneDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);
  const { scenes, currentId, add, update, rename, remove, move, show } = useScenes();
  const narration = useBattle((s) => s.narration);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const current = scenes.find((s) => s.id === currentId);
  const blank = !narration.title.trim() && !narration.text.trim();
  const dirty = !!current && !matchesScene(current, narration);

  const save = () => {
    const id = add(name || defaultSceneName(narration), narration);
    if (id === null) { setMsg("Has llegado al límite de 100 escenas."); return; }
    setName(""); setMsg("Escena guardada.");
  };
  const ren = (id: string, cur: string) => { const n = prompt("Nuevo nombre de la escena", cur); if (n !== null && n.trim()) rename(id, n); };
  const del = (id: string, n: string) => { if (confirm(`¿Borrar la escena «${n}»? No se puede deshacer.`)) remove(id); };

  return (
    <dialog ref={dlg} className="data-dialog web-dialog" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="panel-title">Escenas de narración</h2>
          <button className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
        </header>

        <section>
          <h3 className="dialog-sub">Tus escenas</h3>
          {scenes.length === 0
            ? <p className="empty">Aún no hay escenas. Escribe la narración y guárdala abajo.</p>
            : (
              <ul className="pick-list tall">
                {scenes.map((s, i) => (
                  <li key={s.id} className={`pick-row scene-row${s.id === currentId ? " current" : ""}`}>
                    <span className="pick-main"><span><strong>{i + 1}. {s.name}</strong>{s.id === currentId && <em> · actual{dirty ? " (modificada)" : ""}</em>}</span>
                      <small>{preview(s.title ? `${s.title} — ${s.text}` : s.text) || "(vacía)"}</small></span>
                    <div className="enc-actions">
                      <button className="btn btn-primary" onClick={() => { show(s.id); setMsg(`Mostrando «${s.name}».`); }}>Mostrar</button>
                      <button className="btn" onClick={() => move(s.id, -1)} disabled={i === 0} aria-label={`Subir ${s.name}`}><Icon n="up" /></button>
                      <button className="btn" onClick={() => move(s.id, 1)} disabled={i === scenes.length - 1} aria-label={`Bajar ${s.name}`}><Icon n="down" /></button>
                      <button className="btn" onClick={() => ren(s.id, s.name)} aria-label={`Renombrar ${s.name}`}><Icon n="edit" /></button>
                      <button className="btn btn-danger" onClick={() => del(s.id, s.name)} aria-label={`Borrar ${s.name}`}><Icon n="trash" /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </section>

        <section className="web-form">
          <h3 className="dialog-sub">Guardar la narración actual</h3>
          {blank ? <p className="empty">La narración está vacía: escribe un título o un texto primero.</p> : (
            <>
              <p className="hint">«{narration.title.trim() || preview(narration.text)}»</p>
              <label>Nombre de la escena
                <input className="full" maxLength={80} placeholder={defaultSceneName(narration)} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <div className="quick">
                <button className="btn btn-primary" onClick={save}>Guardar como escena nueva</button>
                {current && dirty && (
                  <button className="btn" onClick={() => { update(current.id, narration); setMsg(`«${current.name}» actualizada.`); }}>Actualizar «{current.name}»</button>
                )}
              </div>
            </>
          )}
        </section>
        {msg && <p role="status" className="ok-msg">{msg}</p>}
      </div>
    </dialog>
  );
}

/** ◀ escena ▶: pasa de una escena a otra (la narración cambia al instante). */
export function SceneNav({ compact = false }: { compact?: boolean }) {
  const { scenes, currentId, step } = useScenes();
  if (scenes.length === 0) return null;
  const i = scenes.findIndex((s) => s.id === currentId);
  return (
    <div className={`scene-nav${compact ? " compact" : ""}`} role="group" aria-label="Escenas">
      <button className="btn" onClick={() => step(-1)} disabled={i === 0} aria-label="Escena anterior"><Icon n="prev" /></button>
      <span className="scene-nav-label" aria-live="polite">{i >= 0 ? `${i + 1}/${scenes.length} · ${scenes[i].name}` : `${scenes.length} ${scenes.length === 1 ? "escena" : "escenas"}`}</span>
      <button className="btn" onClick={() => step(1)} disabled={i === scenes.length - 1} aria-label="Escena siguiente"><Icon n="next" /></button>
    </div>
  );
}
