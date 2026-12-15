import { cleanSheet } from "../state/sheet";
import type { WebCampaign, WebCampaignSummary, WebCharacter, WebEnemy, WebSession } from "./types";

/**
 * El servidor es de confianza pero puede cambiar de versión: se reconstruye cada dato con tipos y rangos
 * seguros para que una respuesta rara no rompa la batalla (nombres vacíos, PG negativos o gigantes…).
 */
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown, max: number): Obj[] => (Array.isArray(v) ? v.filter(isObj).slice(0, max) : []);
const str = (v: unknown, max: number, def = "") => (typeof v === "string" ? v.slice(0, max) : def);
const int = (v: unknown, lo: number, hi: number, def: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : def;
  return Math.min(hi, Math.max(lo, n));
};

/** Un id válido es un entero ≥ 1; cualquier otra cosa (ausente, texto, 0…) cuenta como «sin id». */
const idOf = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 1 ? v : 0);

export const parseEnemy = (r: Obj): WebEnemy | null => {
  const id = idOf(r.id);
  const nombre = str(r.nombre, 60).trim();
  if (!id || !nombre) return null;
  return {
    id, nombre, tipo: str(r.tipo, 40), cr: str(r.cr, 8),
    pg: int(r.pg, 1, 9999, 1), ca: int(r.ca, 0, 99, 10), iniciativa: int(r.iniciativa, -10, 20, 0),
    esBoss: r.es_boss === true, imagenUrl: typeof r.imagen_url === "string" ? r.imagen_url : null,
    notasDm: typeof r.notas_dm === "string" ? r.notas_dm.slice(0, 500) : null,
    ficha: cleanSheet(r.ficha),
  };
};

export const parseCharacter = (r: Obj): WebCharacter | null => {
  const id = idOf(r.id);
  const nombre = str(r.nombre, 60).trim();
  if (!id || !nombre) return null;
  const max = int(r.pg_maximos, 0, 9999, 0);
  return {
    id, nombre, clase: str(r.clase, 40), raza: str(r.raza, 40), nivel: int(r.nivel, 1, 20, 1),
    pgMaximos: max, pgActuales: int(r.pg_actuales, 0, Math.max(max, 9999), 0), pgTemporales: int(r.pg_temporales, 0, 9999, 0),
    ca: int(r.ca, 0, 99, 10), iniciativa: int(r.iniciativa, -10, 20, 0),
    avatarUrl: typeof r.avatar_url === "string" ? r.avatar_url : null,
    campanaId: idOf(r.campana_id) || null,
    ficha: cleanSheet(r.ficha),
  };
};

const parseSession = (r: Obj): WebSession | null => {
  const id = idOf(r.id);
  return id ? { id, numero: int(r.numero_sesion, 0, 99999, 0), titulo: str(r.titulo, 255, "Sesión"), estado: str(r.estado, 20) } : null;
};

const compact = <T,>(xs: (T | null)[]): T[] => xs.filter((x): x is T => x !== null);

export function parseBestiary(raw: unknown): WebEnemy[] {
  return compact(list(isObj(raw) ? raw.enemigos : [], 1000).map(parseEnemy));
}

export function parseCharacters(raw: unknown): WebCharacter[] {
  return compact(list(isObj(raw) ? raw.personajes : [], 500).map(parseCharacter));
}

export function parseCampaignList(raw: unknown): WebCampaignSummary[] {
  return compact(list(isObj(raw) ? raw.campanas : [], 200).map((r) => {
    const id = idOf(r.id);
    const nombre = str(r.nombre, 120).trim();
    return id && nombre ? { id, nombre, estado: str(r.estado, 20), personajes: int(r.personajes, 0, 9999, 0), enemigos: int(r.enemigos, 0, 9999, 0), sesiones: int(r.sesiones, 0, 9999, 0) } : null;
  }));
}

export function parseCampaign(raw: unknown): WebCampaign | null {
  if (!isObj(raw)) return null;
  const id = idOf(raw.id);
  if (!id) return null;
  return {
    id, nombre: str(raw.nombre, 120, "Campaña"),
    personajes: compact(list(raw.personajes, 100).map(parseCharacter)),
    enemigos: compact(list(raw.enemigos, 500).map(parseEnemy)),
    sesiones: compact(list(raw.sesiones, 100).map(parseSession)),
  };
}
