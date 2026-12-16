import { useBattle } from "../state/store";
import { history, useEditor, type EditShape, type EditTool } from "../state/editor";
import { MATERIALS, MAX_H, MIN_H, heightLabel } from "../state/terrain";
import type { MapDef, Terrain } from "../state/types";
import { Icon } from "./Icon";

const TOOLS: { id: EditTool; label: string; icon: string; hint: string }[] = [
  { id: "paint", label: "Suelo", icon: "brush", hint: "Pinta el material elegido sin cambiar la altura." },
  { id: "height", label: "Altura", icon: "mountain", hint: "Fija la altura de las casillas (tarimas, escalones, fosos)." },
  { id: "wall", label: "Muro", icon: "brick", hint: "Levanta un muro de 2 casillas de alto." },
  { id: "erase", label: "Borrar", icon: "eraser", hint: "Deja las casillas vacías (sin suelo)." },
];
const SHAPES: { id: EditShape; label: string; hint: string }[] = [
  { id: "brush", label: "Pincel", hint: "Arrastra para pintar." },
  { id: "rect", label: "Rectángulo", hint: "Arrastra de una esquina a la opuesta: relleno." },
  { id: "frame", label: "Marco", hint: "Arrastra para dibujar solo el borde (muros de una sala)." },
  { id: "fill", label: "Bote", hint: "Rellena la zona conectada del mismo material." },
];

/** Barra del editor de terreno: herramienta, forma, material, altura y deshacer. */
export function TerrainBar({ map }: { map: MapDef }) {
  const ed = useEditor();
  const setTerrain = useBattle((s) => s.setTerrain);
  const showMat = ed.tool === "paint";
  const WALLS = MATERIALS.filter((m) => m.wall && (!m.invisible || map.overlay)); // la barrera invisible solo tiene sentido sobre una imagen
  const undo = () => { if (!map.terrain) return; const t = history.undo(map.id, map.terrain); if (t) setTerrain(map.id, t); };
  const redo = () => { if (!map.terrain) return; const t = history.redo(map.id, map.terrain); if (t) setTerrain(map.id, t); };
  const clearAll = () => {
    if (!map.terrain || !confirm("¿Vaciar todo el terreno de este mapa?")) return;
    history.push(map.id, map.terrain);
    setTerrain(map.id, { mat: new Array(map.cols * map.rows).fill(0), h: new Array(map.cols * map.rows).fill(0) } satisfies Terrain);
  };
  return (
    <div className="area-bar terrain-bar">
      <div className="chips" role="group" aria-label="Herramienta de terreno">
        {TOOLS.map((t) => <button key={t.id} className="chip" aria-pressed={ed.tool === t.id} title={map.overlay && t.id === "erase" ? "Quita lo dibujado: la casilla vuelve a ser solo la imagen." : t.hint} onClick={() => ed.set({ tool: t.id })}><Icon n={t.icon} size={16} /> {t.label}</button>)}
        <span className="sep" aria-hidden />
        {SHAPES.map((s) => <button key={s.id} className="chip" aria-pressed={ed.shape === s.id} title={s.hint} onClick={() => ed.set({ shape: s.id })}>{s.label}</button>)}
        {ed.shape === "brush" && (
          <label className="toggle">Pincel
            <select value={ed.brush} onChange={(e) => ed.set({ brush: Number(e.target.value) })} aria-label="Tamaño del pincel">
              {[1, 2, 3, 5, 8].map((n) => <option key={n} value={n}>{n}×{n}</option>)}
            </select>
          </label>
        )}
        <span className="sep" aria-hidden />
        <button className="btn" onClick={undo} disabled={!ed.canUndo} title="Deshacer el último trazo" aria-label="Deshacer"><Icon n="undo" /></button>
        <button className="btn" onClick={redo} disabled={!ed.canRedo} title="Rehacer" aria-label="Rehacer"><Icon n="redo" /></button>
      </div>
      {showMat && (
        <div className="mat-palette" role="radiogroup" aria-label="Material">
          {MATERIALS.filter((m) => m.id !== 0 && !m.wall).map((m) => (
            <button key={m.id} role="radio" aria-checked={ed.mat === m.id} className={`mat${ed.mat === m.id ? " on" : ""}`} onClick={() => ed.set({ mat: m.id })} title={m.name}>
              <span className="mat-swatch" style={{ background: m.color }} aria-hidden />
              <span>{m.name}</span>
            </button>
          ))}
        </div>
      )}
      {ed.tool === "wall" && (
        <div className="mat-palette" role="radiogroup" aria-label="Material del muro">
          {WALLS.map((m) => (
            <button key={m.id} role="radio" aria-checked={ed.wallMat === m.id} className={`mat${ed.wallMat === m.id ? " on" : ""}`} onClick={() => ed.set({ wallMat: m.id })} title={m.name}>
              <span className="mat-swatch" style={{ background: m.color }} aria-hidden />
              <span>{m.name}</span>
            </button>
          ))}
        </div>
      )}
      {ed.tool === "height" && (
        <div className="height-ctl">
          <button className="btn" onClick={() => ed.set({ level: Math.max(MIN_H, ed.level - 1) })} aria-label="Bajar altura"><Icon n="minus" /></button>
          <strong className="num" aria-live="polite">{heightLabel(ed.level, map.cellDist, map.unit)}</strong>
          <button className="btn" onClick={() => ed.set({ level: Math.min(MAX_H, ed.level + 1) })} aria-label="Subir altura"><Icon n="plus" /></button>
          <small className="hint">Cada nivel son {map.cellDist / 2} {map.unit === "m" ? "m" : "pies"}. Negativo = foso. Puedes llegar de {MIN_H} a +{MAX_H}.</small>
        </div>
      )}
      <p className="hint">
        {ed.shape === "fill" ? "Toca una zona para rellenarla." : ed.shape === "brush" ? "Arrastra sobre el mapa para dibujar." : "Arrastra de una esquina a la opuesta."}
        {" "}<button className="btn btn-danger" onClick={clearAll}>Vaciar terreno</button>
      </p>
    </div>
  );
}

/** Plantas de un edificio: salta de una a otra, añade plantas arriba o sótanos. */
export function FloorsBar({ map }: { map: MapDef }) {
  const maps = useBattle((s) => s.maps);
  const setActive = useBattle((s) => s.setActiveMap);
  const addFloor = useBattle((s) => s.addFloor);
  const floors = map.building ? maps.filter((m) => m.building?.id === map.building!.id).sort((a, b) => b.building!.level - a.building!.level) : [map];
  const label = (m: MapDef) => { const l = m.building?.level ?? 0; return l === 0 ? "Baja" : l > 0 ? `P${l}` : `S${-l}`; };
  return (
    <div className="floors-bar" role="group" aria-label="Plantas">
      <span className="eyebrow" title="Cada planta es un mapa enlazado del mismo edificio">Plantas</span>
      {floors.map((m) => <button key={m.id} className="chip" aria-pressed={m.id === map.id} title={m.name} onClick={() => setActive(m.id)}>{label(m)}</button>)}
      <button className="btn" onClick={() => addFloor(map.id, 1)} title="Añade una planta encima, del mismo tamaño y vacía"><Icon n="plus" /> Arriba</button>
      <button className="btn" onClick={() => addFloor(map.id, -1)} title="Añade un sótano debajo"><Icon n="plus" /> Sótano</button>
    </div>
  );
}
