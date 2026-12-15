import { useEffect, useMemo, useRef, useState } from "react";
import { useBattle } from "../state/store";
import { saveImage } from "../state/images";
import { DEFAULT_MAPS, renderDefaultMap, thumbnail, type DefaultMap } from "../state/defaultMaps";
import { Icon } from "./Icon";

/** Mapas de ejemplo, dibujados por código: se rasterizan y se añaden como un mapa normal. */
export function DefaultMapsDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);
  const addMap = useBattle((s) => s.addMap);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const thumbs = useMemo(() => Object.fromEntries(DEFAULT_MAPS.map((m) => [m.id, thumbnail(m)])), []);

  const add = async (def: DefaultMap) => {
    setBusy(def.id); setMsg(null);
    try {
      const key = await saveImage(await renderDefaultMap(def), "map");
      addMap({ name: def.name, imageKey: key, cols: def.cols, rows: def.rows, sample: def.id });
      dlg.current?.close();
    } catch {
      setMsg("No se pudo crear el mapa.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <dialog ref={dlg} className="data-dialog web-dialog" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="panel-title">Mapas de ejemplo</h2>
          <button className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
        </header>
        <p className="hint">Se añaden como un mapa más: fichas, niebla, medir… Además tienen muros con volumen en 3D y salas que puedes ocultar o revelar de una vez.</p>
        <ul className="sample-maps">
          {DEFAULT_MAPS.map((m) => (
            <li key={m.id}>
              <img src={thumbs[m.id]} alt="" width={280} />
              <div>
                <strong>{m.name}</strong> <small className="num">{m.cols}×{m.rows}</small>
                <p>{m.description}</p>
                <button className="btn btn-primary" disabled={busy !== null} onClick={() => add(m)}>
                  {busy === m.id ? "Creando…" : "Añadir"}
                </button>
              </div>
            </li>
          ))}
        </ul>
        {msg && <p role="alert" className="error">{msg}</p>}
      </div>
    </dialog>
  );
}
