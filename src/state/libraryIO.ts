import type { ItemKind } from "../api/library";
import { useBattle } from "./store";
import { useEncounters } from "./encounters";
import { useScenes } from "./scenes";
import { applyImport, currentSource, exportText, type LibraryResult } from "./transferIO";
import { parseImport, type ExportSource, type Scope } from "./transfer";
import { thumbFor } from "./thumbnail";

/** Qué parte del estado guarda cada tipo de elemento de la biblioteca. */
export const SCOPE_OF: Record<ItemKind, Scope> = { partida: "all", mapa: "maps", encuentros: "encounters", escenas: "scenes" };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Resumen de una línea para la tarjeta («4 combatientes · 2 mapas · ronda 3»). */
export function summarize(kind: ItemKind, src: ExportSource): string {
  switch (kind) {
    case "partida": {
      const bits = [plural(src.combatants.length, "combatiente", "combatientes"), plural(src.maps.length, "mapa", "mapas")];
      if (src.started) bits.push(`ronda ${src.round}`);
      if (src.encounters?.length) bits.push(plural(src.encounters.length, "encuentro", "encuentros"));
      if (src.scenes?.length) bits.push(plural(src.scenes.length, "escena", "escenas"));
      return bits.join(" · ");
    }
    case "mapa": {
      const m = src.maps[0];
      if (!m) return "";
      return [`${m.cols} × ${m.rows} casillas`, m.terrain ? "editable" : m.imageKey ? "imagen" : "tablero", plural(src.tokens.length, "ficha", "fichas")].join(" · ");
    }
    case "encuentros": return plural(src.encounters?.length ?? 0, "encuentro", "encuentros");
    case "escenas": return plural(src.scenes?.length ?? 0, "escena", "escenas");
  }
}

/** Solo un mapa, con sus fichas y áreas (y los combatientes de esas fichas, para que las fichas no queden huérfanas). */
export function mapSource(src: ExportSource, mapId: string): ExportSource {
  return {
    ...src,
    maps: src.maps.filter((m) => m.id === mapId), activeMapId: mapId,
    tokens: src.tokens.filter((t) => t.mapId === mapId), templates: src.templates.filter((t) => t.mapId === mapId),
  };
}

/** ¿Hay algo que guardar de este tipo? (null si sí; si no, por qué). */
export function nothingToSave(kind: ItemKind, mapId?: string | null): string | null {
  const b = useBattle.getState();
  if (kind === "partida" && b.combatants.length === 0 && b.maps.length === 0) return "La partida está vacía: añade combatientes o un mapa.";
  if (kind === "mapa" && !b.maps.some((m) => m.id === (mapId ?? b.activeMapId))) return "No hay ningún mapa abierto.";
  if (kind === "encuentros" && useEncounters.getState().encounters.length === 0) return "No tienes encuentros guardados.";
  if (kind === "escenas" && useScenes.getState().scenes.length === 0) return "No tienes escenas guardadas.";
  return null;
}

/** Lo que se sube a la biblioteca: el mismo archivo que exporta la app, más su resumen. */
export async function packItem(kind: ItemKind, mapId?: string | null): Promise<{ datos: string; resumen: string; miniatura: string | null }> {
  let src = currentSource();
  if (kind === "mapa") src = mapSource(src, mapId ?? src.activeMapId ?? "");
  return { datos: await exportText(SCOPE_OF[kind], src), resumen: summarize(kind, src), miniatura: await thumbFor(kind, src) };
}

/**
 * Abre un elemento: una partida sustituye la batalla y los mapas (los encuentros y escenas que traiga se añaden);
 * un mapa se añade a los que hay; encuentros y escenas se añaden a los guardados.
 */
export async function unpackItem(kind: ItemKind, datos: string): Promise<LibraryResult> {
  const parsed = parseImport(datos);
  if (kind === "partida") return applyImport(parsed, "replace-all", true);
  if (kind === "mapa") return applyImport(parsed, "add-maps", false);
  return applyImport(parsed, "none", true);
}
