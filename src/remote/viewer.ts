import { create } from "zustand";
import { useBattle } from "../state/store";
import { setRemoteImageSource } from "../state/images";
import { applyRemote } from "../sync";
import { ImageAssembler, decodeSignal, encodeSignal, patchToState, rawSnapshot } from "./protocol";
import { Channel, candidateSummary, iceDone, newPeer, rtcLog, rtcSupported } from "./rtc";
import type { MoveMode } from "../state/play";
import { MOVE_MODES } from "../state/play";

/** Lado del otro dispositivo (la tele, un portátil): se une a la consola del DM y solo mira. */
export type ViewerStatus = "idle" | "connecting" | "connected" | "lost";
export interface ViewerState {
  status: ViewerStatus; error: string | null;
  /** Personaje que lleva este dispositivo, los que ya llevan otros, la regla de movimiento del DM y el último aviso del DM. */
  me: string | null; taken: string[]; rule: MoveMode; notice: string | null;
}
const fresh = (): Omit<ViewerState, "status" | "error"> => ({ me: null, taken: [], rule: "free", notice: null });
export const useViewer = create<ViewerState>(() => ({ status: "idle", error: null, ...fresh() }));

let cur: { pc: RTCPeerConnection; ch: Channel | null } | null = null;
const waiting = new Map<string, { resolve: (b: Blob | undefined) => void; timer: ReturnType<typeof setTimeout> }>();
const assembler = new ImageAssembler();
const cache = new Map<string, Promise<Blob | undefined>>();
let allowed: ReadonlySet<string> | null = null;

function settle(key: string, blob: Blob | undefined) {
  const w = waiting.get(key); if (!w) return;
  clearTimeout(w.timer); waiting.delete(key); w.resolve(blob);
  if (!blob) cache.delete(key); // se podrá volver a pedir
}

/** Pide al DM una imagen que este dispositivo no tiene (mapas y retratos viven en el dispositivo del DM). */
function fetchImage(key: string): Promise<Blob | undefined> {
  const hit = cache.get(key); if (hit) return hit;
  const p = new Promise<Blob | undefined>((resolve) => {
    const timer = setTimeout(() => settle(key, undefined), 25_000);
    waiting.set(key, { resolve, timer });
    if (!cur?.ch?.send({ t: "img?", key })) settle(key, undefined);
  });
  cache.set(key, p);
  return p;
}

const isMode = (v: unknown): v is MoveMode => typeof v === "string" && (MOVE_MODES as readonly string[]).includes(v);

/** Pide al DM quedarse con un personaje, soltarlo o mover su ficha (el DM lo comprueba y decide). */
export const claimCharacter = (id: string) => { cur?.ch?.send({ t: "claim", id }); };
export const releaseCharacter = () => { cur?.ch?.send({ t: "release" }); };
export const requestMove = (x: number, y: number) => { cur?.ch?.send({ t: "move", x, y }); };

function onMessage(m: Record<string, unknown>) {
  switch (m.t) {
    case "patch": {
      const st = useBattle.getState() as unknown as { maps: import("../state/types").MapDef[] };
      allowed ??= new Set(Object.keys(rawSnapshot(useBattle.getState() as unknown as Record<string, unknown>)));
      const next = patchToState(st, m, allowed);
      if (next) useBattle.setState(next);
      break;
    }
    case "img": { const r = assembler.add(m); if (r) settle(r.key, r.blob); break; }
    case "noimg": if (typeof m.key === "string") settle(m.key, undefined); break;
    case "you": useViewer.setState({ me: typeof m.id === "string" ? m.id : null, notice: null, ...(isMode(m.mode) ? { rule: m.mode } : {}) }); break;
    case "taken": if (Array.isArray(m.ids)) useViewer.setState({ taken: m.ids.filter((x): x is string => typeof x === "string").slice(0, 100) }); break;
    case "rules": if (isMode(m.mode)) useViewer.setState({ rule: m.mode }); break;
    case "deny": if (typeof m.why === "string") useViewer.setState({ notice: m.why.slice(0, 160) }); break;
    default: applyRemote(m);
  }
}

export function leave() {
  if (!cur) return;
  const c = cur; cur = null;
  c.ch?.close(); try { c.pc.close(); } catch { /* ya cerrada */ }
  setRemoteImageSource(null);
  for (const k of [...waiting.keys()]) settle(k, undefined);
  cache.clear();
  useViewer.setState({ status: "idle", error: null, ...fresh() });
}

/** Se une a la oferta del DM; devuelve el código de respuesta que hay que darle (o dejar en la web). */
export async function joinWithOffer(offerCode: string, stun: boolean): Promise<string> {
  if (!rtcSupported) throw new Error("Este navegador no admite conexiones entre dispositivos.");
  const offer = await decodeSignal(offerCode, "offer");
  leave();
  const pc = newPeer(stun, "[Jugador]");
  const me = { pc, ch: null as Channel | null };
  cur = me;
  useViewer.setState({ status: "connecting", error: null });
  pc.ondatachannel = (e) => {
    me.ch = new Channel(e.channel, onMessage);
    e.channel.onopen = () => {
      rtcLog("[Jugador] canal abierto: conectado");
      useViewer.setState({ status: "connected", error: null });
      setRemoteImageSource(fetchImage);
      me.ch?.send({ t: "hello" });
    };
    e.channel.onclose = () => { if (cur === me) useViewer.setState({ status: "lost" }); };
  };
  pc.onconnectionstatechange = () => {
    if (cur !== me) return;
    if (pc.connectionState === "failed") useViewer.setState({ status: "lost", error: "No se pudo establecer la conexión. Si estáis en redes distintas, activa «Conectar desde otra red» en los dos lados." });
    else if (pc.connectionState === "disconnected" || pc.connectionState === "closed") useViewer.setState({ status: "lost" });
  };
  try {
    await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await iceDone(pc);
    rtcLog(`[Jugador] ${candidateSummary(pc.localDescription?.sdp)}`);
    return await encodeSignal("answer", pc.localDescription!.sdp);
  } catch (e) { if (cur === me) leave(); throw e; }
}
