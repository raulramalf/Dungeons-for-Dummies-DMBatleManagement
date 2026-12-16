import { create } from "zustand";
import { ApiError } from "../api/client";
import { closeRoom, createRoom, roomDecide, roomDiscard, roomRequests, type RoomRequest } from "../api/connection";
import { roomLink } from "./protocol";
import { startPairing } from "./host";

/**
 * Sala de invitación del DM: un solo enlace para todos los jugadores.
 * Cada jugador pide entrar con su nombre; el DM lo admite (o lo hace solo) y la conexión
 * directa se monta sin que nadie copie códigos. Vive a nivel de módulo para que siga
 * abierta aunque se cierre el diálogo.
 */
type Pairing = Awaited<ReturnType<typeof startPairing>>;

interface RoomState {
  code: string | null; link: string | null; baseUrl: string | null;
  requests: RoomRequest[]; auto: boolean; stun: boolean; error: string | null; busy: boolean;
}
const initial: RoomState = { code: null, link: null, baseUrl: null, requests: [], auto: false, stun: true, error: null, busy: false };
export const useRoom = create<RoomState>(() => ({ ...initial }));

const pairings = new Map<string, Pairing>();   // ticket → emparejamiento en marcha
const working = new Set<string>();             // tickets que se están procesando ahora
let timer: ReturnType<typeof setTimeout> | null = null;
let polling = 0;                               // «generación»: invalida sondeos viejos
const errText = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Ocurrió un error inesperado.");
const set = (p: Partial<RoomState>) => useRoom.setState(p);

export const setAuto = (auto: boolean) => { set({ auto }); if (auto) void tick(polling); };
export const setRoomStun = (stun: boolean) => set({ stun });

export async function openRoom(pageUrl: string = location.href) {
  if (useRoom.getState().code) return;
  set({ busy: true, error: null });
  try {
    const r = await createRoom();
    set({ code: r.code, baseUrl: r.baseUrl, link: roomLink(pageUrl, r.baseUrl, r.code), requests: [], busy: false });
    const gen = ++polling;
    timer = setTimeout(() => void tick(gen), 800);
  } catch (e) { set({ busy: false, error: errText(e) }); }
}

export async function shutRoom() {
  const code = useRoom.getState().code;
  ++polling; if (timer) { clearTimeout(timer); timer = null; }
  for (const p of pairings.values()) p.cancel();
  pairings.clear(); working.clear();
  set({ ...initial, stun: useRoom.getState().stun, auto: useRoom.getState().auto });
  if (code) { try { await closeRoom(code); } catch { /* ya caducó o no hay red: da igual */ } }
}

export async function admit(ticket: string) {
  const { code, requests, stun } = useRoom.getState();
  if (!code || working.has(ticket) || pairings.has(ticket)) return;
  const req = requests.find((r) => r.ticket === ticket);
  if (!req || req.state !== "espera") return;
  working.add(ticket);
  let p: Pairing | null = null;
  try {
    p = await startPairing(stun, req.label);
    await roomDecide(code, ticket, { admit: true, offer: p.offer });
    if (useRoom.getState().code !== code) { p.cancel(); return; }  // se cerró la sala mientras tanto
    pairings.set(ticket, p);
    set({ requests: useRoom.getState().requests.map((r) => r.ticket === ticket ? { ...r, state: "admitida" } : r), error: null });
  } catch (e) { p?.cancel(); set({ error: errText(e) }); }
  finally { working.delete(ticket); }
}

export async function reject(ticket: string) {
  const { code } = useRoom.getState();
  if (!code || working.has(ticket)) return;
  working.add(ticket);
  try {
    await roomDecide(code, ticket, { admit: false });
    // La solicitud se queda como «rechazada» para que el jugador lo vea; la web la borra sola al caducar.
    set({ requests: useRoom.getState().requests.filter((r) => r.ticket !== ticket) });
  } catch (e) { set({ error: errText(e) }); }
  finally { working.delete(ticket); }
}

/** Un sondeo: recoge solicitudes nuevas, termina las conexiones con respuesta y programa el siguiente. */
async function tick(gen: number) {
  if (gen !== polling) return;
  const { code } = useRoom.getState();
  if (!code) return;
  try {
    const list = await roomRequests(code);
    if (gen !== polling) return;
    // Solicitudes que ya no existen: se cancelan sus emparejamientos a medias.
    const alive = new Set(list.map((r) => r.ticket));
    for (const [t, p] of pairings) if (!alive.has(t)) { p.cancel(); pairings.delete(t); }
    // Respuestas listas: se cierra la conexión y se descarta la solicitud.
    for (const r of list) {
      const p = pairings.get(r.ticket);
      if (p && r.answer && !working.has(r.ticket)) {
        working.add(r.ticket);
        try { await p.finish(r.answer); pairings.delete(r.ticket); await roomDiscard(code, r.ticket).catch(() => {}); }
        catch (e) { p.cancel(); pairings.delete(r.ticket); set({ error: errText(e) }); await roomDiscard(code, r.ticket).catch(() => {}); }
        finally { working.delete(r.ticket); }
      }
    }
    if (gen !== polling) return;
    const shown = list.filter((r) => r.state !== "rechazada");
    set({ requests: shown, error: null });
    if (useRoom.getState().auto) for (const r of shown) if (r.state === "espera") void admit(r.ticket);
  } catch (e) {
    if (gen !== polling) return;
    if (e instanceof ApiError && e.status === 404) { set({ error: "El enlace caducó. Crea uno nuevo.", code: null, link: null, requests: [] }); for (const p of pairings.values()) p.cancel(); pairings.clear(); return; }
    set({ error: errText(e) });
  }
  if (gen === polling && useRoom.getState().code) timer = setTimeout(() => void tick(gen), 2000);
}

/** Solo para pruebas. */
export const _resetRoom = () => { ++polling; if (timer) clearTimeout(timer); timer = null; pairings.clear(); working.clear(); useRoom.setState({ ...initial }); };
