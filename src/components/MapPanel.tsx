import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import { useBattle } from "../state/store";
import { deleteImage, imageSize, loadImage, saveImage } from "../state/images";
import type { Combatant, MapDef, Token } from "../state/types";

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
    addMap, updateMap, removeMap, setActiveMap, placeToken, moveToken, removeToken } = useBattle();
  const map = maps.find((m) => m.id === activeMapId) ?? null;
  const imageUrl = useMapImage(map?.imageKey ?? null);
  const [snap, setSnap] = useState(true);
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
        {map && (
          <>
            <label className="toggle"><input type="checkbox" checked={map.showGrid} onChange={(e) => updateMap(map.id, { showGrid: e.target.checked })} />Cuadrícula</label>
            <label className="toggle"><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />Ajustar a casilla</label>
            <label className="toggle">Columnas
              <input className="num" type="number" min={4} max={80} value={map.cols}
                onChange={(e) => updateMap(map.id, { cols: Number(e.target.value) })} />
            </label>
            <label className="toggle">Filas
              <input className="num" type="number" min={4} max={80} value={map.rows}
                onChange={(e) => updateMap(map.id, { rows: Number(e.target.value) })} />
            </label>
            <button className="btn btn-danger" onClick={() => onRemoveMap(map)}>Eliminar mapa</button>
          </>
        )}
      </div>
      {error && <p role="alert" className="error">{error}</p>}

      {!map ? (
        <p className="empty">Sube una imagen de mapa o crea un tablero vacío para empezar a colocar fichas.</p>
      ) : (
        <div className="map-body">
          <MapBoard
            map={map} imageUrl={imageUrl} snap={snap}
            tokens={mapTokens} combatants={combatants} activeId={activeId}
            onMove={moveToken}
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
  map: MapDef; imageUrl: string | null; snap: boolean;
  tokens: Token[]; combatants: Combatant[]; activeId?: string;
  onMove: (id: string, x: number, y: number) => void;
}

function MapBoard({ map, imageUrl, snap, tokens, combatants, activeId, onMove }: BoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);

  const toFraction = (e: PointerEvent) => {
    const r = boardRef.current!.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width;
    let y = (e.clientY - r.top) / r.height;
    x = Math.min(1, Math.max(0, x));
    y = Math.min(1, Math.max(0, y));
    if (snap) {
      x = (Math.min(map.cols - 1, Math.floor(x * map.cols)) + 0.5) / map.cols;
      y = (Math.min(map.rows - 1, Math.floor(y * map.rows)) + 0.5) / map.rows;
    }
    return { x, y };
  };

  const down = (e: PointerEvent, id: string) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, ...toFraction(e) });
  };
  const move = (e: PointerEvent) => { if (drag) setDrag({ id: drag.id, ...toFraction(e) }); };
  const up = () => { if (drag) { onMove(drag.id, drag.x, drag.y); setDrag(null); } };

  const style = {
    aspectRatio: `${map.cols} / ${map.rows}`,
    backgroundImage: imageUrl ? `url(${imageUrl})` : undefined,
    "--cols": map.cols, "--rows": map.rows,
  } as React.CSSProperties;

  return (
    <div className="board-wrap">
      <div ref={boardRef} className={`board ${map.showGrid ? "grid-on" : ""}`} style={style}>
        {tokens.map((t) => {
          const c = combatants.find((x) => x.id === t.combatantId);
          if (!c) return null;
          const pos = drag?.id === t.id ? drag : t;
          const out = c.hp <= 0;
          const label = c.revealed ? c.name : "?";
          return (
            <div
              key={t.id}
              className={`token kind-${c.kind} ${t.combatantId === activeId ? "active" : ""} ${out ? "out" : ""} ${drag?.id === t.id ? "dragging" : ""}`}
              style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, width: `${100 / map.cols}%` }}
              onPointerDown={(e) => down(e, t.id)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => setDrag(null)}
              title={`${label} · ${c.hp}/${c.maxHp} PV`}
              role="img"
              aria-label={`${label}, ${c.hp} de ${c.maxHp} PV`}
            >
              <span className="token-face">{out ? "☠" : label.slice(0, 2)}</span>
              <span className="token-hp" style={{ width: `${Math.max(0, (c.hp / c.maxHp) * 100)}%` }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
