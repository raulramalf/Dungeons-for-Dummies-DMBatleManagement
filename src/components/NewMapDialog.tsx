import { useEffect, useMemo, useRef, useState } from "react";
import { useBattle } from "../state/store";
import { DUNGEON_SIZES, GEN_OPTIONS, generateMap, type GenKind } from "../state/mapGen";
import { MAX_SIZE, MIN_SIZE, clampSize } from "../state/terrain";
import { drawTerrain } from "../state/terrainDraw";
import { Icon } from "./Icon";

/** Asistente de «Nuevo mapa»: tipo de mapa, tamaño (el que quieras) y una vista previa antes de crearlo. */
export function NewMapDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const prev = useRef<HTMLCanvasElement>(null);
  const createMap = useBattle((s) => s.createMap);
  const count = useBattle((s) => s.maps.length);
  const [kind, setKind] = useState<GenKind>("dungeon");
  const [name, setName] = useState("");
  const [cols, setCols] = useState(48), [rows, setRows] = useState(36);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6));
  useEffect(() => { dlg.current?.showModal(); }, []);

  const opt = GEN_OPTIONS.find((o) => o.id === kind)!;
  const c = clampSize(cols), r = clampSize(rows);
  const gen = useMemo(() => generateMap(kind, c, r, seed), [kind, c, r, seed]);
  useEffect(() => {
    const cv = prev.current; if (!cv) return;
    const px = Math.max(2, Math.floor(420 / Math.max(c, r)));
    const src = drawTerrain(gen.terrain, c, r, px);
    cv.width = src.width; cv.height = src.height; cv.getContext("2d")!.drawImage(src, 0, 0);
    const g = cv.getContext("2d")!; g.fillStyle = "#ffd45a";
    for (const f of gen.features) { if (f.hidden) continue; g.fillStyle = f.kind === "door" ? "#e6a23c" : f.kind === "chest" ? "#ffd45a" : "rgba(255,255,255,.55)"; g.fillRect(f.x * px, f.y * px, Math.max(2, f.w * px), Math.max(2, f.h * px)); }
  }, [gen, c, r]);

  const pick = (k: GenKind) => { const o = GEN_OPTIONS.find((x) => x.id === k)!; setKind(k); setCols(o.cols); setRows(o.rows); };
  const create = () => { createMap({ name: name.trim() || `${opt.name} ${count + 1}`, cols: c, rows: r, kind, seed }); onClose(); };

  return (
    <dialog ref={dlg} className="data-dialog new-map" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }} aria-labelledby="nm-title">
      <h2 id="nm-title">Nuevo mapa</h2>
      <div className="nm-grid">
        <div>
          <p className="eyebrow">1 · Tipo</p>
          <div className="nm-types" role="radiogroup" aria-label="Tipo de mapa">
            {GEN_OPTIONS.map((o) => (
              <button key={o.id} role="radio" aria-checked={kind === o.id} className={`nm-type${kind === o.id ? " on" : ""}`} onClick={() => pick(o.id)}>
                <strong>{o.name}</strong><small>{o.desc}</small>
              </button>
            ))}
          </div>
          <p className="eyebrow">2 · Tamaño</p>
          <div className="nm-size">
            <label className="toggle">Columnas <input className="num" type="number" min={MIN_SIZE} max={MAX_SIZE} value={cols} onChange={(e) => setCols(Number(e.target.value))} /></label>
            <span aria-hidden>×</span>
            <label className="toggle">Filas <input className="num" type="number" min={MIN_SIZE} max={MAX_SIZE} value={rows} onChange={(e) => setRows(Number(e.target.value))} /></label>
            <small className="hint">{c * 1.5} × {r * 1.5} m · de {MIN_SIZE} a {MAX_SIZE}</small>
          </div>
          {kind === "dungeon" && (
            <div className="chips" aria-label="Tamaños de mazmorra">
              {DUNGEON_SIZES.map((s) => <button key={s.name} className="chip" aria-pressed={c === s.cols && r === s.rows} onClick={() => { setCols(s.cols); setRows(s.rows); }}>{s.name}</button>)}
            </div>
          )}
          <p className="eyebrow">3 · Nombre</p>
          <input className="full" type="text" maxLength={80} placeholder={`${opt.name} ${count + 1}`} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="nm-prev">
          <p className="eyebrow">Vista previa</p>
          <canvas ref={prev} aria-label="Vista previa del mapa" />
          {kind !== "blank" && kind !== "room" && kind !== "tavern" && <button className="btn" onClick={() => setSeed(Math.floor(Math.random() * 1e6))}><Icon n="cube" /> Otro distinto</button>}
          <p className="hint">Después lo puedes cambiar todo con el editor: suelos, alturas, objetos y más plantas.</p>
        </div>
      </div>
      <div className="dlg-actions">
        <button className="btn" onClick={() => dlg.current?.close()}>Cancelar</button>
        <button className="btn btn-primary" onClick={create}>Crear mapa</button>
      </div>
    </dialog>
  );
}
