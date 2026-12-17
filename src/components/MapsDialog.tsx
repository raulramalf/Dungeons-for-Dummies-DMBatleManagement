import { useEffect, useRef, useState } from "react";
import { useBattle } from "../state/store";
import { releaseMapImages } from "../state/mapImages";
import type { MapDef } from "../state/types";
import { Icon } from "./Icon";

const kindOf = (m: MapDef) => m.terrain ? (m.overlay ? "Imagen con dibujo" : "Mapa editable") : m.imageKey ? "Imagen" : "Tablero vacío";

/**
 * Gestionar mapas: ocultar, mostrar, abrir o eliminar mapas uno a uno, varios marcados o todos.
 * Un mapa oculto no sale en el selector ni a los jugadores, pero se conserva con sus fichas.
 */
export function MapsDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { maps, tokens, activeMapId, setActiveMap, shelveMaps, removeMaps } = useBattle();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<string[] | null>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  // Quitar de la selección los que ya no existen.
  useEffect(() => { setSel((s) => new Set([...s].filter((id) => maps.some((m) => m.id === id)))); }, [maps]);

  const all = maps.map((m) => m.id);
  const target = sel.size ? [...sel] : all;
  const scope = sel.size ? `${sel.size} marcado${sel.size === 1 ? "" : "s"}` : "todos";
  const shelvedCount = maps.filter((m) => m.shelved).length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const doRemove = (ids: string[]) => {
    const keys = maps.filter((m) => ids.includes(m.id)).map((m) => m.imageKey);
    removeMaps(ids);
    releaseMapImages(keys);
    setAsk(null);
  };
  const askNames = ask ? maps.filter((m) => ask.includes(m.id)).map((m) => m.name) : [];

  return (
    <dialog ref={ref} className="maps-dialog" aria-labelledby="maps-h" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="dialog-head">
        <h2 id="maps-h"><Icon n="map" /> Gestionar mapas</h2>
        <button className="btn-icon" onClick={() => ref.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
      </div>
      {maps.length === 0 ? <p className="hint">No tienes mapas. Crea uno desde el menú <strong>Mapa</strong>.</p> : <>
        <p className="hint">Un mapa <strong>oculto</strong> no sale en el selector ni a los jugadores, pero se guarda con sus fichas y su niebla. Eliminar no se puede deshacer.</p>
        <div className="maps-bulk" role="group" aria-label="Acciones para varios mapas">
          <label className="maps-all"><input type="checkbox" checked={sel.size === maps.length} ref={(el) => { if (el) el.indeterminate = sel.size > 0 && sel.size < maps.length; }}
            onChange={(e) => setSel(e.target.checked ? new Set(all) : new Set())} /> Marcar todos</label>
          <span className="maps-scope">Para {scope}:</span>
          <button className="btn" onClick={() => shelveMaps(target, true)}><Icon n="eyeoff" /> Ocultar</button>
          <button className="btn" disabled={!shelvedCount} onClick={() => shelveMaps(target, false)}><Icon n="eye" /> Mostrar</button>
          <button className="btn btn-danger" onClick={() => setAsk(target)}><Icon n="trash" /> Eliminar</button>
        </div>
        {ask && (
          <div className="maps-ask" role="alert">
            <span>¿Eliminar {ask.length === 1 ? `«${askNames[0]}»` : `${ask.length} mapas`} con sus fichas, áreas y niebla? No se puede deshacer.</span>
            <button className="btn btn-danger" onClick={() => doRemove(ask)}>Sí, eliminar</button>
            <button className="btn" onClick={() => setAsk(null)}>No</button>
          </div>
        )}
        <ul className="maps-list">
          {maps.map((m) => {
            const n = tokens.filter((t) => t.mapId === m.id).length;
            return (
              <li key={m.id} className={`${m.shelved ? "is-shelved" : ""}${m.id === activeMapId ? " is-active" : ""}`}>
                <input type="checkbox" checked={sel.has(m.id)} onChange={() => toggle(m.id)} aria-label={`Marcar «${m.name}»`} />
                <div className="maps-info">
                  <strong>{m.name}</strong>
                  <small>{kindOf(m)} · {m.cols}×{m.rows} · {n} ficha{n === 1 ? "" : "s"}{m.id === activeMapId ? " · en uso" : ""}{m.shelved ? " · oculto" : ""}</small>
                </div>
                <button className="btn" disabled={m.id === activeMapId} onClick={() => setActiveMap(m.id)} title={m.shelved ? "Lo vuelve a mostrar y lo abre" : undefined}>Abrir</button>
                <button className="btn-icon" onClick={() => shelveMaps([m.id], !m.shelved)} aria-label={m.shelved ? `Mostrar «${m.name}»` : `Ocultar «${m.name}»`} title={m.shelved ? "Mostrar" : "Ocultar"}><Icon n={m.shelved ? "eye" : "eyeoff"} /></button>
                <button className="btn-icon" onClick={() => setAsk([m.id])} aria-label={`Eliminar «${m.name}»`} title="Eliminar"><Icon n="trash" /></button>
              </li>
            );
          })}
        </ul>
      </>}
    </dialog>
  );
}
