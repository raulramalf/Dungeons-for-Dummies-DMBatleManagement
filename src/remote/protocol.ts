import type { Combatant, MapDef } from "../state/types";

/**
 * Protocolo entre la consola del DM y otro dispositivo (la tele, un portátil): puro, sin red, para poder probarlo.
 * Lo que sale hacia el otro dispositivo va filtrado: allí no llegan los PG ni la CA de los enemigos, ni lo oculto.
 */
export type Raw = Record<string, unknown>;

/** Claves del estado de la batalla que nunca viajan (deshacer, registro y la disposición de paneles del DM). */
const SKIP = new Set(["past", "log", "modules"]);

/** Datos de la batalla sin funciones ni lo que solo le sirve al DM. */
export function rawSnapshot(state: Raw): Raw {
  const out: Raw = {};
  for (const [k, v] of Object.entries(state)) if (typeof v !== "function" && !SKIP.has(k)) out[k] = v;
  return out;
}

/** Un enemigo solo deja ver si está en pie; lo que no se ha revelado va como «???» y sin retrato. */
export function filterCombatant(c: Combatant): Combatant {
  // La ficha (ataques, rasgos) y el vínculo con la web son del DM: no salen de su dispositivo.
  let out: Combatant = c.web || c.sheet ? { ...c, web: null, sheet: undefined } : c;
  if (c.kind === "enemy") out = { ...out, hp: c.hp > 0 ? 1 : 0, maxHp: 1, tempHp: 0, ac: 0 };
  if (!c.revealed) out = { ...out, name: "???", imageKey: null, imageUrl: undefined };
  return out;
}

/** Los objetos ocultos del mapa no salen del dispositivo del DM. */
export function filterMap(m: MapDef): MapDef {
  const fs = m.features;
  if (!fs || !fs.some((f) => f.hidden)) return m;
  return { ...m, features: fs.filter((f) => !f.hidden) };
}

/** Lo último enviado a un dispositivo, para mandar solo lo que cambia. */
export interface Last { keys: Map<string, unknown>; maps: Map<string, MapDef>; order: string[] | null; hid?: { cs?: unknown; vis?: Combatant[]; toksIn?: unknown; toksFor?: unknown; toksOut?: unknown[] } }
export const newLast = (): Last => ({ keys: new Map(), maps: new Map(), order: null });

export interface Patch { set?: Raw; maps?: { order: string[]; put: Record<string, MapDef> } }

/**
 * Lo oculto a los jugadores no sale del dispositivo del DM: ni el combatiente, ni su ficha en el mapa, ni su hueco en la lista.
 * El turno se traduce al orden que ve el otro dispositivo (si le toca a alguien oculto, no se marca a nadie).
 * Los arrays se reutilizan mientras no cambien, para que la comparación por identidad siga funcionando.
 */
export function hideHidden(raw: Raw, last: Last): Raw {
  const cs = raw.combatants;
  if (!Array.isArray(cs)) return raw;
  const all = cs as Combatant[];
  if (!all.some((c) => c.hidden)) return raw;
  const h = (last.hid ??= {});
  if (h.cs !== cs) { h.cs = cs; h.vis = all.filter((c) => !c.hidden); h.toksOut = undefined; }
  const vis = h.vis as Combatant[];
  const out: Raw = { ...raw, combatants: vis };
  const toks = raw.tokens;
  if (Array.isArray(toks)) {
    if (h.toksIn !== toks || h.toksFor !== cs || !h.toksOut) {
      const hid = new Set(all.filter((c) => c.hidden).map((c) => c.id));
      h.toksIn = toks; h.toksFor = cs; h.toksOut = (toks as { combatantId?: string }[]).filter((t) => !hid.has(t.combatantId ?? ""));
    }
    out.tokens = h.toksOut;
  }
  if (typeof raw.turnIndex === "number") {
    const cur = all[raw.turnIndex];
    out.turnIndex = cur && !cur.hidden ? vis.indexOf(cur) : -1;
  }
  return out;
}

/** Lo que ha cambiado desde `last` (que se actualiza), filtrado. Sin cambios devuelve null. La primera vez lo manda todo. */
export function diffState(rawIn: Raw, last: Last): Patch | null {
  const raw = hideHidden(rawIn, last);
  const set: Raw = {};
  let any = false;
  let mapsPatch: Patch["maps"];
  for (const [k, v] of Object.entries(raw)) {
    if (k === "maps" && Array.isArray(v)) {
      const maps = v as MapDef[], order = maps.map((m) => m.id), put: Record<string, MapDef> = {};
      let changed = !last.order || last.order.length !== order.length || order.some((id, i) => last.order![i] !== id);
      for (const m of maps) if (last.maps.get(m.id) !== m) { put[m.id] = filterMap(m); changed = true; }
      last.maps = new Map(maps.map((m) => [m.id, m])); last.order = order;
      if (changed) { mapsPatch = { order, put }; any = true; }
      continue;
    }
    if (last.keys.get(k) === v) continue;
    last.keys.set(k, v);
    set[k] = k === "combatants" && Array.isArray(v) ? (v as Combatant[]).map(filterCombatant) : v;
    any = true;
  }
  if (!any) return null;
  return { ...(Object.keys(set).length ? { set } : {}), ...(mapsPatch ? { maps: mapsPatch } : {}) };
}

/** Lo que hay que escribir en el estado de quien mira. Solo claves conocidas; ignora lo que no tenga la forma esperada. */
export function patchToState(current: { maps: MapDef[] }, p: unknown, allowed: ReadonlySet<string>): Raw | null {
  if (!p || typeof p !== "object") return null;
  const { set, maps } = p as Patch;
  const out: Raw = {};
  if (set && typeof set === "object" && !Array.isArray(set)) for (const [k, v] of Object.entries(set)) if (allowed.has(k) && k !== "maps") out[k] = v;
  if (maps && Array.isArray(maps.order) && maps.put && typeof maps.put === "object") {
    const cur = new Map(current.maps.map((m) => [m.id, m]));
    const next: MapDef[] = [];
    for (const id of maps.order) {
      if (typeof id !== "string") continue;
      const m = maps.put[id] ?? cur.get(id);
      if (m && typeof m === "object") next.push(m);
    }
    out.maps = next;
  }
  return Object.keys(out).length ? out : null;
}

// ---------------------------------------------------------------------------------------------- mensajes grandes

/** Un mensaje que no cabe en uno solo viaja en trozos. */
export const FRAME_MAX = 50_000;
export interface Frag { t: "frag"; id: number; i: number; n: number; d: string }

/** Parte un mensaje ya serializado en uno o varios textos listos para enviar. */
export function frames(json: string, id: number): string[] {
  if (json.length <= FRAME_MAX) return [json];
  const n = Math.ceil(json.length / FRAME_MAX), out: string[] = [];
  for (let i = 0; i < n; i++) out.push(JSON.stringify({ t: "frag", id, i, n, d: json.slice(i * FRAME_MAX, (i + 1) * FRAME_MAX) } satisfies Frag));
  return out;
}

/** Reúne los trozos: devuelve el mensaje cuando llegan todos (y solo entonces). Acota lo que acepta. */
export class Reassembler {
  private parts = new Map<number, { n: number; got: Map<number, string>; size: number }>();
  constructor(private maxBytes = 40_000_000, private maxOpen = 8) {}
  feed(text: string): unknown | undefined {
    let m: unknown;
    try { m = JSON.parse(text); } catch { return undefined; }
    if (!m || typeof m !== "object") return undefined;
    const f = m as Partial<Frag>;
    if (f.t !== "frag") return m;
    if (!Number.isInteger(f.id) || !Number.isInteger(f.i) || !Number.isInteger(f.n) || typeof f.d !== "string") return undefined;
    const id = f.id as number, i = f.i as number, n = f.n as number;
    if (n < 1 || n > Math.ceil(this.maxBytes / FRAME_MAX) || i < 0 || i >= n) return undefined;
    let p = this.parts.get(id);
    if (!p) {
      if (this.parts.size >= this.maxOpen) this.parts.delete(this.parts.keys().next().value as number);
      p = { n, got: new Map(), size: 0 }; this.parts.set(id, p);
    }
    if (p.n !== n || p.got.has(i)) return undefined;
    p.size += (f.d as string).length;
    if (p.size > this.maxBytes) { this.parts.delete(id); return undefined; }
    p.got.set(i, f.d as string);
    if (p.got.size < p.n) return undefined;
    this.parts.delete(id);
    let s = "";
    for (let k = 0; k < p.n; k++) s += p.got.get(k);
    try { return JSON.parse(s); } catch { return undefined; }
  }
}

// ---------------------------------------------------------------------------------------------- imágenes

export const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const IMG_CHUNK = 12_000;
export const MAX_IMG_CHUNKS = 2500; // ≈ 22 MB

export interface ImgMsg { t: "img"; key: string; mime: string; i: number; n: number; d: string }

export async function blobToBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function base64ToBlob(b64: string, mime: string): Blob {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
export function imageChunks(key: string, mime: string, b64: string): ImgMsg[] {
  const n = Math.max(1, Math.ceil(b64.length / IMG_CHUNK)), out: ImgMsg[] = [];
  for (let i = 0; i < n; i++) out.push({ t: "img", key, mime, i, n, d: b64.slice(i * IMG_CHUNK, (i + 1) * IMG_CHUNK) });
  return out;
}

/** Junta los trozos de una imagen. Solo acepta tipos de imagen conocidos y un tamaño razonable. */
export class ImageAssembler {
  private open = new Map<string, { mime: string; n: number; got: Map<number, string> }>();
  /** Cuánto se ha recibido de una imagen en curso (0–1), o null si no hay ninguna. */
  progress(key: string): number | null { const p = this.open.get(key); return p ? p.got.size / p.n : null; }
  add(m: unknown): { key: string; blob: Blob } | null {
    if (!m || typeof m !== "object") return null;
    const x = m as Partial<ImgMsg>;
    if (typeof x.key !== "string" || x.key.length > 120 || typeof x.mime !== "string" || !IMAGE_MIMES.includes(x.mime)) return null;
    if (!Number.isInteger(x.i) || !Number.isInteger(x.n) || typeof x.d !== "string" || x.d.length > IMG_CHUNK + 16) return null;
    const i = x.i as number, n = x.n as number;
    if (n < 1 || n > MAX_IMG_CHUNKS || i < 0 || i >= n) return null;
    let p = this.open.get(x.key);
    if (!p || p.n !== n) { p = { mime: x.mime, n, got: new Map() }; this.open.set(x.key, p); }
    p.got.set(i, x.d);
    if (p.got.size < n) return null;
    this.open.delete(x.key);
    let b64 = "";
    for (let k = 0; k < n; k++) b64 += p.got.get(k);
    try { return { key: x.key, blob: base64ToBlob(b64, p.mime) }; } catch { return null; }
  }
}

// ---------------------------------------------------------------------------------------------- códigos de conexión

export type SignalType = "offer" | "answer";
const b64url = (bytes: Uint8Array) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const fromB64url = (t: string) => { const s = atob(t.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((t.length + 3) % 4)); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const w = stream.writable.getWriter(); w.write(bytes as unknown as BufferSource).catch(() => {}); w.close().catch(() => {});
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

export const MAX_SIGNAL_CHARS = 30_000;

/** Los datos de conexión (oferta o respuesta) como un texto corto que se copia y se pega. */
export async function encodeSignal(type: SignalType, sdp: string): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify({ t: type, s: sdp }));
  if (typeof CompressionStream !== "undefined") return "D1." + b64url(await pipe(bytes, new CompressionStream("deflate-raw")));
  return "D0." + b64url(bytes);
}

export async function decodeSignal(text: string, expect?: SignalType): Promise<{ type: SignalType; sdp: string }> {
  const code = text.replace(/\s+/g, "");
  const bad = (msg = "El código de conexión no es válido. Cópialo entero, sin cortar.") => new Error(msg);
  if (!code || code.length > MAX_SIGNAL_CHARS || !/^D[01]\.[A-Za-z0-9_-]+$/.test(code)) throw bad();
  let bytes: Uint8Array;
  try {
    bytes = fromB64url(code.slice(3));
    if (code[1] === "1") {
      if (typeof DecompressionStream === "undefined") throw bad("Este navegador no puede leer ese código.");
      bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
    }
  } catch (e) { throw e instanceof Error && e.message.startsWith("Este") ? e : bad(); }
  if (bytes.length > 120_000) throw bad();
  let j: unknown;
  try { j = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw bad(); }
  const o = j as { t?: unknown; s?: unknown };
  if ((o.t !== "offer" && o.t !== "answer") || typeof o.s !== "string" || !o.s.startsWith("v=0")) throw bad();
  if (expect && o.t !== expect) throw bad(expect === "offer" ? "Ese es el código de respuesta; aquí va el código que te da el DM." : "Ese es el código de oferta; aquí va el código de respuesta del otro dispositivo.");
  return { type: o.t, sdp: o.s };
}

// ---------------------------------------------------------------------------------------------- enlace para unirse

export const CODE_RE = /^[A-HJKMNP-Z2-9]{8}$/;
export const normalizeCode = (s: string) => s.replace(/[\s-]/g, "").toUpperCase();

/** Enlace que abre la app en modo jugadores y se conecta solo con ese código. */
export function joinLink(pageUrl: string, apiBase: string, code: string): string {
  const u = new URL(pageUrl);
  u.search = ""; u.hash = "";
  u.searchParams.set("view", "players"); u.searchParams.set("join", code); u.searchParams.set("api", apiBase);
  return u.toString();
}

/** Enlace de invitación para todos los jugadores: abre la app como jugador y pide entrar a la sala del DM. */
export function roomLink(pageUrl: string, apiBase: string, code: string): string {
  const u = new URL(pageUrl);
  u.search = ""; u.hash = "";
  u.searchParams.set("view", "players"); u.searchParams.set("sala", code); u.searchParams.set("api", apiBase);
  return u.toString();
}

export function parseRoom(search: string): { code: string; api: string } | null {
  const q = new URLSearchParams(search);
  const code = normalizeCode(q.get("sala") ?? ""), api = q.get("api") ?? "";
  return CODE_RE.test(code) && api ? { code, api } : null;
}

export function parseJoin(search: string): { code: string; api: string } | null {
  const q = new URLSearchParams(search);
  const code = normalizeCode(q.get("join") ?? ""), api = q.get("api") ?? "";
  return CODE_RE.test(code) && api ? { code, api } : null;
}
