import { request } from "../api/client";
import { ApiError } from "../api/client";
import { normalizeBaseUrl } from "../api/url";
import { normalizeCode, CODE_RE } from "./protocol";

export type EntryState = "espera" | "admitida" | "rechazada";

/** Otro dispositivo (sin sesión): recoge la oferta del DM con el código y deja su respuesta en la web. */
const NOT_FOUND = "Código no válido o caducado. Pídele al DM uno nuevo.";

export function checkJoin(api: string, rawCode: string): { base: string; code: string } {
  const base = normalizeBaseUrl(api), code = normalizeCode(rawCode);
  if (!base) throw new ApiError(0, "La dirección de la web no es válida (usa https://…).");
  if (!CODE_RE.test(code)) throw new ApiError(0, "El código son 8 letras y números (sin 0, 1, O ni I).");
  return { base, code };
}

export async function fetchOffer(api: string, rawCode: string): Promise<string> {
  const { base, code } = checkJoin(api, rawCode);
  const d = (await request(base, `/pair/${code}`, { notFound: NOT_FOUND })) as { offer?: unknown } | null;
  if (!d || typeof d.offer !== "string") throw new ApiError(200, "Respuesta inesperada de la web.");
  return d.offer;
}

export async function postAnswer(api: string, rawCode: string, answer: string): Promise<void> {
  const { base, code } = checkJoin(api, rawCode);
  await request(base, `/pair/${code}/answer`, { method: "POST", body: { answer }, notFound: NOT_FOUND });
}

// ---------------------------------------------------------------------------------- sala de invitación (un enlace para todos)
const ROOM_GONE = "El enlace ya no vale (caducó o el DM lo cerró). Pídele uno nuevo.";
const TICKET_RE = /^[a-f0-9]{16}$/;

/** Jugador: pide entrar a la sala del DM con su nombre. Devuelve el ticket con el que seguir la solicitud. */
export async function requestEntry(api: string, rawCode: string, label: string): Promise<{ base: string; code: string; ticket: string }> {
  const { base, code } = checkJoin(api, rawCode);
  const d = (await request(base, `/room/${code}/join`, { method: "POST", body: { label: label.trim().slice(0, 40) }, notFound: ROOM_GONE })) as { ticket?: unknown } | null;
  if (!d || typeof d.ticket !== "string" || !TICKET_RE.test(d.ticket)) throw new ApiError(200, "Respuesta inesperada de la web.");
  return { base, code, ticket: d.ticket };
}

/** Jugador: ¿ya me admitieron? (con la oferta de conexión cuando sí). */
export async function entryStatus(base: string, code: string, ticket: string): Promise<{ state: EntryState; offer: string | null }> {
  const d = (await request(base, `/room/${code}/requests/${ticket}/status`, { notFound: ROOM_GONE })) as { state?: unknown; offer?: unknown } | null;
  const state: EntryState = d?.state === "admitida" || d?.state === "rechazada" ? d.state : "espera";
  return { state, offer: typeof d?.offer === "string" ? d.offer : null };
}

/** Jugador: deja su respuesta de conexión. */
export async function postEntryAnswer(base: string, code: string, ticket: string, answer: string): Promise<void> {
  await request(base, `/room/${code}/requests/${ticket}/answer`, { method: "POST", body: { answer }, notFound: ROOM_GONE });
}

