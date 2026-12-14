import { del, get, set } from "idb-keyval";

/** Las imágenes de mapa pesan demasiado para localStorage: van a IndexedDB, referenciadas por clave. */
export async function saveImage(file: Blob): Promise<string> {
  const key = `map-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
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
