import { MATERIALS, matOf } from "./terrain";
import { drawTerrain } from "./terrainDraw";
import { emptyTerrain } from "./terrain";

const cache = new Map<number, string>();
/**
 * Vista previa de un material para la paleta (imagen en data URL, en caché): un trozo del suelo y, si es de los de bordes suaves
 * («autotile»), una mancha de 3×3 con sus esquinas redondeadas sobre un suelo de piedra.
 */
export function matPreview(id: number): string {
  const hit = cache.get(id); if (hit) return hit;
  const mt = matOf(id);
  const t = emptyTerrain(3, 3, mt.smooth ? 1 : id, 0);
  if (mt.smooth) { t.mat[4] = id; t.mat[1] = id; t.mat[7] = id; }  // una cruz: se ven los cuatro brazos y las esquinas interiores
  if (mt.smooth) { t.mat[3] = id; t.mat[5] = id; }
  const cv = drawTerrain(t, 3, 3, 40, { shading: false });
  let url = "";
  try { url = cv.toDataURL("image/png"); } catch { url = ""; }
  cache.set(id, url);
  return url || `data:image/gif;base64,R0lGODlhAQABAAAAACw=`;
}
export const PALETTE_IDS = MATERIALS.filter((m) => m.id !== 0).map((m) => m.id);
