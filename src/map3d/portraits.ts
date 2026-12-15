import { loadImage } from "../state/images";

const cache = new Map<string, Promise<ImageBitmap | null>>();

/** Retrato guardado como bitmap listo para dibujar en una textura (se carga una vez por clave). */
export function getPortrait(key: string): Promise<ImageBitmap | null> {
  let p = cache.get(key);
  if (!p) {
    p = loadImage(key).then((b) => (b ? createImageBitmap(b) : null)).catch(() => null);
    cache.set(key, p);
  }
  return p;
}
