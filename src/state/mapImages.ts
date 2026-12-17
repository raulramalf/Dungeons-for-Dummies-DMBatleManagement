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
  // Por seguridad, nunca se borra un retrato que use un combatiente o un encuentro guardado.
  for (const c of useBattle.getState().combatants) if (c.imageKey) used.add(c.imageKey);
  for (const e of useEncounters.getState().encounters) for (const c of e.combatants) if (c.imageKey) used.add(c.imageKey);
  const nk = useBattle.getState().narration.imageKey; if (nk) used.add(nk);
  for (const k of new Set(keys)) if (k && !used.has(k)) void deleteImage(k);
}
