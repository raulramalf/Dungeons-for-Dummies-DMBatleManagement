import { useEffect, useMemo, useRef, useState } from "react";
import { customCanvas, customCrisp, useTiles, useTilesReady, type CustomTile, type TileSet } from "../state/customTiles";
import { Icon } from "./Icon";

const ZOOMS = [16, 24, 32, 48];

interface Rect { x: number; y: number; w: number; h: number }

/** Un tileset como en RPG Maker: la imagen entera, y se elige con un clic un tile o arrastrando un grupo (que se repite al pintar). */
function SetPicture({ set, tiles, cell, selected, onSelect }: { set: TileSet; tiles: CustomTile[]; cell: number; selected: number; onSelect: (r: Rect, ids: number[]) => void }) {
  const cv = useRef<HTMLCanvasElement>(null), ready = useTilesReady((s) => s.n);
  const grid = useMemo(() => { const m = new Map<string, CustomTile>(); for (const t of tiles) m.set(`${t.gx},${t.gy}`, t); return m; }, [tiles]);
  const [drag, setDrag] = useState<{ x0: number; y0: number; r: Rect } | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const live = drag?.r ?? rect;
  // el resalte solo vale mientras el material elegido siga siendo el de la esquina del rectángulo
  const shown = live && (drag || grid.get(`${live.x},${live.y}`)?.id === selected) ? live : null;

  useEffect(() => {
    const c = cv.current; if (!c) return;
    const W = set.cols * cell, H = set.rows * cell; c.width = W; c.height = H;
    const g = c.getContext("2d")!;
    for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 8) { g.fillStyle = ((x + y) / 8) % 2 ? "#2a2d33" : "#23262b"; g.fillRect(x, y, 8, 8); }
    for (const t of tiles) {
      const img = customCanvas(t.id); const X = (t.gx ?? 0) * cell, Y = (t.gy ?? 0) * cell;
      if (img) { g.imageSmoothingEnabled = !customCrisp(t.id); g.drawImage(img, X, Y, cell, cell); } else { g.fillStyle = t.color; g.fillRect(X, Y, cell, cell); }
    }
    g.strokeStyle = "rgba(255,255,255,.08)"; g.lineWidth = 1;
    for (let x = 0; x <= set.cols; x++) { g.beginPath(); g.moveTo(x * cell + 0.5, 0); g.lineTo(x * cell + 0.5, H); g.stroke(); }
    for (let y = 0; y <= set.rows; y++) { g.beginPath(); g.moveTo(0, y * cell + 0.5); g.lineTo(W, y * cell + 0.5); g.stroke(); }
    if (shown) { g.fillStyle = "rgba(226,166,63,.25)"; g.fillRect(shown.x * cell, shown.y * cell, shown.w * cell, shown.h * cell); g.strokeStyle = "#ffd079"; g.lineWidth = 2; g.strokeRect(shown.x * cell + 1, shown.y * cell + 1, shown.w * cell - 2, shown.h * cell - 2); }
  }, [set, tiles, cell, ready, shown?.x, shown?.y, shown?.w, shown?.h]);   // eslint-disable-line react-hooks/exhaustive-deps

  const at = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect(), k = (set.cols * cell) / r.width;
    return { x: Math.max(0, Math.min(set.cols - 1, Math.floor(((e.clientX - r.left) * k) / cell))), y: Math.max(0, Math.min(set.rows - 1, Math.floor(((e.clientY - r.top) * k) / cell))) };
  };
  const rectOf = (a: { x: number; y: number }, b: { x: number; y: number }): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 });
  return (
    <canvas ref={cv} className="tile-picture" style={{ width: set.cols * cell, imageRendering: "pixelated" }} aria-label={`Tileset ${set.name}: elige un tile o arrastra para elegir varios`}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); setDrag({ x0: p.x, y0: p.y, r: { x: p.x, y: p.y, w: 1, h: 1 } }); }}
      onPointerMove={(e) => { if (!drag) return; const p = at(e); setDrag({ ...drag, r: rectOf({ x: drag.x0, y: drag.y0 }, p) }); }}
      onPointerUp={() => {
        if (!drag) return; const r = drag.r; setDrag(null);
        const ids: number[] = []; for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) ids.push(grid.get(`${r.x + x},${r.y + y}`)?.id ?? 0);
        if (!ids.some(Boolean)) return;
        setRect(r); onSelect(r, ids);
      }}
      onPointerCancel={() => setDrag(null)}
    />
  );
}

/** Paleta de los tilesets importados (en la pestaña «Mis tiles»): imágenes enteras, sin nombres, con zoom. */
export function TilePicker({ kind, selected, onPick }: { kind: "suelo" | "muro"; selected: number; onPick: (id: number, pat: { w: number; h: number; ids: number[] } | null) => void }) {
  const sets = useTiles((s) => s.sets), tiles = useTiles((s) => s.tiles), removeSet = useTiles((s) => s.removeSet);
  const [zoom, setZoom] = useState(32);
  const mine = sets.filter((s) => s.kind === kind);
  const loose = tiles.filter((t) => !t.set && t.kind === kind);       // tiles sueltos de versiones anteriores
  const looseSet: TileSet | null = loose.length ? { id: "_sueltos", name: "Sueltos", cols: Math.min(8, loose.length), rows: Math.ceil(loose.length / Math.min(8, loose.length)), kind } : null;
  const looseTiles = loose.map((t, i) => ({ ...t, gx: i % (looseSet?.cols ?? 1), gy: Math.floor(i / (looseSet?.cols ?? 1)) }));
  const all = looseSet ? [...mine, looseSet] : mine;
  if (!all.length) return <p className="hint">Aún no hay tilesets. Pulsa «Importar tileset…» y sube una imagen (como las de RPG Maker).</p>;
  return (
    <div className="tile-picker">
      <div className="chips tile-zoom" role="group" aria-label="Zoom de la paleta">
        <span className="hint">Zoom</span>
        {ZOOMS.map((z) => <button key={z} className="chip" aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z}</button>)}
      </div>
      {all.map((s) => (
        <section key={s.id} className="tile-set">
          <header><strong title={s.name}>{s.name.length > 22 ? `${s.name.slice(0, 21)}…` : s.name}</strong>
            {s.id !== "_sueltos" && <button className="btn-icon" title="Quitar este tileset" aria-label={`Quitar el tileset ${s.name}`} onClick={() => { if (confirm(`¿Quitar el tileset «${s.name}»? Los mapas que lo usen lo mostrarán como piedra.`)) removeSet(s.id); }}><Icon n="trash" size={14} /></button>}
          </header>
          <div className="tile-scroll"><SetPicture set={s} tiles={s.id === "_sueltos" ? looseTiles : tiles.filter((t) => t.set === s.id)} cell={zoom} selected={selected} onSelect={(_r, ids) => onPick(ids.find(Boolean)!, ids.length > 1 ? { w: _r.w, h: _r.h, ids } : null)} /></div>
        </section>
      ))}
    </div>
  );
}
