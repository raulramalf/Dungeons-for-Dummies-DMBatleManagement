import { useBattle } from "../state/store";
import { useUi } from "../state/ui";
import { useEditor, history, type EditShape, type EditTab, type EditTool } from "../state/editor";
import { PREFABS, PREFAB_CATS, prefabById, prefabTerrain, type Prefab } from "../state/prefabs";
import { drawTerrain } from "../state/terrainDraw";
import type { ReactNode } from "react";
import { TilePicker } from "./TilePicker";
import { MATERIALS, matOf, MAT_CATS, MAX_H, MIN_H, THIN, emptyEdges, heightLabel, type MatCat } from "../state/terrain";
import { matPreview } from "../state/matPreview";
import type { MapDef, Terrain } from "../state/types";
import { Icon } from "./Icon";

type ToolDef = { id: EditTool; label: string; icon: string; hint: string };
/** Barra tipo «cinta» (como en Word): una pestaña por tarea, con sus herramientas agrupadas. */
const TABS: { id: EditTab; label: string; icon: string; first: EditTool }[] = [
  { id: "suelo", label: "Suelo", icon: "brush", first: "paint" },
  { id: "muros", label: "Muros", icon: "brick", first: "wall" },
  { id: "gomas", label: "Gomas", icon: "eraser", first: "erase" },
  { id: "plantillas", label: "Plantillas", icon: "layers", first: "stamp" },
];
const TOOLS: Record<EditTab, ToolDef[]> = {
  suelo: [
    { id: "paint", label: "Pintar suelo", icon: "brush", hint: "Pinta el material elegido sin cambiar la altura. Caminos, agua y hierba se funden solos con lo de al lado." },
    { id: "height", label: "Altura", icon: "mountain", hint: "Fija la altura de las casillas (tarimas, escalones, fosos)." },
    { id: "pick", label: "Cuentagotas", icon: "pipette", hint: "Toca una casilla para coger su material." },
  ],
  muros: [
    { id: "wall", label: "Muro entero", icon: "brick", hint: "Levanta un muro de casilla entera (2 casillas de alto)." },
    { id: "thin", label: "Muro fino", icon: "thinwall", hint: "Muros delgados en el borde de las casillas (vallas, tabiques, rejas, setos…): no ocupan casilla." },
  ],
  gomas: [
    { id: "erase", label: "Suelo / capa", icon: "eraser", hint: "Borra la capa activa (en la 1 deja las casillas sin suelo y se va lo de encima). No toca los muros." },
    { id: "eraseWall", label: "Muros enteros", icon: "eraser", hint: "Quita los muros de casilla entera. No toca el suelo." },
    { id: "eraseThin", label: "Muros finos", icon: "eraser", hint: "Quita vallas, tabiques, rejas… en los bordes que toques." },
  ],
  plantillas: [
    { id: "stamp", label: "Colocar maqueta", icon: "layers", hint: "Pon una estructura ya hecha (casa, sala, camino…) y edítala después." },
    { id: "copy", label: "Copiar zona", icon: "grid", hint: "Arrastra un rectángulo del mapa para copiarlo como maqueta y pegarlo donde quieras." },
  ],
};
const SHAPES: { id: EditShape; label: string; hint: string }[] = [
  { id: "brush", label: "Pincel", hint: "Arrastra para pintar." },
  { id: "rect", label: "Rectángulo", hint: "Arrastra de una esquina a la opuesta: relleno." },
  { id: "frame", label: "Marco", hint: "Arrastra para dibujar solo el borde (muros de una sala)." },
  { id: "fill", label: "Bote", hint: "Rellena la zona conectada del mismo material." },
];
const THIN_SHAPES: { id: EditShape; label: string; hint: string }[] = [
  { id: "brush", label: "A mano", hint: "Arrastra: el muro sigue el borde de casilla más cercano." },
  { id: "line", label: "Recta", hint: "Arrastra a lo largo de una línea de la cuadrícula." },
  { id: "frame", label: "Marco", hint: "Arrastra de una esquina a la opuesta: muros alrededor de la sala." },
];

function MatButton({ id, on, onPick }: { id: number; on: boolean; onPick: () => void }) {
  const m = matOf(id);
  return (
    <button role="radio" aria-checked={on} className={`mat mat-big${on ? " on" : ""}`} onClick={onPick} title={m.smooth ? `${m.name} (bordes suaves: se funde con lo de al lado)` : m.name}>
      <img className="mat-prev" src={matPreview(id)} alt="" width={58} height={58} aria-hidden />
      <span>{m.name}</span>
    </button>
  );
}

/** Botón para importar tilesets (cada tileset se puede quitar desde su cabecera en la paleta). */
function ImportBar() {
  return (
    <div className="chips tiles-bar">
      <button className="btn btn-primary" onClick={() => useUi.getState().set({ tilesets: true })}><Icon n="upload" /> Importar tileset…</button>
    </div>
  );
}

const prefabThumbs = new Map<string, string>();
function thumbOf(p: Prefab): string {
  const k = `${p.id}|${p.w}x${p.h}|${p.mat.join(",").length}`; const hit = prefabThumbs.get(k); if (hit) return hit;
  const px = Math.max(6, Math.min(16, Math.floor(96 / Math.max(p.w, p.h))));
  let url = ""; try { url = drawTerrain(prefabTerrain(p), p.w, p.h, px, { shading: false }).toDataURL("image/png"); } catch { /* sin lienzo */ }
  if (p.id !== "copiado") prefabThumbs.set(k, url);
  return url;
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return <div className="rb-group" role="group" aria-label={label}><div className="rb-items">{children}</div><div className="rb-label">{label}</div></div>;
}

/** Barra del editor de terreno, en pestañas (Suelo · Muros · Gomas · Plantillas). */
export function TerrainBar({ map }: { map: MapDef }) {
  const ed = useEditor();
  const setTerrain = useBattle((s) => s.setTerrain);
  const undo = () => { if (!map.terrain) return; const t = history.undo(map.id, map.terrain); if (t) setTerrain(map.id, t); };
  const redo = () => { if (!map.terrain) return; const t = history.redo(map.id, map.terrain); if (t) setTerrain(map.id, t); };
  const clearAll = () => {
    if (!map.terrain || !confirm("¿Vaciar todo el terreno de este mapa?")) return;
    history.push(map.id, map.terrain);
    setTerrain(map.id, { mat: new Array(map.cols * map.rows).fill(0), h: new Array(map.cols * map.rows).fill(0) } satisfies Terrain);
  };
  const clearThin = () => {
    if (!map.terrain || !confirm("¿Quitar todos los muros finos de este mapa?")) return;
    history.push(map.id, map.terrain);
    const { eh: _e, ev: _v, ...rest } = map.terrain; void _e; void _v;
    setTerrain(map.id, rest);
  };
  const thinTool = ed.tool === "thin" || ed.tool === "eraseThin";
  const goTab = (t: EditTab) => { const first = TABS.find((x) => x.id === t)!.first; ed.set({ tab: t, tool: first, shape: first === "thin" ? "brush" : ed.shape === "line" ? "brush" : ed.shape }); };
  const pickTool = (id: EditTool) => ed.set({ tool: id, ...((id === "thin" || id === "eraseThin") && !["brush", "line", "frame"].includes(ed.shape) ? { shape: "brush" as EditShape } : {}), ...(id !== "thin" && id !== "eraseThin" && ed.shape === "line" ? { shape: "brush" as EditShape } : {}) });
  const shapes = thinTool ? THIN_SHAPES : SHAPES;
  const hasShapes = ed.tool !== "pick" && ed.tool !== "stamp" && ed.tool !== "copy";
  const hasThin = !!(map.terrain?.eh?.some(Boolean) || map.terrain?.ev?.some(Boolean));
  const tab = ed.tab;
  const toolDef = TOOLS[tab].find((t) => t.id === ed.tool);
  const cur = ed.prefab === "copiado" ? ed.clip : prefabById(ed.prefab);
  void emptyEdges;
  return (
    <div className="area-bar terrain-bar ribbon ribbon-top">
      <div className="rb-tabs" role="tablist" aria-label="Qué quieres hacer">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className="rb-tab" onClick={() => goTab(t.id)}><Icon n={t.icon} size={15} /> {t.label}</button>)}
        <span className="rb-spacer" />
        <div className="rb-foot">
        <button className="btn" onClick={() => useUi.getState().set({ printMap: true })} title="Reparte el mapa en hojas A4 para imprimirlo"><Icon n="download" /> Imprimir…</button>
        <button className="btn" onClick={undo} disabled={!ed.canUndo} title="Deshacer (Ctrl+Z)" aria-label="Deshacer"><Icon n="undo" /></button>
        <button className="btn" onClick={redo} disabled={!ed.canRedo} title="Rehacer (Ctrl+Y)" aria-label="Rehacer"><Icon n="redo" /></button>
        {hasThin && <button className="btn" onClick={clearThin}>Quitar todos los muros finos</button>}
        <button className="btn btn-danger" onClick={clearAll}>Vaciar terreno</button>
      </div>
      </div>
      <div className="rb-body">
        <Group label="Herramienta">
          {TOOLS[tab].map((t) => <button key={t.id} className="chip" aria-pressed={ed.tool === t.id} title={t.hint} onClick={() => pickTool(t.id)}><Icon n={t.icon} size={16} /> {t.label}</button>)}
        </Group>
        {(ed.tool === "paint" || ed.tool === "erase") && (
          <Group label="Capa">
            {([[1, "1 · Suelo", "El suelo del mapa: caminos, agua y hierba se funden entre sí."], [2, "2 · Encima", "Decoración sobre el suelo (árboles, muebles, rocas…). Los tiles con transparencia dejan ver el suelo."], [3, "3 · Arriba del todo", "Otra capa de decoración, encima de la 2 (como en RPG Maker)."]] as const).map(([n, l, h]) => <button key={n} className="chip" aria-pressed={ed.layer === n} title={h} onClick={() => ed.set({ layer: n })}>{l}</button>)}
          </Group>
        )}
        {hasShapes && (
          <Group label="Forma">
            {shapes.map((sh) => <button key={sh.id} className="chip" aria-pressed={ed.shape === sh.id} title={sh.hint} onClick={() => ed.set({ shape: sh.id })}>{sh.label}</button>)}
            {ed.shape === "brush" && !thinTool && (
              <label className="toggle">Tamaño
                <select value={ed.brush} onChange={(e) => ed.set({ brush: Number(e.target.value) })} aria-label="Tamaño del pincel">
                  {[1, 2, 3, 5, 8].map((n) => <option key={n} value={n}>{n}×{n}</option>)}
                </select>
              </label>
            )}
          </Group>
        )}
        {ed.tool === "height" && (
          <Group label="Altura">
            <button className="btn" onClick={() => ed.set({ level: Math.max(MIN_H, ed.level - 1) })} aria-label="Bajar altura"><Icon n="minus" /></button>
            <strong className="num" aria-live="polite">{heightLabel(ed.level, map.cellDist, map.unit)}</strong>
            <button className="btn" onClick={() => ed.set({ level: Math.min(MAX_H, ed.level + 1) })} aria-label="Subir altura"><Icon n="plus" /></button>
          </Group>
        )}
        {ed.tool === "stamp" && (
          <Group label="Orientación">
            <button className="chip" onClick={() => ed.set({ rot: (ed.rot + 1) % 4 })} title="Girar 90° (tecla R)"><Icon n="redo" size={16} /> Girar</button>
            <button className="chip" aria-pressed={ed.mirror} onClick={() => ed.set({ mirror: !ed.mirror })} title="Espejo (tecla F)"><Icon n="swap" size={16} /> Espejo</button>
          </Group>
        )}
      </div>

      <p className="hint">
        {ed.tool === "stamp" ? (cur ? `«${cur.name}» (${cur.w}×${cur.h}): mueve el ratón por el mapa y pulsa para colocarla; arrastra para ajustar la posición. R gira, F hace espejo.` : "Elige una maqueta.")
          : ed.tool === "copy" ? "Arrastra un rectángulo del mapa: se copia como maqueta y pasa a «Colocar maqueta»."
          : ed.tool === "pick" ? "Toca una casilla del mapa para coger su material."
          : toolDef?.hint}
        {" "}{!["stamp", "copy", "pick"].includes(ed.tool) && <><b>Clic derecho = goma</b> de lo que estés poniendo. </>}Ctrl+Z / Ctrl+Y deshacen y rehacen.
      </p>
    </div>
  );
}

/** Paleta de la derecha (como en RPG Maker): solo los tiles, materiales, muros o maquetas según la herramienta. */
export function TilePalette({ map }: { map: MapDef }) {
  const ed = useEditor();
  const WALLS = MATERIALS.filter((m) => m.wall && (!m.invisible || map.overlay));
  const catIds = (c: MatCat): number[] => (c === "custom" ? [] : MATERIALS.filter((m) => m.id !== 0 && !m.wall && m.cat === c).map((m) => m.id));
  const prefabs = PREFABS.filter((p) => p.cat === ed.pcat);
  void map.id;
  return (
    <div className="area-bar terrain-bar tile-palette">
      {ed.tool === "paint" && (
        <div className="rb-panel">
          <div className="chips mat-cats" role="tablist" aria-label="Familia de materiales">
            {MAT_CATS.filter((c) => c.id !== "muro").map((c) => <button key={c.id} role="tab" className="chip" aria-selected={ed.cat === c.id} aria-pressed={ed.cat === c.id} onClick={() => ed.set({ cat: c.id })}>{c.label}</button>)}
          </div>
          {ed.cat === "custom" ? <>
            <ImportBar />
            <TilePicker kind="suelo" selected={ed.mat} onPick={(id, pat) => ed.set({ mat: id, pat })} />
          </> : (
            <div className="mat-palette mat-palette-big" role="radiogroup" aria-label="Material">
              {catIds(ed.cat).map((id) => <MatButton key={id} id={id} on={ed.mat === id && !ed.pat} onPick={() => ed.set({ mat: id, pat: null })} />)}
            </div>
          )}
          {ed.pat && <p className="hint">Varios tiles elegidos ({ed.pat.w}×{ed.pat.h}): se repiten al pintar, empezando por donde empieces a arrastrar.</p>}
        </div>
      )}
      {ed.tool === "wall" && (
        <div className="rb-panel"><div className="mat-palette mat-palette-big" role="radiogroup" aria-label="Material del muro">
          {WALLS.map((m) => <MatButton key={m.id} id={m.id} on={ed.wallMat === m.id} onPick={() => ed.set({ wallMat: m.id })} />)}
        </div><TilePicker kind="muro" selected={ed.wallMat} onPick={(id) => ed.set({ wallMat: id })} /></div>
      )}
      {ed.tool === "thin" && (
        <div className="rb-panel"><div className="mat-palette" role="radiogroup" aria-label="Estilo del muro fino">
          {THIN.filter((st) => st.id > 0).map((st) => (
            <button key={st.id} role="radio" aria-checked={ed.thinMat === st.id} className={`mat${ed.thinMat === st.id ? " on" : ""}`} onClick={() => ed.set({ thinMat: st.id })} title={`${st.name}${st.blocksSight ? " (tapa la vista)" : " (se ve a través)"}`}>
              <span className="mat-swatch thin-swatch" style={{ background: st.color }} aria-hidden />
              <span>{st.name}</span>
            </button>
          ))}
        </div></div>
      )}
      {ed.tool === "stamp" && (
        <div className="rb-panel">
          <div className="chips mat-cats" role="tablist" aria-label="Tipo de maqueta">
            {PREFAB_CATS.map((c) => <button key={c.id} role="tab" className="chip" aria-selected={ed.pcat === c.id} aria-pressed={ed.pcat === c.id} onClick={() => ed.set({ pcat: c.id })}>{c.label}</button>)}
            {ed.clip && <button role="tab" className="chip" aria-pressed={ed.prefab === "copiado"} onClick={() => ed.set({ prefab: "copiado", rot: 0, mirror: false })}>Copiado</button>}
          </div>
          <div className="mat-palette mat-palette-big prefab-list" role="radiogroup" aria-label="Maqueta">
            {(ed.prefab === "copiado" && ed.clip ? [ed.clip] : prefabs).map((p) => (
              <button key={p.id} role="radio" aria-checked={ed.prefab === p.id} className={`mat mat-big${ed.prefab === p.id ? " on" : ""}`} onClick={() => ed.set({ prefab: p.id, rot: 0, mirror: false })} title={`${p.name} (${p.w}×${p.h})`}>
                <img className="mat-prev" src={thumbOf(p)} alt="" width={58} height={58} aria-hidden />
                <span>{p.name}<small> {p.w}×{p.h}</small></span>
              </button>
            ))}
          </div>
        </div>
      )}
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
