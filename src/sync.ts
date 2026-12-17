import { create } from "zustand";
import { startVision, useBattle } from "./state/store";
import { isPlayerView } from "./view";
import { broadcast, hasRemote, hostHooks } from "./remote/host";

/**
 * Sincronización entre la consola del DM y la ventana de jugadores (misma app, mismo navegador y mismo origen) con
 * BroadcastChannel: sin servidor, sin red y al instante. Las imágenes (mapas y retratos) ya se comparten porque
 * IndexedDB es del origen, así que solo viajan los datos de la batalla.
 *
 *  DM  → jugadores: «state» (batalla), «mode» (qué se enseña) y «cam» (cámara 3D).
 *  jugadores → DM : «hello» cada 2 s (latido: el DM solo envía mientras haya alguien mirando).
 */
export type ScreenMode = "live" | "narration" | "blank";
export interface Cam { t: [number, number]; o: [number, number, number] }

const CHANNEL = "dfd-sync-v1";
const supported = typeof BroadcastChannel !== "undefined";
const ch = supported ? new BroadcastChannel(CHANNEL) : null;

/** Qué enseña la pantalla de jugadores (lo decide el DM). */
export const useScreen = create<{ mode: ScreenMode; setMode: (m: ScreenMode) => void }>((set) => ({
  mode: "live",
  setMode: (mode) => { set({ mode }); ch?.postMessage({ type: "mode", mode }); broadcast({ t: "mode", mode }); },
}));

/** Cuántos segundos hace que una ventana de jugadores avisó (0 = ninguna conectada). */
export const useLink = create<{ peers: boolean }>(() => ({ peers: false }));
let lastHello = 0;

type Listener = (c: Cam) => void;
const camListeners = new Set<Listener>();
let lastCam: Cam | null = null;
export const camBus = {
  /** DM: la cámara cambió. */
  send(c: Cam) {
    lastCam = c;
    if (isPlayerView) return;
    if (useLink.getState().peers) ch?.postMessage({ type: "cam", cam: c });
    if (hasRemote()) broadcast({ t: "cam", cam: c });
  },
  /** Jugadores: recibir la cámara del DM (se entrega la última al suscribirse). */
  subscribe(l: Listener) { camListeners.add(l); if (lastCam) l(lastCam); return () => { camListeners.delete(l); }; },
};

/** Datos de la batalla que ve el jugador (sin deshacer, registro ni la disposición de paneles del DM). */
function snapshot() {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(useBattle.getState())) {
    if (typeof v === "function" || k === "past" || k === "log" || k === "modules") continue;
    // La ficha de consulta (ataques, rasgos…) es solo del DM.
    out[k] = k === "combatants" && Array.isArray(v) ? v.map((c) => (c && c.sheet ? { ...c, sheet: undefined } : c)) : v;
  }
  return out;
}

/** Mensajes sueltos de un DM remoto (modo de pantalla y cámara); el estado de la batalla lo trata `remote/viewer.ts`. */
export function applyRemote(m: Record<string, unknown>) {
  if (m.t === "mode" && (m.mode === "live" || m.mode === "narration" || m.mode === "blank")) useScreen.setState({ mode: m.mode });
  else if (m.t === "cam" && m.cam && typeof m.cam === "object") { lastCam = m.cam as Cam; camListeners.forEach((l) => l(m.cam as Cam)); }
}

let started = false, visionOn = false;
export function startSync() {
  hostHooks.mode = () => useScreen.getState().mode; hostHooks.cam = () => lastCam;
  if (!isPlayerView && !visionOn) { visionOn = true; startVision(); }   // la niebla se desvela en la consola del DM
  if (started || !ch) return;
  started = true;
  if (isPlayerView) {
    ch.onmessage = (e) => {
      const m = e.data;
      if ((m?.type === "state" || m?.type === "patch") && m.state && typeof m.state === "object") useBattle.setState(m.state);
      else if (m?.type === "mode" && (m.mode === "live" || m.mode === "narration" || m.mode === "blank")) useScreen.setState({ mode: m.mode });
      else if (m?.type === "cam" && m.cam) { lastCam = m.cam; camListeners.forEach((l) => l(m.cam)); }
    };
    // La primera vez pide todo («fresh»); luego solo avisa de que sigue mirando.
    ch.postMessage({ type: "hello", fresh: true });
    setInterval(() => ch.postMessage({ type: "hello" }), 2000);
    return;
  }
  // DM
  // Solo viaja lo que cambió (comparando por referencia): mover una ficha ya no copia todos los mapas y su niebla.
  let queued = false;
  const sent = new Map<string, unknown>();
  const full = () => { const st = snapshot(); sent.clear(); for (const [k, v] of Object.entries(useBattle.getState())) sent.set(k, v); return st; };
  const push = () => {
    if (queued || !useLink.getState().peers) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const now = useBattle.getState() as unknown as Record<string, unknown>;
      const changed = Object.keys(now).filter((k) => typeof now[k] !== "function" && sent.get(k) !== now[k]);
      if (changed.length === 0) return;
      const snap = snapshot();
      const part: Record<string, unknown> = {};
      for (const k of changed) { sent.set(k, now[k]); if (k in snap) part[k] = snap[k]; }
      if (Object.keys(part).length) ch.postMessage({ type: "patch", state: part });
    });
  };
  useBattle.subscribe(push);
  ch.onmessage = (e) => {
    if (e.data?.type !== "hello") return;
    const first = !useLink.getState().peers;
    lastHello = Date.now();
    if (first) useLink.setState({ peers: true });
    // Una ventana nueva (o recargada) pide todo de golpe.
    if (!first && !e.data.fresh) return;
    ch.postMessage({ type: "state", state: full() });
    ch.postMessage({ type: "mode", mode: useScreen.getState().mode });
    if (lastCam) ch.postMessage({ type: "cam", cam: lastCam });
  };
  setInterval(() => { if (useLink.getState().peers && Date.now() - lastHello > 6000) useLink.setState({ peers: false }); }, 2000);
}
export const syncSupported = supported;
