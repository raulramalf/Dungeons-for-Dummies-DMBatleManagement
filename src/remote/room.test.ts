import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseRoom, roomLink } from "./protocol";
import { entryStatus, postEntryAnswer, requestEntry } from "./relay";

const TICKET = "0123456789abcdef";

describe("enlace de invitación", () => {
  it("roomLink y parseRoom son inversos y no se confunden con el código de un solo uso", () => {
    const link = roomLink("https://app.ejemplo.com/batalla/?x=1#h", "https://web.ejemplo.com", "ABCD2345");
    const u = new URL(link);
    expect(u.searchParams.get("view")).toBe("players");
    expect(u.hash).toBe("");
    expect(parseRoom(u.search)).toEqual({ code: "ABCD2345", api: "https://web.ejemplo.com" });
    expect(parseRoom("?join=ABCD2345&api=https://w.es")).toBeNull();
  });
  it("rechaza códigos mal formados o sin dirección", () => {
    expect(parseRoom("?sala=ABCD0O1I&api=https://w.es")).toBeNull();
    expect(parseRoom("?sala=ABCD2345")).toBeNull();
    expect(parseRoom("?sala=abcd-2345&api=https://w.es")).toEqual({ code: "ABCD2345", api: "https://w.es" });
  });
});

describe("relé de la sala (jugador)", () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const reply = (status: number, body?: unknown) => vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
  beforeEach(() => { calls.length = 0; });
  afterEach(() => vi.unstubAllGlobals());

  it("pide entrar con el nombre recortado y devuelve el ticket", async () => {
    vi.stubGlobal("fetch", reply(201, { ticket: TICKET }));
    const r = await requestEntry("https://web.ejemplo.com/", "abcd-2345", "  " + "x".repeat(60) + "  ");
    expect(r).toEqual({ base: "https://web.ejemplo.com", code: "ABCD2345", ticket: TICKET });
    expect(calls[0].url).toBe("https://web.ejemplo.com/api/v1/room/ABCD2345/join");
    expect(JSON.parse(String(calls[0].init?.body)).label).toHaveLength(40);
  });
  it("rechaza un ticket con formato raro", async () => {
    vi.stubGlobal("fetch", reply(201, { ticket: "../../etc" }));
    await expect(requestEntry("https://web.ejemplo.com", "ABCD2345", "Ana")).rejects.toThrow();
  });
  it("un código inválido ni siquiera sale a la red", async () => {
    const f = reply(201, { ticket: TICKET }); vi.stubGlobal("fetch", f);
    await expect(requestEntry("https://web.ejemplo.com", "ABC", "Ana")).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });
  it("la sala cerrada (404) da un mensaje claro", async () => {
    vi.stubGlobal("fetch", reply(404, { message: "x" }));
    await expect(entryStatus("https://web.ejemplo.com", "ABCD2345", TICKET)).rejects.toThrow(/enlace ya no vale/i);
  });
  it("entryStatus entiende espera, admitida con oferta y rechazada", async () => {
    vi.stubGlobal("fetch", reply(200, { state: "admitida", offer: "OFERTA" }));
    expect(await entryStatus("https://w.es", "ABCD2345", TICKET)).toEqual({ state: "admitida", offer: "OFERTA" });
    vi.stubGlobal("fetch", reply(200, { state: "rechazada" }));
    expect((await entryStatus("https://w.es", "ABCD2345", TICKET)).state).toBe("rechazada");
    vi.stubGlobal("fetch", reply(200, { state: "loquesea", offer: 5 }));
    expect(await entryStatus("https://w.es", "ABCD2345", TICKET)).toEqual({ state: "espera", offer: null });
  });
  it("deja la respuesta en la web", async () => {
    vi.stubGlobal("fetch", reply(204));
    await postEntryAnswer("https://w.es", "ABCD2345", TICKET, "RESP");
    expect(calls[0].url).toBe("https://w.es/api/v1/room/ABCD2345/requests/" + TICKET + "/answer");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ answer: "RESP" });
  });
});
