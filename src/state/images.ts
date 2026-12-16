import { del, get, set } from "idb-keyval";

/** Las imágenes de mapa pesan demasiado para localStorage: van a IndexedDB, referenciadas por clave. */
export async function saveImage(file: Blob, prefix = "map"): Promise<string> {
  const key = `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  await set(key, file);
  return key;
}

/** Otro dispositivo que mira la batalla no tiene las imágenes: las pide al DM. Solo se rellena en ese caso. */
let remoteSource: ((key: string) => Promise<Blob | undefined>) | null = null;
export const setRemoteImageSource = (f: typeof remoteSource) => { remoteSource = f; };

export async function loadImage(key: string): Promise<Blob | undefined> {
  const local = await get<Blob>(key);
  return local ?? (remoteSource ? remoteSource(key) : undefined);
}
export const deleteImage = (key: string) => del(key);

export function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve({ width: img.naturalWidth, height: img.naturalHeight }); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Imagen no válida")); };
    img.src = url;
  });
}

/**
 * Reduce y recorta a cuadrado una imagen para usarla como retrato de ficha (256 px, WebP).
 * Si la imagen es vertical, el recorte se sesga hacia arriba para no cortar la cara.
 */
export async function makePortrait(file: Blob, size = 256): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const sx = (bmp.width - side) / 2;
  const sy = bmp.height > bmp.width ? (bmp.height - side) * 0.2 : 0;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  canvas.getContext("2d")!.drawImage(bmp, sx, sy, side, side, 0, 0, size, size);
  bmp.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo procesar la imagen"))), "image/webp", 0.85),
  );
}

/** Procesa y guarda un retrato; devuelve su clave. */
/**
 * Imagen de una escena: se reduce a 1600 px de lado como máximo y se guarda en WebP (los GIF se dejan como están,
 * para no perder la animación). Así viaja rápido a los dispositivos de los jugadores.
 */
export async function makeSceneImage(file: Blob, side = 1600): Promise<Blob> {
  if (file.type === "image/gif") return file;
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); if (!g) { bmp.close?.(); return file; }
  g.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  const out = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.88));
  return out && out.size > 0 ? out : file;
}

export async function savePortrait(file: Blob): Promise<string> {
  return saveImage(await makePortrait(file), "portrait");
}

/**
 * Cuadrado de la imagen que se ve en el encuadre: `zoom` 1 muestra el lado corto entero; más zoom, menos imagen.
 * (fx, fy) es el punto de la imagen (0–1) que queda en el centro; el cuadrado nunca se sale de la imagen.
 */
export function cropSource(w: number, h: number, zoom: number, fx: number, fy: number): { sx: number; sy: number; side: number } {
  const z = Math.min(8, Math.max(1, Number.isFinite(zoom) ? zoom : 1));
  const side = Math.min(w, h) / z;
  const sx = Math.min(w - side, Math.max(0, (Number.isFinite(fx) ? fx : 0.5) * w - side / 2));
  const sy = Math.min(h - side, Math.max(0, (Number.isFinite(fy) ? fy : 0.5) * h - side / 2));
  return { sx, sy, side };
}

/** Encuadre inicial: centrado y, en una foto vertical, algo hacia arriba para no cortar la cara. */
export const initialFocus = (w: number, h: number): { fx: number; fy: number } => ({ fx: 0.5, fy: h > w ? 0.5 - (1 - w / h) * 0.3 : 0.5 });

/** Recorta el encuadre elegido a un cuadrado de `size` px (WebP). */
export async function cropToBlob(file: Blob, zoom: number, fx: number, fy: number, size = 512): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const { sx, sy, side } = cropSource(bmp.width, bmp.height, zoom, fx, fy);
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!; g.imageSmoothingQuality = "high";
  g.drawImage(bmp, sx, sy, side, side, 0, 0, size, size); bmp.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo procesar la imagen"))), "image/webp", 0.9));
}

/** Guarda un retrato ya encuadrado (no se vuelve a recortar). */
export const savePortraitBlob = (blob: Blob): Promise<string> => saveImage(blob, "portrait");
