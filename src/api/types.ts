/** Respuestas de la API v1 de la web, ya saneadas (ver parse.ts). */
export interface WebEnemy {
  id: number; nombre: string; tipo: string; cr: string;
  pg: number; ca: number; iniciativa: number;
  esBoss: boolean; imagenUrl: string | null;
  /** Solo en enemigos asignados a una campaña. */
  notasDm?: string | null;
  ficha?: { t: string; x: string }[];
}
export interface WebCharacter {
  id: number; nombre: string; clase: string; raza: string; nivel: number;
  pgActuales: number; pgMaximos: number; pgTemporales: number; ca: number; iniciativa: number;
  avatarUrl: string | null;
  /** Campaña (que dirige el DM) a la que pertenece, si procede: permite devolverle los PG. */
  campanaId?: number | null;
  ficha?: { t: string; x: string }[];
}
export interface WebSession { id: number; numero: number; titulo: string; estado: string }
export interface WebCampaignSummary { id: number; nombre: string; estado: string; personajes: number; enemigos: number; sesiones: number }
export interface WebCampaign { id: number; nombre: string; personajes: WebCharacter[]; enemigos: WebEnemy[]; sesiones: WebSession[] }
