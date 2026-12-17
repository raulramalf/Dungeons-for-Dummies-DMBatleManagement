/**
 * Normaliza la dirección de la web: exige https (http solo para localhost, para desarrollo) y se queda con
 * el origen (sin ruta ni parámetros). Devuelve null si no es válida.
 */
export function normalizeBaseUrl(input: string): string | null {
  let raw = input.trim();
  if (!raw) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null;
  if (u.username || u.password) return null;
  return u.origin;
}

/**
 * Resuelve la URL de una imagen que envía el servidor y solo la acepta si es http(s).
 * (Defensa en profundidad: nunca se siguen esquemas como javascript: o data:.)
 */
export function resolveImageUrl(baseUrl: string, value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value, baseUrl);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch { return null; }
}

/** La web de Dungeons for Dummies (se puede cambiar al entrar). */
export const DEFAULT_WEB = "https://dungeons-for-dummies.vercel.app";
