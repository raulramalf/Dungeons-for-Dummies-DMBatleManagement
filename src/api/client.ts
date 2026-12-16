export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

interface Options { method?: "GET" | "POST" | "PUT" | "DELETE"; token?: string | null; body?: unknown; timeoutMs?: number; /** Mensaje propio para un 404 (cuando «no encontrado» no habla de campañas). */ notFound?: string }

const TIMEOUT = 20_000;

/** Petición a la API v1 de la web. Traduce los fallos a mensajes en español que el DM entiende. */
export async function request(baseUrl: string, path: string, opts: Options = {}): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? TIMEOUT);
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/v1${path}`, {
      method: opts.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: "omit", // la API va con token; nunca se envían cookies de la web
      signal: ctl.signal,
    });
  } catch (e) {
    const timedOut = e instanceof DOMException && e.name === "AbortError";
    throw new ApiError(0, timedOut
      ? "La web tarda demasiado en responder."
      : "No se pudo conectar con la web. Revisa la conexión y la dirección (y que la web permita esta app).");
  } finally {
    clearTimeout(timer);
  }

  let data: unknown = null;
  try { data = await res.json(); } catch { /* respuesta sin JSON */ }

  if (res.ok) return data;
  const msg = (data && typeof data === "object" && "message" in data && typeof (data as { message: unknown }).message === "string")
    ? (data as { message: string }).message : "";
  switch (res.status) {
    case 401: throw new ApiError(401, msg || "La sesión con la web ha caducado. Vuelve a conectar.");
    case 404: throw new ApiError(404, opts.notFound ?? "No se encontró en la web (¿es tu campaña?).");
    case 422: throw new ApiError(422, firstValidationError(data) || msg || "La web rechazó los datos.");
    case 429: throw new ApiError(429, "Demasiados intentos. Espera un minuto.");
    default: throw new ApiError(res.status, res.status >= 500
      ? `La web tuvo un error (HTTP ${res.status}) al pedir ${path}.${msg ? ` Detalle: ${msg.slice(0, 160)}` : ""} Si se repite, mira el registro de la web (en Vercel, «Logs») para esa ruta.`
      : msg || `Error ${res.status}.`);
  }
}

function firstValidationError(data: unknown): string {
  if (!data || typeof data !== "object" || !("errors" in data)) return "";
  const errors = (data as { errors: unknown }).errors;
  if (!errors || typeof errors !== "object") return "";
  const first = Object.values(errors as Record<string, unknown>)[0];
  return Array.isArray(first) && typeof first[0] === "string" ? first[0] : "";
}
