import { useEffect, useRef } from "react";
import { useEditor } from "../state/editor";
import { oriented, originFor, prefabById, prefabTerrain, type Prefab } from "../state/prefabs";
import { drawTerrain } from "../state/terrainDraw";

/** Maqueta elegida (ya girada/espejada), o null si no hay. */
export function useStampPrefab(): Prefab | null {
  const prefab = useEditor((s) => s.prefab), rot = useEditor((s) => s.rot), mirror = useEditor((s) => s.mirror), clip = useEditor((s) => s.clip);
  const p = prefab === "copiado" ? clip : prefabById(prefab) ?? null;
  return p ? oriented(p, rot, mirror) : null;
}

/** Vista previa translúcida de la maqueta bajo el puntero (vista 2D). */
export function StampGhost({ cols, rows, cell }: { cols: number; rows: number; cell: { cx: number; cy: number } }) {
  const p = useStampPrefab(), ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv || !p) return;
    const px = Math.max(8, Math.min(32, Math.floor(480 / Math.max(p.w, p.h))));
    const src = drawTerrain(prefabTerrain(p), p.w, p.h, px, { shading: false });
    cv.width = src.width; cv.height = src.height;
    const g = cv.getContext("2d")!; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(src, 0, 0);
    g.globalCompositeOperation = "destination-out";            // las casillas «no tocar» quedan transparentes
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.mat[y * p.w + x] < 0) g.fillRect(x * px, y * px, px, px);
  }, [p]);
  if (!p) return null;
  const { ox, oy } = originFor(p, cell.cx, cell.cy);
  return <canvas ref={ref} className="stamp-ghost" aria-hidden style={{ left: `${(ox / cols) * 100}%`, top: `${(oy / rows) * 100}%`, width: `${(p.w / cols) * 100}%`, height: `${(p.h / rows) * 100}%` }} />;
}
