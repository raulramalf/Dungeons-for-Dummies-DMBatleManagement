import { useEffect, useMemo, useRef, useState } from "react";
import type { MapDef } from "../state/types";
import { PAPERS, buildPdf, canvasToJpeg, cellMmForPagesWide, layoutPages, renderOverview, renderSheet, sheetName, type Paper, type PrintOpts } from "../state/print";
import { drawTerrain } from "../state/terrainDraw";
import { Icon } from "./Icon";

const MAX_SHEETS = 120;

/**
 * Imprimir el mapa en papel: se elige el papel y el tamaño de las casillas (o en cuántas hojas de ancho quiere que quepa), el mapa se parte en hojas
 * que se pueden marcar o desmarcar, y sale un PDF (o se manda a la impresora). La primera hoja es un plano de montaje.
 */
export function PrintDialog({ map, onClose }: { map: MapDef; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null), prev = useRef<HTMLCanvasElement>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);
  const t = map.terrain!;
  // Por defecto el mapa ocupa las menos hojas posibles: se gira el papel si el mapa es apaisado y, de entre las opciones con casillas de al menos 6 mm, se elige la de menos hojas
  const init = useMemo(() => {
    const landscape = map.cols > map.rows * 1.15, base: PrintOpts = { paper: "A4", landscape, marginMm: 8, cellMm: 25, grid: true };
    let best = { w: 1, sheets: Infinity, cell: 0 };
    for (let w = 1; w <= 12; w++) {
      const cell = Math.min(25, cellMmForPagesWide(map.cols, base, w)); if (cell < 6) continue;
      const l = layoutPages(map.cols, map.rows, { ...base, cellMm: cell }), n = l.pagesX * l.pagesY;
      if (n < best.sheets || (n === best.sheets && cell > best.cell)) best = { w, sheets: n, cell };
    }
    if (best.sheets === Infinity) best.w = 12;
    return { base, w: best.w };
  }, [map.cols, map.rows]);
  const [o, setO] = useState<PrintOpts>(init.base);
  const [mode, setMode] = useState<"mm" | "hojas">("hojas");
  const [wide, setWide] = useState(init.w);
  const [overview, setOverview] = useState(true);
  const [off, setOff] = useState<Set<string>>(new Set());     // hojas excluidas: «x,y»
  const [busy, setBusy] = useState<string | null>(null), [msg, setMsg] = useState<string | null>(null);

  const eff: PrintOpts = useMemo(() => (mode === "hojas" ? { ...o, cellMm: Math.min(25, Math.max(5, cellMmForPagesWide(map.cols, o, wide))) } : o), [o, mode, wide, map.cols]);
  const L = useMemo(() => layoutPages(map.cols, map.rows, eff), [map.cols, map.rows, eff]);
  const sheets = useMemo(() => { const a: { x: number; y: number }[] = []; for (let y = 0; y < L.pagesY; y++) for (let x = 0; x < L.pagesX; x++) a.push({ x, y }); return a; }, [L]);
  const chosen = sheets.filter((s) => !off.has(`${s.x},${s.y}`));
  const tooMany = sheets.length > MAX_SHEETS;
  const set = (p: Partial<PrintOpts>) => { setO((v) => ({ ...v, ...p })); setOff(new Set()); };

  // Plano de montaje en pantalla: el mapa con las hojas encima (pulsa una para incluirla o no)
  const thumb = useMemo(() => drawTerrain(t, map.cols, map.rows, Math.max(3, Math.min(14, Math.floor(560 / Math.max(map.cols, map.rows)))), { shading: false, hideBarriers: true }), [t, map.cols, map.rows]);
  useEffect(() => {
    const cv = prev.current; if (!cv) return;
    cv.width = thumb.width; cv.height = thumb.height;
    const g = cv.getContext("2d")!, k = thumb.width / map.cols;
    g.drawImage(thumb, 0, 0);
    g.font = `bold ${Math.max(10, Math.min(28, L.perCols * k / 2.2))}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 2;
    for (const s of sheets) {
      const x = s.x * L.perCols * k, y = s.y * L.perRows * k, w = Math.min(L.perCols, map.cols - s.x * L.perCols) * k, h = Math.min(L.perRows, map.rows - s.y * L.perRows) * k;
      const out = off.has(`${s.x},${s.y}`);
      if (out) { g.fillStyle = "rgba(10,10,12,.72)"; g.fillRect(x, y, w, h); }
      g.strokeStyle = out ? "rgba(255,255,255,.35)" : "#e2a63f"; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      g.fillStyle = out ? "rgba(255,255,255,.45)" : "#fff"; g.strokeStyle = "rgba(0,0,0,.7)"; g.strokeText(sheetName(s.x, s.y), x + w / 2, y + h / 2); g.fillText(sheetName(s.x, s.y), x + w / 2, y + h / 2);
    }
  }, [thumb, sheets, L, off, map.cols, map.rows]);
  const toggle = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), cx = ((e.clientX - r.left) / r.width) * map.cols, cy = ((e.clientY - r.top) / r.height) * map.rows;
    const sx = Math.floor(cx / L.perCols), sy = Math.floor(cy / L.perRows), key = `${sx},${sy}`;
    if (sx < 0 || sy < 0 || sx >= L.pagesX || sy >= L.pagesY) return;
    setOff((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  };

  /** Dibuja las hojas elegidas (con el plano de montaje delante si se pide). */
  const render = async (dpi: number): Promise<HTMLCanvasElement[]> => {
    const pages: HTMLCanvasElement[] = [];
    const inc = (x: number, y: number) => !off.has(`${x},${y}`);
    if (overview && sheets.length > 1) pages.push(renderOverview(t, map.cols, map.rows, L, eff, inc, dpi, map.name));
    let n = 0;
    for (const s of chosen) {
      pages.push(renderSheet(t, map.cols, map.rows, L, eff, s.x, s.y, dpi, `${map.name} · hoja ${sheetName(s.x, s.y)} (${++n} de ${chosen.length})`));
      if (n % 3 === 0) await new Promise((r) => setTimeout(r, 0));    // deja respirar a la interfaz
    }
    return pages;
  };
  const safeName = map.name.replace(/[^\p{L}\p{N}_ -]+/gu, "").trim().slice(0, 40) || "mapa";

  const download = async () => {
    if (!chosen.length || tooMany) return; setBusy("Creando el PDF…"); setMsg(null);
    try {
      const pages = await render(150), jpegs = [];
      for (const p of pages) jpegs.push({ data: await canvasToJpeg(p, 0.9), w: p.width, h: p.height });
      const blob = buildPdf(jpegs, L.pageW, L.pageH), url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = `${safeName}.pdf`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMsg(`PDF listo: ${pages.length} hojas.`);
    } catch { setMsg("No se pudo crear el PDF (¿el mapa es demasiado grande para la memoria? Prueba con menos hojas)."); }
    finally { setBusy(null); }
  };
  const print = async () => {
    if (!chosen.length || tooMany) return; setBusy("Preparando la impresión…"); setMsg(null);
    try {
      const pages = await render(150), urls: string[] = [];
      for (const p of pages) urls.push(URL.createObjectURL(new Blob([(await canvasToJpeg(p, 0.9)) as BlobPart], { type: "image/jpeg" })));
      const ifr = document.createElement("iframe"); ifr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; document.body.appendChild(ifr);
      const d = ifr.contentDocument!; d.open();
      d.write(`<!doctype html><title>${safeName}</title><style>@page{size:${L.pageW}mm ${L.pageH}mm;margin:0}html,body{margin:0}img{display:block;width:${L.pageW}mm;height:${L.pageH}mm;page-break-after:always}</style>${urls.map((u) => `<img src="${u}">`).join("")}`);
      d.close();
      const imgs = [...d.images]; await Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = i.onerror = () => r(null); }))));
      ifr.contentWindow!.focus(); ifr.contentWindow!.print();
      setTimeout(() => { ifr.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); }, 60000);
    } catch { setMsg("No se pudo preparar la impresión."); }
    finally { setBusy(null); }
  };

  return (
    <dialog ref={dlg} className="data-dialog web-dialog print-dialog" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="panel-title">Imprimir «{map.name}»</h2>
          <button className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
        </header>
        <p className="hint">El mapa se reparte en hojas para pegarlas. Pulsa una hoja del plano para incluirla o dejarla fuera (por ejemplo, para imprimir solo la sala que vas a usar).</p>
        <div className="print-grid">
          <div className="print-opts">
            <label>Papel
              <select value={o.paper} onChange={(e) => set({ paper: e.target.value as Paper })}>{(Object.keys(PAPERS) as Paper[]).map((p) => <option key={p} value={p}>{p}</option>)}</select>
            </label>
            <label>Orientación
              <select value={o.landscape ? "h" : "v"} onChange={(e) => set({ landscape: e.target.value === "h" })}><option value="v">Vertical</option><option value="h">Horizontal</option></select>
            </label>
            <label>Márgenes (mm)
              <input type="number" min={0} max={30} value={o.marginMm} onChange={(e) => set({ marginMm: Math.max(0, Math.min(30, Number(e.target.value) || 0)) })} />
            </label>
            <fieldset className="print-size">
              <legend>Tamaño de las casillas</legend>
              <label className="toggle"><input type="radio" name="pmode" checked={mode === "mm"} onChange={() => { setMode("mm"); setOff(new Set()); }} /> En milímetros</label>
              {mode === "mm" && <div className="chips">
                {[[25, "25 mm (1 pulgada, miniaturas)"], [20, "20 mm"], [15, "15 mm"], [10, "10 mm"], [8, "8 mm"]].map(([v, l]) => <button key={v} className="chip" aria-pressed={o.cellMm === v} onClick={() => set({ cellMm: v as number })}>{l}</button>)}
                <input type="number" min={5} max={60} step={0.5} value={o.cellMm} aria-label="Milímetros por casilla" onChange={(e) => set({ cellMm: Math.max(5, Math.min(60, Number(e.target.value) || 25)) })} />
              </div>}
              <label className="toggle"><input type="radio" name="pmode" checked={mode === "hojas"} onChange={() => { setMode("hojas"); setOff(new Set()); }} /> Ajustar a un nº de hojas de ancho</label>
              {mode === "hojas" && <div className="chips"><input type="number" min={1} max={12} value={wide} aria-label="Hojas de ancho" onChange={(e) => { setWide(Math.max(1, Math.min(12, Number(e.target.value) || 1))); setOff(new Set()); }} /> hojas → casillas de {eff.cellMm} mm</div>}
            </fieldset>
            <label className="toggle"><input type="checkbox" checked={o.grid} onChange={(e) => set({ grid: e.target.checked })} /> Dibujar la cuadrícula</label>
            <label className="toggle"><input type="checkbox" checked={overview} onChange={(e) => setOverview(e.target.checked)} /> Añadir un plano de montaje al principio</label>
          </div>
          <div className="print-preview">
            <canvas ref={prev} onPointerDown={toggle} aria-label="Plano de hojas del mapa: pulsa una para incluirla o no" />
          </div>
        </div>
        <p className={tooMany ? "alert" : "hint"} role={tooMany ? "alert" : undefined}>
          {tooMany ? `Son ${sheets.length} hojas (máximo ${MAX_SHEETS}): usa casillas más pequeñas o menos hojas.` : `${L.pagesX}×${L.pagesY} = ${sheets.length} hojas (${L.perCols}×${L.perRows} casillas en cada una) · se imprimen ${chosen.length}${overview && sheets.length > 1 ? " + el plano de montaje" : ""} · ${map.cols * eff.cellMm / 10 | 0}×${map.rows * eff.cellMm / 10 | 0} cm en total.`}
        </p>
        {msg && <p className="hint" role="status">{msg}</p>}
        <div className="dialog-actions">
          <button className="btn btn-primary" onClick={() => void download()} disabled={!!busy || !chosen.length || tooMany}><Icon n="download" /> {busy ?? "Descargar PDF"}</button>
          <button className="btn" onClick={() => void print()} disabled={!!busy || !chosen.length || tooMany}><Icon n="monitor" /> Imprimir</button>
        </div>
      </div>
    </dialog>
  );
}
