import { useEffect, useState } from "react";
import { useBattle } from "../state/store";
import { imageSize, loadImage } from "../state/images";
import { cellDistFor, cellsFor, scaleGrid } from "../state/gridCalib";
import type { MapDef } from "../state/types";
import { NumInput } from "./NumInput";

const UNIT: Record<MapDef["unit"], string> = { m: "m", ft: "pies" };

/**
 * Calibrar la cuadrícula de un mapa de imagen para que las casillas midan lo que deben. Tres caminos:
 * 1) por la medida real de la imagen (ancho y alto), 2) corrigiendo con una medida de la regla, 3) a mano (columnas, filas y metros por casilla).
 */
export function GridCalibPanel({ map }: { map: MapDef }) {
  const updateMap = useBattle((s) => s.updateMap);
  const u = UNIT[map.unit];
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    let live = true; setSize(null);
    if (map.imageKey) loadImage(map.imageKey).then((b) => (b ? imageSize(b) : null)).then((s) => { if (live && s) setSize(s); }).catch(() => {});
    return () => { live = false; };
  }, [map.imageKey]);

  const [w, setW] = useState(() => map.cols * map.cellDist);
  const [h, setH] = useState(() => map.rows * map.cellDist);
  const [link, setLink] = useState(true);
  const [shown, setShown] = useState(0);
  const [real, setReal] = useState(0);
  const [msg, setMsg] = useState("");
  useEffect(() => { setW(Math.round(map.cols * map.cellDist * 10) / 10); setH(Math.round(map.rows * map.cellDist * 10) / 10); setMsg(""); }, [map.id, map.cols, map.rows, map.cellDist]);

  const onW = (n: number) => { setW(n); if (link && size) setH(Math.round((n * size.height) / size.width * 10) / 10); };
  const onH = (n: number) => { setH(n); if (link && size) setW(Math.round((n * size.width) / size.height * 10) / 10); };

  const byCells = () => {
    const cols = cellsFor(w, map.cellDist), rows = cellsFor(h, map.cellDist);
    if (!cols || !rows) return setMsg("Escribe un ancho y un alto válidos.");
    updateMap(map.id, { cols, rows }); setMsg(`Listo: ${cols} × ${rows} casillas de ${map.cellDist} ${u}.`);
  };
  const bySize = () => {
    const a = cellDistFor(w, map.cols), b = cellDistFor(h, map.rows);
    if (!a || !b) return setMsg("Escribe un ancho y un alto válidos.");
    const d = Math.round(((a + b) / 2) * 10) / 10;
    updateMap(map.id, { cellDist: d }); setMsg(`Listo: cada casilla vale ${d} ${u} (se mantienen ${map.cols} × ${map.rows} casillas).`);
  };
  const byRuler = () => {
    const next = scaleGrid(map.cols, map.rows, shown, real);
    if (!next) return setMsg(shown > 0 && real > 0 ? "Esa medida ya coincide; no hay nada que cambiar." : "Escribe lo que marca la regla y lo que debería marcar.");
    updateMap(map.id, next); setShown(0); setReal(0); setMsg(`Listo: ahora hay ${next.cols} × ${next.rows} casillas.`);
  };

  return (
    <fieldset className="adj-panel grid-calib">
      <legend>Calibrar la cuadrícula</legend>
      <p className="hint">Para que las casillas midan lo que deben, di cuánto mide en la realidad lo que se ve en la imagen. Ahora: {map.cols} × {map.rows} casillas de {map.cellDist} {u}.</p>

      <h4>1 · Por la medida real de la imagen</h4>
      <div className="calib-row">
        <label>Ancho <NumInput className="num" min={1} step={0.5} value={w} onValue={onW} aria-label={`Ancho real en ${u}`} /> {u}</label>
        <label>Alto <NumInput className="num" min={1} step={0.5} value={h} onValue={onH} aria-label={`Alto real en ${u}`} /> {u}</label>
        <label className="toggle"><input type="checkbox" checked={link} onChange={(e) => setLink(e.target.checked)} disabled={!size} />Mantener proporción</label>
      </div>
      <div className="calib-row">
        <button type="button" className="btn" onClick={byCells} title="Mantiene el tamaño de casilla y cambia cuántas hay">Calcular las casillas</button>
        <button type="button" className="btn" onClick={bySize} title="Mantiene las casillas y cambia lo que vale cada una">Calcular el tamaño de casilla</button>
      </div>

      <h4>2 · Corregir con la regla</h4>
      <p className="hint">Mide algo conocido con la regla (tecla 2): una puerta, un pasillo… Si marca otra cosa, dilo aquí.</p>
      <div className="calib-row">
        <label>La regla marca <NumInput className="num" min={0} step={0.5} value={shown} onValue={setShown} aria-label="Lo que marca la regla" /> {u}</label>
        <label>y debería ser <NumInput className="num" min={0} step={0.5} value={real} onValue={setReal} aria-label="Lo que debería marcar" /> {u}</label>
        <button type="button" className="btn" onClick={byRuler}>Corregir</button>
      </div>

      <p className="hint">También puedes ajustar columnas, filas y metros por casilla a mano, más abajo. Para alinear la rejilla con el dibujo de la imagen usa «Mover» y «Tamaño» de arriba.</p>
      {msg && <p role="status" className="calib-msg">{msg}</p>}
    </fieldset>
  );
}
