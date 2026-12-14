import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import { useBattle } from "../state/store";
import { deleteImage, imageSize, loadImage, saveImage } from "../state/images";
import { cellAt, distanceCells, formatDistance, type Cell } from "../state/geometry";
import { Portrait } from "./Portrait";
import type { Combatant, MapDef, Token } from "../state/types";

type Tool = "move" | "reveal" | "hide" | "measure";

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

export function MapPanel() {
  const { maps, activeMapId, tokens, combatants, turnIndex,
    addMap, updateMap, removeMap, setActiveMap, placeToken, moveToken, removeToken, paintFog, setFogAll } = useBattle();
  const map = maps.find((m) => m.id === activeMapId) ?? null;
  const imageUrl = useMapImage(map?.imageKey ?? null);
  const [snap, setSnap] = useState(true);
  const [tool, setTool] = useState<Tool>("move");
  const [brush, setBrush] = useState(2);
  const [playerView, setPlayerView] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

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
  const placed = new Set(mapTokens.map((t) => t.combatantId));
  const unplaced = combatants.filter((c) => !placed.has(c.id));
  const activeId = combatants[turnIndex]?.id;

  // Con la niebla desactivada no tiene sentido pintar: vuelve a «mover».
  const fogOn = !!map?.fogEnabled;
  const effectiveTool: Tool = !fogOn && (tool === "reveal" || tool === "hide") ? "move" : tool;

  const TOOLS: { id: Tool; label: string; needsFog?: boolean }[] = [
    { id: "move", label: "✋ Mover" },
    { id: "measure", label: "📏 Medir" },
    { id: "reveal", label: "☀ Revelar", needsFog: true },
    { id: "hide", label: "☁ Ocultar", needsFog: true },
  ];

  return (
    <div className="map-panel">
      <div className="map-toolbar">
        <h3 className="panel-title">Mapa</h3>
        {maps.length > 0 && (
          <select value={map?.id ?? ""} onChange={(e) => setActiveMap(e.target.value)} aria-label="Mapa activo">
            {maps.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        )}
        <button className="btn" onClick={() => fileRef.current?.click()}>＋ Subir mapa</button>
        <button className="btn" onClick={() => addMap({ name: `Tablero ${maps.length + 1}`, imageKey: null, cols: 24, rows: 16 })}>
          ＋ Tablero vacío
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
      </div>
      {error && <p role="alert" className="error">{error}</p>}

      {map && (
        <>
          <div className="map-toolbar tools" role="toolbar" aria-label="Herramientas del mapa">
            {TOOLS.filter((t) => !t.needsFog || fogOn).map((t) => (
              <button key={t.id} className="btn" aria-pressed={effectiveTool === t.id} onClick={() => setTool(t.id)}>
                {t.label}
              </button>
            ))}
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
        </>
      )}

      {!map ? (
        <p className="empty">Sube una imagen de mapa o crea un tablero vacío para empezar a colocar fichas.</p>
      ) : (
        <div className="map-body">
          <MapBoard
            map={map} imageUrl={imageUrl} snap={snap} tool={effectiveTool} brush={brush} playerView={playerView && fogOn}
            tokens={mapTokens} combatants={combatants} activeId={activeId}
            onMove={moveToken} onPaint={(cx, cy, reveal) => paintFog(map.id, cx, cy, brush, reveal)}
          />
          <aside className="map-tray">
            <p className="eyebrow">Colocar en el mapa</p>
            {unplaced.length === 0 ? (
              <p className="empty">{combatants.length === 0 ? "Añade combatientes en Iniciativa." : "Todos están en el mapa."}</p>
            ) : (
              <ul className="tray-list">
                {unplaced.map((c) => (
                  <li key={c.id}>
                    <button className={`btn tray-btn kind-${c.kind}`} onClick={() => placeToken(c.id)}>＋ {c.name}</button>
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
                        <button className="btn-icon danger" onClick={() => removeToken(t.id)} aria-label={`Quitar ficha de ${c?.name}`}>✕</button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

interface BoardProps {
  map: MapDef; imageUrl: string | null; snap: boolean; tool: Tool; brush: number; playerView: boolean;
  tokens: Token[]; combatants: Combatant[]; activeId?: string;
  onMove: (id: string, x: number, y: number) => void;
  onPaint: (cx: number, cy: number, reveal: boolean) => void;
}

function MapBoard({ map, imageUrl, snap, tool, playerView, tokens, combatants, activeId, onMove, onPaint }: BoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const fogRef = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const [ruler, setRuler] = useState<{ a: Cell; b: Cell } | null>(null);
  const painting = useRef<string | null>(null); // última casilla pintada, para no repetir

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

  const boardDown = (e: PointerEvent) => {
    if (tool === "move") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = frac(e);
    const c = cellAt(map, x, y);
    if (tool === "measure") setRuler({ a: c, b: c });
    else paintAt(e);
  };
  const boardMove = (e: PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (tool === "measure") {
      const { x, y } = frac(e);
      setRuler((r) => (r ? { a: r.a, b: cellAt(map, x, y) } : r));
    } else if (tool === "reveal" || tool === "hide") paintAt(e);
  };
  const boardUp = () => { painting.current = null; };

  const style = {
    aspectRatio: `${map.cols} / ${map.rows}`,
    backgroundImage: imageUrl ? `url(${imageUrl})` : undefined,
    "--cols": map.cols, "--rows": map.rows,
  } as React.CSSProperties;

  const cellRevealed = new Set(map.revealed);
  const hiddenByFog = (t: Token) => {
    const { cx, cy } = cellAt(map, t.x, t.y);
    return map.fogEnabled && !cellRevealed.has(`${cx},${cy}`);
  };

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
        {tokens.map((t) => {
          const c = combatants.find((x) => x.id === t.combatantId);
          if (!c) return null;
          // En la vista de jugadores, lo que está bajo la niebla no se ve (salvo aliados y PJ).
          if (playerView && hiddenByFog(t) && c.kind === "enemy") return null;
          const pos = drag?.id === t.id ? drag : t;
          const out = c.hp <= 0;
          const label = c.revealed ? c.name : "?";
          return (
            <div
              key={t.id}
              className={`token kind-${c.kind} ${t.combatantId === activeId ? "active" : ""} ${out ? "out" : ""} ${drag?.id === t.id ? "dragging" : ""} ${tool !== "move" ? "passive" : ""}`}
              style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, width: `${100 / map.cols}%` }}
              onPointerDown={(e) => tokenDown(e, t.id)}
              onPointerMove={tokenMove}
              onPointerUp={tokenUp}
              onPointerCancel={() => setDrag(null)}
              title={`${label} · ${c.hp}/${c.maxHp} PV`}
              role="img"
              aria-label={`${label}, ${c.hp} de ${c.maxHp} PV`}
            >
              <span className="token-face"><Portrait c={c} /></span>
              {out && <span className="token-skull" aria-hidden>☠</span>}
              <span className="token-hp" style={{ width: `${Math.max(0, (c.hp / c.maxHp) * 100)}%` }} />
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
