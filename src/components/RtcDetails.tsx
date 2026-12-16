import { useState } from "react";
import { useRtcLog } from "../remote/rtc";

/** Pasos y estados de la conexión, para saber por qué no conecta (y poder copiarlos y enseñárselos al DM). */
export function RtcDetails({ title = "Detalles técnicos" }: { title?: string }) {
  const lines = useRtcLog((s) => s.lines);
  const [copied, setCopied] = useState(false);
  if (lines.length === 0) return null;
  const copy = async () => { try { await navigator.clipboard.writeText(lines.join("\n")); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* sin portapapeles: se puede seleccionar a mano */ } };
  return (
    <details className="rtc-details">
      <summary>{title}</summary>
      <pre tabIndex={0}>{lines.join("\n")}</pre>
      <button type="button" className="btn" onClick={copy}>{copied ? "Copiado" : "Copiar"}</button>
    </details>
  );
}
