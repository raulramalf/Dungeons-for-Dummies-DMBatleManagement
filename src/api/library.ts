import { ApiError, request } from "./client";
import { authed } from "./connection";

/** Biblioteca del DM en la web: carpetas y elementos guardados (partidas, mapas, encuentros, escenas). */
export type ItemKind = "partida" | "mapa" | "encuentros" | "escenas";
export const ITEM_KINDS: ItemKind[] = ["partida", "mapa", "encuentros", "escenas"];
export const KIND_LABEL: Record<ItemKind, string> = { partida: "Partida", mapa: "Mapa", encuentros: "Encuentros", escenas: "Escenas" };

export interface LibFolder { id: number; nombre: string; campanaId: number | null; campana: string | null }
export interface LibItem { id: number; carpetaId: number | null; tipo: ItemKind; nombre: string; resumen: string | null; tamano: number; actualizado: string; miniatura: string | null }
export interface Library { carpetas: LibFolder[]; elementos: LibItem[]; campanas: { id: number; nombre: string }[]; maxDatos: number }

type Obj = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const optNum = (v: unknown) => (v === null || v === undefined ? null : num(v) || null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export const parseFolder = (r: Obj): LibFolder | null => {
  const id = num(r.id);
  if (!id) return null;
  return { id, nombre: str(r.nombre, 80) || "Carpeta", campanaId: optNum(r.campana_id), campana: typeof r.campana === "string" ? r.campana.slice(0, 120) : null };
};

export const parseItem = (r: Obj): LibItem | null => {
  const id = num(r.id);
  const tipo = r.tipo as ItemKind;
  if (!id || !ITEM_KINDS.includes(tipo)) return null;
  return {
    id, tipo, carpetaId: optNum(r.carpeta_id), nombre: str(r.nombre, 120) || "Sin nombre",
    resumen: typeof r.resumen === "string" ? r.resumen.slice(0, 200) : null, tamano: num(r.tamano),
    actualizado: typeof r.actualizado === "string" ? r.actualizado : "",
    // Solo imágenes en data URL (nunca una dirección que el navegador vaya a pedir fuera).
    miniatura: typeof r.miniatura === "string" && /^data:image\/(webp|jpeg|png);base64,/.test(r.miniatura) ? r.miniatura : null,
  };
};

export function parseLibrary(raw: unknown): Library {
  const d = (raw ?? {}) as Obj;
  const list = (v: unknown) => (Array.isArray(v) ? (v as Obj[]) : []);
  const limites = (d.limites ?? {}) as Obj;
  return {
    carpetas: list(d.carpetas).map(parseFolder).filter((x): x is LibFolder => !!x),
    elementos: list(d.elementos).map(parseItem).filter((x): x is LibItem => !!x),
    campanas: list(d.campanas).flatMap((c) => (num(c.id) ? [{ id: num(c.id), nombre: str(c.nombre, 120) }] : [])),
    maxDatos: num(limites.datos) || 4_000_000,
  };
}

const one = <T>(d: unknown, key: string, parse: (r: Obj) => T | null): T => {
  const r = d && typeof d === "object" ? (d as Obj)[key] : null;
  const v = r && typeof r === "object" ? parse(r as Obj) : null;
  if (!v) throw new ApiError(200, "Respuesta inesperada de la web.");
  return v;
};

export const fetchLibrary = () => authed(async (b, t) => parseLibrary(await request(b, "/biblioteca", { token: t, notFound: "Tu web aún no tiene la biblioteca: actualízala (y ejecuta las migraciones)." })));

export const createFolder = (nombre: string, campanaId: number | null) =>
  authed(async (b, t) => one(await request(b, "/biblioteca/carpetas", { method: "POST", token: t, body: { nombre, campana_id: campanaId } }), "carpeta", parseFolder));

export const updateFolder = (id: number, patch: { nombre?: string; campana_id?: number | null }) =>
  authed(async (b, t) => one(await request(b, `/biblioteca/carpetas/${id}`, { method: "PUT", token: t, body: patch, notFound: "Esa carpeta ya no existe." }), "carpeta", parseFolder));

export const deleteFolder = (id: number, withContent: boolean) =>
  authed(async (b, t) => { await request(b, `/biblioteca/carpetas/${id}${withContent ? "?con_contenido=1" : ""}`, { method: "DELETE", token: t, notFound: "Esa carpeta ya no existe." }); });

/** Subir puede tardar con mapas grandes: se da más margen que al resto. */
const UPLOAD_MS = 90_000;

export const saveItem = (p: { tipo: ItemKind; nombre: string; resumen: string; carpetaId: number | null; datos: string; miniatura?: string | null }) =>
  authed(async (b, t) => one(await request(b, "/biblioteca/elementos", {
    method: "POST", token: t, timeoutMs: UPLOAD_MS,
    body: { tipo: p.tipo, nombre: p.nombre, resumen: p.resumen, carpeta_id: p.carpetaId, datos: p.datos, miniatura: p.miniatura ?? null },
  }), "elemento", parseItem));

export const updateItem = (id: number, patch: { nombre?: string; resumen?: string; carpeta_id?: number | null; datos?: string; miniatura?: string | null }) =>
  authed(async (b, t) => one(await request(b, `/biblioteca/elementos/${id}`, { method: "PUT", token: t, body: patch, timeoutMs: patch.datos ? UPLOAD_MS : undefined, notFound: "Ese elemento ya no existe." }), "elemento", parseItem));

export const openItem = (id: number): Promise<string> =>
  authed(async (b, t) => {
    const d = (await request(b, `/biblioteca/elementos/${id}`, { token: t, timeoutMs: UPLOAD_MS, notFound: "Ese elemento ya no existe." })) as Obj | null;
    const e = (d?.elemento ?? null) as Obj | null;
    if (!e || typeof e.datos !== "string") throw new ApiError(200, "Respuesta inesperada de la web.");
    return e.datos;
  });

export const deleteItem = (id: number) =>
  authed(async (b, t) => { await request(b, `/biblioteca/elementos/${id}`, { method: "DELETE", token: t, notFound: "Ese elemento ya no existe." }); });

/** Tamaño legible: «820 KB», «2,4 MB». */
export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}
