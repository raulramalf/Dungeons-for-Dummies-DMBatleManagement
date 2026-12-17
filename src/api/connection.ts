import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ApiError, request } from "./client";
import { parseBestiary, parseCampaign, parseCampaignList, parseCharacters } from "./parse";
import type { WebCampaign, WebCampaignSummary, WebCharacter, WebEnemy } from "./types";

/**
 * Conexión con la web. El token vive solo en este dispositivo (nunca en los archivos de exportación)
 * y la contraseña no se guarda en ningún sitio.
 */
interface WebState {
  baseUrl: string;
  token: string | null;
  expira: string | null;
  usuario: string | null;
  lastCampaignId: number | null;
  connect(c: { baseUrl: string; token: string; expira: string; usuario: string }): void;
  disconnect(): void;
  setLastCampaign(id: number | null): void;
}

export const useWeb = create<WebState>()(
  persist(
    (set) => ({
      baseUrl: "", token: null, expira: null, usuario: null, lastCampaignId: null,
      connect: (c) => set({ ...c }),
      disconnect: () => set({ token: null, expira: null, usuario: null }),
      setLastCampaign: (lastCampaignId) => set({ lastCampaignId }),
    }),
    { name: "dfd-web-v1", version: 1 },
  ),
);

export const isConnected = (s: Pick<WebState, "token" | "expira">) =>
  !!s.token && (!s.expira || new Date(s.expira).getTime() > Date.now());

/** Llamada autenticada: si la web responde 401 (token revocado o caducado) se desconecta sola. */
export async function authed<T>(fn: (baseUrl: string, token: string) => Promise<T>): Promise<T> {
  const s = useWeb.getState();
  if (!isConnected(s) || !s.token) {
    useWeb.getState().disconnect();
    throw new ApiError(401, "No estás conectado a la web.");
  }
  try {
    return await fn(s.baseUrl, s.token);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) useWeb.getState().disconnect();
    throw e;
  }
}

export async function login(baseUrl: string, email: string, password: string): Promise<string> {
  const data = await request(baseUrl, "/login", { method: "POST", body: { email, password, device_name: "Gestor de batalla" } });
  const d = data as { token?: unknown; expira?: unknown; usuario?: { nombre?: unknown } } | null;
  if (!d || typeof d.token !== "string" || typeof d.expira !== "string") throw new ApiError(200, "Respuesta inesperada de la web.");
  const usuario = typeof d.usuario?.nombre === "string" ? d.usuario.nombre.slice(0, 60) : "DM";
  useWeb.getState().connect({ baseUrl, token: d.token, expira: d.expira, usuario });
  return usuario;
}

/** Prueba cada ruta que usa la importación y dice qué responde (para saber qué falla sin adivinar). */
export interface ProbeRow { path: string; status: number; ms: number; ok: boolean; text: string }
export async function diagnose(): Promise<ProbeRow[]> {
  const s = useWeb.getState();
  if (!isConnected(s) || !s.token) throw new ApiError(401, "No estás conectado a la web.");
  const rows: ProbeRow[] = [];
  for (const path of ["/bestiario", "/personajes", "/campanas"]) {
    const t0 = performance.now();
    try {
      await request(s.baseUrl, path, { token: s.token });
      rows.push({ path, status: 200, ms: Math.round(performance.now() - t0), ok: true, text: "Responde bien" });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "Error inesperado");
      rows.push({ path, status: err.status, ms: Math.round(performance.now() - t0), ok: false, text: err.message });
    }
  }
  return rows;
}

export async function logout(): Promise<void> {
  const s = useWeb.getState();
  // Se revoca el token en la web (si hay red) y, pase lo que pase, se olvida en este dispositivo.
  try { if (s.token) await request(s.baseUrl, "/logout", { method: "POST", token: s.token }); } catch { /* sin red: igualmente se desconecta */ }
  useWeb.getState().disconnect();
}

export const fetchBestiary = (): Promise<WebEnemy[]> => authed(async (b, t) => parseBestiary(await request(b, "/bestiario", { token: t })));
export const fetchCharacters = (): Promise<WebCharacter[]> => authed(async (b, t) => parseCharacters(await request(b, "/personajes", { token: t })));
export const fetchCampaigns = (): Promise<WebCampaignSummary[]> => authed(async (b, t) => parseCampaignList(await request(b, "/campanas", { token: t })));
export const fetchCampaign = (id: number): Promise<WebCampaign> => authed(async (b, t) => {
  const c = parseCampaign(await request(b, `/campanas/${id}`, { token: t }));
  if (!c) throw new ApiError(200, "Respuesta inesperada de la web.");
  return c;
});

export interface SessionResult { id: number; numero: number; titulo: string }
const parseSessionResult = (d: unknown): SessionResult => {
  const r = (d ?? {}) as Record<string, unknown>;
  return { id: Number(r.id) || 0, numero: Number(r.numero_sesion) || 0, titulo: typeof r.titulo === "string" ? r.titulo : "Sesión" };
};

export const createSession = (campaignId: number, p: { titulo?: string; resumen: string; duracion_minutos?: number }) =>
  authed(async (b, t) => parseSessionResult(await request(b, `/campanas/${campaignId}/sesiones`, { method: "POST", token: t, body: p })));

export const appendChronicle = (campaignId: number, sessionId: number, p: { texto: string; duracion_minutos?: number }) =>
  authed(async (b, t) => parseSessionResult(await request(b, `/campanas/${campaignId}/sesiones/${sessionId}/cronica`, { method: "POST", token: t, body: { ...p, modo: "anexar" } })));

export interface HpChange { id: number; antes: { pg: number; temporales: number }; despues: { pg: number; temporales: number } }
export interface HpResult { cambios: HpChange[]; sinFicha: number[] }

const pgPair = (d: unknown) => {
  const r = (d ?? {}) as Record<string, unknown>;
  return { pg: Number(r.pg_actuales) || 0, temporales: Number(r.pg_temporales) || 0 };
};

/** Escribe en la ficha web los PG finales (todo o nada: si la web rechaza uno, no guarda ninguno). */
export const pushHp = (campaignId: number, personajes: { id: number; pg_actuales: number; pg_temporales: number }[]): Promise<HpResult> =>
  authed(async (b, t) => {
    const d = (await request(b, `/campanas/${campaignId}/personajes/pg`, { method: "PUT", token: t, body: { personajes } })) as Record<string, unknown> | null;
    const cambios = Array.isArray(d?.cambios) ? (d.cambios as Record<string, unknown>[]).map((c) => ({ id: Number(c.id) || 0, antes: pgPair(c.antes), despues: pgPair(c.despues) })) : [];
    const sinFicha = Array.isArray(d?.sin_ficha) ? (d.sin_ficha as unknown[]).map(Number).filter(Boolean) : [];
    return { cambios, sinFicha };
  });

/** DM: crea un código de emparejamiento con la oferta de conexión; el otro dispositivo lo teclea para unirse. */
export const createPairing = (offer: string) =>
  authed(async (b, t) => {
    const d = (await request(b, "/pair", { method: "POST", token: t, body: { offer } })) as { code?: unknown; expires_in?: unknown } | null;
    if (!d || typeof d.code !== "string") throw new ApiError(200, "Respuesta inesperada de la web.");
    return { code: d.code, expiresIn: Number(d.expires_in) || 600, baseUrl: b };
  });

/** DM: la respuesta del otro dispositivo, o null si aún no ha llegado. */
export const pairingAnswer = (code: string): Promise<string | null> =>
  authed(async (b, t) => {
    const d = (await request(b, `/pair/${encodeURIComponent(code)}/answer`, { token: t, notFound: "El código caducó. Crea uno nuevo." })) as { answer?: unknown } | null;
    return typeof d?.answer === "string" ? d.answer : null;
  });

// ------------------------------------------------------------------------------ sala de invitación (el DM)
export interface RoomRequest { ticket: string; label: string; state: "espera" | "admitida" | "rechazada"; answer: string | null }

/** DM: abre una sala de invitación (un enlace para todos los jugadores). */
export const createRoom = () =>
  authed(async (b, t) => {
    const d = (await request(b, "/room", { method: "POST", token: t })) as { code?: unknown; expires_in?: unknown } | null;
    if (!d || typeof d.code !== "string") throw new ApiError(200, "Respuesta inesperada de la web.");
    return { code: d.code, baseUrl: b };
  });

export const closeRoom = (code: string) =>
  authed(async (b, t) => { await request(b, `/room/${encodeURIComponent(code)}`, { method: "DELETE", token: t }); });

/** DM: quién quiere entrar y qué respuestas hay por recoger. */
export const roomRequests = (code: string): Promise<RoomRequest[]> =>
  authed(async (b, t) => {
    const d = (await request(b, `/room/${encodeURIComponent(code)}/requests`, { token: t, notFound: "El enlace caducó. Crea uno nuevo." })) as { solicitudes?: unknown } | null;
    const list = Array.isArray(d?.solicitudes) ? (d!.solicitudes as Record<string, unknown>[]) : [];
    return list.flatMap((r) => typeof r?.ticket === "string" && /^[a-f0-9]{16}$/.test(r.ticket) ? [{
      ticket: r.ticket,
      label: typeof r.label === "string" ? r.label.slice(0, 40) : "Jugador",
      state: (r.state === "admitida" || r.state === "rechazada" ? r.state : "espera") as RoomRequest["state"],
      answer: typeof r.answer === "string" ? r.answer : null,
    }] : []);
  });

export const roomDecide = (code: string, ticket: string, body: { admit: boolean; offer?: string }) =>
  authed(async (b, t) => { await request(b, `/room/${encodeURIComponent(code)}/requests/${ticket}`, { method: "PUT", token: t, body, notFound: "La solicitud caducó." }); });

export const roomDiscard = (code: string, ticket: string) =>
  authed(async (b, t) => { await request(b, `/room/${encodeURIComponent(code)}/requests/${ticket}`, { method: "DELETE", token: t }); });

