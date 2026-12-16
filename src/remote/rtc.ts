import { create } from "zustand";
import { Reassembler, frames } from "./protocol";

/** WebRTC entre dos dispositivos, sin servidor de datos: la batalla va directa de uno a otro. */
export const rtcSupported = typeof RTCPeerConnection !== "undefined";

const STUN: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

/**
 * Servidores extra (normalmente un TURN, que retransmite cuando dos routers estrictos no se dejan conectar directo),
 * fijados al compilar con `VITE_ICE_SERVERS='[{"urls":"turn:mi.servidor:3478","username":"u","credential":"c"}]'`.
 * Ojo: lo que va en una variable VITE_ acaba dentro de la app publicada, así que usa credenciales de solo ese uso.
 */
export function parseIceServers(raw: unknown): RTCIceServer[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const ok = (u: unknown): u is string => typeof u === "string" && /^(stun|stuns|turn|turns):[^\s]{3,200}$/i.test(u);
    return list.slice(0, 6).flatMap((e: unknown): RTCIceServer[] => {
      if (!e || typeof e !== "object") return [];
      const r = e as Record<string, unknown>;
      const urls = (Array.isArray(r.urls) ? r.urls : [r.urls]).filter(ok).slice(0, 4);
      if (!urls.length) return [];
      const turn = urls.some((u) => /^turns?:/i.test(u));
      if (turn && (typeof r.username !== "string" || typeof r.credential !== "string")) return [];   // un TURN sin credenciales no sirve
      return [{ urls, ...(typeof r.username === "string" ? { username: r.username.slice(0, 200) } : {}), ...(typeof r.credential === "string" ? { credential: r.credential.slice(0, 400) } : {}) }];
    });
  } catch { return []; }
}
const EXTRA = parseIceServers(import.meta.env.VITE_ICE_SERVERS);
export const hasRelay = EXTRA.some((s) => [s.urls].flat().some((u) => /^turns?:/i.test(u)));

/** Con `stun` se puede conectar desde otra red (el servidor solo descubre la dirección pública, no ve datos). Un TURN configurado se usa solo con `stun`. */
export function newPeer(stun: boolean, who = "") {
  const pc = new RTCPeerConnection({ iceServers: stun ? [...STUN, ...EXTRA] : [] });
  rtcLog(`${who} nueva conexión (${stun ? "con STUN" + (hasRelay ? " y TURN" : "") : "sin STUN"})`);
  pc.addEventListener("iceconnectionstatechange", () => rtcLog(`${who} ICE: ${pc.iceConnectionState}`));
  pc.addEventListener("connectionstatechange", () => rtcLog(`${who} conexión: ${pc.connectionState}`));
  return pc;
}

// --------------------------------------------------------------------- diagnóstico (para saber por qué no conecta)
/** Pasos y estados de la conexión de este dispositivo; se enseña en «Detalles técnicos» y no sale del navegador. */
export const useRtcLog = create<{ lines: string[] }>(() => ({ lines: [] }));
export function rtcLog(msg: string) {
  const t = new Date().toLocaleTimeString("es-ES", { hour12: false });
  useRtcLog.setState((s) => ({ lines: [...s.lines, `${t} ${msg}`].slice(-40) }));
}
/** Resume qué tipos de ruta ofrece este dispositivo: sin «srflx» no hay forma de conectar desde otra red, y «relay» solo existe con un TURN. */
export function candidateSummary(sdp: string | undefined): string {
  const lines = (sdp ?? "").split(/\r?\n/).filter((l) => l.startsWith("a=candidate:"));
  const n = (t: string) => lines.filter((l) => new RegExp(` typ ${t}\\b`).test(l)).length;
  const mdns = lines.some((l) => /\.local /.test(l));
  return `rutas: ${n("host")} locales${mdns ? " (nombre .local)" : ""}, ${n("srflx")} públicas, ${n("relay")} de retransmisión`;
}

/** Espera a que el navegador termine de reunir las rutas de conexión (sin ellas el código no sirve). */
export function iceDone(pc: RTCPeerConnection, ms = 6000): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const done = () => { clearTimeout(t); pc.removeEventListener("icegatheringstatechange", on); resolve(); };
    const on = () => { if (pc.iceGatheringState === "complete") done(); };
    const t = setTimeout(done, ms);
    pc.addEventListener("icegatheringstatechange", on);
  });
}

const HIGH = 1_000_000, LOW = 250_000;
let frameId = 1;

/** Un canal de datos con mensajes JSON de cualquier tamaño (los grandes van en trozos) y control de la cola de envío. */
export class Channel {
  private re = new Reassembler();
  constructor(readonly dc: RTCDataChannel, onMessage: (m: Record<string, unknown>) => void) {
    dc.bufferedAmountLowThreshold = LOW;
    dc.onmessage = (e) => {
      if (typeof e.data !== "string") return;
      const m = this.re.feed(e.data);
      if (m && typeof m === "object") onMessage(m as Record<string, unknown>);
    };
  }
  get open() { return this.dc.readyState === "open"; }
  get congested() { return this.dc.bufferedAmount > HIGH * 4; }
  /** Envía ya (para datos pequeños o que se pueden volver a calcular). */
  send(msg: unknown): boolean {
    if (!this.open) return false;
    try { for (const f of frames(JSON.stringify(msg), frameId++)) this.dc.send(f); return true; } catch { return false; }
  }
  /** Envía esperando a que la cola se vacíe (imágenes: muchos trozos seguidos). */
  async sendPaced(msg: unknown): Promise<boolean> {
    while (this.open && this.dc.bufferedAmount > HIGH) {
      await new Promise<void>((r) => { const done = () => { this.dc.removeEventListener("bufferedamountlow", done); r(); }; this.dc.addEventListener("bufferedamountlow", done); setTimeout(done, 1000); });
    }
    return this.send(msg);
  }
  close() { try { this.dc.close(); } catch { /* ya cerrado */ } }
}
