import { useLayoutEffect, useRef } from "react";
import { TerrainCanvas } from "../state/terrainDraw";
import { useSettings } from "../state/settings";
import { useTiles, useTilesReady } from "../state/customTiles";
import { customRevision } from "../state/terrain";
import type { Terrain } from "../state/types";

/**
 * Terreno editable dibujado en un lienzo vivo (el de `TerrainCanvas`): al editar solo se repintan las casillas que cambian,
 * sin generar una imagen nueva del mapa entero en cada trazo.
 */
export function TerrainLayer({ terrain, cols, rows, overlay = false, hideBarriers = false, className }: { terrain: Terrain; cols: number; rows: number; overlay?: boolean; hideBarriers?: boolean; className: string }) {
  const host = useRef<HTMLDivElement>(null);
  const tc = useRef<TerrainCanvas | null>(null);
  const numbers = useSettings((s) => s.heightNumbers);
  // Más píxeles por casilla cuanto más pequeño es el mapa (así el zoom no pixela); el lado del lienzo no pasa de ~3000 px.
  useTiles((s) => s.tiles); useTilesReady((s) => s.n);   // al subir o quitar tiles, o cuando acaban de cargar sus imágenes, se repinta
  const rev = customRevision();
  const px = Math.max(10, Math.min(64, Math.floor(3000 / Math.max(cols, rows))));
  useLayoutEffect(() => {
    const el = host.current; if (!el) return;
    if (!tc.current) { tc.current = new TerrainCanvas(); const cv = tc.current.canvas; cv.className = "terrain-cv"; cv.setAttribute("aria-hidden", "true"); }
    tc.current.update(terrain, cols, rows, px, { numbers, overlay, hideBarriers });
    if (tc.current.canvas.parentElement !== el) el.replaceChildren(tc.current.canvas);
  }, [terrain, cols, rows, px, numbers, overlay, hideBarriers, rev]);
  return <div ref={host} className={className} aria-hidden />;
}
