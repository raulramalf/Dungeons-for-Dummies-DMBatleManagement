import { useEffect, useRef, useState } from "react";
import { cropSource, cropToBlob, initialFocus } from "../state/images";
import { useSettings } from "../state/settings";
import { Icon } from "./Icon";

const VIEW = 300; // lado del encuadre en pantalla (px)

/**
 * Encuadra una imagen antes de guardarla como retrato: se arrastra para mover y se acerca con la rueda, el deslizador o dos dedos.
 * La máscara enseña la forma de ficha elegida en Ajustes.
 */
export function CropDialog({ file, onDone, onCancel }: { file: File; onDone: (blob: Blob) => void; onCancel: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const shape = useSettings((s) => s.tokenShape);
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const view = useRef({ zoom: 1, fx: 0.5, fy: 0.5 });
  const [zoom, setZoom] = useState(1);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);

  useEffect(() => { dlg.current?.showModal(); }, []);
  useEffect(() => {
    let alive = true, b: ImageBitmap | null = null;
    createImageBitmap(file).then((x) => { if (!alive) { x.close(); return; } b = x; view.current = { zoom: 1, ...initialFocus(x.width, x.height) }; setBmp(x); }).catch(() => alive && setErr(true));
    return () => { alive = false; b?.close(); };
  }, [file]);

  const draw = () => {
    const c = cv.current; if (!c || !bmp) return;
    const g = c.getContext("2d")!; const { zoom: z, fx, fy } = view.current;
    const { sx, sy, side } = cropSource(bmp.width, bmp.height, z, fx, fy);
    g.fillStyle = "#101014"; g.fillRect(0, 0, VIEW, VIEW); g.drawImage(bmp, sx, sy, side, side, 0, 0, VIEW, VIEW);
  };
  useEffect(draw, [bmp, zoom]);

  const setZ = (z: number) => { view.current.zoom = Math.min(8, Math.max(1, z)); setZoom(view.current.zoom); draw(); };
  const onDown = (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch.current = 0; };
  const onMove = (e: React.PointerEvent) => {
    const p = pts.current.get(e.pointerId); if (!p || !bmp) return;
    const prev = { ...p }; p.x = e.clientX; p.y = e.clientY;
    if (pts.current.size >= 2) { // pellizco
      const [a, b] = [...pts.current.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) setZ(view.current.zoom * (d / pinch.current)); pinch.current = d; return;
    }
    const { side } = cropSource(bmp.width, bmp.height, view.current.zoom, view.current.fx, view.current.fy);
    const k = side / VIEW; // píxeles de imagen por píxel de pantalla
    view.current.fx = Math.min(1, Math.max(0, view.current.fx - ((e.clientX - prev.x) * k) / bmp.width));
    view.current.fy = Math.min(1, Math.max(0, view.current.fy - ((e.clientY - prev.y) * k) / bmp.height));
    draw();
  };
  const onUp = (e: React.PointerEvent) => { pts.current.delete(e.pointerId); pinch.current = 0; };
  const onWheel = (e: React.WheelEvent) => setZ(view.current.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));

  const accept = async () => {
    setBusy(true);
    try { onDone(await cropToBlob(file, view.current.zoom, view.current.fx, view.current.fy)); } catch { setErr(true); setBusy(false); }
  };

  return (
    <dialog ref={dlg} className="data-dialog crop-dialog" onClose={onCancel} onCancel={onCancel}>
      <header className="dialog-head"><h2>Encuadra la imagen</h2><button type="button" className="btn-icon" onClick={onCancel} aria-label="Cancelar"><Icon n="close" /></button></header>
      <p className="hint">Arrastra para mover y acerca con la rueda o el deslizador. Lo que queda dentro de la forma es lo que se verá en la ficha.</p>
      {err ? <p role="alert" className="error">No se pudo leer esa imagen.</p> : (
        <div className={`crop-stage shape-${shape}`} style={{ width: VIEW, height: VIEW }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}>
          <canvas ref={cv} width={VIEW} height={VIEW} />
          <span className="crop-mask" aria-hidden />
        </div>
      )}
      <label className="crop-zoom">Zoom
        <input type="range" min={1} max={8} step={0.01} value={zoom} onChange={(e) => setZ(Number(e.target.value))} aria-label="Zoom" disabled={!bmp} />
      </label>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        <button type="button" className="btn btn-primary" onClick={accept} disabled={!bmp || busy}><Icon n="check" /> Usar imagen</button>
      </div>
    </dialog>
  );
}
