import { Suspense, lazy, useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import { useBattle } from "../state/store";
import { deleteImage, imageSize, loadImage, saveImage } from "../state/images";
import {
  AREA_COLORS, PRESETS, areaInCells, brushCells, cellAt, distanceCells, formatDistance, fromFeet, handlePos, pointInArea,
  type Area, type Cell,
} from "../state/geometry";
import { Portrait } from "./Portrait";
import { DefaultMapsDialog } from "./DefaultMapsDialog";
import { sampleToEditable } from "../state/sampleToEditable";
import { DEFAULT_MAPS, roomCellSet, roomCellsOf, seenThroughFog, type Room } from "../state/defaultMaps";
import { DECOR_KINDS, FEATURE_ICON, FEATURE_LABEL, MAX_DECOR_SIDE, MAX_FEATURE_LEN, OPEN_KINDS, defaultFeatureName, featureAt, hasLength, isOpenable, isResizable, mapFeatures, placeRect } from "../state/features";
import { Icon } from "./Icon";
import { useSettings } from "../state/settings";
import { useEditor, history } from "../state/editor";
import { floorLabel, floorsOf } from "../state/floors";
import { WALL, WALL_HEIGHT, VOID, floodIdx, idx, patchTerrain, rectBorderIdx, rectIdx } from "../state/terrain";
import { drawTerrain } from "../state/terrainDraw";
import { TerrainBar, FloorsBar } from "./MapEditor";
import { NewMapDialog } from "./NewMapDialog";
import type { WallMode } from "../map3d/Map3D";
import type { Combatant, Feature, FeatureKind, MapDef, Shape, Template, Terrain, Token } from "../state/types";

const Map3D = lazy(() => import("../map3d/Map3D"));

type Tool = "move" | "reveal" | "hide" | "measure" | "area" | "feature" | "terrain";

const SHAPE_LABEL: Record<Shape, string> = { sphere: "Esfera", cone: "Cono", line: "Línea", cube: "Cubo" };
const SIZE_LABEL: Record<Shape, string> = { sphere: "Radio", cone: "Largo", line: "Largo", cube: "Lado" };

interface Draft { name: string; shape: Shape; size: number; width: number; color: string }
const DEFAULT_DRAFT: Draft = { name: "Esfera", shape: "sphere", size: 6, width: 1.5, color: AREA_COLORS[0] };

/** Carga la imagen de fondo de IndexedDB como URL de objeto (y la libera al cambiar). */
function useMapImage(key: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!key) { setUrl(null); return; }
    let revoked = false, made: string | null = null;
    loadImage(key).then((blob) => {
      if (!blob || revoked) return;
      made = URL.createObjectURL(blob);
      setUrl(made);
    });
    return () => { revoked = true; if (made) URL.revokeObjectURL(made); };
  }, [key]);
  return url;
}

/** Imagen plana del terreno editable (para la vista 2D); se regenera al cambiar el terreno. */
function useTerrainImage(map: MapDef | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const t = map?.terrain;
  useEffect(() => {
    if (!map || !t) { setUrl(null); return; }
    let alive = true, made: string | null = null;
    const id = window.setTimeout(() => {
      const px = Math.max(8, Math.min(32, Math.floor(1600 / Math.max(map.cols, map.rows))));
      drawTerrain(t, map.cols, map.rows, px, { numbers: true }).toBlob((b) => { if (!b || !alive) return; made = URL.createObjectURL(b); setUrl(made); });
    }, 40);
    return () => { alive = false; window.clearTimeout(id); if (made) URL.revokeObjectURL(made); };
  }, [t, map?.cols, map?.rows]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}

/**
 * `presenting`: la pantalla se enseña a los jugadores. Se ocultan todas las herramientas y ajustes del mapa y la
 * bandeja de fichas, la herramienta queda en «mover», la niebla se ve como la verían ellos (opaca, sin lo que oculta) y
 * no se resalta la ficha del turno activo ni se muestran los PV de los enemigos (los jugadores no tienen por qué saber
 * a quién le toca ni cuánta vida les queda). Los PV de jugadores y aliados sí se ven.
 */
export function MapPanel({ presenting = false }: { presenting?: boolean }) {
  const { maps, activeMapId, tokens, combatants, turnIndex,
    templates, addMap, updateMap, removeMap, setActiveMap, placeToken, moveToken, removeToken, paintFog, setFogAll, setRoomVisible, toggleFeature, travelStairs, moveTokenToFloor, addFeature, updateFeature, removeFeature, clearFeatures,
    addTemplate, updateTemplate, removeTemplate, clearTemplates } = useBattle();
  const map = maps.find((m) => m.id === activeMapId) ?? null;
  const bgImage = useMapImage(map?.imageKey ?? null);
  const terrainImage = useTerrainImage(map);
  const imageUrl = map?.terrain ? terrainImage : bgImage;
  const [snap, setSnap] = useState(true);
  const [tool, setTool] = useState<Tool>("move");
  const [brush, setBrush] = useState(2);
  const [playerView, setPlayerView] = useState(false);
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [featDraft, setFeatDraft] = useState<{ kind: FeatureKind; name: string; len: number; vertical: boolean; hidden: boolean; double: boolean }>({ kind: "door", name: "", len: 2, vertical: false, hidden: false, double: false });
  const [selFeature, setSelFeature] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<"3d" | "2d">(() => (localStorage.getItem("dfd-map-view") === "2d" ? "2d" : "3d"));
  const [gl, setGl] = useState(true); // false: este dispositivo no tiene WebGL
  const [samples, setSamples] = useState(false);
  const [newMap, setNewMap] = useState(false);
  const setTerrain = useBattle((s) => s.setTerrain);
  const [walls, setWalls] = useState<WallMode>(() => { const v = localStorage.getItem("dfd-walls"); return v === "low" || v === "off" ? v : "high"; });
  const chooseWalls = (v: WallMode) => { setWalls(v); localStorage.setItem("dfd-walls", v); };
  const chooseView = (v: "3d" | "2d") => { setView(v); localStorage.setItem("dfd-map-view", v); };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    try {
      const { width, height } = await imageSize(file);
      const key = await saveImage(file);
      const cols = 24;
      addMap({ name: file.name.replace(/\.[^.]+$/, ""), imageKey: key, cols, rows: Math.round((cols * height) / width) });
    } catch {
      setError("No se pudo leer la imagen.");
    }
  };

  const onRemoveMap = (m: MapDef) => {
    if (!confirm(`¿Eliminar el mapa «${m.name}» y sus fichas?`)) return;
    if (m.imageKey) deleteImage(m.imageKey);
    removeMap(m.id);
  };

  const mapTokens = tokens.filter((t) => t.mapId === map?.id);
  const mapTemplates = templates.filter((t) => t.mapId === map?.id);
  const selected = mapTemplates.find((t) => t.id === selectedId) ?? null;
  const selFeatureObj = map?.features?.find((f) => f.id === selFeature) ?? null;
  // Combatientes cuya ficha tiene el centro dentro del área seleccionada.
  const affected = selected && map
    ? mapTokens
        .filter((t) => pointInArea(areaInCells(selected, map), t.x * map.cols, t.y * map.rows))
        .map((t) => combatants.find((c) => c.id === t.combatantId)?.name ?? "?")
    : [];
  const floors = map ? floorsOf(maps, map) : [];
  const placed = new Set(mapTokens.map((t) => t.combatantId));
  const unplaced = combatants.filter((c) => !placed.has(c.id));
  const activeId = combatants[turnIndex]?.id;

  // Con la niebla desactivada no tiene sentido pintar: vuelve a «mover».
  const fogOn = !!map?.fogEnabled;
  useEffect(() => { setSelFeature(null); }, [map?.id, tool]);
  const effectiveTool: Tool = presenting || (!fogOn && (tool === "reveal" || tool === "hide")) || (tool === "terrain" && !map?.terrain) ? "move" : tool;

  const onAddFeature = (px: number, py: number): string | null => {
    if (!map) return null;
    const r = placeRect(featDraft.kind, px, py, featDraft.len, featDraft.vertical, map.cols, map.rows);
    return addFeature(map.id, {
      kind: featDraft.kind, name: featDraft.name.trim() || defaultFeatureName(featDraft.kind, mapFeatures(map)), ...r,
      ...(featDraft.hidden ? { hidden: true } : {}), ...(featDraft.kind === "door" && featDraft.double && Math.max(r.w, r.h) >= 2 ? { double: true } : {}),
    });
  };

  /** Editor de terreno: aplica la herramienta elegida a las casillas tocadas (con rectángulo y marco se recalcula desde el estado de antes del trazo). */
  const stroke = useRef<{ base: Terrain; ax: number; ay: number } | null>(null);
  const onTerrain = (phase: "down" | "move" | "up", cx: number, cy: number) => {
    const m = useBattle.getState().maps.find((x) => x.id === map?.id);
    if (!m?.terrain) return;
    const e = useEditor.getState();
    const patch = e.tool === "paint" ? { mat: e.mat } : e.tool === "wall" ? { mat: WALL, h: WALL_HEIGHT } : e.tool === "erase" ? { mat: VOID, h: 0 } : { h: e.level };
    if (phase === "down") {
      stroke.current = { base: m.terrain, ax: cx, ay: cy };
      if (e.shape === "fill") { setTerrain(m.id, patchTerrain(m.terrain, floodIdx(m.terrain, m.cols, m.rows, cx, cy), patch)); return; }
    }
    const st = stroke.current; if (!st) return;
    if (phase !== "up" && e.shape !== "fill") {
      if (e.shape === "brush") {
        const cells = brushCells(cx, cy, e.brush, m.cols, m.rows).map(([x, y]) => idx(m.cols, x, y));
        setTerrain(m.id, patchTerrain(m.terrain, cells, patch));
      } else {
        const cells = e.shape === "rect" ? rectIdx(m.cols, m.rows, st.ax, st.ay, cx, cy) : rectBorderIdx(m.cols, m.rows, st.ax, st.ay, cx, cy);
        setTerrain(m.id, patchTerrain(st.base, cells, patch));
      }
    }
    if (phase === "up") {
      const now = useBattle.getState().maps.find((x) => x.id === m.id)?.terrain;
      if (now && now !== st.base) history.push(m.id, st.base); // un trazo = un paso para deshacer
      stroke.current = null;
    }
  };
  useEffect(() => { history.refresh(map?.id ?? null); }, [map?.id]);
  /** Toque en un objeto con la herramienta «Mover»: abre/cierra, o sube/baja de planta si es una escalera enlazada. */
  const onToggleObj = (id: string) => {
    if (!map) return;
    const f = mapFeatures(map).find((x) => x.id === id);
    if (f?.kind === "stairs") { if (f.link) travelStairs(map.id, id); return; }
    if (f && isOpenable(f.kind)) toggleFeature(map.id, id);
  };

  const TOOLS: { id: Tool; label: string; icon: string; needsFog?: boolean; needsTerrain?: boolean }[] = [
    { id: "terrain", label: "Editar mapa", icon: "pencil", needsTerrain: true },
    { id: "move", label: "Mover", icon: "hand" },
    { id: "measure", label: "Medir", icon: "ruler" },
    { id: "area", label: "Áreas de conjuro", icon: "blast" },
    { id: "feature", label: "Objetos", icon: "door" },
    { id: "reveal", label: "Revelar niebla", icon: "sun", needsFog: true },
    { id: "hide", label: "Ocultar con niebla", icon: "cloud", needsFog: true },
  ];

  return (
    <div className="map-panel">
      {!presenting && <div className="map-header">
        {maps.length > 0 && (
          <select value={map?.id ?? ""} onChange={(e) => setActiveMap(e.target.value)} aria-label="Mapa activo">
            {maps.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
        {map?.terrain && <FloorsBar map={map} />}
        <details className="addmenu">
          <summary className="btn" title="Crear o añadir un mapa"><Icon n="plus" /> Mapa</summary>
          <div className="addmenu-pop" onClick={(e) => { if ((e.target as HTMLElement).closest("button")) (e.currentTarget.parentElement as HTMLDetailsElement).open = false; }}>
            <button className="btn btn-primary" onClick={() => setNewMap(true)}><Icon n="wand" /> Nuevo mapa editable<small>Mazmorra, cueva, bosque… del tamaño que quieras</small></button>
            <button className="btn" onClick={() => setSamples(true)}><Icon n="map" /> Mapas de ejemplo<small>Cuatro mapas listos para jugar</small></button>
            <button className="btn" onClick={() => fileRef.current?.click()}><Icon n="image" /> Subir una imagen<small>Tu propio mapa ya dibujado</small></button>
            <button className="btn" onClick={() => addMap({ name: `Tablero ${maps.length + 1}`, imageKey: null, cols: 24, rows: 16 })}><Icon n="grid" /> Tablero vacío<small>Cuadrícula sin dibujo</small></button>
          </div>
        </details>
        {gl && (
          <div className="seg" role="group" aria-label="Vista del mapa">
            <button className={`btn${view === "3d" ? " on" : ""}`} aria-pressed={view === "3d"} onClick={() => chooseView("3d")}><Icon n="cube" /> 3D</button>
            <button className={`btn${view === "2d" ? " on" : ""}`} aria-pressed={view === "2d"} onClick={() => chooseView("2d")}><Icon n="grid" /> 2D</button>
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
      </div>}
      {samples && <DefaultMapsDialog onClose={() => setSamples(false)} />}
      {newMap && <NewMapDialog onClose={() => setNewMap(false)} />}
      {!gl && !presenting && <p className="hint">Este dispositivo no admite 3D (WebGL): se usa el mapa 2D.</p>}
      {error && !presenting && <p role="alert" className="error">{error}</p>}

      {map && !presenting && (
        <>
          <div className="map-toolbar tools-opts">
            {(effectiveTool === "reveal" || effectiveTool === "hide") && (
              <label className="toggle">Pincel
                <select value={brush} onChange={(e) => setBrush(Number(e.target.value))} aria-label="Tamaño del pincel">
                  {[1, 2, 3, 5].map((n) => <option key={n} value={n}>{n}×{n}</option>)}
                </select>
              </label>
            )}
            <label className="toggle">
              <input type="checkbox" checked={fogOn} onChange={(e) => updateMap(map.id, { fogEnabled: e.target.checked })} />
              Niebla de guerra
            </label>
            {fogOn && (
              <>
                <button className="btn" onClick={() => setFogAll(map.id, true)}>Revelar todo</button>
                <button className="btn" onClick={() => setFogAll(map.id, false)}>Ocultar todo</button>
                <label className="toggle" title="Muestra la niebla opaca y oculta lo que los jugadores no deben ver">
                  <input type="checkbox" checked={playerView} onChange={(e) => setPlayerView(e.target.checked)} />
                  Vista jugadores
                </label>
              </>
            )}
          </div>

        </>
      )}

      {!map ? (
        presenting ? null : (
          <div className="map-empty">
            <h3>Empieza con un mapa</h3>
            <p className="hint">Elige cómo quieres tu primer mapa. Después podrás colocar fichas, abrir puertas y enseñarlo a los jugadores.</p>
            <div className="map-empty-cards">
              <button className="empty-card primary" onClick={() => setNewMap(true)}><span aria-hidden><Icon n="wand" size={30} /></span><strong>Crear un mapa</strong><small>Mazmorra, cueva, bosque, taberna… con suelos, alturas y objetos que tú editas</small></button>
              <button className="empty-card" onClick={() => setSamples(true)}><span aria-hidden><Icon n="map" size={30} /></span><strong>Mapa de ejemplo</strong><small>Cuatro mapas listos para jugar en un toque</small></button>
              <button className="empty-card" onClick={() => fileRef.current?.click()}><span aria-hidden><Icon n="image" size={30} /></span><strong>Subir una imagen</strong><small>Tu propio mapa ya dibujado (PNG, JPG…)</small></button>
            </div>
          </div>
        )
      ) : (
        <div className={`map-body${presenting ? " solo" : ""}`}>
          {!presenting && map && (
            <div className="tool-rail" role="toolbar" aria-label="Herramientas del mapa" aria-orientation="vertical">
              {TOOLS.filter((t) => (!t.needsFog || fogOn) && (!t.needsTerrain || !!map.terrain)).map((t) => (
                <button key={t.id} className="rail-btn" aria-pressed={effectiveTool === t.id} onClick={() => setTool(t.id)} title={t.label} aria-label={t.label}>
                  <Icon n={t.icon} size={22} /><span className="rail-tip">{t.label}</span>
                </button>
              ))}
            </div>
          )}
          {selFeatureObj && effectiveTool === "feature" && (
            <div className="area-selected feature-float">
                  <strong><Icon n={FEATURE_ICON[selFeatureObj.kind]} size={16} /> {FEATURE_LABEL[selFeatureObj.kind]}</strong>
                  <label className="toggle">Nombre
                    <input key={selFeatureObj.id} type="text" maxLength={40} defaultValue={selFeatureObj.name}
                      onBlur={(e) => updateFeature(map.id, selFeatureObj.id, { name: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
                  </label>
                  {hasLength(selFeatureObj.kind) && (
                    <>
                      <label className="toggle">Largo
                        <input className="num" type="number" min={1} max={MAX_FEATURE_LEN} value={Math.max(selFeatureObj.w, selFeatureObj.h)}
                          onChange={(e) => { const L = Math.min(MAX_FEATURE_LEN, Math.max(1, Number(e.target.value) || 1)); updateFeature(map.id, selFeatureObj.id, selFeatureObj.h > selFeatureObj.w ? { h: L } : { w: L }); }} />
                      </label>
                      <button className="btn" onClick={() => { const L = Math.max(selFeatureObj.w, selFeatureObj.h); updateFeature(map.id, selFeatureObj.id, selFeatureObj.h > selFeatureObj.w ? { w: L, h: 1 } : { w: 1, h: L }); }}>
                        ⟳ Girar
                      </button>
                    </>
                  )}
                  {selFeatureObj.kind === "door" && Math.max(selFeatureObj.w, selFeatureObj.h) >= 2 && (
                    <label className="toggle"><input type="checkbox" checked={!!selFeatureObj.double} onChange={(e) => updateFeature(map.id, selFeatureObj.id, { double: e.target.checked })} />Doble</label>
                  )}
                  {isResizable(selFeatureObj.kind) && (
                    <>
                      <label className="toggle">Ancho
                        <input className="num" type="number" min={1} max={MAX_DECOR_SIDE} value={selFeatureObj.w} onChange={(e) => updateFeature(map.id, selFeatureObj.id, { w: Number(e.target.value) || 1 })} />
                      </label>
                      <label className="toggle">Alto
                        <input className="num" type="number" min={1} max={MAX_DECOR_SIDE} value={selFeatureObj.h} onChange={(e) => updateFeature(map.id, selFeatureObj.id, { h: Number(e.target.value) || 1 })} />
                      </label>
                      <label className="toggle">Giro
                        <input className="num" type="number" min={0} max={345} step={15} value={selFeatureObj.rot ?? 0} onChange={(e) => updateFeature(map.id, selFeatureObj.id, { rot: ((Math.round((Number(e.target.value) || 0) / 15) * 15) % 360 + 360) % 360 })} />°
                      </label>
                      <button className="btn" title="Girar 90°" onClick={() => updateFeature(map.id, selFeatureObj.id, { rot: ((selFeatureObj.rot ?? 0) + 90) % 360 })}>⟳ 90°</button>
                    </>
                  )}
                  {selFeatureObj.kind === "stairs" && (() => {
                    const floors = maps.filter((m) => m.building && m.building.id === map.building?.id && m.id !== map.id);
                    return (
                      <label className="toggle" title="Al tocarla con «Mover», pasa a esa planta (y los jugadores la siguen)">Lleva a
                        <select value={selFeatureObj.link ?? ""} onChange={(e) => updateFeature(map.id, selFeatureObj.id, { link: e.target.value || undefined })}>
                          <option value="">— nada —</option>
                          {floors.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                        </select>
                        {floors.length === 0 && <small className="hint"> Añade otra planta primero.</small>}
                      </label>
                    );
                  })()}
                  <label className="toggle" title="Los jugadores no lo ven; tú lo ves en fantasma">
                    <input type="checkbox" checked={!!selFeatureObj.hidden} onChange={(e) => updateFeature(map.id, selFeatureObj.id, { hidden: e.target.checked })} />Oculto
                  </label>
                  {isOpenable(selFeatureObj.kind) && <button className="btn" onClick={() => toggleFeature(map.id, selFeatureObj.id)}>{(map.open ?? []).includes(selFeatureObj.id) ? "Cerrar" : "Abrir"}</button>}
                  <button className="btn btn-danger" onClick={() => { removeFeature(map.id, selFeatureObj.id); setSelFeature(null); }}>Quitar</button>
                </div>
          )}
          {view === "3d" && gl ? (
            <Suspense fallback={<p className="empty">Cargando mapa 3D…</p>}>
              <Map3D
                map={map} walls={walls} snap={snap} tool={effectiveTool} brush={brush} playerView={(presenting || playerView) && fogOn} hideEnemyHp={presenting} presenting={presenting}
                tokens={mapTokens} combatants={combatants} activeId={presenting ? undefined : activeId}
                templates={mapTemplates} selectedId={presenting ? null : (selected?.id ?? null)} onSelect={setSelectedId}
                onAddTemplate={(x, y) => addTemplate({ ...draft, x, y, angle: 0 })} onUpdateTemplate={updateTemplate}
                onMove={moveToken} onPaint={(cx, cy, reveal) => paintFog(map.id, cx, cy, brush, reveal)}
                onToggleFeature={onToggleObj} onTerrain={onTerrain} onUnavailable={() => setGl(false)}
                selectedFeatureId={selFeature} onSelectFeature={setSelFeature} onAddFeature={onAddFeature}
                onUpdateFeature={(id, patch) => updateFeature(map.id, id, patch)}
              />
            </Suspense>
          ) : <MapBoard
            map={map} imageUrl={imageUrl} snap={snap} tool={effectiveTool} brush={brush} playerView={(presenting || playerView) && fogOn} hideEnemyHp={presenting}
            tokens={mapTokens} combatants={combatants} activeId={presenting ? undefined : activeId}
            templates={mapTemplates} selectedId={presenting ? null : (selected?.id ?? null)} onSelect={setSelectedId}
            onAddTemplate={(x, y) => addTemplate({ ...draft, x, y, angle: 0 })}
            onUpdateTemplate={updateTemplate}
            onMove={moveToken} onPaint={(cx, cy, reveal) => paintFog(map.id, cx, cy, brush, reveal)}
            onToggleFeature={onToggleObj} onTerrain={onTerrain} hideHidden={presenting || (playerView && fogOn)}
            selectedFeatureId={selFeature} onSelectFeature={setSelFeature} onAddFeature={onAddFeature}
            onUpdateFeature={(id, patch) => updateFeature(map.id, id, patch)}
          />}
          {!presenting && <aside className="map-side">
          {effectiveTool === "terrain" && map.terrain && <TerrainBar map={map} />}

          {effectiveTool === "area" && (
            <div className="area-bar">
              <p className="hint">
                Elige un conjuro o forma y toca el mapa para colocarla. Toca una plantilla para moverla y{" "}
                {view === "3d" && gl ? "gírala con el campo «Ángulo»." : "arrastra su punto dorado para girarla."}
              </p>
              <div className="chips" aria-label="Conjuros habituales">
                {PRESETS.map((pr) => (
                  <button key={pr.name} className="chip" onClick={() => setDraft({
                    name: pr.name, shape: pr.shape, size: fromFeet(pr.ft, map.unit),
                    width: fromFeet(pr.widthFt ?? 5, map.unit), color: pr.color,
                  })} aria-pressed={draft.name === pr.name}>
                    <span className="swatch" style={{ background: pr.color }} aria-hidden /> {pr.name}
                  </button>
                ))}
              </div>
              <div className="map-toolbar">
                <label className="toggle">Forma
                  <select value={draft.shape} aria-label="Forma" onChange={(e) => {
                    const shape = e.target.value as Shape;
                    setDraft({ ...draft, shape, name: SHAPE_LABEL[shape] });
                  }}>
                    {(Object.keys(SHAPE_LABEL) as Shape[]).map((sh) => <option key={sh} value={sh}>{SHAPE_LABEL[sh]}</option>)}
                  </select>
                </label>
                <label className="toggle">{SIZE_LABEL[draft.shape]}
                  <input className="num" type="number" min={0.5} step={0.5} value={draft.size}
                    onChange={(e) => setDraft({ ...draft, size: Number(e.target.value) || draft.size })} /> {map.unit === "m" ? "m" : "pies"}
                </label>
                {draft.shape === "line" && (
                  <label className="toggle">Ancho
                    <input className="num" type="number" min={0.5} step={0.5} value={draft.width}
                      onChange={(e) => setDraft({ ...draft, width: Number(e.target.value) || draft.width })} /> {map.unit === "m" ? "m" : "pies"}
                  </label>
                )}
                <span className="colors" role="group" aria-label="Color">
                  {AREA_COLORS.map((col) => (
                    <button key={col} className="color-dot" style={{ background: col }} aria-label={`Color ${col}`}
                      aria-pressed={draft.color === col} onClick={() => setDraft({ ...draft, color: col })} />
                  ))}
                </span>
                {mapTemplates.length > 0 && (
                  <button className="btn btn-danger" onClick={() => { clearTemplates(map.id); setSelectedId(null); }}>
                    Quitar todas ({mapTemplates.length})
                  </button>
                )}
              </div>
              {selected && (
                <div className="map-toolbar selected-bar">
                  <strong>{selected.name}</strong>
                  <label className="toggle">{SIZE_LABEL[selected.shape]}
                    <input className="num" type="number" min={0.5} step={0.5} value={selected.size}
                      onChange={(e) => updateTemplate(selected.id, { size: Number(e.target.value) || selected.size })} />
                  </label>
                  {selected.shape !== "sphere" && (
                    <label className="toggle">Ángulo
                      <input className="num" type="number" min={0} max={359} step={15} value={Math.round(selected.angle)}
                        onChange={(e) => updateTemplate(selected.id, { angle: Number(e.target.value) || 0 })} />°
                    </label>
                  )}
                  <button className="btn btn-danger" onClick={() => { removeTemplate(selected.id); setSelectedId(null); }}>Quitar</button>
                  <span className="affected" role="status">
                    Afecta a: {affected.length === 0 ? "nadie" : affected.join(", ")}
                  </span>
                </div>
              )}
            </div>
          )}

          {effectiveTool === "feature" && (
            <div className="area-bar feature-bar">
              <p className="hint">
                Elige qué colocar y toca el mapa. Toca un objeto tuyo para seleccionarlo y arrástralo para moverlo. Para abrirlo o cerrarlo,
                usa los botones de «Puertas y objetos» o la herramienta «Mover».
              </p>
              <p className="eyebrow">Se abren</p>
              <div className="chips" role="group" aria-label="Objetos que se abren">
                {OPEN_KINDS.map((k) => (
                  <button key={k} className="chip" aria-pressed={featDraft.kind === k} onClick={() => setFeatDraft({ ...featDraft, kind: k })}>
                    <Icon n={FEATURE_ICON[k]} size={16} /> {FEATURE_LABEL[k]}
                  </button>
                ))}
              </div>
              <p className="eyebrow">Mobiliario y decorado</p>
              <div className="chips" role="group" aria-label="Mobiliario y decorado">
                {DECOR_KINDS.map((k) => (
                  <button key={k} className="chip" aria-pressed={featDraft.kind === k} onClick={() => setFeatDraft({ ...featDraft, kind: k })}>
                    <Icon n={FEATURE_ICON[k]} size={16} /> {FEATURE_LABEL[k]}
                  </button>
                ))}
              </div>
              <div className="area-custom">
                <label className="toggle">Nombre
                  <input type="text" maxLength={40} placeholder={defaultFeatureName(featDraft.kind, mapFeatures(map))} value={featDraft.name} onChange={(e) => setFeatDraft({ ...featDraft, name: e.target.value })} />
                </label>
                {hasLength(featDraft.kind) && (
                  <>
                    <label className="toggle">Largo
                      <input className="num" type="number" min={1} max={MAX_FEATURE_LEN} value={featDraft.len} onChange={(e) => setFeatDraft({ ...featDraft, len: Math.min(MAX_FEATURE_LEN, Math.max(1, Number(e.target.value) || 1)) })} />
                      casillas
                    </label>
                    <label className="toggle">Dirección
                      <select value={featDraft.vertical ? "v" : "h"} onChange={(e) => setFeatDraft({ ...featDraft, vertical: e.target.value === "v" })}>
                        <option value="h">Horizontal</option>
                        <option value="v">Vertical</option>
                      </select>
                    </label>
                  </>
                )}
                {featDraft.kind === "door" && (
                  <label className="toggle"><input type="checkbox" checked={featDraft.double} onChange={(e) => setFeatDraft({ ...featDraft, double: e.target.checked, len: e.target.checked ? Math.max(2, featDraft.len) : featDraft.len })} />Puerta doble</label>
                )}
                <label className="toggle" title="Los jugadores no la ven (puerta secreta, cofre escondido…); tú la ves en fantasma">
                  <input type="checkbox" checked={featDraft.hidden} onChange={(e) => setFeatDraft({ ...featDraft, hidden: e.target.checked })} />Oculto a los jugadores
                </label>
                {(map.features?.length ?? 0) > 0 && (
                  <button className="btn btn-danger" onClick={() => { if (confirm(`¿Quitar los ${map.features!.length} objetos que has colocado en este mapa?`)) { clearFeatures(map.id); setSelFeature(null); } }}>
                    Quitar todos los míos ({map.features!.length})
                  </button>
                )}
              </div>
            </div>
          )}

          <details className="map-settings">
            <summary>Ajustes del mapa</summary>
            <div className="map-toolbar">
              <label className="toggle"><input type="checkbox" checked={map.showGrid} onChange={(e) => updateMap(map.id, { showGrid: e.target.checked })} />Cuadrícula</label>
              <label className="toggle"><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />Ajustar a casilla</label>
              <label className="toggle">Columnas
                <input className="num" type="number" min={4} max={80} value={map.cols} onChange={(e) => updateMap(map.id, { cols: Number(e.target.value) })} />
              </label>
              <label className="toggle">Filas
                <input className="num" type="number" min={4} max={80} value={map.rows} onChange={(e) => updateMap(map.id, { rows: Number(e.target.value) })} />
              </label>
              <label className="toggle">1 casilla =
                <input className="num" type="number" min={0.1} step={0.5} value={map.cellDist} onChange={(e) => updateMap(map.id, { cellDist: Number(e.target.value) })} />
                <select value={map.unit} onChange={(e) => {
                  const unit = e.target.value as MapDef["unit"];
                  updateMap(map.id, { unit, cellDist: unit === "m" ? 1.5 : 5 });
                }} aria-label="Unidad">
                  <option value="m">metros</option>
                  <option value="ft">pies</option>
                </select>
              </label>
              <label className="toggle">Diagonales
                <select value={map.diagonal} onChange={(e) => updateMap(map.id, { diagonal: e.target.value as MapDef["diagonal"] })}>
                  <option value="simple">Cuentan 1</option>
                  <option value="alterna">1-2-1-2</option>
                </select>
              </label>
              <button className="btn btn-danger" onClick={() => onRemoveMap(map)}>Eliminar mapa</button>
            </div>
          </details>

          {map.sample || (map.rooms?.length ?? 0) > 0 || (map.features?.length ?? 0) > 0 ? (
        <RoomsBar map={map} view3d={view === "3d" && gl} walls={walls} onWalls={chooseWalls} onFeature={onToggleObj}
          onToggle={(r, visible) => setRoomVisible(map.id, r.cells.map(([x, y]) => `${x},${y}`), visible)} />
          ) : null}

            <section className="map-tray">
            <p className="eyebrow">Colocar en el mapa</p>
            {unplaced.length === 0 ? (
              <p className="empty">{combatants.length === 0 ? "Añade combatientes en Iniciativa." : "Todos están en el mapa."}</p>
            ) : (
              <ul className="tray-list">
                {unplaced.map((c) => (
                  <li key={c.id}>
                    <button className={`btn tray-btn kind-${c.kind}`} onClick={() => placeToken(c.id)}><Icon n="plus" size={15} /> {c.name}</button>
                  </li>
                ))}
              </ul>
            )}
            {mapTokens.length > 0 && (
              <>
                <p className="eyebrow">En el mapa</p>
                <ul className="tray-list">
                  {mapTokens.map((t) => {
                    const c = combatants.find((x) => x.id === t.combatantId);
                    return (
                      <li key={t.id} className="tray-row">
                        <span>{c?.name}</span>
                        {floors.length > 1 && (
                          <select className="floor-pick" value="" aria-label={`Mover a ${c?.name} a otra planta`} title="Mover a otra planta"
                            onChange={(e) => { if (e.target.value) moveTokenToFloor(t.id, e.target.value); }}>
                            <option value="">Planta…</option>
                            {floors.filter((m) => m.id !== map.id).map((m) => <option key={m.id} value={m.id}>{floorLabel(m)} · {m.name}</option>)}
                          </select>
                        )}
                        <button className="btn-icon danger" onClick={() => removeToken(t.id)} aria-label={`Quitar ficha de ${c?.name}`}><Icon n="close" /></button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            </section>
          </aside>}
        </div>
      )}
    </div>
  );
}

interface BoardProps {
  map: MapDef; imageUrl: string | null; snap: boolean; tool: Tool; brush: number; playerView: boolean;
  /** Oculta la barra y los números de PV de los enemigos (presentación a los jugadores). */
  hideEnemyHp: boolean;
  tokens: Token[]; combatants: Combatant[]; activeId?: string;
  templates: Template[]; selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAddTemplate: (x: number, y: number) => string | null;
  onUpdateTemplate: (id: string, patch: Partial<Omit<Template, "id" | "mapId">>) => void;
  onMove: (id: string, x: number, y: number) => void;
  onPaint: (cx: number, cy: number, reveal: boolean) => void;
  onToggleFeature: (id: string) => void;
  selectedFeatureId: string | null;
  onSelectFeature: (id: string | null) => void;
  onAddFeature: (px: number, py: number) => string | null;
  onUpdateFeature: (id: string, patch: { x: number; y: number }) => void;
  onTerrain: (phase: "down" | "move" | "up", cx: number, cy: number) => void;
  /** Oculta a los jugadores los objetos marcados como ocultos (presentación / vista de jugadores). */
  hideHidden: boolean;
}

function MapBoard({
  map, imageUrl, snap, tool, playerView, hideEnemyHp, tokens, combatants, activeId,
  templates, selectedId, onSelect, onAddTemplate, onUpdateTemplate, onMove, onPaint, onToggleFeature, selectedFeatureId, onSelectFeature, onAddFeature, onUpdateFeature, onTerrain, hideHidden,
}: BoardProps) {
  const tokScale = useSettings((s) => s.tokenScale), tokName = useSettings((s) => s.tokenName), tokHp = useSettings((s) => s.tokenHp);
  const boardRef = useRef<HTMLDivElement>(null);
  const fogRef = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [ruler, setRuler] = useState<{ a: Cell; b: Cell } | null>(null);
  const painting = useRef<string | null>(null); // última casilla pintada, para no repetir
  const lastTerr = useRef<Cell>({ cx: -1, cy: -1 });
  const [fdrag, setFdrag] = useState<{ id: string; dx: number; dy: number; x: number; y: number } | null>(null);
  const [tdrag, setTdrag] = useState<{ id: string; mode: "move" | "rotate"; dx: number; dy: number; x: number; y: number; angle: number } | null>(null);

  // Cambiar de herramienta o de mapa limpia la regla.
  useEffect(() => { setRuler(null); }, [tool, map.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setRuler(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Dibuja el velo: todo oscuro y «borra» las casillas reveladas.
  useEffect(() => {
    const cv = fogRef.current;
    if (!cv) return;
    const S = 12;
    cv.width = map.cols * S;
    cv.height = map.rows * S;
    const ctx = cv.getContext("2d")!;
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (!map.fogEnabled) return;
    ctx.fillStyle = playerView ? "rgb(8,4,6)" : "rgba(8,4,6,.62)";
    ctx.fillRect(0, 0, cv.width, cv.height);
    for (const k of map.revealed) {
      const [x, y] = k.split(",").map(Number);
      ctx.clearRect(x * S, y * S, S, S);
    }
  }, [map.fogEnabled, map.revealed, map.cols, map.rows, playerView]);

  const frac = (e: PointerEvent) => {
    const r = boardRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  };

  const toFraction = (e: PointerEvent) => {
    let { x, y } = frac(e);
    if (snap) {
      x = (Math.min(map.cols - 1, Math.floor(x * map.cols)) + 0.5) / map.cols;
      y = (Math.min(map.rows - 1, Math.floor(y * map.rows)) + 0.5) / map.rows;
    }
    return { x, y };
  };

  // --- fichas (solo con la herramienta «mover») ---
  const tokenDown = (e: PointerEvent, id: string) => {
    if (tool !== "move") return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, ...toFraction(e) });
  };
  const tokenMove = (e: PointerEvent) => { if (drag) setDrag({ id: drag.id, ...toFraction(e) }); };
  const tokenUp = () => { if (drag) { onMove(drag.id, drag.x, drag.y); setDrag(null); } };

  // --- tablero: pintar niebla y medir ---
  const paintAt = (e: PointerEvent) => {
    const { x, y } = frac(e);
    const { cx, cy } = cellAt(map, x, y);
    const k = `${cx},${cy}`;
    if (painting.current === k) return;
    painting.current = k;
    onPaint(cx, cy, tool === "reveal");
  };

  // --- plantillas de área ---
  const cellPt = (e: PointerEvent) => { const f = frac(e); return { px: f.x * map.cols, py: f.y * map.rows }; };
  const shown = (t: Template): Template =>
    tdrag && tdrag.id === t.id ? { ...t, x: tdrag.x, y: tdrag.y, angle: tdrag.angle } : t;
  const snapFrac = (px: number, py: number) => snap
    ? { x: (Math.min(map.cols - 1, Math.floor(px)) + 0.5) / map.cols, y: (Math.min(map.rows - 1, Math.floor(py)) + 0.5) / map.rows }
    : { x: px / map.cols, y: py / map.rows };

  const areaDown = (e: PointerEvent) => {
    const { px, py } = cellPt(e);
    const sel = templates.find((t) => t.id === selectedId);
    if (sel) {
      const h = handlePos(areaInCells(shown(sel), map));
      if (h && Math.hypot(px - h.x, py - h.y) < 0.8) {
        setTdrag({ id: sel.id, mode: "rotate", dx: 0, dy: 0, x: sel.x, y: sel.y, angle: sel.angle });
        return;
      }
    }
    for (let i = templates.length - 1; i >= 0; i--) {
      const t = templates[i];
      if (pointInArea(areaInCells(t, map), px, py, 0.35)) {
        onSelect(t.id);
        setTdrag({ id: t.id, mode: "move", dx: t.x * map.cols - px, dy: t.y * map.rows - py, x: t.x, y: t.y, angle: t.angle });
        return;
      }
    }
    // Hueco vacío: si había una seleccionada solo se deselecciona; si no, se coloca una nueva.
    if (selectedId) { onSelect(null); return; }
    const { x, y } = snapFrac(px, py);
    const id = onAddTemplate(x, y);
    if (id) onSelect(id);
  };

  const areaMove = (e: PointerEvent) => {
    if (!tdrag) return;
    const { px, py } = cellPt(e);
    if (tdrag.mode === "move") {
      const { x, y } = snapFrac(px + tdrag.dx, py + tdrag.dy);
      setTdrag({ ...tdrag, x, y });
    } else {
      let ang = (Math.atan2(py - tdrag.y * map.rows, px - tdrag.x * map.cols) * 180) / Math.PI;
      if (snap) ang = Math.round(ang / 15) * 15;
      setTdrag({ ...tdrag, angle: ((ang % 360) + 360) % 360 });
    }
  };

  // --- objetos propios (herramienta «Objetos») ---
  const featureDown = (e: PointerEvent) => {
    const { px, py } = cellPt(e);
    const f = featureAt(map.features ?? [], px, py);
    if (f) { onSelectFeature(f.id); setFdrag({ id: f.id, dx: f.x - px, dy: f.y - py, x: f.x, y: f.y }); return; }
    if (selectedFeatureId) { onSelectFeature(null); return; }
    const id = onAddFeature(px, py);
    if (id) onSelectFeature(id);
  };

  const boardDown = (e: PointerEvent) => {
    if (tool === "move") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "area") { areaDown(e); return; }
    if (tool === "feature") { featureDown(e); return; }
    if (tool === "terrain") { const { x, y } = frac(e); const c = cellAt(map, x, y); lastTerr.current = c; onTerrain("down", c.cx, c.cy); return; }
    const { x, y } = frac(e);
    const c = cellAt(map, x, y);
    if (tool === "measure") setRuler({ a: c, b: c });
    else paintAt(e);
  };
  const boardMove = (e: PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (tool === "area") { areaMove(e); return; }
    if (tool === "terrain") { const { x, y } = frac(e); const c = cellAt(map, x, y); if (c.cx !== lastTerr.current.cx || c.cy !== lastTerr.current.cy) { lastTerr.current = c; onTerrain("move", c.cx, c.cy); } return; }
    if (tool === "feature") { if (fdrag) { const { px, py } = cellPt(e); setFdrag({ ...fdrag, x: Math.round(px + fdrag.dx), y: Math.round(py + fdrag.dy) }); } return; }
    if (tool === "measure") {
      const { x, y } = frac(e);
      setRuler((r) => (r ? { a: r.a, b: cellAt(map, x, y) } : r));
    } else if (tool === "reveal" || tool === "hide") paintAt(e);
  };
  const boardUp = () => {
    painting.current = null;
    if (tool === "terrain" && lastTerr.current.cx >= 0) { onTerrain("up", lastTerr.current.cx, lastTerr.current.cy); lastTerr.current = { cx: -1, cy: -1 }; }
    if (tdrag) { onUpdateTemplate(tdrag.id, { x: tdrag.x, y: tdrag.y, angle: tdrag.angle }); setTdrag(null); }
    if (fdrag) { onUpdateFeature(fdrag.id, { x: fdrag.x, y: fdrag.y }); setFdrag(null); }
  };

  const style = {
    aspectRatio: `${map.cols} / ${map.rows}`,
    backgroundImage: imageUrl ? `url(${imageUrl})` : undefined,
    "--cols": map.cols, "--rows": map.rows,
  } as React.CSSProperties;

  const sampleDef = DEFAULT_MAPS.find((d) => d.id === map.sample);
  const features = mapFeatures(map);
  const openIds = new Set(map.open ?? []);
  const hideByFog = playerView && map.fogEnabled;
  const roomCells = sampleDef ? roomCellSet(sampleDef) : roomCellsOf(map);
  const revealedSet = new Set(map.revealed);
  const featSeen = (f: Feature) => !(f.hidden && hideHidden) && (!hideByFog || seenThroughFog({ x0: f.x - 1, y0: f.y - 1, x1: f.x + f.w + 1, y1: f.y + f.h + 1 }, revealedSet, map.cols, map.rows, roomCells));

  const cellRevealed = new Set(map.revealed);
  const hiddenByFog = (t: Token) => {
    const { cx, cy } = cellAt(map, t.x, t.y);
    return map.fogEnabled && !cellRevealed.has(`${cx},${cy}`);
  };

  // Fichas cuyo centro queda dentro de alguna plantilla.
  const inArea = new Set<string>();
  for (const t of tokens) {
    for (const tp of templates) {
      if (pointInArea(areaInCells(shown(tp), map), t.x * map.cols, t.y * map.rows)) inArea.add(t.id);
    }
  }
  const sel = templates.find((t) => t.id === selectedId) ?? null;
  const selHandle = sel && tool === "area" ? handlePos(areaInCells(shown(sel), map)) : null;

  const rulerCells = ruler ? distanceCells(ruler.a, ruler.b, map.diagonal) : 0;

  return (
    <div className="board-wrap">
      <div
        ref={boardRef}
        className={`board tool-${tool} ${map.showGrid ? "grid-on" : ""}`}
        style={style}
        onPointerDown={boardDown} onPointerMove={boardMove} onPointerUp={boardUp} onPointerCancel={boardUp}
      >
        <canvas ref={fogRef} className="fog" aria-hidden />
        {templates.length > 0 && (
          <svg className="areas" viewBox={`0 0 ${map.cols} ${map.rows}`} preserveAspectRatio="none" aria-hidden>
            {templates.map((t) => {
              const a = areaInCells(shown(t), map);
              return (
                <g key={t.id} transform={`translate(${a.x} ${a.y}) rotate(${a.angle})`}
                  className={`area ${t.id === selectedId ? "selected" : ""}`} fill={t.color} stroke={t.color}>
                  <AreaShape a={a} />
                  <circle r={0.12} className="area-origin" />
                </g>
              );
            })}
            {selHandle && (
              <circle cx={selHandle.x} cy={selHandle.y} r={0.35} className="area-handle" />
            )}
          </svg>
        )}
        {templates.map((t) => {
          const a = areaInCells(shown(t), map);
          return (
            <div key={t.id} className="area-label" style={{ left: `${(a.x / map.cols) * 100}%`, top: `${(a.y / map.rows) * 100}%` }}>
              {t.name} <small>{formatDistance(t.size / map.cellDist, map.cellDist, map.unit)}</small>
            </div>
          );
        })}
        {features.filter(featSeen).map((f) => (
          <button
            key={f.id} type="button"
            className={`feature feature-${f.kind}${f.hidden ? " is-hidden" : ""}${openIds.has(f.id) ? " is-open" : ""}${tool !== "move" ? " passive" : ""}${f.id === selectedFeatureId ? " selected" : ""}`}
            style={{ left: `${((fdrag?.id === f.id ? fdrag.x : f.x) / map.cols) * 100}%`, top: `${((fdrag?.id === f.id ? fdrag.y : f.y) / map.rows) * 100}%`, width: `${(f.w / map.cols) * 100}%`, height: `${(f.h / map.rows) * 100}%` }}
            aria-pressed={openIds.has(f.id)} aria-label={`${f.name}: ${openIds.has(f.id) ? "abierta" : "cerrada"}`}
            title={`${f.name} (${openIds.has(f.id) ? "abierta" : "cerrada"}) — toca para ${openIds.has(f.id) ? "cerrar" : "abrir"}`}
            onClick={() => onToggleFeature(f.id)}
          ><span aria-hidden><Icon n={FEATURE_ICON[f.kind]} size={16} /></span></button>
        ))}
        {tokens.map((t) => {
          const c = combatants.find((x) => x.id === t.combatantId);
          if (!c) return null;
          // En la vista de jugadores, lo que está bajo la niebla no se ve (salvo aliados y PJ).
          if (playerView && hiddenByFog(t) && c.kind === "enemy") return null;
          const pos = drag?.id === t.id ? drag : t;
          const out = c.hp <= 0;
          const label = c.revealed ? c.name : "?";
          // Con los PV ocultos tampoco se filtran por la etiqueta ni por el texto accesible de la ficha.
          const showHp = !(hideEnemyHp && c.kind === "enemy");
          const showBar = showHp && tokHp;
          return (
            <div
              key={t.id}
              className={`token kind-${c.kind} ${inArea.has(t.id) ? "in-area" : ""} ${t.combatantId === activeId ? "active" : ""} ${out ? "out" : ""} ${drag?.id === t.id ? "dragging" : ""} ${tool !== "move" ? "passive" : ""}`}
              style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, width: `${(100 / map.cols) * tokScale}%` }}
              onPointerDown={(e) => tokenDown(e, t.id)}
              onPointerMove={tokenMove}
              onPointerUp={tokenUp}
              onPointerCancel={() => setDrag(null)}
              title={showHp ? `${label} · ${c.hp}/${c.maxHp} PV` : label}
              role="img"
              aria-label={showHp ? `${label}, ${c.hp} de ${c.maxHp} PV` : label}
            >
              <span className="token-face"><Portrait c={c} /></span>
              {out && <span className="token-skull" aria-hidden><Icon n="skull" size={22} /></span>}
              {tokName && <span className="token-name" aria-hidden>{label}</span>}
              {showBar && <span className="token-hp" style={{ width: `${Math.max(0, (c.hp / c.maxHp) * 100)}%` }} />}
            </div>
          );
        })}

        {ruler && (
          <>
            <svg className="ruler" viewBox={`0 0 ${map.cols} ${map.rows}`} preserveAspectRatio="none" aria-hidden>
              <line x1={ruler.a.cx + 0.5} y1={ruler.a.cy + 0.5} x2={ruler.b.cx + 0.5} y2={ruler.b.cy + 0.5} />
              <circle cx={ruler.a.cx + 0.5} cy={ruler.a.cy + 0.5} r={0.18} />
              <circle cx={ruler.b.cx + 0.5} cy={ruler.b.cy + 0.5} r={0.18} />
            </svg>
            <div
              className="ruler-label num"
              role="status"
              style={{
                left: `${(((ruler.a.cx + ruler.b.cx) / 2 + 0.5) / map.cols) * 100}%`,
                top: `${(((ruler.a.cy + ruler.b.cy) / 2 + 0.5) / map.rows) * 100}%`,
              }}
            >
              {formatDistance(rulerCells, map.cellDist, map.unit)}
              <small> · {rulerCells} {rulerCells === 1 ? "casilla" : "casillas"}</small>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Forma de una plantilla en su sistema local (origen en 0,0 apuntando a +x), en casillas. */
type RoomState = "visible" | "hidden" | "partial";
function roomState(map: MapDef, room: Room): RoomState {
  if (!map.fogEnabled) return "visible";
  const rev = new Set(map.revealed);
  const n = room.cells.filter(([x, y]) => rev.has(`${x},${y}`)).length;
  return n === 0 ? "hidden" : n === room.cells.length ? "visible" : "partial";
}

/** Salas del mapa de ejemplo (ocultar o revelar cada una de una vez) y altura de los muros en 3D. */
function RoomsBar({ map, view3d, walls, onWalls, onToggle, onFeature }: {
  map: MapDef; view3d: boolean; walls: WallMode; onWalls: (m: WallMode) => void; onToggle: (r: Room, visible: boolean) => void; onFeature: (id: string) => void;
}) {
  const makeEditable = useBattle((s) => s.makeEditable);
  const [converting, setConverting] = useState(false);
  const convert = () => {
    const d = DEFAULT_MAPS.find((x) => x.id === map.sample); if (!d) return;
    setConverting(true);
    try { makeEditable(map.id, sampleToEditable(d)); } finally { setConverting(false); }
  };
  const def = DEFAULT_MAPS.find((d) => d.id === map.sample);
  // Solo lo que se puede abrir (o una escalera enlazada): el mobiliario no necesita botón.
  const rooms = map.rooms ?? def?.rooms() ?? [], features = mapFeatures(map).filter((f) => isOpenable(f.kind) || (f.kind === "stairs" && !!f.link));
  const open = new Set(map.open ?? []);
  const [roomsOpen, setRoomsOpen] = useState(() => localStorage.getItem("dfd-rooms-open") !== "0");
  if (rooms.length === 0 && features.length === 0) return null;
  return (
    <details className="rooms-bar" open={roomsOpen} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; setRoomsOpen(o); localStorage.setItem("dfd-rooms-open", o ? "1" : "0"); }}>
      <summary className="rooms-sum">{[rooms.length ? "Salas" : "", features.length ? "Puertas y objetos" : ""].filter(Boolean).join(" y ")} <small className="num">({rooms.length + features.length})</small></summary>
      <div className="rooms-body">
      {rooms.length > 0 && features.length > 0 && <span className="eyebrow">Salas</span>}
      {rooms.length > 0 && <div className="chips" role="group" aria-label="Salas del mapa">
        {rooms.map((r) => {
          const st = roomState(map, r);
          return (
            <button key={r.id} className={`chip room-${st}`} aria-pressed={st === "visible"}
              title={st === "visible" ? "Ocultar esta sala" : "Revelar esta sala"}
              onClick={() => onToggle(r, st !== "visible")}>
              <Icon n={st === "visible" ? "eye" : "eyeoff"} size={15} /> {r.name}
            </button>
          );
        })}
      </div>}
      {features.length > 0 && (
        <>
          {rooms.length > 0 && <span className="eyebrow">Puertas y objetos</span>}
          <div className="chips" role="group" aria-label="Puertas y objetos">
            {features.map((f) => (
              <button key={f.id} className={`chip feature-chip${open.has(f.id) ? " is-open" : ""}`} aria-pressed={open.has(f.id)}
                title={open.has(f.id) ? "Cerrar" : "Abrir"} onClick={() => onFeature(f.id)}>
                <Icon n={FEATURE_ICON[f.kind]} size={15} /> {f.hidden ? <Icon n="eyeoff" size={14} /> : null}{f.name}{f.kind === "stairs" ? " · ir" : ` · ${open.has(f.id) ? "abierta" : "cerrada"}`}
              </button>
            ))}
          </div>
        </>
      )}
      {map.sample && !map.terrain && (
        <button className="btn" disabled={converting} onClick={convert} title="Pasa el suelo, los objetos y las salas a un mapa que puedes editar. Las fichas, la niebla y las puertas abiertas se conservan.">
          <Icon n="edit" size={15} /> {converting ? "Convirtiendo…" : "Hacer editable"}
        </button>
      )}
      {view3d && (def?.walls().length ?? 0) > 0 && (
        <label className="toggle">Relieve
          <select value={walls} onChange={(e) => onWalls(e.target.value as WallMode)} aria-label="Altura del relieve">
            <option value="high">Alto</option>
            <option value="low">Bajo</option>
            <option value="off">Oculto</option>
          </select>
        </label>
      )}
      </div>
    </details>
  );
}

function AreaShape({ a }: { a: Area }) {
  const common = { fillOpacity: 0.28, strokeWidth: 2, vectorEffect: "non-scaling-stroke" as const };
  switch (a.shape) {
    case "sphere": return <circle r={a.size} {...common} />;
    case "cube": return <rect x={-a.size / 2} y={-a.size / 2} width={a.size} height={a.size} {...common} />;
    case "line": return <rect x={0} y={-a.width / 2} width={a.size} height={a.width} {...common} />;
    case "cone": return <polygon points={`0,0 ${a.size},${-a.size / 2} ${a.size},${a.size / 2}`} {...common} />;
  }
}
