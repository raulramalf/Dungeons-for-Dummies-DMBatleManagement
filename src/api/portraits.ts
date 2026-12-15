import { savePortrait } from "../state/images";

const MAX_BYTES = 8 * 1024 * 1024;
const OK_TYPES = /^image\/(png|jpeg|webp|gif)$/;

export type PortraitFail = "lost" | "http" | "blocked" | "type" | "size";
export type PortraitResult = { key: string } | { fail: PortraitFail; status?: number };

async function fetchOne(url: string): Promise<PortraitResult> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15_000);
  try {
    // Sin cookies ni cabeceras de autenticación: las imágenes son públicas y pueden vivir en otro dominio.
    const res = await fetch(url, { mode: "cors", credentials: "omit", signal: ctl.signal });
    if (!res.ok) return { fail: "http", status: res.status };
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    // La web responde con una silueta SVG cuando el archivo ya no existe (p. ej. subidas borradas por Vercel).
    if (type === "image/svg+xml") return { fail: "lost" };
    if (!OK_TYPES.test(type)) return { fail: "type" };       // nunca HTML u otros
    const blob = await res.blob();
    if (blob.size === 0 || blob.size > MAX_BYTES) return { fail: "size" };
    const key = await savePortrait(blob);
    return key ? { key } : { fail: "type" };
  } catch {
    return { fail: "blocked" };                              // CORS, red caída o tiempo agotado
  } finally {
    clearTimeout(timer);
  }
}

/** Frase corta para decir al DM por qué no se copiaron las imágenes. */
export function explainFails(results: PortraitResult[]): string {
  const n: Partial<Record<PortraitFail, number>> = {};
  let status = 0;
  for (const r of results) if ("fail" in r) { n[r.fail] = (n[r.fail] ?? 0) + 1; if (r.status) status = r.status; }
  const parts: string[] = [];
  if (n.lost) parts.push(`${n.lost} ya no ${n.lost === 1 ? "está" : "están"} en la web (hay que volver a subirla${n.lost === 1 ? "" : "s"} allí)`);
  if (n.http) parts.push(`${n.http} ${n.http === 1 ? "respondió" : "respondieron"} con error HTTP ${status}`);
  if (n.blocked) parts.push(`${n.blocked} ${n.blocked === 1 ? "quedó bloqueada" : "quedaron bloqueadas"} (CORS o sin conexión)`);
  if (n.type) parts.push(`${n.type} no ${n.type === 1 ? "es una imagen válida" : "son imágenes válidas"}`);
  if (n.size) parts.push(`${n.size} ${n.size === 1 ? "pesa" : "pesan"} demasiado o ${n.size === 1 ? "está vacía" : "están vacías"}`);
  return parts.join("; ");
}

/**
 * Copia las imágenes de la web al dispositivo (retratos de 256 px) una sola vez por URL, de 3 en 3.
 * Devuelve la clave guardada de cada URL (null si no se pudo: la ficha usará las iniciales).
 */
export async function copyPortraitsReport(urls: string[]): Promise<Record<string, PortraitResult>> {
  const unique = [...new Set(urls)];
  const out: Record<string, PortraitResult> = {};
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

export async function copyPortraits(urls: string[]): Promise<Record<string, string | null>> {
  const rep = await copyPortraitsReport(urls);
  return Object.fromEntries(Object.entries(rep).map(([u, r]) => [u, "key" in r ? r.key : null]));
}
