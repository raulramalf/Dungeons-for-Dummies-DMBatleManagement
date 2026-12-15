import type { ImageAdjust } from "./types";

/** Ajustes de la imagen de un mapa subido: giro (×90°), desplazamiento en casillas, zoom y brillo. */
export const DEFAULT_ADJ: ImageAdjust = { rot: 0, dx: 0, dy: 0, zoom: 1, bright: 1 };

const clamp = (v: unknown, lo: number, hi: number, def: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

/** Sanea un ajuste que viene de un archivo o del almacenamiento. Devuelve undefined si no cambia nada. */
export function cleanAdj(raw: unknown): ImageAdjust | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const rot = ((Math.round(clamp(r.rot, -1000, 1000, 0)) % 4) + 4) % 4 as ImageAdjust["rot"];
  const a: ImageAdjust = { rot, dx: round(clamp(r.dx, -100, 100, 0)), dy: round(clamp(r.dy, -100, 100, 0)), zoom: round(clamp(r.zoom, 0.25, 4, 1)), bright: round(clamp(r.bright, 0.3, 1.7, 1)) };
  return isDefaultAdj(a) ? undefined : a;
}

export const isDefaultAdj = (a?: ImageAdjust): boolean => !a || (a.rot === 0 && a.dx === 0 && a.dy === 0 && a.zoom === 1 && a.bright === 1);
/** Clave estable para saber si hay que volver a dibujar la imagen. */
export const adjKey = (a?: ImageAdjust): string => (isDefaultAdj(a) ? "" : `${a!.rot}|${a!.dx}|${a!.dy}|${a!.zoom}|${a!.bright}`);

type Source = CanvasImageSource & { width: number; height: number };

/**
 * Dibuja `img` en un lienzo con la forma del tablero (cols × rows): primero se estira para llenarlo (como hacía antes),
 * después se gira, se acerca/aleja y se desplaza (en casillas), y por último se aclara u oscurece.
 */
export function drawAdjusted(canvas: HTMLCanvasElement, img: Source, cols: number, rows: number, adj: ImageAdjust | undefined, maxSide = 2048): HTMLCanvasElement {
  const a = adj ?? DEFAULT_ADJ;
  const s = Math.min(1, maxSide / Math.max(img.width, img.height) * 1.0);
  const longest = Math.max(cols, rows), px = Math.max(8, Math.min(maxSide, Math.round(Math.max(img.width, img.height) * s)) / longest);
  const W = Math.max(1, Math.round(cols * px)), H = Math.max(1, Math.round(rows * px));
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext("2d"); if (!g) return canvas;
  g.clearRect(0, 0, W, H);
  g.save();
  g.translate(W / 2 + a.dx * (W / cols), H / 2 + a.dy * (H / rows));
  g.scale(a.zoom, a.zoom);
  g.rotate((a.rot * Math.PI) / 2);
  if (a.rot % 2 === 0) g.drawImage(img, -W / 2, -H / 2, W, H); else g.drawImage(img, -H / 2, -W / 2, H, W);
  g.restore();
  if (a.bright < 1) { g.fillStyle = `rgba(0,0,0,${round(1 - a.bright)})`; g.fillRect(0, 0, W, H); }
  else if (a.bright > 1) { g.globalCompositeOperation = "lighter"; g.fillStyle = `rgba(255,255,255,${round((a.bright - 1) * 0.6)})`; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "source-over"; }
  return canvas;
}
