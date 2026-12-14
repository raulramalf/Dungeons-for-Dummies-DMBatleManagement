import { del, get, set } from "idb-keyval";

/** Las imágenes de mapa pesan demasiado para localStorage: van a IndexedDB, referenciadas por clave. */
export async function saveImage(file: Blob, prefix = "map"): Promise<string> {
  const key = `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  await set(key, file);
  return key;
}

export const loadImage = (key: string) => get<Blob>(key);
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
export async function savePortrait(file: Blob): Promise<string> {
  return saveImage(await makePortrait(file), "portrait");
}
