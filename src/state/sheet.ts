/**
 * Ficha de consulta de un combatiente: ataques, rasgos, reacciones… como secciones de texto que se traen
 * de la web (o se escriben a mano). Solo se muestra al DM; nunca llega a la pantalla de jugadores.
 */
export interface Section { t: string; x: string }

export const MAX_SECTIONS = 12, MAX_TITLE = 40, MAX_TEXT = 1800;

/** Secciones saneadas: texto plano acotado; las vacías o mal formadas se descartan. */
export function cleanSheet(raw: unknown): Section[] {
  if (!Array.isArray(raw)) return [];
  const out: Section[] = [];
  for (const r of raw) {
    if (typeof r !== "object" || r === null) continue;
    const o = r as Record<string, unknown>;
    const t = typeof o.t === "string" ? o.t.trim().slice(0, MAX_TITLE) : "";
    const x = typeof o.x === "string" ? o.x.trim().slice(0, MAX_TEXT) : "";
    if (t && x) out.push({ t, x });
    if (out.length >= MAX_SECTIONS) break;
  }
  return out;
}

/** Para spread: solo añade la clave `sheet` si hay algo que guardar (el estado y los archivos no engordan). */
export const sheetProp = (raw: unknown): { sheet?: Section[] } => { const s = cleanSheet(raw); return s.length ? { sheet: s } : {}; };

/** Modificador de iniciativa (−20..+20): permite volver a tirar la iniciativa sin pedirlo. Solo se guarda si no es 0. */
export const initModProp = (raw: unknown): { initMod?: number } => {
  const n = typeof raw === "number" && Number.isFinite(raw) ? Math.max(-20, Math.min(20, Math.round(raw))) : 0;
  return n ? { initMod: n } : {};
};

/** Velocidad en pies validada (solo se guarda si no es la de por defecto). */
/** Dirección https de una foto externa, validada. */
export const imageUrlProp = (raw: unknown): { imageUrl?: string } =>
  typeof raw === "string" && /^https:\/\/[^\s"'<>]+$/i.test(raw) && raw.length <= 800 ? { imageUrl: raw } : {};

export const speedProp = (raw: unknown): { speed?: number } => {
  const n = typeof raw === "number" && Number.isFinite(raw) ? Math.max(0, Math.min(300, Math.round(raw))) : 30;
  return n !== 30 ? { speed: n } : {};
};
