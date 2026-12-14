import { savePortrait } from "../state/images";

const MAX_BYTES = 8 * 1024 * 1024;
const OK_TYPES = /^image\/(png|jpeg|webp|gif)$/;

async function fetchOne(url: string): Promise<string | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15_000);
  try {
    // Sin cookies ni cabeceras de autenticación: las imágenes son públicas y pueden vivir en otro dominio.
    const res = await fetch(url, { mode: "cors", credentials: "omit", signal: ctl.signal });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!OK_TYPES.test(type)) return null;                  // nunca SVG ni HTML
    const blob = await res.blob();
    if (blob.size === 0 || blob.size > MAX_BYTES) return null;
    return await savePortrait(blob);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Copia las imágenes de la web al dispositivo (retratos de 256 px) una sola vez por URL, de 3 en 3.
 * Devuelve la clave guardada de cada URL (null si no se pudo: la ficha usará las iniciales).
 */
export async function copyPortraits(urls: string[]): Promise<Record<string, string | null>> {
  const unique = [...new Set(urls)];
  const out: Record<string, string | null> = {};
  let next = 0;
  const worker = async () => {
    while (next < unique.length) {
      const url = unique[next++];
      out[url] = await fetchOne(url);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, unique.length) }, worker));
  return out;
}
