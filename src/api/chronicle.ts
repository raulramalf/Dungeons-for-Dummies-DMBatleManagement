import type { Combatant, LogEntry, Narration } from "../state/types";

const KIND = { pc: "jugador", ally: "aliado", enemy: "enemigo" } as const;

export interface ChronicleSource {
  combatants: Combatant[];
  log: LogEntry[];
  round: number;
  started: boolean;
  narration: Narration;
}

/**
 * Texto de la crónica del combate para el resumen de la sesión en la web: escena, qué pasó ronda a ronda
 * (el registro se guarda del más nuevo al más antiguo, aquí se invierte) y cómo termina cada combatiente.
 */
export function buildChronicle(s: ChronicleSource): string {
  const out: string[] = [];
  const { title, text } = s.narration;
  if (title.trim() || text.trim()) {
    out.push(`Escena${title.trim() ? `: ${title.trim()}` : ""}`);
    if (text.trim()) out.push(text.trim());
    out.push("");
  }

  const rounds = s.started ? s.round : 0;
  out.push(rounds > 0 ? `Combate · ${rounds} ${rounds === 1 ? "ronda" : "rondas"}` : "Combate");

  const chrono = [...s.log].reverse();
  const byRound = new Map<number, string[]>();
  for (const l of chrono) byRound.set(l.round, [...(byRound.get(l.round) ?? []), l.text]);
  for (const [round, lines] of [...byRound].sort((a, b) => a[0] - b[0])) {
    out.push("", `Ronda ${round}`, ...lines.map((t) => `- ${t}`));
  }

  if (s.combatants.length > 0) {
    out.push("", "Estado final");
    for (const c of s.combatants) {
      const estado = c.hp <= 0 ? "caído" : `${c.hp}/${c.maxHp} PV`;
      const cond = c.conditions.length > 0 ? ` · ${c.conditions.join(", ")}` : "";
      out.push(`- ${c.name} (${KIND[c.kind]}): ${estado}${cond}`);
    }
  }
  return out.join("\n");
}
