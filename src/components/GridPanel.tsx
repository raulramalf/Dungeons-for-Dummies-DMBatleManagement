import { useEffect } from "react";
import { useBattle } from "../state/store";
import type { MapDef } from "../state/types";
import { Icon } from "./Icon";
import { NumInput } from "./NumInput";
import { ImageAdjustPanel } from "./ImageAdjustPanel";
import { GridCalibPanel } from "./GridCalibPanel";

const FT_PER_M = 3.28084;

/**
 * Panel flotante para ajustar la cuadrícula y los metros de un mapa. No es modal: el mapa queda visible para ver cómo encajan
 * las casillas mientras se cambia el número de columnas y filas, lo que vale cada casilla o la posición de la imagen.
 */
export function GridPanel({ map, onClose }: { map: MapDef; onClose: () => void }) {
  const updateMap = useBattle((s) => s.updateMap);
  const u = map.unit === "m" ? "metros" : "pies";
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const image = !!map.imageKey && !map.sample && !map.building;
  const switchUnit = (unit: MapDef["unit"]) => {
    if (unit === map.unit) return;
    const d = unit === "ft" ? map.cellDist * FT_PER_M : map.cellDist / FT_PER_M;   // la misma distancia real en la otra unidad
    updateMap(map.id, { unit, cellDist: Math.max(0.1, Math.round(d * 10) / 10) });
  };

  return (
    <aside className="grid-panel" role="dialog" aria-label="Cuadrícula y metros">
      <header>
        <h2><Icon n="grid" size={18} /> Cuadrícula y metros</h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar"><Icon n="close" /></button>
      </header>
      <p className="hint">Cambia los valores y mira cómo encajan las casillas en el mapa.</p>

      <fieldset className="adj-panel">
        <legend>Casillas y distancia</legend>
        <label className="toggle"><input type="checkbox" checked={map.showGrid} onChange={(e) => updateMap(map.id, { showGrid: e.target.checked })} />Mostrar la cuadrícula</label>
        <div className="calib-row">
          <label>Columnas <NumInput className="num" int min={4} max={80} value={map.cols} onValue={(n) => updateMap(map.id, { cols: n })} /></label>
          <label>Filas <NumInput className="num" int min={4} max={80} value={map.rows} onValue={(n) => updateMap(map.id, { rows: n })} /></label>
        </div>
        <div className="calib-row">
          <label>1 casilla = <NumInput className="num" min={0.1} step={0.5} value={map.cellDist} onValue={(n) => updateMap(map.id, { cellDist: n })} aria-label={`Lo que mide una casilla, en ${u}`} /></label>
          <select value={map.unit} onChange={(e) => switchUnit(e.target.value as MapDef["unit"])} aria-label="Unidad">
            <option value="m">metros</option>
            <option value="ft">pies</option>
          </select>
        </div>
        <p className="hint">Ahora: {map.cols} × {map.rows} casillas, {Math.round(map.cols * map.cellDist * 10) / 10} × {Math.round(map.rows * map.cellDist * 10) / 10} {map.unit === "m" ? "m" : "pies"} en total.</p>
      </fieldset>

      {image && (
        <details className="gp-more">
          <summary>Calibrar con una medida real</summary>
          <GridCalibPanel map={map} />
        </details>
      )}
      {image && (
        <details className="gp-more">
          <summary>Alinear la imagen con la cuadrícula</summary>
          <ImageAdjustPanel map={map} />
        </details>
      )}
      {!image && <p className="hint">Este mapa no es una imagen: sus casillas son las del propio dibujo. Cambiar columnas y filas lo recorta o lo amplía.</p>}
    </aside>
  );
}
