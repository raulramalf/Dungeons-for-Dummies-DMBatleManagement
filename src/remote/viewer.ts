import { create } from "zustand";
import { useBattle } from "../state/store";
import { setRemoteImageSource } from "../state/images";
import { applyRemote } from "../sync";
import { ImageAssembler, decodeSignal, encodeSignal, patchToState, rawSnapshot } from "./protocol";
import { Channel, candidateSummary, iceDone, newPeer, rtcLog, rtcSupported } from "./rtc";
import type { MoveMode } from "../state/play";
import { MOVE_MODES } from "../state/play";
import { cleanStroke, useSketch } from "../state/sketch";

/** Lado del otro dispositivo (la tele, un portátil): se une a la consola del DM y solo mira. */
export type ViewerStatus = "idle" | "connecting" | "connected" | "lost";
export interface ViewerState {
  status: ViewerStatus; error: string | null;
  /** Personaje que lleva este dispositivo, los que ya llevan otros, la regla de movimiento del DM y el último aviso del DM. */
  me: string | null; taken: string[]; rule: MoveMode; notice: string | null;
  /** Imágenes que se están pidiendo al DM (clave → avance 0–1), para avisar «Cargando el mapa…». */
  loading: Record<string, number>;
}
const fresh = (): Omit<ViewerState, "status" | "error"> => ({ me: null, taken: [], rule: "free", notice: null, loading: {} });
export const useViewer = create<ViewerState>(() => ({ status: "idle", error: null, ...fresh() }));

let cur: { pc: RTCPeerConnection; ch: Channel | null } | null = null;
const waiting = new Map<string, { resolve: (b: Blob | undefined) => void; timer: ReturnType<typeof setTimeout> }>();
const assembler = new ImageAssembler();
const cache = new Map<string, Promise<Blob | undefined>>();
let allowed: ReadonlySet<string> | null = null;

const IDLE_MS = 20_000, ATTEMPTS = 3;
function setLoading(key: string, v: number | null) {
  const cur = useViewer.getState().loading;
  if (v === null) { if (!(key in cur)) return; const { [key]: _gone, ...rest } = cur; useViewer.setState({ loading: rest }); }
  else if (cur[key] !== v) useViewer.setState({ loading: { ...cur, [key]: v } });
}
/** Mientras lleguen trozos, la espera se renueva; solo se rinde si pasan 20 s sin recibir nada. */
function arm(key: string) {
  const w = waiting.get(key); if (!w) return;
  clearTimeout(w.timer); w.timer = setTimeout(() => settle(key, undefined), IDLE_MS);
}
function settle(key: string, blob: Blob | undefined) {
  const w = waiting.get(key); if (!w) return;
  setLoading(key, null);
  clearTimeout(w.timer); waiting.delete(key); w.resolve(blob);
  if (!blob) cache.delete(key); // se podrá volver a pedir
}

/** Pide al DM una imagen que este dispositivo no tiene (mapas y retratos viven en el dispositivo del DM). */
function requestOnce(key: string): Promise<Blob | undefined> {
  return new Promise<Blob | undefined>((resolve) => {
    const timer = setTimeout(() => settle(key, undefined), IDLE_MS);
    waiting.set(key, { resolve, timer });
    setLoading(key, 0);
    if (!cur?.ch?.send({ t: "img?", key })) settle(key, undefined);
  });
}
function fetchImage(key: string): Promise<Blob | undefined> {
  const hit = cache.get(key); if (hit) return hit;
  const p = (async () => {
    for (let i = 0; i < ATTEMPTS && cur?.ch; i++) { const b = await requestOnce(key); if (b) return b; }
    return undefined;
  })();
  cache.set(key, p);
  p.then((b) => { if (!b) { cache.delete(key); if (cur) useViewer.setState({ notice: "No llegó una imagen del DM. Recarga la página para volver a pedirla." }); } });
  return p;
}

const isMode = (v: unknown): v is MoveMode => typeof v === "string" && (MOVE_MODES as readonly string[]).includes(v);

/** Pide al DM quedarse con un personaje, soltarlo o mover su ficha (el DM lo comprueba y decide). */
export const claimCharacter = (id: string) => { cur?.ch?.send({ t: "claim", id }); };
export const releaseCharacter = () => { cur?.ch?.send({ t: "release" }); };
/** Pincel: manda un trazo al DM (él lo comprueba y lo reparte), deshace el último propio o borra todos los propios. */
export const sendStroke = (mapId: string, pts: number[], color: string, w: number) => { cur?.ch?.send({ t: "draw", stroke: { mapId, pts, color, w } }); };
export const undoStroke = () => { cur?.ch?.send({ t: "undraw" }); };
export const clearMyStrokes = () => { cur?.ch?.send({ t: "clearmine" }); };
/** Áreas de conjuro: el DM las valida, las pone en el mapa y las reparte; el jugador solo puede tocar las suyas. */
export const sendArea = (op: "add" | "upd" | "del" | "clear", body: Record<string, unknown> = {}) => { cur?.ch?.send({ t: "tpl", op, ...body }); };
export const requestMove = (x: number, y: number, live = false) => { cur?.ch?.send({ t: "move", x, y, ...(live ? { live: true } : {}) }); };

function onMessage(m: Record<string, unknown>) {
  switch (m.t) {
    case "patch": {
      const st = useBattle.getState() as unknown as { maps: import("../state/types").MapDef[] };
      allowed ??= new Set(Object.keys(rawSnapshot(useBattle.getState() as unknown as Record<string, unknown>)));
      const next = patchToState(st, m, allowed);
      if (next) useBattle.setState(next);
      break;
    }
    case "img": {
      const r = assembler.add(m);
      if (r) settle(r.key, r.blob);
      else if (typeof m.key === "string") { arm(m.key); const pr = assembler.progress(m.key); if (pr !== null) setLoading(m.key, Math.round(pr * 100) / 100); }
      break;
    }
    case "noimg": if (typeof m.key === "string") settle(m.key, undefined); break;
    case "you": useViewer.setState({ me: typeof m.id === "string" ? m.id : null, notice: null, ...(isMode(m.mode) ? { rule: m.mode } : {}) }); break;
    case "taken": if (Array.isArray(m.ids)) useViewer.setState({ taken: m.ids.filter((x): x is string => typeof x === "string").slice(0, 100) }); break;
    case "rules": if (isMode(m.mode)) useViewer.setState({ rule: m.mode }); break;
    case "sketch": {
      const list = Array.isArray(m.strokes) ? m.strokes.slice(0, 400).flatMap((x) => { const o = x as Record<string, unknown>; const s = cleanStroke(o, typeof o?.owner === "string" ? o.owner : "", typeof o?.id === "string" ? o.id : ""); return s && s.id ? [s] : []; }) : [];
      useSketch.setState({ strokes: list, enabled: m.on !== false, ...(typeof m.me === "string" ? { me: m.me.slice(0, 20) } : {}) });
      break;
    }
    case "stroke": { const o = m.stroke as Record<string, unknown> | undefined; const s = o && cleanStroke(o, typeof o.owner === "string" ? o.owner : "", typeof o.id === "string" ? o.id : ""); if (s && s.id) useSketch.getState().add(s); break; }
    case "unstroke": if (Array.isArray(m.ids)) { const ids = new Set(m.ids.filter((x): x is string => typeof x === "string")); useSketch.setState((st) => ({ strokes: st.strokes.filter((x) => !ids.has(x.id)) })); } break;
    case "sketchrule": useSketch.getState().setEnabled(m.on !== false); break;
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
