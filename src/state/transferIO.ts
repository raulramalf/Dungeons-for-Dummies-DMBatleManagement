import { get } from "idb-keyval";
import { useBattle } from "./store";
import { useEncounters } from "./encounters";
import { useScenes } from "./scenes";
import { saveImage } from "./images";
import { buildExport, referencedImageKeys, remapImageKeys, type ExportSource, type ImportData, type Parsed, type Scope } from "./transfer";

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Un data URL (ya validado) a Blob, sin pasar por fetch. */
function dataUrlToBlob(url: string): Blob {
  const [head, b64] = url.split(",", 2);
  const mime = /^data:([^;]+);/.exec(head)![1];
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Lo que hay ahora, como fuente para exportar (batalla, mapas, encuentros y escenas). */
export const currentSource = (): ExportSource => ({ ...useBattle.getState(), encounters: useEncounters.getState().encounters, scenes: useScenes.getState().scenes });

/** El archivo de la app como texto (con sus imágenes dentro), sin descargarlo. `src` permite exportar solo una parte (un mapa). */
export async function exportText(scope: Scope, src: ExportSource = currentSource()): Promise<string> {
  const images: Record<string, string> = {};
  for (const key of referencedImageKeys(src, scope)) {
    const blob = await get<Blob>(key);
    if (blob) images[key] = await blobToDataUrl(blob);
  }
  return JSON.stringify(buildExport(src, scope, images));
}

export async function exportToFile(scope: Scope): Promise<{ name: string; bytes: number }> {
  const blob = new Blob([await exportText(scope)], { type: "application/json" });
  const name = `batalla-${new Date().toISOString().slice(0, 10)}.dfd.json`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { name, bytes: blob.size };
}

export type ImportMode = "replace-all" | "replace-battle" | "add-maps" | "none";

/**
 * Guarda las imágenes del archivo en IndexedDB con claves nuevas y aplica los datos al estado.
 * `mode` «none» es para archivos que solo traen encuentros o escenas. Los encuentros y las escenas siempre se añaden a los guardados.
 */
export interface LibraryResult { encounters: { added: number; skipped: number }; scenes: { added: number; skipped: number } }

export async function applyImport(parsed: Parsed, mode: ImportMode, withLibrary = false): Promise<LibraryResult> {
  const data: ImportData = parsed.data;
  // Solo se guardan las imágenes que algo de lo elegido va a usar.
  const mapKeys = new Set<string>();
  const portraitKeys = new Set<string>();
  if (mode === "replace-all" || mode === "add-maps") for (const m of data.maps ?? []) if (m.imageKey) mapKeys.add(m.imageKey);
  if (mode === "replace-all" || mode === "replace-battle") for (const c of data.battle?.combatants ?? []) if (c.imageKey) portraitKeys.add(c.imageKey);
  // La imagen de la narración en curso y las de las escenas guardadas también hay que guardarlas (si no, se perdían al importar).
  if ((mode === "replace-all" || mode === "replace-battle") && data.battle?.narration?.imageKey) portraitKeys.add(data.battle.narration.imageKey);
  if (withLibrary) for (const sc of data.scenes ?? []) if (sc.imageKey) portraitKeys.add(sc.imageKey);
  if (withLibrary) {
    for (const e of data.encounters ?? []) {
      for (const c of e.combatants) if (c.imageKey) portraitKeys.add(c.imageKey);
      if (e.map?.imageKey) mapKeys.add(e.map.imageKey);
    }
  }
  const keyMap: Record<string, string> = {};
  for (const [key, url] of Object.entries(parsed.images)) {
    const isMap = mapKeys.has(key);
    if (!isMap && !portraitKeys.has(key)) continue;
    keyMap[key] = await saveImage(dataUrlToBlob(url), isMap ? "map" : "portrait");
  }
  const remapped = remapImageKeys(data, keyMap);
  if (mode !== "none") useBattle.getState().importData(remapped, mode);
  const none = { added: 0, skipped: 0 };
  return {
    encounters: withLibrary && remapped.encounters ? useEncounters.getState().addMany(remapped.encounters) : none,
    scenes: withLibrary && remapped.scenes ? useScenes.getState().addMany(remapped.scenes) : none,
  };
}
