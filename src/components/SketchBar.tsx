import { SKETCH_COLORS, useSketch } from "../state/sketch";
import { clearMyStrokes, undoStroke } from "../remote/viewer";
import { Icon } from "./Icon";

const WIDTHS = [{ w: 2, label: "Fino" }, { w: 5, label: "Medio" }, { w: 10, label: "Grueso" }];

/** Colores, grosor y borrado del pincel. En el DM (`dm`) también borra todo y deja o no dibujar a los jugadores. */
export function SketchBar({ dm = false, onClose }: { dm?: boolean; onClose?: () => void }) {
  const { color, width, enabled, setBrush, setEnabled } = useSketch();
  const undo = () => { if (dm) useSketch.getState().undo("dm"); else undoStroke(); };
  const clearMine = () => { if (dm) useSketch.getState().clear("dm"); else clearMyStrokes(); };
  return (
    <div className={`sketch-bar${dm ? " dm" : ""}`} role="toolbar" aria-label="Pincel">
      <div className="sk-colors" role="radiogroup" aria-label="Color">
        {SKETCH_COLORS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={`Color ${c}`} className={`sk-color${color === c ? " on" : ""}`} style={{ background: c }} onClick={() => setBrush({ color: c })} />
        ))}
      </div>
      <div className="sk-widths" role="radiogroup" aria-label="Grosor">
        {WIDTHS.map((x) => (
          <button key={x.w} type="button" role="radio" aria-checked={width === x.w} aria-label={x.label} title={x.label} className={`sk-w${width === x.w ? " on" : ""}`} onClick={() => setBrush({ width: x.w })}>
            <span style={{ height: Math.max(2, x.w), background: color }} />
          </button>
        ))}
      </div>
      <button type="button" className="btn" onClick={undo} title="Deshacer el último trazo"><Icon n="undo" size={16} /> Deshacer</button>
      <button type="button" className="btn" onClick={clearMine}>{dm ? "Borrar los míos" : "Borrar los míos"}</button>
      {dm && <button type="button" className="btn" onClick={() => useSketch.getState().clear()}>Borrar todos</button>}
      {dm && <label className="toggle sk-allow"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Los jugadores pueden dibujar y marcar áreas</label>}
      {onClose && <button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar el pincel"><Icon n="close" /></button>}
    </div>
  );
}
