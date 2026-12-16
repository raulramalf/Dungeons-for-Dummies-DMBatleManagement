import { useSketch, type Stroke } from "../state/sketch";

const pts = (p: number[]) => { const o: string[] = []; for (let i = 0; i + 1 < p.length; i += 2) o.push(`${p[i]},${p[i + 1]}`); return o.join(" "); };

/** Los dibujos a pincel del mapa (y el trazo que se está haciendo). Va encima del mapa y debajo de la niebla y las fichas. */
export function SketchLayer({ mapId, live }: { mapId: string; live: { pts: number[]; color: string; w: number } | null }) {
  const strokes = useSketch((s) => s.strokes);
  const mine = strokes.filter((s) => s.mapId === mapId);
  if (mine.length === 0 && !live) return null;
  const one = (s: Pick<Stroke, "pts" | "color" | "w">, key: string) => (
    <polyline key={key} points={pts(s.pts.length === 2 ? [...s.pts, ...s.pts] : s.pts)} fill="none" stroke={s.color} strokeWidth={s.w}
      strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" opacity={0.92} />
  );
  return (
    <svg className="sketch" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
      {mine.map((s) => one(s, s.id))}
      {live && one(live, "live")}
    </svg>
  );
}
