import { request } from "../api/client";
import { ApiError } from "../api/client";
import { normalizeBaseUrl } from "../api/url";
import { normalizeCode, CODE_RE } from "./protocol";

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
