import type { ItemKind } from "../api/library";
import { loadImage } from "./images";
import { drawTerrain } from "./terrainDraw";
import type { ExportSource } from "./transfer";
import type { MapDef } from "./types";

/** Miniaturas para la biblioteca: una imagen pequeña (WebP) del mapa, o de la primera escena con imagen. */
const W = 320;
const MAX_H = 220;

function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("imagen")); };
    img.src = url;
  });
}

const toData = (cv: HTMLCanvasElement) => {
  const webp = cv.toDataURL("image/webp", 0.72);
  return webp.startsWith("data:image/webp") ? webp : cv.toDataURL("image/jpeg", 0.75);
};

/** Dibuja el mapa en pequeño: su imagen, su terreno (o el dibujo encima) y la cuadrícula. */
type Loader = (key: string) => Promise<Blob | undefined>;

export async function mapThumb(m: MapDef, load: Loader = loadImage): Promise<string | null> {
  const ratio = m.rows / Math.max(1, m.cols);
  const w = ratio * W > MAX_H ? Math.round(MAX_H / ratio) : W;
  const h = Math.max(1, Math.round(w * ratio));
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#2a2622"; g.fillRect(0, 0, w, h);
  let drew = false;
  if (m.imageKey) {
    const blob = await load(m.imageKey).catch(() => undefined);
    if (blob) { try { g.drawImage(await blobToImage(blob), 0, 0, w, h); drew = true; } catch { /* sin imagen */ } }
  }
  if (m.terrain) {
    const px = Math.max(2, Math.ceil(w / m.cols));
    g.drawImage(drawTerrain(m.terrain, m.cols, m.rows, px, { overlay: !!m.overlay && drew, shading: true, hideBarriers: true }), 0, 0, w, h);
    drew = true;
  }
  // Cuadrícula tenue (sin ella un tablero vacío no se distingue de nada).
  const cw = w / m.cols, ch = h / m.rows;
  if (cw >= 3) {
    g.strokeStyle = drew ? "rgba(0,0,0,.28)" : "rgba(255,255,255,.12)"; g.lineWidth = 1;
    g.beginPath();
    for (let x = 1; x < m.cols; x++) { g.moveTo(Math.round(x * cw) + .5, 0); g.lineTo(Math.round(x * cw) + .5, h); }
    for (let y = 1; y < m.rows; y++) { g.moveTo(0, Math.round(y * ch) + .5); g.lineTo(w, Math.round(y * ch) + .5); }
    g.stroke();
  }
  return toData(cv);
}

async function imageThumb(key: string, load: Loader = loadImage): Promise<string | null> {
  const blob = await load(key).catch(() => undefined);
  if (!blob) return null;
  const img = await blobToImage(blob).catch(() => null);
  if (!img) return null;
  const ratio = img.height / Math.max(1, img.width);
  const w = ratio * W > MAX_H ? Math.round(MAX_H / ratio) : W;
  const cv = document.createElement("canvas"); cv.width = w; cv.height = Math.max(1, Math.round(w * ratio));
  cv.getContext("2d")?.drawImage(img, 0, 0, cv.width, cv.height);
  return toData(cv);
}

/** La miniatura de lo que se va a guardar (null si no hay nada que enseñar). Nunca falla: una miniatura no debe impedir guardar. */
export async function thumbFor(kind: ItemKind, src: ExportSource, load: Loader = loadImage): Promise<string | null> {
  try {
    if (kind === "partida" || kind === "mapa") {
      const m = src.maps.find((x) => x.id === src.activeMapId) ?? src.maps.find((x) => !x.shelved) ?? src.maps[0];
      return m ? await mapThumb(m, load) : null;
    }
    if (kind === "escenas") {
      const sc = src.scenes?.find((s) => s.imageKey);
      return sc?.imageKey ? await imageThumb(sc.imageKey, load) : null;
    }
    const enc = src.encounters?.find((e) => e.map);
    return enc?.map ? await mapThumb({ ...enc.map, id: "thumb" } as MapDef, load) : null;
  } catch {
    return null;
  }
}

function dataUrlToBlob(url: string): Blob | undefined {
  const m = /^data:([^;,]+);base64,(.*)$/.exec(url);
  if (!m) return undefined;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

/** Miniatura sacada de un archivo ya guardado (para los elementos que se guardaron antes de que hubiera miniaturas). */
export async function thumbFromFile(kind: ItemKind, datos: string): Promise<string | null> {
  try {
    const f = JSON.parse(datos) as { maps?: MapDef[]; activeMapId?: string | null; scenes?: ExportSource["scenes"]; encounters?: ExportSource["encounters"]; images?: Record<string, string> };
    const images = f.images ?? {};
    const load: Loader = async (key) => (typeof images[key] === "string" ? dataUrlToBlob(images[key]) : undefined);
    const src = { maps: Array.isArray(f.maps) ? f.maps : [], activeMapId: f.activeMapId ?? null, scenes: f.scenes, encounters: f.encounters } as ExportSource;
    return await thumbFor(kind, src, load);
  } catch {
    return null;
  }
}
