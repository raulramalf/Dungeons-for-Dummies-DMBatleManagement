import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import { useShallow } from "zustand/react/shallow";
import { useBattle } from "../state/store";
import { imageSize, loadImage, saveImage } from "../state/images";
import { releaseMapImages } from "../state/mapImages";
import {
  AREA_COLORS, PRESETS, areaInCells, cellAt, formatDistance, fromFeet, handlePos, pointInArea,
  type Area, type Cell,
} from "../state/geometry";
import { Portrait } from "./Portrait";
import { DefaultMapsDialog } from "./DefaultMapsDialog";
import { TilesetDialog } from "./TilesetDialog";
import { PrintDialog } from "./PrintDialog";
import { sampleToEditable } from "../state/sampleToEditable";
import { DEFAULT_MAPS, roomCellSet, roomCellsOf, seenThroughFog, type Room } from "../state/defaultMaps";
import { DECOR_KINDS, FEATURE_ICON, FEATURE_LABEL, MAX_DECOR_SIDE, MAX_FEATURE_LEN, OPEN_KINDS, defaultFeatureName, featureAt, hasLength, isOpenable, isResizable, mapFeatures, placeRect } from "../state/features";
import { Icon } from "./Icon";
import { SketchLayer } from "./SketchLayer";
import { SketchBar } from "./SketchBar";
import { MAX_POINTS, cleanStroke, useSketch } from "../state/sketch";
import { useSettings } from "../state/settings";
import { useEditor, history } from "../state/editor";
import { ZOOM_MAX, ZOOM_MIN, clampZoom, useUi, type MeasureMode, type Tool } from "../state/ui";
import { cellOfToken, measure } from "../state/measure";
import { sizeOf, snapCenter } from "../state/look";
import { floorLabel, floorsOf } from "../state/floors";
import { BARRIER, idx, matOf } from "../state/terrain";
import { applyStroke, newStroke, type EditSnapshot, type Stroke } from "../state/terrainEdit";
import { StampGhost } from "./StampGhost";
import { copyRegion, oriented, prefabById } from "../state/prefabs";
import { TerrainLayer } from "./TerrainLayer";
import { TerrainBar, TilePalette, FloorsBar } from "./MapEditor";
import { NewMapDialog } from "./NewMapDialog";
import type { WallMode } from "../state/ui";
import type { Combatant, ImageAdjust, Feature, FeatureKind, MapDef, Shape, Template, Terrain, Token } from "../state/types";
import { NumInput } from "./NumInput";
import { DEFAULT_VISION } from "../state/vision";
import { isPlayerView } from "../view";
import { requestMove, sendArea, sendStroke, useViewer } from "../remote/viewer";
import { adjKey, drawAdjusted } from "../state/imageAdjust";
import { ConvertPanel, ImageAdjustPanel, MapNameField } from "./ImageAdjustPanel";
import { GridCalibPanel } from "./GridCalibPanel";
import { GridPanel } from "./GridPanel";

const Map3D = lazy(() => import("../map3d/Map3D"));

const SHAPE_LABEL: Record<Shape, string> = { sphere: "Esfera", cone: "Cono", line: "Línea", cube: "Cubo" };
const SIZE_LABEL: Record<Shape, string> = { sphere: "Radio", cone: "Largo", line: "Largo", cube: "Lado" };

interface Draft { name: string; shape: Shape; size: number; width: number; color: string }
const DEFAULT_DRAFT: Draft = { name: "Esfera", shape: "sphere", size: 6, width: 1.5, color: AREA_COLORS[0] };

/** Carga la imagen de fondo de IndexedDB como URL de objeto (y la libera al cambiar). */
function useMapImage(key: string | null, cols = 0, rows = 0, adj?: ImageAdjust) {
  const [url, setUrl] = useState<string | null>(null);
  const ak = adjKey(adj);
  useEffect(() => {
    if (!key) { setUrl(null); return; }
    let revoked = false, made: string | null = null;
    loadImage(key).then(async (blob) => {
      if (!blob || revoked) return;
      if (ak === "") { made = URL.createObjectURL(blob); setUrl(made); return; } // sin ajustes: la imagen tal cual
      try { // con ajustes: se dibuja girada/escalada/desplazada con la forma del tablero
        const bmp = await createImageBitmap(blob);
        const cv = drawAdjusted(document.createElement("canvas"), bmp, cols, rows, adj);
        const out = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/jpeg", 0.92));
        if (revoked) return;
        made = URL.createObjectURL(out ?? blob); setUrl(made);
      } catch { if (!revoked) { made = URL.createObjectURL(blob); setUrl(made); } }
    });
    return () => { revoked = true; if (made) URL.revokeObjectURL(made); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ak, cols, rows]);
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
    templates, addMap, updateMap, removeMap, setActiveMap, placeToken, moveToken, removeToken, drawOnImage, paintFog, setFogAll, setVision, setRoomVisible, toggleFeature, travelStairs, moveTokenToFloor, addFeature, updateFeature, removeFeature, clearFeatures,
    addTemplate, updateTemplate, removeTemplate, clearTemplates } = useBattle(useShallow((s) => ({ maps: s.maps, activeMapId: s.activeMapId, tokens: s.tokens, combatants: s.combatants, turnIndex: s.turnIndex, templates: s.templates, addMap: s.addMap, updateMap: s.updateMap, removeMap: s.removeMap, setActiveMap: s.setActiveMap, placeToken: s.placeToken, moveToken: s.moveToken, removeToken: s.removeToken, drawOnImage: s.drawOnImage, paintFog: s.paintFog, setFogAll: s.setFogAll, setVision: s.setVision, setRoomVisible: s.setRoomVisible, toggleFeature: s.toggleFeature, travelStairs: s.travelStairs, moveTokenToFloor: s.moveTokenToFloor, addFeature: s.addFeature, updateFeature: s.updateFeature, removeFeature: s.removeFeature, clearFeatures: s.clearFeatures, addTemplate: s.addTemplate, updateTemplate: s.updateTemplate, removeTemplate: s.removeTemplate, clearTemplates: s.clearTemplates })));
  const map = maps.find((m) => m.id === activeMapId) ?? null;
  // Pantalla de un jugador: solo mueve su ficha, y lo hace pidiéndoselo al DM (que comprueba y decide).
  const me = useViewer((s) => s.me), lastAsk = useRef(0);
  const playerCtl = isPlayerView ? {
    canMove: (tid: string) => !!me && tokens.some((t) => t.id === tid && t.combatantId === me),
    onMove: (_id: string, x: number, y: number) => requestMove(x, y),
    onDrag: (_id: string, x: number, y: number) => { const n = Date.now(); if (n - lastAsk.current > 60) { lastAsk.current = n; requestMove(x, y, true); } },
  } : null;
  // Áreas del jugador: se las pide al DM (que las valida y las reparte) y solo toca las suyas.
  const myArea = useSketch((s) => s.me);
  const areaCtl = isPlayerView ? {
    mine: (id: string) => !!myArea && templates.some((t) => t.id === id && t.owner === myArea),
    add: (x: number, y: number) => { sendArea("add", { tpl: { shape: draft.shape, name: draft.name, size: draft.size, width: draft.width, color: draft.color, x, y, angle: 0 } }); return null; },
    update: (id: string, patch: Partial<Template>) => {
      if (!(myArea && templates.some((t) => t.id === id && t.owner === myArea))) return;
      sendArea("upd", { id, patch: { x: patch.x, y: patch.y, angle: patch.angle, size: patch.size, width: patch.width } });
    },
    remove: (id: string) => sendArea("del", { id }),
    clear: () => sendArea("clear"),
  } : null;
  const addArea = (x: number, y: number) => (areaCtl ? areaCtl.add(x, y) : addTemplate({ ...draft, x, y, angle: 0 }));
  const updateArea = areaCtl ? areaCtl.update : updateTemplate;
  const bgImage = useMapImage(map?.imageKey ?? null, map?.cols, map?.rows, map?.imgAdj);
  const imageUrl = map?.terrain && !map.overlay ? null : bgImage; // con terreno editable el suelo es un lienzo vivo (TerrainLayer)
  const underUrl = map?.terrain && !map.overlay && map.imageKey && !presenting ? bgImage : null; // plantilla para calcar (solo el DM, solo en el editor)
  const { tool, brush, playerView, snap, view, walls, samples, newMap, measureMode, gridPanel, tilesets, printMap } = useUi();
  const ui = useUi.getState;
  const setSnap = (v: boolean) => ui().set({ snap: v });
  // El pincel dibuja en el mapa 2D: al elegirlo se pasa a esa vista.
  const setTool = (v: Tool) => ui().set(v === "sketch" ? { tool: v, view: "2d" } : { tool: v });
  const setBrush = (v: number) => ui().set({ brush: v });
  const setPlayerView = (v: boolean) => ui().set({ playerView: v });
  const setSamples = (v: boolean) => ui().set({ samples: v });
  const setNewMap = (v: boolean) => ui().set({ newMap: v });
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [featDraft, setFeatDraft] = useState<{ kind: FeatureKind; name: string; len: number; vertical: boolean; hidden: boolean; double: boolean }>({ kind: "door", name: "", len: 2, vertical: false, hidden: false, double: false });
  const [selFeature, setSelFeature] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [gl, setGl] = useState(true); // false: este dispositivo no tiene WebGL
  const setTerrain = useBattle((s) => s.setTerrain);
  const chooseWalls = (v: WallMode) => ui().set({ walls: v });
  const chooseView = (v: "3d" | "2d") => ui().set({ view: v });
  // Peticiones del menú superior: abrir el selector de imagen o crear un tablero vacío.
  const uploadTick = useUi((s) => s.uploadTick), blankTick = useUi((s) => s.blankTick);
  const seenTicks = useRef({ u: uploadTick, b: blankTick }); // solo cuenta lo pedido después de montar el panel
  useEffect(() => { if (uploadTick !== seenTicks.current.u) { seenTicks.current.u = uploadTick; fileRef.current?.click(); } }, [uploadTick]);
  useEffect(() => { if (blankTick !== seenTicks.current.b) { seenTicks.current.b = blankTick; addMap({ name: `Tablero ${useBattle.getState().maps.length + 1}`, imageKey: null, cols: 24, rows: 16 }); } }, [blankTick]); // eslint-disable-line react-hooks/exhaustive-deps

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
    removeMap(m.id);
    releaseMapImages([m.imageKey]);
  };

  const mapTokens = tokens.filter((t) => t.mapId === map?.id);
  // Los combatientes ocultos no existen para los jugadores: ni su ficha ni su posición.
  const shownTokens = presenting || playerView
    ? mapTokens.filter((t) => !combatants.find((c) => c.id === t.combatantId)?.hidden)
    : mapTokens;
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
  const playerTools = isPlayerView && (tool === "sketch" || tool === "measure" || tool === "area");
  const effectiveTool: Tool = (presenting && !playerTools) || (!fogOn && (tool === "reveal" || tool === "hide")) || (tool === "terrain" && !map?.terrain) ? "move" : tool;

  const onAddFeature = (px: number, py: number): string | null => {
    if (!map) return null;
    const r = placeRect(featDraft.kind, px, py, featDraft.len, featDraft.vertical, map.cols, map.rows);
    return addFeature(map.id, {
      kind: featDraft.kind, name: featDraft.name.trim() || defaultFeatureName(featDraft.kind, mapFeatures(map)), ...r,
      ...(featDraft.hidden ? { hidden: true } : {}), ...(featDraft.kind === "door" && featDraft.double && Math.max(r.w, r.h) >= 2 ? { double: true } : {}),
    });
  };

  /**
   * Editor de terreno: aplica la herramienta elegida a lo tocado. El pincel acumula en `pending` y se guarda una vez por fotograma
   * (no en cada movimiento del puntero): así pintar no satura la interfaz. Rectángulo, marco y línea se recalculan desde el terreno de antes del trazo.
   */
  const stroke = useRef<Stroke | null>(null);
  const pending = useRef<{ id: string; t: Terrain } | null>(null), raf = useRef(0);
  const flush = () => { if (raf.current) { cancelAnimationFrame(raf.current); raf.current = 0; } const p = pending.current; pending.current = null; if (p) setTerrain(p.id, p.t); };
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); }, []);
  const terrErase = useRef(false);
  const onTerrain = (phase: "down" | "move" | "up", cx: number, cy: number, fx = cx + 0.5, fy = cy + 0.5, erase = false) => {
    if (phase === "down") terrErase.current = erase;
    const m = useBattle.getState().maps.find((x) => x.id === map?.id);
    if (!m?.terrain) return;
    const ed0 = useEditor.getState();
    const e: EditSnapshot = { ...ed0, stamp: ed0.tool === "stamp" ? (ed0.prefab === "copiado" ? ed0.clip : prefabById(ed0.prefab)) && oriented((ed0.prefab === "copiado" ? ed0.clip : prefabById(ed0.prefab))!, ed0.rot, ed0.mirror) : null };
    if (phase === "down" && e.tool === "pick") {            // cuentagotas: coge el material de la casilla y vuelve a pintar
      const i0 = idx(m.cols, cx, cy), id = (ed0.layer === 2 ? m.terrain.l2?.[i0] : ed0.layer === 3 ? m.terrain.l3?.[i0] : m.terrain.mat[i0]) ?? 0;
      if (id) useEditor.getState().set(matOf(id).wall && ed0.layer === 1 ? { tool: "wall", wallMat: id } : { tool: "paint", mat: id, pat: null, cat: matOf(id).cat });
      return;
    }
    if (e.tool === "pick") return;
    if (phase === "down") { flush(); stroke.current = newStroke(m.terrain, cx, cy); }
    const st = stroke.current; if (!st) return;
    if (phase !== "up") {
      const cur = pending.current?.id === m.id ? pending.current.t : m.terrain;
      const t = applyStroke(phase, cur, st, e, m.cols, m.rows, cx, cy, fx, fy, terrErase.current);
      if (t) { pending.current = { id: m.id, t }; if (phase === "down" || e.shape === "fill") flush(); else if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; flush(); }); }
    }
    if (phase === "up") {
      flush();
      if (e.tool === "copy" && m.terrain) { const c = copyRegion(m.terrain, m.cols, m.rows, st.ax, st.ay, cx, cy); useEditor.getState().set({ clip: c, prefab: "copiado", tool: "stamp", rot: 0, mirror: false }); stroke.current = null; return; }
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

  // Arrastrar un combatiente de la bandeja al mapa: aparece donde se suelta (con el dedo o con el ratón).
  const [ghost, setGhost] = useState<{ x: number; y: number; name: string; kind: string } | null>(null);
  const trayMoved = useRef(false);
  const trayDown = (e: PointerEvent<HTMLButtonElement>, id: string, name: string, kind: string) => {
    if (e.button !== 0 || !map) return;
    const sx = e.clientX, sy = e.clientY, mapId = map.id; let moved = false;
    trayMoved.current = false;
    const onMove = (ev: globalThis.PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      moved = true; trayMoved.current = true; setGhost({ x: ev.clientX, y: ev.clientY, name, kind });
    };
    const end = (ev: globalThis.PointerEvent, drop: boolean) => {
      window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); window.removeEventListener("pointercancel", onCancel);
      setGhost(null);
      if (!moved || !drop) { if (!drop) trayMoved.current = false; return; }
      const b = document.querySelector(".board") as HTMLElement | null; if (!b) return;
      const r = b.getBoundingClientRect();
      if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) {
        placeToken(id, mapId, { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height });
      }
      setTimeout(() => { trayMoved.current = false; }, 0);
    };
    const onUp = (ev: globalThis.PointerEvent) => end(ev, true);
    const onCancel = (ev: globalThis.PointerEvent) => end(ev, false);
    window.addEventListener("pointermove", onMove); window.addEventListener("pointerup", onUp); window.addEventListener("pointercancel", onCancel);
  };

  // Muros sobre un mapa de imagen: bloquean la vista de los jugadores, así que la niebla no se revela a través de ellos.
  const editorTool = useEditor((s) => s.tool);
  const canWalls = !!map && !!map.imageKey && !map.sample && (!map.terrain || !!map.overlay);
  const startWalls = () => {
    if (!map) return;
    if (!map.terrain) drawOnImage(map.id);
    useEditor.getState().set({ tool: "wall", shape: "brush", brush: 1, wallMat: BARRIER });
    setTool("terrain");
  };

  const TOOLS: { id: Tool; label: string; icon: string; needsFog?: boolean; needsTerrain?: boolean }[] = [
    { id: "terrain", label: "Editar mapa", icon: "pencil", needsTerrain: true },
    { id: "move", label: "Mover", icon: "hand" },
    { id: "measure", label: "Medir", icon: "ruler" },
    { id: "sketch", label: "Pincel (dibujar sobre el mapa)", icon: "brush" },
    { id: "area", label: "Áreas de conjuro", icon: "blast" },
    { id: "feature", label: "Objetos", icon: "door" },
    { id: "reveal", label: "Revelar niebla", icon: "sun", needsFog: true },
    { id: "hide", label: "Ocultar con niebla", icon: "cloud", needsFog: true },
  ];

  return (
    <div className="map-panel">
      {ghost && <div className={`tray-ghost kind-${ghost.kind}`} style={{ left: ghost.x, top: ghost.y }} aria-hidden="true">{ghost.name}</div>}
      {!presenting && <div className="map-header">
        {maps.some((m) => !m.shelved) && (
          <select value={map?.id ?? ""} onChange={(e) => setActiveMap(e.target.value)} aria-label="Mapa activo">
            {maps.filter((m) => !m.shelved || m.id === map?.id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
        {map?.terrain && !map.overlay && <FloorsBar map={map} />}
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
      {tilesets && <TilesetDialog onClose={() => ui().set({ tilesets: false })} />}
      {printMap && map?.terrain && <PrintDialog map={map} onClose={() => ui().set({ printMap: false })} />}
      {gridPanel && map && !presenting && <GridPanel map={map} onClose={() => ui().set({ gridPanel: false })} />}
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
            <label className="toggle" title="La niebla se desvela sola alrededor de las fichas de los jugadores, sin atravesar muros">
              <input type="checkbox" checked={!!map.vision} onChange={(e) => setVision(map.id, e.target.checked ? DEFAULT_VISION : null)} />
              Visión de los jugadores
            </label>
            {map.vision && (
              <label className="field">Alcance (casillas)
                <NumInput int min={1} max={30} value={map.vision.radius} onValue={(n) => setVision(map.id, n)} aria-label="Alcance de la visión en casillas" />
                <small>{Math.round(map.vision.radius * map.cellDist * 10) / 10} {map.unit}</small>
              </label>
            )}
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
            {maps.some((m) => m.shelved) && (
              <p className="map-shelved-note">Tienes {maps.length} mapa{maps.length === 1 ? "" : "s"} oculto{maps.length === 1 ? "" : "s"}.{" "}
                <button className="btn" onClick={() => useBattle.getState().shelveMaps(maps.map((m) => m.id), false)}><Icon n="eye" /> Mostrar todos</button></p>
            )}
            <div className="map-empty-cards">
              <button className="empty-card primary" onClick={() => setNewMap(true)}><span aria-hidden><Icon n="wand" size={30} /></span><strong>Crear un mapa</strong><small>Mazmorra, cueva, bosque, taberna… con suelos, alturas y objetos que tú editas</small></button>
              <button className="empty-card" onClick={() => setSamples(true)}><span aria-hidden><Icon n="map" size={30} /></span><strong>Mapa de ejemplo</strong><small>Cuatro mapas listos para jugar en un toque</small></button>
              <button className="empty-card" onClick={() => fileRef.current?.click()}><span aria-hidden><Icon n="image" size={30} /></span><strong>Subir una imagen</strong><small>Tu propio mapa ya dibujado (PNG, JPG…)</small></button>
            </div>
            <ol className="first-steps" aria-label="Primeros pasos">
              <li><strong>Crea o elige un mapa</strong><span>Con tamaño libre, suelos, muros y objetos.</span></li>
              <li><strong>Añade combatientes</strong><span>En «Iniciativa»: a mano o importados de la web.</span></li>
              <li><strong>Empieza el combate</strong><span>Pulsa una ficha para daño, curación y condiciones.</span></li>
            </ol>
          </div>
        )
      ) : (<>
        {!presenting && effectiveTool === "terrain" && map?.terrain && <TerrainBar map={map} />}
        <div className={`map-body${presenting ? " solo" : ""}`}>
          {!presenting && map && (
            <div className="tool-rail" role="toolbar" aria-label="Herramientas del mapa" aria-orientation="vertical">
              {TOOLS.filter((t) => (!t.needsFog || fogOn) && (!t.needsTerrain || !!map.terrain)).map((t) => (
                <button key={t.id} className="rail-btn" aria-pressed={effectiveTool === t.id} onClick={() => setTool(t.id)} title={t.label} aria-label={t.label}>
                  <Icon n={t.icon} size={22} /><span className="rail-tip">{t.label}</span>
                </button>
              ))}
              {canWalls && (
                <button className="rail-btn" aria-pressed={effectiveTool === "terrain" && editorTool === "wall"} onClick={startWalls}
                  title="Muros: bloquean la vista y la niebla de los jugadores" aria-label="Muros que bloquean la vista">
                  <Icon n="brick" size={22} /><span className="rail-tip">Muros (bloquean la vista)</span>
                </button>
              )}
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
                        <NumInput className="num" int min={1} max={MAX_FEATURE_LEN} value={Math.max(selFeatureObj.w, selFeatureObj.h)}
                          onValue={(L) => updateFeature(map.id, selFeatureObj.id, selFeatureObj.h > selFeatureObj.w ? { h: L } : { w: L })} />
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
                        <NumInput className="num" int min={1} max={MAX_DECOR_SIDE} value={selFeatureObj.w} onValue={(n) => updateFeature(map.id, selFeatureObj.id, { w: n })} />
                      </label>
                      <label className="toggle">Alto
                        <NumInput className="num" int min={1} max={MAX_DECOR_SIDE} value={selFeatureObj.h} onValue={(n) => updateFeature(map.id, selFeatureObj.id, { h: n })} />
                      </label>
                      <label className="toggle">Giro
                        <NumInput className="num" int min={0} max={345} step={15} value={selFeatureObj.rot ?? 0} onValue={(n) => updateFeature(map.id, selFeatureObj.id, { rot: ((Math.round(n / 15) * 15) % 360 + 360) % 360 })} />°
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
                map={map} walls={walls} measureMode={measureMode} snap={snap} tool={effectiveTool === "sketch" ? "move" : effectiveTool} brush={brush} playerView={(presenting || playerView) && fogOn} hideEnemyHp={presenting} presenting={presenting}
                tokens={shownTokens} combatants={combatants} activeId={presenting ? undefined : activeId}
                templates={mapTemplates} selectedId={presenting && !playerTools ? null : (selected?.id ?? null)} onSelect={setSelectedId}
                onAddTemplate={addArea} onUpdateTemplate={updateArea}
                onMove={playerCtl?.onMove ?? moveToken} onDrag={playerCtl?.onDrag} canMove={playerCtl?.canMove} onPaint={(cx, cy, reveal) => paintFog(map.id, cx, cy, brush, reveal)}
                onToggleFeature={onToggleObj} onTerrain={onTerrain} onUnavailable={() => setGl(false)}
                selectedFeatureId={selFeature} onSelectFeature={setSelFeature} onAddFeature={onAddFeature}
                onUpdateFeature={(id, patch) => updateFeature(map.id, id, patch)}
              />
            </Suspense>
          ) : <MapBoard
            map={map} imageUrl={imageUrl} underUrl={underUrl} measureMode={measureMode} snap={snap} tool={effectiveTool} brush={brush} playerView={(presenting || playerView) && fogOn} hideEnemyHp={presenting}
            tokens={shownTokens} combatants={combatants} activeId={presenting ? undefined : activeId}
            templates={mapTemplates} selectedId={presenting && !playerTools ? null : (selected?.id ?? null)} onSelect={setSelectedId}
            onAddTemplate={addArea}
            onUpdateTemplate={updateArea}
            onMove={playerCtl?.onMove ?? moveToken} onDrag={playerCtl?.onDrag} canMove={playerCtl?.canMove} onPaint={(cx, cy, reveal) => paintFog(map.id, cx, cy, brush, reveal)}
            onToggleFeature={onToggleObj} onTerrain={onTerrain} onRemoveFeature={(id) => { removeFeature(map.id, id); setSelFeature(null); }} hideHidden={presenting || (playerView && fogOn)}
            selectedFeatureId={selFeature} onSelectFeature={setSelFeature} onAddFeature={onAddFeature}
            onUpdateFeature={(id, patch) => updateFeature(map.id, id, patch)} zoomable={!presenting || isPlayerView}
          />}
          {(!presenting || (playerTools && effectiveTool !== "sketch")) && <aside className={`map-side${presenting ? " player-side" : ""}`}>
          {effectiveTool === "terrain" && map.terrain && <TilePalette map={map} />}
          {effectiveTool === "sketch" && !presenting && <SketchBar dm onClose={() => setTool("move")} />}

          {effectiveTool === "measure" && (
            <div className="measure-bar">
              <div className="chips" role="group" aria-label="Qué medir">
                <button className="chip" aria-pressed={measureMode === "line"} onClick={() => ui().set({ measureMode: "line" })}><Icon n="ruler" size={16} /> Línea</button>
                <button className="chip" aria-pressed={measureMode === "radius"} onClick={() => ui().set({ measureMode: "radius" })}><Icon n="blast" size={16} /> Radio de zona</button>
              </div>
              <p className="hint">
                {measureMode === "radius"
                  ? "Toca el centro y luego el borde (o arrastra): se dibuja el círculo y se cuentan las fichas que caen dentro."
                  : "Toca el origen y luego el destino (o arrastra). Si tocas una ficha, mide desde su casilla."}
                {" "}Esc o cambiar de herramienta borra la medida.
              </p>
            </div>
          )}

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
                  <NumInput className="num" min={0.5} step={0.5} value={draft.size} onValue={(n) => setDraft({ ...draft, size: n })} /> {map.unit === "m" ? "m" : "pies"}
                </label>
                {draft.shape === "line" && (
                  <label className="toggle">Ancho
                    <NumInput className="num" min={0.5} step={0.5} value={draft.width} onValue={(n) => setDraft({ ...draft, width: n })} /> {map.unit === "m" ? "m" : "pies"}
                  </label>
                )}
                <span className="colors" role="group" aria-label="Color">
                  {AREA_COLORS.map((col) => (
                    <button key={col} className="color-dot" style={{ background: col }} aria-label={`Color ${col}`}
                      aria-pressed={draft.color === col} onClick={() => setDraft({ ...draft, color: col })} />
                  ))}
                </span>
                {mapTemplates.length > 0 && (
                  <button className="btn btn-danger" onClick={() => { if (areaCtl) areaCtl.clear(); else clearTemplates(map.id); setSelectedId(null); }}>
                    {areaCtl ? "Quitar las mías" : `Quitar todas (${mapTemplates.length})`}
                  </button>
                )}
              </div>
              {selected && (!areaCtl || areaCtl.mine(selected.id)) && (
                <div className="map-toolbar selected-bar">
                  <strong>{selected.name}</strong>
                  <label className="toggle">{SIZE_LABEL[selected.shape]}
                    <NumInput className="num" min={0.5} step={0.5} value={selected.size} onValue={(n) => updateArea(selected.id, { size: n })} />
                  </label>
                  {selected.shape !== "sphere" && (
                    <label className="toggle">Ángulo
                      <NumInput className="num" int min={0} max={359} step={15} value={Math.round(selected.angle)} onValue={(n) => updateArea(selected.id, { angle: n })} />°
                    </label>
                  )}
                  <button className="btn btn-danger" onClick={() => { if (areaCtl) areaCtl.remove(selected.id); else removeTemplate(selected.id); setSelectedId(null); }}>Quitar</button>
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
                      <NumInput className="num" int min={1} max={MAX_FEATURE_LEN} value={featDraft.len} onValue={(n) => setFeatDraft({ ...featDraft, len: n })} />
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

          {!presenting && (
          <details className="map-settings">
            <summary>Ajustes del mapa</summary>
            <div className="map-toolbar">
              <MapNameField map={map} />
              {map.imageKey && !map.sample && <ImageAdjustPanel map={map} />}
              {map.imageKey && !map.sample && !map.building && <GridCalibPanel map={map} />}
              <ConvertPanel map={map} />
              <label className="toggle"><input type="checkbox" checked={map.showGrid} onChange={(e) => updateMap(map.id, { showGrid: e.target.checked })} />Cuadrícula</label>
              <label className="toggle"><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />Ajustar a casilla</label>
              <label className="toggle">Columnas
                <NumInput className="num" int min={4} max={80} value={map.cols} onValue={(n) => updateMap(map.id, { cols: n })} />
              </label>
              <label className="toggle">Filas
                <NumInput className="num" int min={4} max={80} value={map.rows} onValue={(n) => updateMap(map.id, { rows: n })} />
              </label>
              <label className="toggle">1 casilla =
                <NumInput className="num" min={0.1} step={0.5} value={map.cellDist} onValue={(n) => updateMap(map.id, { cellDist: n })} />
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
          )}

          {!presenting && (map.sample || (map.rooms?.length ?? 0) > 0 || (map.features?.length ?? 0) > 0) ? (
        <RoomsBar map={map} view3d={view === "3d" && gl} walls={walls} onWalls={chooseWalls} onFeature={onToggleObj}
          onToggle={(r, visible) => setRoomVisible(map.id, r.cells.map(([x, y]) => `${x},${y}`), visible)} />
          ) : null}

          {!presenting && (
            <section className="map-tray">
            <p className="eyebrow">Colocar en el mapa</p>
            {unplaced.length === 0 ? (
              <p className="empty">{combatants.length === 0 ? "Añade combatientes en Iniciativa." : "Todos están en el mapa."}</p>
            ) : (
              <ul className="tray-list">
                {unplaced.map((c) => (
                  <li key={c.id}>
                    <button className={`btn tray-btn kind-${c.kind}`} onPointerDown={(e) => trayDown(e, c.id, c.name, c.kind)} onClick={(e) => { if (trayMoved.current) { e.preventDefault(); trayMoved.current = false; return; } placeToken(c.id); }}
                      title="Pulsa para colocarlo en el centro, o arrástralo al mapa donde quieras"><Icon n="plus" size={15} /> {c.name}</button>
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
          )}
          </aside>}
        </div>
      </>)}
    </div>
  );
}

interface BoardProps {
  map: MapDef; imageUrl: string | null; underUrl: string | null; snap: boolean; tool: Tool; brush: number; playerView: boolean; measureMode: MeasureMode;
  /** Oculta la barra y los números de PV de los enemigos (presentación a los jugadores). */
  hideEnemyHp: boolean;
  tokens: Token[]; combatants: Combatant[]; activeId?: string;
  templates: Template[]; selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAddTemplate: (x: number, y: number) => string | null;
  onUpdateTemplate: (id: string, patch: Partial<Omit<Template, "id" | "mapId">>) => void;
  onMove: (id: string, x: number, y: number) => void;
  onDrag?: (id: string, x: number, y: number) => void;
  canMove?: (id: string) => boolean;
  onPaint: (cx: number, cy: number, reveal: boolean) => void;
  onToggleFeature: (id: string) => void;
  selectedFeatureId: string | null;
  onSelectFeature: (id: string | null) => void;
  onAddFeature: (px: number, py: number) => string | null;
  onUpdateFeature: (id: string, patch: { x: number; y: number }) => void;
  onRemoveFeature?: (id: string) => void;
  onTerrain: (phase: "down" | "move" | "up", cx: number, cy: number, fx?: number, fy?: number, erase?: boolean) => void;
  /** Oculta a los jugadores los objetos marcados como ocultos (presentación / vista de jugadores). */
  hideHidden: boolean;
  /** El DM puede acercar, alejar y mover el mapa (no en la presentación). */
  zoomable: boolean;
}

function MapBoard({
  map, imageUrl, underUrl, snap, tool, playerView, measureMode, hideEnemyHp, tokens, combatants, activeId,
  templates, selectedId, onSelect, onAddTemplate, onUpdateTemplate, onMove, onDrag, canMove, onPaint, onToggleFeature, selectedFeatureId, onSelectFeature, onAddFeature, onUpdateFeature, onTerrain, onRemoveFeature, hideHidden, zoomable,
}: BoardProps) {
  const tokScale = useSettings((s) => s.tokenScale), tokName = useSettings((s) => s.tokenName), tokHp = useSettings((s) => s.tokenHp);
  const dmFog = useSettings((s) => s.dmFog);
  const zoom = useUi((s) => s.zoom), fitTick = useUi((s) => s.fitTick);
  const pickedId = useUi((s) => s.selectedId);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Zoom: se mantiene bajo el dedo o el cursor el punto del mapa que se está acercando.
  const anchor = useRef<{ fx: number; fy: number; ox: number; oy: number } | null>(null);
  const zoomAt = (z: number, cx?: number, cy?: number) => {
    const w = wrapRef.current, b = boardRef.current; if (!w || !b) return;
    const next = clampZoom(z); if (next === useUi.getState().zoom) return;
    const wr = w.getBoundingClientRect(), br = b.getBoundingClientRect();
    const x = cx ?? wr.left + wr.width / 2, y = cy ?? wr.top + wr.height / 2;
    anchor.current = { fx: (x - br.left) / br.width, fy: (y - br.top) / br.height, ox: x - wr.left, oy: y - wr.top };
    useUi.getState().set({ zoom: next });
  };
  useLayoutEffect(() => {
    const a = anchor.current, w = wrapRef.current, b = boardRef.current; if (!a || !w || !b) return;
    anchor.current = null;
    const wr = w.getBoundingClientRect(), br = b.getBoundingClientRect();
    w.scrollLeft += br.left + a.fx * br.width - (wr.left + a.ox);
    w.scrollTop += br.top + a.fy * br.height - (wr.top + a.oy);
  }, [zoom]);
  useEffect(() => { useUi.getState().set({ zoom: 1 }); wrapRef.current?.scrollTo(0, 0); }, [map.id, fitTick]);
  // Rueda del ratón (o pellizco del trackpad): acerca y aleja sobre el cursor.
  useEffect(() => {
    const w = wrapRef.current; if (!w || !zoomable) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Mayús + rueda, o el desplazamiento lateral del trackpad, mueven el mapa de lado; la rueda sola (y el pellizco) hacen zoom.
      if (!e.ctrlKey && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) { w.scrollLeft += e.deltaX || e.deltaY; return; }
      const k = e.ctrlKey ? 0.012 : 0.0016;
      zoomAt(useUi.getState().zoom * Math.exp(-e.deltaY * k), e.clientX, e.clientY);
    };
    w.addEventListener("wheel", onWheel, { passive: false });
    return () => w.removeEventListener("wheel", onWheel);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  // Atajos: + / − / 0 (no mientras se escribe en un campo).
  useEffect(() => {
    if (!zoomable) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || t?.isContentEditable) return;
      const z = useUi.getState().zoom;
      if (e.key === "+" || e.key === "=") zoomAt(z * 1.25); else if (e.key === "-" || e.key === "_") zoomAt(z / 1.25); else if (e.key === "0") useUi.getState().set({ fitTick: useUi.getState().fitTick + 1 });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  // Pellizco con dos dedos: zoom y desplazamiento a la vez.
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number; mx: number; my: number } | null>(null);
  const pan = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const spaceHeld = useRef(false);
  const [spacePan, setSpacePan] = useState(false);
  // Barra espaciadora pulsada: arrastrar mueve el mapa con cualquier herramienta.
  useEffect(() => {
    if (!zoomable) return;
    const typing = (t: EventTarget | null) => { const el = t as HTMLElement | null; return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable); };
    // Solo con el puntero sobre el mapa: en el resto de la pantalla la barra espaciadora sigue activando botones.
    const overBoard = () => !!document.querySelector(".board:hover");
    const dn = (e: KeyboardEvent) => { if (e.code === "Space" && !typing(e.target) && (spaceHeld.current || overBoard())) { e.preventDefault(); spaceHeld.current = true; setSpacePan(true); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") { if (spaceHeld.current) e.preventDefault(); spaceHeld.current = false; setSpacePan(false); } };
    const off = () => { spaceHeld.current = false; setSpacePan(false); };
    window.addEventListener("keydown", dn); window.addEventListener("keyup", up); window.addEventListener("blur", off);
    return () => { window.removeEventListener("keydown", dn); window.removeEventListener("keyup", up); window.removeEventListener("blur", off); };
  }, [zoomable]);
  const mid = () => { const [a, b] = [...touches.current.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; };
  const wrapDown = (e: PointerEvent) => {
    if (!zoomable || e.pointerType !== "touch") return;
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size === 2) { setDrag(null); setTdrag(null); setFdrag(null); pan.current = null; const m = mid(); pinch.current = { d: m.d, z: useUi.getState().zoom, mx: m.mx, my: m.my }; }
  };
  const wrapMove = (e: PointerEvent) => {
    if (!touches.current.has(e.pointerId)) return;
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = pinch.current, w = wrapRef.current; if (!p || !w || touches.current.size < 2) return;
    const m = mid();
    w.scrollLeft -= m.mx - p.mx; w.scrollTop -= m.my - p.my; // arrastrar con dos dedos desplaza
    p.mx = m.mx; p.my = m.my;
    zoomAt(p.z * (m.d / p.d), m.mx, m.my);
  };
  const wrapUp = (e: PointerEvent) => { touches.current.delete(e.pointerId); if (touches.current.size < 2) pinch.current = null; };
  const boardRef = useRef<HTMLDivElement>(null);
  const fogRef = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [ruler, setRuler] = useState<{ a: Cell; b: Cell } | null>(null);
  const [pending, setPending] = useState(false); // regla de dos toques: ya hay punto A
  const mDown = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const painting = useRef<string | null>(null); // última casilla pintada, para no repetir
  // Pincel: el trazo que se está haciendo (solo en este dispositivo hasta que se suelta).
  const live = useRef<number[] | null>(null);
  const [liveStroke, setLive] = useState<{ pts: number[]; color: string; w: number } | null>(null);
  const commitStroke = (p: number[]) => {
    const sk = useSketch.getState(), pts = p.length === 2 ? [...p, ...p] : p;
    if (isPlayerView) { sendStroke(map.id, pts, sk.color, sk.width); return; }
    const s = cleanStroke({ mapId: map.id, pts, color: sk.color, w: sk.width }, "dm", `dm${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`);
    if (s) sk.add(s);
  };
  const lastTerr = useRef<Cell>({ cx: -1, cy: -1 });
  const [hover, setHover] = useState<{ cx: number; cy: number } | null>(null);
  const [fdrag, setFdrag] = useState<{ id: string; dx: number; dy: number; x: number; y: number } | null>(null);
  const [tdrag, setTdrag] = useState<{ id: string; mode: "move" | "rotate"; dx: number; dy: number; x: number; y: number; angle: number } | null>(null);

  // Cambiar de herramienta o de mapa limpia la regla.
  useEffect(() => { setRuler(null); setPending(false); }, [tool, map.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setRuler(null); setPending(false); } };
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
    ctx.fillStyle = playerView ? "rgb(8,4,6)" : `rgba(8,4,6,${dmFog})`;
    ctx.fillRect(0, 0, cv.width, cv.height);
    for (const k of map.revealed) {
      const [x, y] = k.split(",").map(Number);
      ctx.clearRect(x * S, y * S, S, S);
    }
  }, [map.fogEnabled, map.revealed, map.cols, map.rows, playerView, dmFog]);

  const frac = (e: PointerEvent) => {
    const r = boardRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  };

  const toFraction = (e: PointerEvent, size = 1) => {
    const f = frac(e);
    return snap ? snapCenter(f.x, f.y, map.cols, map.rows, size) : f;
  };
  const sizeOfToken = (id: string) => sizeOf(combatants.find((c) => c.id === tokens.find((t) => t.id === id)?.combatantId));

  // --- fichas (solo con la herramienta «mover») ---
  const tokenDown = (e: PointerEvent, id: string) => {
    if (tool !== "move" || !e.isPrimary || pinch.current) return;
    if (canMove && !canMove(id)) return;                      // la ficha de otro jugador no se arrastra
    const cid = tokens.find((x) => x.id === id)?.combatantId;
    if (cid) useUi.getState().set({ selectedId: cid });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, ...toFraction(e, sizeOfToken(id)) });
  };
  const tokenMove = (e: PointerEvent) => { if (drag) { const f = toFraction(e, sizeOfToken(drag.id)); setDrag({ id: drag.id, ...f }); onDrag?.(drag.id, f.x, f.y); } };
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
    if (!e.isPrimary || pinch.current) return;
    // Mover el mapa acercado: arrastrando en un hueco con «Mover», o con el botón central en cualquier herramienta.
    if (e.button === 1 || spaceHeld.current || (tool === "move" && !(e.target as HTMLElement).closest(".token, .feature"))) {
      const w = wrapRef.current; if (w && e.button !== 2) { e.currentTarget.setPointerCapture(e.pointerId); pan.current = { x: e.clientX, y: e.clientY, sl: w.scrollLeft, st: w.scrollTop }; }
      return;
    }
    if (tool === "sketch") {
      if (e.button !== 0 || (isPlayerView && !useSketch.getState().enabled)) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const { x, y } = frac(e), sk = useSketch.getState();
      live.current = [x, y]; setLive({ pts: [x, y], color: sk.color, w: sk.width });
      return;
    }
    if (tool === "move") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "area") { areaDown(e); return; }
    if (tool === "feature") {
      if (e.button === 2) { const { px, py } = cellPt(e); const f = featureAt(map.features ?? [], px, py); if (f) onRemoveFeature?.(f.id); return; }   // clic derecho = goma de objetos
      featureDown(e); return;
    }
    if (tool === "terrain") { const { x, y } = frac(e); const c = cellAt(map, x, y); lastTerr.current = c; onTerrain("down", c.cx, c.cy, x * map.cols, y * map.rows, e.button === 2); return; }
    const { x, y } = frac(e);
    const c = cellAt(map, x, y);
    if (tool === "measure") {
      const tk = tokens.find((t) => { const q = cellOfToken(map, t); return q.cx === c.cx && q.cy === c.cy; });
      const cell = tk ? cellOfToken(map, tk) : c;
      if (pending && ruler) { setRuler({ a: ruler.a, b: cell }); setPending(false); return; } // segundo toque: fija el destino
      setRuler({ a: cell, b: cell }); setPending(false); mDown.current = { x: e.clientX, y: e.clientY, moved: false };
    } else paintAt(e);
  };
  const boardMove = (e: PointerEvent) => {
    if (pan.current && wrapRef.current) { wrapRef.current.scrollLeft = pan.current.sl - (e.clientX - pan.current.x); wrapRef.current.scrollTop = pan.current.st - (e.clientY - pan.current.y); return; }
    if (!e.isPrimary || pinch.current) return;
    if (tool === "measure" && pending && ruler && e.pointerType === "mouse" && !e.currentTarget.hasPointerCapture(e.pointerId)) { // entre los dos toques sigue al puntero
      const { x, y } = frac(e); const c = cellAt(map, x, y);
      if (c.cx !== ruler.b.cx || c.cy !== ruler.b.cy) setRuler({ a: ruler.a, b: c });
      return;
    }
    if (tool === "terrain" && useEditor.getState().tool === "stamp") { const { x, y } = frac(e); const c = cellAt(map, x, y); setHover((h) => (h && h.cx === c.cx && h.cy === c.cy ? h : c)); }
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (tool === "sketch") {
      const p = live.current; if (!p) return;
      const { x, y } = frac(e), sk = useSketch.getState();
      if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 0.003) return;
      p.push(x, y);
      if (p.length >= MAX_POINTS * 2) { commitStroke(p); live.current = [x, y]; setLive({ pts: [x, y], color: sk.color, w: sk.width }); return; } // trazo muy largo: se corta y sigue
      setLive({ pts: [...p], color: sk.color, w: sk.width });
      return;
    }
    if (tool === "area") { areaMove(e); return; }
    if (tool === "terrain") { const { x, y } = frac(e); const c = cellAt(map, x, y); lastTerr.current = c; onTerrain("move", c.cx, c.cy, x * map.cols, y * map.rows); return; }
    if (tool === "feature") { if (fdrag) { const { px, py } = cellPt(e); setFdrag({ ...fdrag, x: Math.round(px + fdrag.dx), y: Math.round(py + fdrag.dy) }); } return; }
    if (tool === "measure") {
      const { x, y } = frac(e);
      if (mDown.current && Math.hypot(e.clientX - mDown.current.x, e.clientY - mDown.current.y) > 6) mDown.current.moved = true;
      setRuler((r) => (r ? { a: r.a, b: cellAt(map, x, y) } : r));
    } else if (tool === "reveal" || tool === "hide") paintAt(e);
  };
  const boardUp = () => {
    pan.current = null;
    if (tool === "sketch" && live.current) { const p = live.current; live.current = null; setLive(null); commitStroke(p); }
    painting.current = null;
    if (tool === "measure" && mDown.current && !mDown.current.moved && ruler) setPending(true); // un toque suelto fija el origen
    mDown.current = null;
    if (tool === "terrain" && lastTerr.current.cx >= 0) { onTerrain("up", lastTerr.current.cx, lastTerr.current.cy); lastTerr.current = { cx: -1, cy: -1 }; }
    if (tdrag) { onUpdateTemplate(tdrag.id, { x: tdrag.x, y: tdrag.y, angle: tdrag.angle }); setTdrag(null); }
    if (fdrag) { onUpdateFeature(fdrag.id, { x: fdrag.x, y: fdrag.y }); setFdrag(null); }
  };

  const style = {
    aspectRatio: `${map.cols} / ${map.rows}`,
    backgroundImage: imageUrl ? `url(${imageUrl})` : undefined,
    "--cols": map.cols, "--rows": map.rows, "--zoom": zoom,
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

  const ruleM = ruler ? measure(ruler.a, ruler.b, measureMode, map, tokens, combatants) : null;

  return (
    <div className="board-zoomwrap" style={{ "--cols": map.cols, "--rows": map.rows } as React.CSSProperties}>
    <div className="board-wrap" ref={wrapRef} onPointerDownCapture={wrapDown} onPointerMoveCapture={wrapMove} onPointerUpCapture={wrapUp} onPointerCancelCapture={wrapUp}>
      <div
        ref={boardRef}
        className={`board tool-${tool} ${map.showGrid ? "grid-on" : ""}${zoom > 1 ? " zoomed" : ""}${spacePan ? " space-pan" : ""}`}
        style={style}
        onContextMenu={(e) => { if (tool === "terrain" || tool === "feature") e.preventDefault(); }} onPointerDown={boardDown} onPointerMove={boardMove} onPointerUp={boardUp} onPointerCancel={boardUp} onPointerLeave={() => setHover(null)}
      >
        {map.terrain && <TerrainLayer terrain={map.terrain} cols={map.cols} rows={map.rows} overlay={!!map.overlay} hideBarriers={hideEnemyHp} className={map.overlay ? "board-over" : "board-terrain"} />}
        {tool === "terrain" && hover && map.terrain && <StampGhostIf map={map} cell={hover} />}
        {underUrl && (map.underlay ?? 0.5) > 0 && <div className="board-under" aria-hidden style={{ backgroundImage: `url(${underUrl})`, opacity: map.underlay ?? 0.5 }} />}
        <SketchLayer mapId={map.id} live={liveStroke} />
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
              className={`token kind-${c.kind} ${inArea.has(t.id) ? "in-area" : ""} ${t.combatantId === activeId ? "active" : ""} ${t.combatantId === pickedId ? "picked" : ""} ${out ? "out" : ""} ${c.hidden ? "ghost" : ""} ${drag?.id === t.id ? "dragging" : ""} ${tool !== "move" ? "passive" : ""}`}
              style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, width: `${(100 / map.cols) * tokScale * sizeOf(c)}%` }}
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

        {ruler && ruleM && (
          <>
            <svg className="ruler" viewBox={`0 0 ${map.cols} ${map.rows}`} preserveAspectRatio="none" aria-hidden>
              {measureMode === "radius" && <circle className="ruler-zone" cx={ruler.a.cx + 0.5} cy={ruler.a.cy + 0.5} r={Math.max(0.01, ruleM.cells)} />}
              <line x1={ruler.a.cx + 0.5} y1={ruler.a.cy + 0.5} x2={ruler.b.cx + 0.5} y2={ruler.b.cy + 0.5} />
              <circle cx={ruler.a.cx + 0.5} cy={ruler.a.cy + 0.5} r={0.18} />
              {measureMode !== "radius" && <circle cx={ruler.b.cx + 0.5} cy={ruler.b.cy + 0.5} r={0.18} />}
            </svg>
            <div
              className="ruler-label num"
              role="status"
              style={{
                left: `${(((ruler.a.cx + ruler.b.cx) / 2 + 0.5) / map.cols) * 100}%`,
                top: `${(((ruler.a.cy + ruler.b.cy) / 2 + 0.5) / map.rows) * 100}%`,
              }}
            >
              {ruleM.label}{pending ? <small> · toca el destino</small> : null}
            </div>
          </>
        )}
      </div>
    </div>
    {zoomable && (
      <div className="zoom-hud" role="group" aria-label="Zoom del mapa">
        <button className="btn-icon" onClick={() => zoomAt(zoom / 1.25)} disabled={zoom <= ZOOM_MIN} aria-label="Alejar" title="Alejar (−)"><Icon n="minus" /></button>
        <button className="zoom-pct num" onClick={() => useUi.getState().set({ fitTick: useUi.getState().fitTick + 1 })} title="Ajustar el mapa a la ventana (0)" aria-label={`Zoom ${Math.round(zoom * 100)} %. Pulsa para ajustar`}>{Math.round(zoom * 100)}%</button>
        <button className="btn-icon" onClick={() => zoomAt(zoom * 1.25)} disabled={zoom >= ZOOM_MAX} aria-label="Acercar" title="Acercar (+)"><Icon n="plus" /></button>
      </div>
    )}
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

/** La vista previa solo aparece con la herramienta de maquetas. */
function StampGhostIf({ map, cell }: { map: MapDef; cell: { cx: number; cy: number } }) {
  const tool = useEditor((s) => s.tool);
  return tool === "stamp" ? <StampGhost cols={map.cols} rows={map.rows} cell={cell} /> : null;
}
