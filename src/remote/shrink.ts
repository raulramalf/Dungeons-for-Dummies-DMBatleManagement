/** Imágenes para los jugadores: un mapa de varios MB tardaría demasiado por la conexión directa, así que se reduce antes de enviarlo. */
const LIMIT = 900_000, SIDE = 2048;
const cache = new Map<string, Promise<Blob>>();

async function shrink(blob: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); if (!g) return blob;
  g.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  const out = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.85));
  return out && out.size > 0 && out.size < blob.size ? out : blob;
}

/** La imagen tal como se envía a un jugador: las grandes se reducen (máx. 2048 px, WebP); si no se puede, se envía la original. */
export function forPlayers(key: string, blob: Blob): Promise<Blob> {
  if (blob.size <= LIMIT || blob.type === "image/gif") return Promise.resolve(blob);
  let p = cache.get(key);
  if (!p) { p = shrink(blob).catch(() => blob); cache.set(key, p); if (cache.size > 12) cache.delete(cache.keys().next().value as string); }
  return p;
}
