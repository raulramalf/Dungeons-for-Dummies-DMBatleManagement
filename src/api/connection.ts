import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ApiError, request } from "./client";
import { parseBestiary, parseCampaign, parseCampaignList } from "./parse";
import type { WebCampaign, WebCampaignSummary, WebEnemy } from "./types";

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
async function authed<T>(fn: (baseUrl: string, token: string) => Promise<T>): Promise<T> {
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

export async function logout(): Promise<void> {
  const s = useWeb.getState();
  // Se revoca el token en la web (si hay red) y, pase lo que pase, se olvida en este dispositivo.
  try { if (s.token) await request(s.baseUrl, "/logout", { method: "POST", token: s.token }); } catch { /* sin red: igualmente se desconecta */ }
  useWeb.getState().disconnect();
}

export const fetchBestiary = (): Promise<WebEnemy[]> => authed(async (b, t) => parseBestiary(await request(b, "/bestiario", { token: t })));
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
