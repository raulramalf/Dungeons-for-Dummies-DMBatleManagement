import { create } from "zustand";
import { ApiError, request } from "./client";
import { useWeb } from "./connection";
import { DEFAULT_WEB } from "./url";

/**
 * Entrar a la app desde una campaña de la web: el botón «Abrir en el Gestor de batalla» abre la app con
 * `#lanzar=<código de un solo uso>&campana=<id>`. Es la única forma de iniciar sesión en la app.
 */
export interface LaunchParams { codigo: string; campanaId: number | null }

export function readLaunchHash(hash: string): LaunchParams | null {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const codigo = q.get("lanzar") ?? "";
  if (!/^[A-Za-z0-9]{48}$/.test(codigo)) return null;
  const id = Number(q.get("campana"));
  return { codigo, campanaId: Number.isInteger(id) && id > 0 ? id : null };
}

/** La dirección de la web donde están tus campañas (para el botón de la pantalla de acceso). */
export const campaignsUrl = () => `${useWeb.getState().baseUrl || DEFAULT_WEB}/campanyas`;

interface LaunchState {
  status: "idle" | "busy" | "error";
  error: string | null;
  /** La campaña desde la que se abrió la app: la biblioteca abre (o crea) su carpeta. */
  campaign: { id: number; nombre: string } | null;
  clearCampaign(): void;
}
export const useLaunch = create<LaunchState>()((set) => ({
  status: "idle", error: null, campaign: null,
  clearCampaign: () => set({ campaign: null }),
}));

/** Canjea el código por la sesión. Se quita de la URL al momento para que no quede en el historial. */
export async function launchFromHash(baseUrl = DEFAULT_WEB): Promise<boolean> {
  const p = typeof location !== "undefined" ? readLaunchHash(location.hash) : null;
  if (!p) return false;
  history.replaceState(null, "", location.pathname + location.search);
  useLaunch.setState({ status: "busy", error: null });
  try {
    const data = await request(baseUrl, "/lanzar", { method: "POST", body: { codigo: p.codigo } });
    const d = data as { token?: unknown; expira?: unknown; usuario?: { nombre?: unknown }; campana?: { id?: unknown; nombre?: unknown } } | null;
    if (!d || typeof d.token !== "string" || typeof d.expira !== "string") throw new ApiError(200, "Respuesta inesperada de la web.");
    const usuario = typeof d.usuario?.nombre === "string" ? d.usuario.nombre.slice(0, 60) : "DM";
    useWeb.getState().connect({ baseUrl, token: d.token, expira: d.expira, usuario });
    const id = typeof d.campana?.id === "number" ? d.campana.id : p.campanaId;
    const nombre = typeof d.campana?.nombre === "string" ? d.campana.nombre.slice(0, 80) : "Campaña";
    if (id) useWeb.getState().setLastCampaign(id);
    useLaunch.setState({ status: "idle", campaign: id ? { id, nombre } : null });
    return true;
  } catch (e) {
    const msg = e instanceof ApiError && e.status === 401
      ? "Este acceso ya se usó o ha caducado (dura 2 minutos). Vuelve a pulsar «Abrir en el Gestor de batalla» en tu campaña."
      : e instanceof Error ? e.message : "No se pudo conectar con la web.";
    useLaunch.setState({ status: "error", error: msg });
    return false;
  }
}
