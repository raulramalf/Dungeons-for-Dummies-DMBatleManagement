export function HpBar({ hp, maxHp, tempHp }: { hp: number; maxHp: number; tempHp: number }) {
  const pct = maxHp > 0 ? Math.round((hp / maxHp) * 100) : 0;
  const tone = pct > 50 ? "ok" : pct > 25 ? "warn" : "bad";
  return (
    <div className="hpbar" role="progressbar" aria-valuemin={0} aria-valuemax={maxHp} aria-valuenow={hp}>
      <div className={`hpbar-fill ${tone}`} style={{ width: `${pct}%` }} />
      <span className="hpbar-text num">
        {hp}/{maxHp}{tempHp > 0 && <em> +{tempHp}</em>}
      </span>
    </div>
  );
}
