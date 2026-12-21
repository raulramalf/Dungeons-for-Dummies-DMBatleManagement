import { useEffect, useMemo, useRef, useState } from "react";
import { extractTile, guessTileSize, sliceGrid, useTiles, MAX_CUSTOM } from "../state/customTiles";
import { useEditor } from "../state/editor";
import { Icon } from "./Icon";

/**
 * Importar un tileset (una imagen con muchos tiles, como los de RPG Maker): se elige el tamaño del tile, se marcan los que se quieren
 * y cada uno se recorta y se escala para caber justo en una casilla. Quedan en la paleta «Mis tiles».
 */
export function TilesetDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null), cvRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);
  const add = useTiles((s) => s.add), have = useTiles((s) => s.tiles.length);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState("");
  const [size, setSize] = useState(32), [margin, setMargin] = useState(0), [gap, setGap] = useState(0);
  const [crisp, setCrisp] = useState(true), [kind, setKind] = useState<"suelo" | "muro">("suelo");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);

  const grid = useMemo(() => (img ? sliceGrid(img.naturalWidth, img.naturalHeight, { size, margin, gap, crisp }) : { cols: 0, rows: 0 }), [img, size, margin, gap, crisp]);
  const total = grid.cols * grid.rows;
  const SHOW = img ? Math.min(900, Math.max(320, img.naturalWidth)) : 600;           // ancho en pantalla de la vista previa
  const k = img ? SHOW / img.naturalWidth : 1;

  const onFile = async (f: File | undefined) => {
    if (!f) return; setMsg(null);
    if (!/^image\//.test(f.type)) { setMsg("Elige una imagen (PNG, JPG o WebP)."); return; }
    if (f.size > 12 * 1024 * 1024) { setMsg("La imagen pesa demasiado (máximo 12 MB)."); return; }
    const url = URL.createObjectURL(f);
    const i = new Image();
    i.onload = () => {
      URL.revokeObjectURL(url); setImg(i); setFileName(f.name.replace(/\.[^.]+$/, "").replace(/[-_]?[0-9a-f]{8}(-[0-9a-f]{4}){2,}.*$/i, "").slice(0, 24) || "Tileset");
      const s = guessTileSize(i.naturalWidth, i.naturalHeight); setSize(s); setMargin(0); setGap(0); setCrisp(s <= 48);
      const g = sliceGrid(i.naturalWidth, i.naturalHeight, { size: s, margin: 0, gap: 0, crisp: s <= 48 }); setSel(new Set(Array.from({ length: g.cols * g.rows }, (_, k) => k)));   // por defecto, todos
    };
    i.onerror = () => { URL.revokeObjectURL(url); setMsg("No se pudo leer la imagen."); };
    i.src = url;
  };

  // Vista previa con la cuadrícula y los tiles marcados
  useEffect(() => {
    const cv = cvRef.current; if (!cv || !img) return;
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    const g = cv.getContext("2d")!; g.imageSmoothingEnabled = !crisp;
    g.fillStyle = "#222"; g.fillRect(0, 0, cv.width, cv.height);
    for (let y = 0; y < cv.height; y += 16) for (let x = 0; x < cv.width; x += 16) if (((x + y) / 16) % 2 === 0) { g.fillStyle = "#2c2c2c"; g.fillRect(x, y, 16, 16); }
    g.drawImage(img, 0, 0, cv.width, cv.height);
    const step = size + gap;
    for (let r = 0; r < grid.rows; r++) for (let c = 0; c < grid.cols; c++) {
      const x = (margin + c * step) * k, y = (margin + r * step) * k, w = size * k, i = r * grid.cols + c;
      g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, w - 1);
      if (sel.has(i)) { g.fillStyle = "rgba(226,166,63,.38)"; g.fillRect(x, y, w, w); g.strokeStyle = "#e2a63f"; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, w - 2); }
    }
  }, [img, k, size, margin, gap, crisp, grid, sel]);

  /** Casilla de la cuadrícula bajo el puntero (o null si cae en un margen o separación). */
  const cellAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!img) return null;
    const r = e.currentTarget.getBoundingClientRect(), f = img.naturalWidth / r.width, step = size + gap;
    const c = Math.max(0, Math.min(grid.cols - 1, Math.floor(((e.clientX - r.left) * f - margin) / step))), rr = Math.max(0, Math.min(grid.rows - 1, Math.floor(((e.clientY - r.top) * f - margin) / step)));
    return { c, r: rr };
  };
  const drag = useRef<{ c0: number; r0: number; on: boolean; base: Set<number> } | null>(null);
  const applyRect = (c1: number, r1: number) => {
    const d = drag.current; if (!d) return;
    const next = new Set(d.base);
    for (let r = Math.min(d.r0, r1); r <= Math.max(d.r0, r1); r++) for (let c = Math.min(d.c0, c1); c <= Math.max(d.c0, c1); c++) { const i = r * grid.cols + c; if (d.on) next.add(i); else next.delete(i); }
    setSel(next);
  };

  const room = MAX_CUSTOM - have;
  const doImport = () => {
    if (!img) return;
    const picks = sel.size ? [...sel].sort((a, b) => a - b) : [];
    if (!picks.length) { setMsg("Marca al menos un tile (o usa «Todos»)."); return; }
    if (picks.length > room) { setMsg(`Solo caben ${room} tiles más (máximo ${MAX_CUSTOM}). Quita un tileset de «Mis tiles» o marca menos.`); return; }
    const step = size + gap, out: { name: string; kind: "suelo" | "muro"; data: string; color: string; crisp: boolean; set: string; gx: number; gy: number }[] = [];
    const setId = `ts${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    for (const i of picks) {
      const c = i % grid.cols, r = Math.floor(i / grid.cols);
      const t = extractTile(img, margin + c * step, margin + r * step, size, crisp); if (!t) continue;     // los vacíos se saltan
      out.push({ name: `${fileName} ${c + 1},${r + 1}`, kind, data: t.data, color: t.color, crisp, set: setId, gx: c, gy: r });
    }
    if (!out.length) { setMsg("Los tiles marcados están vacíos (transparentes)."); return; }
    const ids = add(out, { id: setId, name: fileName, cols: grid.cols, rows: grid.rows, kind });
    if (ids.length) useEditor.getState().set(kind === "muro" ? { tool: "wall", wallMat: ids[0] } : { tool: "paint", mat: ids[0], pat: null, cat: "custom", tab: "suelo" });
    dlg.current?.close();
  };

  return (
    <dialog ref={dlg} className="data-dialog web-dialog tileset-dialog" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="panel-title">Importar tileset</h2>
          <button className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
        </header>
        <p className="hint">Sube una imagen con varios tiles (el formato de RPG Maker u otro tileset en cuadrícula). Cada tile se recorta y se escala solo para encajar en una casilla. Úsalos solo si tienes derecho a ello.</p>
        <label className="btn"><Icon n="upload" /> Elegir imagen…<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} /></label>
        {msg && <p className="alert" role="alert">{msg}</p>}
        {img && (
          <>
            <div className="tile-opts">
              <label>Tamaño del tile (px)
                <input type="number" min={4} max={512} value={size} onChange={(e) => { setSize(Math.max(4, Math.min(512, Number(e.target.value) || 32))); setSel(new Set()); }} />
              </label>
              {[16, 24, 32, 48, 64].map((s) => <button key={s} className="chip" aria-pressed={size === s} onClick={() => { setSize(s); setSel(new Set()); }}>{s}</button>)}
              <label>Margen<input type="number" min={0} max={64} value={margin} onChange={(e) => { setMargin(Math.max(0, Number(e.target.value) || 0)); setSel(new Set()); }} /></label>
              <label>Separación<input type="number" min={0} max={64} value={gap} onChange={(e) => { setGap(Math.max(0, Number(e.target.value) || 0)); setSel(new Set()); }} /></label>
            </div>
            <div className="tile-opts">
              <label className="toggle"><input type="checkbox" checked={crisp} onChange={(e) => setCrisp(e.target.checked)} /> Píxeles nítidos (pixel art)</label>
              <label>Se usan como
                <select value={kind} onChange={(e) => setKind(e.target.value as "suelo" | "muro")}><option value="suelo">Suelo</option><option value="muro">Muro (casilla entera)</option></select>
              </label>
              <button className="chip" onClick={() => setSel(new Set(Array.from({ length: total }, (_, i) => i)))}>Todos</button>
              <button className="chip" onClick={() => setSel(new Set())}>Ninguno</button>
            </div>
            <p className="hint">{img.naturalWidth}×{img.naturalHeight} px → {grid.cols}×{grid.rows} = {total} tiles. Pulsa o arrastra sobre los tiles para quitarlos o ponerlos ({sel.size} marcados; los vacíos se saltan). Cada uno se escala a una casilla.</p>
            <div className="tile-preview"><canvas ref={cvRef} style={{ width: "100%", cursor: "pointer", imageRendering: crisp ? "pixelated" : "auto" }} onPointerDown={(e) => { const p = cellAt(e); if (!p) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { c0: p.c, r0: p.r, on: !sel.has(p.r * grid.cols + p.c), base: new Set(sel) }; applyRect(p.c, p.r); }} onPointerMove={(e) => { if (!drag.current) return; const p = cellAt(e); if (p) applyRect(p.c, p.r); }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} /></div>
            <div className="dialog-actions"><button className="btn btn-primary" onClick={doImport} disabled={!sel.size}>Importar {sel.size || ""} tiles</button></div>
          </>
        )}
      </div>
    </dialog>
  );
}
