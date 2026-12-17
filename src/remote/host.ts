import { create } from "zustand";
import { get } from "idb-keyval";
import { holdVision, useBattle } from "../state/store";
import { forPlayers } from "./shrink";
import { IMAGE_MIMES, blobToBase64, decodeSignal, diffState, encodeSignal, imageChunks, newLast, rawSnapshot, type Last } from "./protocol";
import { Channel, candidateSummary, iceDone, newPeer, rtcLog, rtcSupported } from "./rtc";
import { checkClaim, checkMove } from "./control";
import { usePlay } from "../state/play";
import { cleanStroke, useSketch } from "../state/sketch";
import { MAX_AREAS_PER_PLAYER, cleanAreaPatch, cleanAreaRequest, ownedAreas } from "../state/areas";

/** Lado del DM: ofrece la batalla a otros dispositivos y les manda, filtrado, lo que cambia. */
export interface Device { id: number; label: string; state: "waiting" | "connected"; /** Personaje que lleva este dispositivo (id del combatiente). */ player: string | null }
export const useDevices = create<{ devices: Device[] }>(() => ({ devices: [] }));

/** Lo que el DM está enseñando ahora (lo rellena `sync.ts`), para dárselo al dispositivo que se conecta. */
export const hostHooks: { mode: () => string; cam: () => unknown } = { mode: () => "live", cam: () => null };

interface Peer { id: number; pc: RTCPeerConnection; ch: Channel | null; last: Last; timer: ReturnType<typeof setTimeout> | null; claim: string | null; lastMove: number; lastDraw?: number; lastArea?: number }
const peers = new Map<number, Peer>();
let nextId = 1, counter = 0;

const setDevices = () => useDevices.setState({
  devices: [...peers.values()].map((p) => ({ id: p.id, label: labels.get(p.id) ?? "Dispositivo", state: (p.ch?.open ? "connected" : "waiting") as Device["state"], player: p.claim })),
});
const labels = new Map<number, string>();

/** Qué personaje lleva cada dispositivo (para que ninguno elija uno ya cogido). */
const claims = () => new Map([...peers.values()].flatMap((p) => (p.claim ? [[p.id, p.claim] as [number, string]] : [])));
const sendTaken = () => broadcast({ t: "taken", ids: [...claims().values()] });

function setClaim(p: Peer, id: string | null) {
  if (p.claim) holdVision(p.claim, false);
  p.claim = id; setDevices(); sendTaken();
  p.ch?.send({ t: "you", id, mode: usePlay.getState().mode });
}

/** Lo que pide un jugador: quedarse con un personaje, soltarlo o mover su ficha. El DM lo comprueba todo aquí. */
function handleControl(p: Peer, m: Record<string, unknown>) {
  const st = useBattle.getState();
  if (m.t === "claim") {
    const why = checkClaim(st, claims(), p.id, m.id);
    if (why) { p.ch?.send({ t: "deny", why }); return; }
    setClaim(p, m.id as string);
  } else if (m.t === "release") {
    setClaim(p, null);
  } else if (m.t === "move") {
    const live = m.live === true;                            // arrastrando: se mueve la ficha, pero aún no se desvela niebla
    const now = Date.now();
    if (live && now - p.lastMove < 25) return;               // frena a quien manda demasiadas peticiones (soltar siempre pasa)
    p.lastMove = now;
    const who = p.claim;
    // Con el movimiento contado por turno, el camino del arrastre no se aplica (ir y volver gastaría movimiento):
    // solo cuenta donde suelta la ficha, desde donde estaba.
    if (live && st.started && usePlay.getState().mode === "turn") return;
    if (who && live) holdVision(who, true);
    const r = checkMove(st, who, usePlay.getState().mode, m.x, m.y);
    if (!r.ok) { if (who && !live) holdVision(who, false); if (r.why) p.ch?.send({ t: "deny", why: r.why }); return; }
    st.moveToken(r.tokenId, r.x, r.y);
    if (r.tired && !live) p.ch?.send({ t: "deny", why: "No te queda más movimiento este turno." });
    if (who && !live) holdVision(who, false);                // al soltar: se desvela lo que ve desde ahí
  } else if (m.t === "draw") {
    const sk = useSketch.getState();
    if (!sk.enabled) { p.ch?.send({ t: "deny", why: "El DM ha desactivado el pincel." }); return; }
    const now = Date.now();
    if (now - (p.lastDraw ?? 0) < 120) return;               // frena a quien manda demasiados trazos
    p.lastDraw = now;
    const s = cleanStroke(m.stroke, `dev${p.id}`, `s${now.toString(36)}${p.id}${Math.floor(Math.random() * 1e4).toString(36)}`);
    if (!s || s.mapId !== st.activeMapId) return;            // solo en el mapa que se está viendo
    sk.add(s);
  } else if (m.t === "tpl") {
    // Áreas de conjuro de los jugadores: solo en el mapa que se ve, hasta 3 por jugador, y solo toca las suyas.
    if (!useSketch.getState().enabled) { p.ch?.send({ t: "deny", why: "El DM ha desactivado el pincel y las áreas." }); return; }
    const owner = `dev${p.id}`, now = Date.now();
    const b = useBattle.getState();
    if (m.op === "add") {
      if (now - (p.lastArea ?? 0) < 150) return;
      p.lastArea = now;
      const t = cleanAreaRequest(m.tpl, owner);
      const mapId = b.activeMapId;
      if (!t || !mapId) return;
      const mine = ownedAreas(b.templates, owner, mapId);
      if (mine.length >= MAX_AREAS_PER_PLAYER) b.removeTemplate(mine[0].id);   // la más antigua deja sitio a la nueva
      b.addTemplate(t, mapId);
    } else if (m.op === "upd" && typeof m.id === "string") {
      const mine = b.templates.find((x) => x.id === m.id && x.owner === owner);
      const patch = cleanAreaPatch(m.patch);
      if (mine && patch) b.updateTemplate(mine.id, patch);
    } else if (m.op === "del" && typeof m.id === "string") {
      if (b.templates.some((x) => x.id === m.id && x.owner === owner)) b.removeTemplate(m.id);
    } else if (m.op === "clear") {
      for (const t of b.templates.filter((x) => x.owner === owner)) b.removeTemplate(t.id);
    }
  } else if (m.t === "undraw") {
    useSketch.getState().undo(`dev${p.id}`);
  } else if (m.t === "clearmine") {
    useSketch.getState().clear(`dev${p.id}`);
  }
}

/** Los dibujos viajan a los dispositivos como cambios sueltos: trazos nuevos y trazos borrados. */
useSketch.subscribe((s, prev) => {
  if (s.enabled !== prev.enabled) broadcast({ t: "sketchrule", on: s.enabled });
  if (s.strokes === prev.strokes) return;
  const had = new Set(prev.strokes.map((x) => x.id)), has = new Set(s.strokes.map((x) => x.id));
  const gone = prev.strokes.filter((x) => !has.has(x.id)).map((x) => x.id);
  if (gone.length) broadcast({ t: "unstroke", ids: gone });
  for (const x of s.strokes) if (!had.has(x.id)) broadcast({ t: "stroke", stroke: x });
});

/** El DM asigna (o quita) un personaje a un dispositivo. */
export function assignDevice(deviceId: number, combatantId: string | null) {
  const p = peers.get(deviceId); if (!p) return;
  if (combatantId === null) { setClaim(p, null); return; }
  const why = checkClaim(useBattle.getState(), claims(), deviceId, combatantId);
  if (!why) setClaim(p, combatantId);
}

/** Si un personaje desaparece de la batalla, su dispositivo se queda sin él. */
function checkClaims() {
  const have = new Set(useBattle.getState().combatants.map((c) => c.id));
  for (const p of peers.values()) if (p.claim && !have.has(p.claim)) setClaim(p, null);
}
usePlay.subscribe((s, prev) => { if (s.mode !== prev.mode) { broadcast({ t: "rules", mode: s.mode }); } });

export function dropDevice(id: number) {
  const p = peers.get(id); if (!p) return;
  if (p.timer) clearTimeout(p.timer);
  p.ch?.close(); try { p.pc.close(); } catch { /* ya cerrada */ }
  if (p.claim) holdVision(p.claim, false);
  const had = p.claim; peers.delete(id); labels.delete(id); setDevices(); if (had) sendTaken();
}
export const dropAll = () => { for (const id of [...peers.keys()]) dropDevice(id); };

/** Manda a todos los dispositivos conectados un mensaje pequeño (modo de pantalla, cámara…). */
export function broadcast(msg: unknown) { for (const p of peers.values()) if (p.ch?.open) p.ch.send(msg); }
export const hasRemote = () => { for (const p of peers.values()) if (p.ch?.open) return true; return false; };

function push(p: Peer) {
  if (!p.ch?.open || p.ch.congested) return;
  const patch = diffState(rawSnapshot(useBattle.getState() as unknown as Record<string, unknown>), p.last);
  if (patch) p.ch.send({ t: "patch", ...patch });
}
let timer: ReturnType<typeof setTimeout> | null = null;
let subscribed = false;
function schedule() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; for (const p of peers.values()) push(p); checkClaims(); }, 100);
}

async function serveImage(p: Peer, key: unknown) {
  if (!p.ch || typeof key !== "string" || key.length > 120) return;
  let blob: Blob | undefined;
  try { blob = await get<Blob>(key); } catch { blob = undefined; }
  if (!blob || !IMAGE_MIMES.includes(blob.type)) { p.ch.send({ t: "noimg", key }); return; }
  blob = await forPlayers(key, blob);
  for (const c of imageChunks(key, blob.type, await blobToBase64(blob))) if (!(await p.ch.sendPaced(c))) return;
}

/** Empieza un emparejamiento: devuelve el código de oferta y, con la respuesta del otro dispositivo, lo termina. */
export async function startPairing(stun: boolean, label?: string): Promise<{ id: number; offer: string; finish(answer: string): Promise<void>; cancel(): void }> {
  if (!rtcSupported) throw new Error("Este navegador no admite conexiones entre dispositivos.");
  const id = nextId++, pc = newPeer(stun, `[DM #${id}]`);
  const peer: Peer = { id, pc, ch: null, last: newLast(), timer: null, claim: null, lastMove: 0 };
  const n = ++counter;
  labels.set(id, label?.trim() ? label.trim().slice(0, 40) : `Dispositivo ${n}`);
  peers.set(id, peer);
  const dc = pc.createDataChannel("dfd");
  peer.ch = new Channel(dc, (m) => { if (m.t === "img?") void serveImage(peer, m.key); else handleControl(peer, m); });
  dc.onopen = () => {
    rtcLog(`[DM #${id}] canal abierto: conectado`);
    if (peer.timer) { clearTimeout(peer.timer); peer.timer = null; }
    peer.last = newLast(); push(peer);
    peer.ch?.send({ t: "mode", mode: hostHooks.mode() });
    peer.ch?.send({ t: "rules", mode: usePlay.getState().mode }); sendTaken();
    peer.ch?.send({ t: "sketch", strokes: useSketch.getState().strokes, on: useSketch.getState().enabled, me: `dev${id}` });
    const cam = hostHooks.cam(); if (cam) peer.ch?.send({ t: "cam", cam });
    setDevices();
  };
  dc.onclose = () => dropDevice(id);
  let gone: ReturnType<typeof setTimeout> | null = null;
  pc.onconnectionstatechange = () => {
    if (gone) { clearTimeout(gone); gone = null; }
    // «disconnected» es pasajero (un cambio de wifi, un tirón de datos móviles): se espera un poco antes de dar el dispositivo por perdido.
    if (pc.connectionState === "disconnected") gone = setTimeout(() => { if (pc.connectionState !== "connected") dropDevice(id); }, 8000);
    else if (["failed", "closed"].includes(pc.connectionState)) dropDevice(id);
  };
  if (!subscribed) { subscribed = true; useBattle.subscribe(schedule); }
  try {
    await pc.setLocalDescription(await pc.createOffer());
    await iceDone(pc);
    rtcLog(`[DM #${id}] ${candidateSummary(pc.localDescription?.sdp)}`);
    const offer = await encodeSignal("offer", pc.localDescription!.sdp);
    setDevices();
    return {
      id, offer,
      async finish(answer) {
        const a = await decodeSignal(answer, "answer");
        await pc.setRemoteDescription({ type: "answer", sdp: a.sdp });
        // Si en dos minutos no se abre el canal, se descarta el intento.
        peer.timer = setTimeout(() => { if (!peer.ch?.open) dropDevice(id); }, 120_000);
      },
      cancel: () => dropDevice(id),
    };
  } catch (e) { dropDevice(id); throw e; }
}
