import type { Combatant, MapDef, Unit } from "./types";

/** Lo que un combatiente ya ha gastado en su turno (reglas 2024). */
export interface TurnUse {
  action: boolean;
  bonus: boolean;
  reaction: boolean;
  /** Distancia recorrida este turno, en pies. */
  moved: number;
  /** Ha usado Correr: dobla el movimiento. */
  dash: boolean;
  /** Ha usado Destrabarse: su movimiento no provoca ataques de oportunidad este turno. */
  disengaged?: boolean;
  /** Última acción usada (para mostrarla). */
  last?: string;
}

export const FRESH_TURN: TurnUse = { action: false, bonus: false, reaction: false, moved: 0, dash: false };
export const DEFAULT_SPEED = 30;

export const turnOf = (c: Combatant): TurnUse => c.turn ?? FRESH_TURN;
export const speedOf = (c: Combatant): number => c.speed ?? DEFAULT_SPEED;
/** Movimiento total disponible este turno, en pies. */
export const moveBudget = (c: Combatant): number => {
  const base = Math.max(0, speedOf(c) - 5 * (c.exhaustion ?? 0));
  const stuck = c.conditions.some((k) => ["Agarrado", "Restringido", "Paralizado", "Petrificado", "Inconsciente"].includes(k));
  return stuck ? 0 : base * (turnOf(c).dash ? 2 : 1);
};
export const moveLeft = (c: Combatant): number => Math.max(0, moveBudget(c) - turnOf(c).moved);

/** Pies ↔ unidades del mapa (5 pies = 1,5 m). */
export const toFeet = (v: number, unit: Unit) => (unit === "m" ? (v / 1.5) * 5 : v);
export const fromFeet = (ft: number, unit: Unit) => (unit === "m" ? (ft / 5) * 1.5 : ft);
export const fmtDist = (ft: number, unit: Unit) => {
  const v = fromFeet(ft, unit);
  return `${Math.round(v * 10) / 10} ${unit === "m" ? "m" : "pies"}`;
};

/** Pies entre dos puntos (fracciones del mapa), contando casillas como en la regla de 2024 (diagonal = 1 casilla). */
export function stepFeet(map: Pick<MapDef, "cols" | "rows" | "cellDist" | "unit">, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = Math.abs(Math.floor(b.x * map.cols) - Math.floor(a.x * map.cols));
  const dy = Math.abs(Math.floor(b.y * map.rows) - Math.floor(a.y * map.rows));
  return toFeet(Math.max(dx, dy) * map.cellDist, map.unit);
}

/** Acciones estándar del Reglamento del jugador (2024). */
export const STANDARD_ACTIONS: { id: string; label: string; hint: string }[] = [
  { id: "attack", label: "Atacar", hint: "Un ataque con arma o sin armas (o más con Ataque adicional)." },
  { id: "magic", label: "Magia", hint: "Lanzar un conjuro o usar un objeto mágico o rasgo mágico." },
  { id: "dash", label: "Correr", hint: "Gana movimiento extra igual a su velocidad este turno." },
  { id: "disengage", label: "Destrabarse", hint: "Su movimiento no provoca ataques de oportunidad este turno." },
  { id: "dodge", label: "Esquivar", hint: "Hasta su próximo turno, los ataques contra él tienen desventaja y sus salvaciones de Destreza ventaja." },
  { id: "help", label: "Ayudar", hint: "Da ventaja a un aliado en su siguiente prueba o ataque contra un enemigo cercano." },
  { id: "hide", label: "Esconderse", hint: "Prueba de Destreza (Sigilo) CD 15 estando oculto a la vista." },
  { id: "influence", label: "Influir", hint: "Prueba de Carisma o Sabiduría para cambiar la actitud de una criatura." },
  { id: "search", label: "Buscar", hint: "Prueba de Sabiduría (Percepción, Perspicacia, Medicina o Supervivencia)." },
  { id: "study", label: "Estudiar", hint: "Prueba de Inteligencia (Arcanos, Historia, Investigación, Naturaleza o Religión)." },
  { id: "utilize", label: "Usar objeto", hint: "Usar un objeto no mágico: abrir una puerta, beber una poción…" },
  { id: "ready", label: "Preparar", hint: "Prepara una acción para un desencadenante; la usa con su reacción." },
];
