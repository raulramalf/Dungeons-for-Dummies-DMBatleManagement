import { useEffect, useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "min" | "max" | "step" | "type"> & {
  value: number;
  /** Se llama con un número válido (ya limitado a min/max) cada vez que lo escrito lo es. */
  onValue: (n: number) => void;
  min?: number; max?: number; step?: number;
  /** Solo enteros. */
  int?: boolean;
};

/**
 * Campo numérico que se puede vaciar mientras se escribe (un `type="number"` controlado con `Number(...) || 0` devuelve el 0 al borrar y no deja
 * teclear «5» sin antes quitarlo). El texto se guarda aparte; el valor real solo cambia cuando lo escrito es un número, y al salir se corrige.
 */
export function NumInput({ value, onValue, min, max, step, int, onBlur, ...rest }: Props) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft((d) => (d.trim() !== "" && Number(d) === value ? d : String(value))); }, [value]);

  const clamp = (n: number) => {
    let v = int ? Math.round(n) : n;
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    return v;
  };
  const parsed = (s: string): number | null => { const t = s.trim().replace(",", "."); if (t === "" || t === "-" || t === "." ) return null; const n = Number(t); return Number.isFinite(n) ? n : null; };

  return (
    <input
      {...rest} type="number" min={min} max={max} step={step} value={draft}
      onChange={(e) => {
        const raw = e.target.value; setDraft(raw);
        const n = parsed(raw); if (n !== null) { const v = clamp(n); if (v !== value) onValue(v); }
      }}
      onBlur={(e) => {
        const n = parsed(draft); setDraft(String(n === null ? value : clamp(n)));
        onBlur?.(e);
      }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); rest.onKeyDown?.(e); }}
    />
  );
}
