import { useEffect, useRef, useState } from "react";
import { useBattle } from "../state/store";
import { CREATURE_SIZES, IMG_SCALE_MAX, IMG_SCALE_MIN, SIZE_MAX, SIZE_MIN, cleanLook, imgScaleOf, imgXOf, imgYOf, sizeOf } from "../state/look";
import { useSettings } from "../state/settings";
import { Icon } from "./Icon";
import { Portrait } from "./Portrait";

/** Tamaño de la ficha (en casillas) y encuadre de su imagen, con vista previa. */
export function TokenLookDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const c = useBattle((s) => s.combatants.find((x) => x.id === id));
  const setLook = useBattle((s) => s.setLook);
  const shape = useSettings((s) => s.tokenShape);
  const dlg = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState(sizeOf(c));
  const [scale, setScale] = useState(imgScaleOf(c));
  const [x, setX] = useState(imgXOf(c));
  const [y, setY] = useState(imgYOf(c));
  useEffect(() => { dlg.current?.showModal(); }, []);
  if (!c) return null;

  const preview = { ...c, revealed: true, imgScale: scale, imgX: x, imgY: y };
  const dirty = size !== sizeOf(c) || scale !== imgScaleOf(c) || x !== imgXOf(c) || y !== imgYOf(c);
  const reset = () => { setSize(1); setScale(1); setX(0); setY(0); };
  const save = () => { setLook(id, cleanLook({ size, imgScale: scale, imgX: x, imgY: y })); onClose(); };
  const preset = CREATURE_SIZES.some((p) => p.v === size) ? String(size) : "custom";

  return (
    <dialog ref={dlg} className="data-dialog look-dialog" onClose={onClose} onCancel={onClose}>
      <header className="dialog-head"><h2>Ficha de {c.name}</h2><button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar"><Icon n="close" /></button></header>

      <div className="look-grid">
        <div className="look-preview" aria-label="Vista previa de la ficha">
          <div className={`look-token kind-${c.kind}`} data-shape={shape} style={{ width: `${Math.min(100, 38 + size * 14)}%` }}>
            <span className="token-face"><Portrait c={preview} /></span>
          </div>
          <small className="hint">{size} × {size} casillas</small>
        </div>

        <div className="look-fields">
          <label>Tamaño en el mapa
            <select value={preset} onChange={(e) => { if (e.target.value !== "custom") setSize(Number(e.target.value)); }} aria-label="Tamaño de criatura">
              {CREATURE_SIZES.map((p) => <option key={p.v} value={p.v}>{p.label}</option>)}
              <option value="custom">Otro tamaño…</option>
            </select>
          </label>
          <label className="range">Casillas de lado
            <input type="range" min={SIZE_MIN} max={SIZE_MAX} step={0.5} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Casillas de lado" />
            <output className="num">{size}</output>
          </label>
          <label className="range">Escala de la imagen
            <input type="range" min={IMG_SCALE_MIN} max={IMG_SCALE_MAX} step={0.05} value={scale} onChange={(e) => setScale(Number(e.target.value))} aria-label="Escala de la imagen" disabled={!c.imageKey && !c.imageUrl} />
            <output className="num">{Math.round(scale * 100)}%</output>
          </label>
          <label className="range">Mover a los lados
            <input type="range" min={-1} max={1} step={0.02} value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="Mover la imagen a los lados" disabled={!c.imageKey && !c.imageUrl} />
            <output className="num">{Math.round(x * 100)}</output>
          </label>
          <label className="range">Mover arriba o abajo
            <input type="range" min={-1} max={1} step={0.02} value={y} onChange={(e) => setY(Number(e.target.value))} aria-label="Mover la imagen arriba o abajo" disabled={!c.imageKey && !c.imageUrl} />
            <output className="num">{Math.round(y * 100)}</output>
          </label>
          {!c.imageKey && !c.imageUrl && <p className="hint">Sin imagen, la ficha muestra sus iniciales. Pon una imagen para poder encuadrarla.</p>}
        </div>
      </div>

      <div className="dialog-actions">
        <button type="button" className="btn" onClick={reset} disabled={size === 1 && scale === 1 && x === 0 && y === 0}>Restablecer</button>
        <button type="button" className="btn" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={!dirty}><Icon n="check" /> Guardar</button>
      </div>
    </dialog>
  );
}
