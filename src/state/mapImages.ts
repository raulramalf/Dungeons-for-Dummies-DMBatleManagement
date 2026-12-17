import { deleteImage } from "./images";
import { useBattle } from "./store";
import { useEncounters } from "./encounters";
import { useScenes } from "./scenes";

/**
 * Borra de IndexedDB las imágenes de mapas eliminados, salvo las que aún usa algo:
 * otro mapa, un encuentro guardado con mapa o una escena.
 */
export function releaseMapImages(keys: (string | null | undefined)[]) {
  const used = new Set<string>();
  for (const m of useBattle.getState().maps) if (m.imageKey) used.add(m.imageKey);
  for (const e of useEncounters.getState().encounters) if (e.map?.imageKey) used.add(e.map.imageKey);
  for (const s of useScenes.getState().scenes) if (s.imageKey) used.add(s.imageKey);
  for (const k of new Set(keys)) if (k && !used.has(k)) void deleteImage(k);
}
