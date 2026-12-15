import { create } from "zustand";
import { get } from "idb-keyval";
import { useBattle } from "../state/store";
import { IMAGE_MIMES, blobToBase64, decodeSignal, diffState, encodeSignal, imageChunks, newLast, rawSnapshot, type Last } from "./protocol";
import { Channel, iceDone, newPeer, rtcSupported } from "./rtc";

/** Lado del DM: ofrece la batalla a otros dispositivos y les manda, filtrado, lo que cambia. */
export interface Device { id: number; label: string; state: "waiting" | "connected" }
export const useDevices = create<{ devices: Device[] }>(() => ({ devices: [] }));

/** Lo que el DM está enseñando ahora (lo rellena `sync.ts`), para dárselo al dispositivo que se conecta. */
export const hostHooks: { mode: () => string; cam: () => unknown } = { mode: () => "live", cam: () => null };

interface Peer { id: number; pc: RTCPeerConnection; ch: Channel | null; last: Last; timer: ReturnType<typeof setTimeout> | null }
const peers = new Map<number, Peer>();
let nextId = 1, counter = 0;

const setDevices = () => useDevices.setState({
  devices: [...peers.values()].map((p) => ({ id: p.id, label: labels.get(p.id) ?? "Dispositivo", state: (p.ch?.open ? "connected" : "waiting") as Device["state"] })),
});
const labels = new Map<number, string>();

export function dropDevice(id: number) {
  const p = peers.get(id); if (!p) return;
  if (p.timer) clearTimeout(p.timer);
  p.ch?.close(); try { p.pc.close(); } catch { /* ya cerrada */ }
  peers.delete(id); labels.delete(id); setDevices();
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
  timer = setTimeout(() => { timer = null; for (const p of peers.values()) push(p); }, 100);
}

async function serveImage(p: Peer, key: unknown) {
  if (!p.ch || typeof key !== "string" || key.length > 120) return;
  let blob: Blob | undefined;
  try { blob = await get<Blob>(key); } catch { blob = undefined; }
  if (!blob || !IMAGE_MIMES.includes(blob.type)) { p.ch.send({ t: "noimg", key }); return; }
  for (const c of imageChunks(key, blob.type, await blobToBase64(blob))) if (!(await p.ch.sendPaced(c))) return;
}

/** Empieza un emparejamiento: devuelve el código de oferta y, con la respuesta del otro dispositivo, lo termina. */
export async function startPairing(stun: boolean): Promise<{ id: number; offer: string; finish(answer: string): Promise<void>; cancel(): void }> {
  if (!rtcSupported) throw new Error("Este navegador no admite conexiones entre dispositivos.");
  const pc = newPeer(stun), id = nextId++;
  const peer: Peer = { id, pc, ch: null, last: newLast(), timer: null };
  labels.set(id, `Dispositivo ${++counter}`);
  peers.set(id, peer);
  const dc = pc.createDataChannel("dfd");
  peer.ch = new Channel(dc, (m) => { if (m.t === "img?") void serveImage(peer, m.key); });
  dc.onopen = () => {
    if (peer.timer) { clearTimeout(peer.timer); peer.timer = null; }
    peer.last = newLast(); push(peer);
    peer.ch?.send({ t: "mode", mode: hostHooks.mode() });
    const cam = hostHooks.cam(); if (cam) peer.ch?.send({ t: "cam", cam });
    setDevices();
  };
  dc.onclose = () => dropDevice(id);
  pc.onconnectionstatechange = () => { if (["failed", "closed", "disconnected"].includes(pc.connectionState)) dropDevice(id); };
  if (!subscribed) { subscribed = true; useBattle.subscribe(schedule); }
  try {
    await pc.setLocalDescription(await pc.createOffer());
    await iceDone(pc);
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
