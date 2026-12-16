import { describe, expect, it } from "vitest";
import type { Combatant, MapDef } from "../state/types";
import {
  FRAME_MAX, ImageAssembler, Reassembler, base64ToBlob, blobToBase64, decodeSignal, diffState, encodeSignal, filterCombatant, filterMap, frames,
  imageChunks, joinLink, newLast, normalizeCode, parseJoin, patchToState, rawSnapshot,
} from "./protocol";

const comb = (o: Partial<Combatant> = {}): Combatant => ({ id: "c", name: "Goblin", kind: "enemy", initiative: 10, hp: 7, maxHp: 10, tempHp: 2, ac: 15, conditions: ["asustado"], revealed: true, imageKey: "portrait-1", web: null, ...o });
const map = (id: string, o: Partial<MapDef> = {}): MapDef => ({ id, name: id, imageKey: null, cols: 4, rows: 4, showGrid: true, fogEnabled: false, revealed: [], unit: "m", cellDist: 1.5, diagonal: "simple", ...o });

describe("filtrado hacia otro dispositivo", () => {
  it("el enemigo solo deja ver si está en pie", () => {
    const e = filterCombatant(comb());
    expect(e).toMatchObject({ hp: 1, maxHp: 1, tempHp: 0, ac: 0, name: "Goblin" });
    expect(filterCombatant(comb({ hp: 0 })).hp).toBe(0);
    expect(filterCombatant(comb({ hp: -3 })).hp).toBe(0);
    expect(e.conditions).toEqual(["asustado"]);
  });
  it("los personajes conservan sus PG; lo no revelado va como ??? sin retrato; se quita el vínculo con la web", () => {
    const pc = filterCombatant(comb({ kind: "pc", hp: 20, maxHp: 34, ac: 17, web: { campaignId: 1, characterId: 2 } }));
    expect(pc).toMatchObject({ hp: 20, maxHp: 34, ac: 17, web: null });
    const h = filterCombatant(comb({ revealed: false }));
    expect(h.name).toBe("???"); expect(h.imageKey).toBeNull();
  });
  it("los objetos ocultos no salen, y un mapa sin ocultos no se copia", () => {
    const f = (id: string, hidden?: boolean) => ({ id, kind: "chest" as const, name: id, x: 0, y: 0, w: 1, h: 1, ...(hidden ? { hidden } : {}) });
    const m = map("a", { features: [f("x"), f("y", true)] });
    expect(filterMap(m).features!.map((x) => x.id)).toEqual(["x"]);
    const plain = map("b", { features: [f("x")] });
    expect(filterMap(plain)).toBe(plain);
  });
  it("el instantáneo no lleva funciones, deshacer, registro ni paneles", () => {
    const s = rawSnapshot({ combatants: [], past: [1], log: [2], modules: {}, addMap: () => 1, round: 3 });
    expect(Object.keys(s).sort()).toEqual(["combatants", "round"]);
  });
});

describe("enemigos ocultos", () => {
  const tok = (id: string, c: string) => ({ id, combatantId: c, mapId: "m", x: 0.5, y: 0.5 });
  it("no salen combatientes ni fichas ocultos, y el turno se traduce al orden visible", () => {
    const a = comb({ id: "a", kind: "pc" }), b = comb({ id: "b", hidden: true }), c = comb({ id: "c" });
    const last = newLast();
    const p = diffState({ combatants: [a, b, c], tokens: [tok("1", "a"), tok("2", "b"), tok("3", "c")], turnIndex: 2 }, last)!;
    expect((p.set!.combatants as Combatant[]).map((x) => x.id)).toEqual(["a", "c"]);
    expect((p.set!.tokens as { id: string }[]).map((x) => x.id)).toEqual(["1", "3"]);
    expect(p.set!.turnIndex).toBe(1);
  });
  it("si el turno es de uno oculto, los jugadores no lo señalan; al descubrirlo aparece", () => {
    const a = comb({ id: "a", kind: "pc" }), b = comb({ id: "b", hidden: true });
    const last = newLast();
    const p1 = diffState({ combatants: [a, b], tokens: [tok("2", "b")], turnIndex: 1 }, last)!;
    expect(p1.set!.turnIndex).toBe(-1);
    expect(p1.set!.tokens).toEqual([]);
    const { hidden: _h, ...open } = b; void _h;
    const p2 = diffState({ combatants: [a, open], tokens: [tok("2", "b")], turnIndex: 1 }, last)!;
    expect((p2.set!.combatants as Combatant[]).map((x) => x.id)).toEqual(["a", "b"]);
    expect((p2.set!.tokens as { id: string }[]).map((x) => x.id)).toEqual(["2"]);
    expect(p2.set!.turnIndex).toBe(1);
  });
  it("sin ocultos no cambia nada", () => {
    const cs = [comb({ id: "a" })];
    const last = newLast();
    const p = diffState({ combatants: cs, turnIndex: 0 }, last)!;
    expect((p.set!.combatants as Combatant[]).map((x) => x.id)).toEqual(["a"]);
  });
});

describe("diferencias de estado", () => {
  it("la primera vez manda todo y después solo lo que cambia", () => {
    const last = newLast();
    const a = map("a"), b = map("b");
    const raw = { round: 1, combatants: [comb()], maps: [a, b], tokens: [] as unknown[] };
    const first = diffState(raw, last)!;
    expect(Object.keys(first.set!).sort()).toEqual(["combatants", "round", "tokens"]);
    expect(first.maps!.order).toEqual(["a", "b"]);
    expect(Object.keys(first.maps!.put).sort()).toEqual(["a", "b"]);
    expect(diffState(raw, last)).toBeNull();
    // mover una ficha: solo cambia «tokens»; los mapas no se vuelven a enviar
    const p = diffState({ ...raw, tokens: [{ id: "t" }] }, last)!;
    expect(Object.keys(p.set!)).toEqual(["tokens"]); expect(p.maps).toBeUndefined();
    // pintar niebla en un mapa: solo se envía ese mapa
    const a2 = { ...a, revealed: ["0,0"] };
    const p2 = diffState({ ...raw, tokens: [{ id: "t" }], maps: [a2, b] }, last);
    expect(p2).toBeTruthy();
  });
  it("de un mapa cambiado solo viaja ese mapa, y el orden y los borrados se respetan", () => {
    const last = newLast(); const a = map("a"), b = map("b"), c = map("c");
    diffState({ maps: [a, b, c] }, last);
    const a2 = { ...a, name: "nuevo" };
    const p = diffState({ maps: [a2, b, c] }, last)!;
    expect(Object.keys(p.maps!.put)).toEqual(["a"]);
    const q = diffState({ maps: [c, a2] }, last)!;
    expect(q.maps!.order).toEqual(["c", "a"]); expect(q.maps!.put).toEqual({});
  });
  it("los enemigos del parche ya van filtrados y el estado del DM no se toca", () => {
    const last = newLast(); const c = comb();
    const p = diffState({ combatants: [c] }, last)!;
    expect((p.set!.combatants as Combatant[])[0].hp).toBe(1);
    expect(c.hp).toBe(7);
  });
  it("aplicar el parche reconstruye los mapas y solo acepta claves conocidas", () => {
    const a = map("a"), b = map("b");
    const allowed = new Set(["round", "tokens", "maps"]);
    const out = patchToState({ maps: [a, b] }, { set: { round: 5, addMap: "malo", maps: "x" }, maps: { order: ["b", "a", 7, "zz"], put: { b: { ...b, name: "B2" } } } }, allowed)!;
    expect(out.round).toBe(5); expect("addMap" in out).toBe(false);
    expect((out.maps as MapDef[]).map((m) => [m.id, m.name])).toEqual([["b", "B2"], ["a", "a"]]);
    expect(patchToState({ maps: [] }, null, allowed)).toBeNull();
    expect(patchToState({ maps: [] }, { set: { otra: 1 } }, allowed)).toBeNull();
  });
});

describe("mensajes grandes e imágenes", () => {
  it("un mensaje grande viaja en trozos y se recompone (también desordenado)", () => {
    const msg = { t: "patch", maps: { order: ["a"], put: { a: "x".repeat(FRAME_MAX * 2 + 123) } } };
    const fr = frames(JSON.stringify(msg), 1);
    expect(fr.length).toBe(3);
    const r = new Reassembler();
    expect(r.feed(fr[2])).toBeUndefined(); expect(r.feed(fr[0])).toBeUndefined();
    expect(r.feed(fr[1])).toEqual(msg);
    expect(frames("{\"t\":\"x\"}", 2)).toEqual(["{\"t\":\"x\"}"]);
    expect(new Reassembler().feed("{\"t\":\"x\"}")).toEqual({ t: "x" });
  });
  it("trozos falsos o repetidos se descartan sin romper", () => {
    const r = new Reassembler(1000, 2);
    expect(r.feed("no es json")).toBeUndefined();
    expect(r.feed(JSON.stringify({ t: "frag", id: 1, i: 5, n: 2, d: "x" }))).toBeUndefined();
    expect(r.feed(JSON.stringify({ t: "frag", id: 1, i: 0, n: 2, d: "x" }))).toBeUndefined();
    expect(r.feed(JSON.stringify({ t: "frag", id: 1, i: 0, n: 2, d: "x" }))).toBeUndefined(); // repetido
    expect(r.feed(JSON.stringify({ t: "frag", id: 9, i: 0, n: 99999, d: "x" }))).toBeUndefined();
    expect(r.feed(JSON.stringify({ t: "frag", id: 2, i: 0, n: 2, d: "y".repeat(2000) }))).toBeUndefined(); // se pasa del tope
  });
  it("una imagen viaja en trozos y vuelve igual", async () => {
    const bytes = new Uint8Array(40_000).map((_, i) => (i * 7) % 256);
    const b64 = await blobToBase64(new Blob([bytes]));
    const ch = imageChunks("map-1", "image/webp", b64);
    expect(ch.length).toBeGreaterThan(3);
    const a = new ImageAssembler(); let got: { key: string; blob: Blob } | null = null;
    for (const c of [...ch].reverse()) got = a.add(c) ?? got;
    expect(got!.key).toBe("map-1"); expect(got!.blob.type).toBe("image/webp");
    expect(new Uint8Array(await got!.blob.arrayBuffer())).toEqual(bytes);
    expect(base64ToBlob(b64, "image/png").size).toBe(40_000);
  });
  it("informa del avance de una imagen y lo olvida al completarse", () => {
    const a = new ImageAssembler();
    expect(a.progress("k")).toBeNull();
    a.add({ t: "img", key: "k", mime: "image/png", i: 0, n: 4, d: "AAAA" });
    a.add({ t: "img", key: "k", mime: "image/png", i: 1, n: 4, d: "AAAA" });
    expect(a.progress("k")).toBe(0.5);
    a.add({ t: "img", key: "k", mime: "image/png", i: 2, n: 4, d: "AAAA" });
    expect(a.add({ t: "img", key: "k", mime: "image/png", i: 3, n: 4, d: "AAAA" })).not.toBeNull();
    expect(a.progress("k")).toBeNull();
  });
  it("solo acepta tipos de imagen conocidos (nunca SVG) y trozos con sentido", () => {
    const a = new ImageAssembler();
    expect(a.add({ t: "img", key: "k", mime: "image/svg+xml", i: 0, n: 1, d: "AAAA" })).toBeNull();
    expect(a.add({ t: "img", key: "k", mime: "text/html", i: 0, n: 1, d: "AAAA" })).toBeNull();
    expect(a.add({ t: "img", key: "k", mime: "image/png", i: 3, n: 2, d: "AAAA" })).toBeNull();
    expect(a.add({ t: "img", key: "k", mime: "image/png", i: 0, n: 999999, d: "AAAA" })).toBeNull();
    expect(a.add({ t: "img", key: "x".repeat(300), mime: "image/png", i: 0, n: 1, d: "AAAA" })).toBeNull();
    expect(a.add(null)).toBeNull(); expect(a.add("texto")).toBeNull();
    expect(a.add({ t: "img", key: "k", mime: "image/png", i: 0, n: 1, d: "AAAA" })).not.toBeNull();
  });
});

describe("códigos de conexión", () => {
  const sdp = "v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\ns=-\r\n" + "a=candidate:1 1 udp 2113937151 192.168.1.20 54321 typ host\r\n".repeat(30);
  it("ida y vuelta, con espacios y saltos de línea de por medio", async () => {
    const code = await encodeSignal("offer", sdp);
    expect(code).toMatch(/^D[01]\./); expect(code.length).toBeLessThan(sdp.length);
    const spaced = code.replace(/(.{40})/g, "$1\n ");
    expect(await decodeSignal(spaced, "offer")).toEqual({ type: "offer", sdp });
    expect((await decodeSignal(await encodeSignal("answer", sdp))).type).toBe("answer");
  });
  it("avisa de un código de otro tipo, cortado o inventado", async () => {
    const code = await encodeSignal("offer", sdp);
    await expect(decodeSignal(code, "answer")).rejects.toThrow(/oferta/);
    await expect(decodeSignal(await encodeSignal("answer", sdp), "offer")).rejects.toThrow(/respuesta/);
    await expect(decodeSignal(code.slice(0, -20))).rejects.toThrow();
    for (const bad of ["", "hola", "D1.", "D9.abc", "D1.!!!!", "D0.e30", "x".repeat(40_000), "D0." + btoa(JSON.stringify({ t: "offer", s: "no es sdp" })).replace(/=/g, "")]) {
      await expect(decodeSignal(bad)).rejects.toThrow();
    }
  });
});

describe("enlace de unión", () => {
  it("se construye y se lee; códigos o direcciones raros no valen", () => {
    const link = joinLink("https://app.ejemplo.com/batalla/?x=1#h", "https://web.ejemplo.com", "ABCD2345");
    expect(link).toBe("https://app.ejemplo.com/batalla/?view=players&join=ABCD2345&api=https%3A%2F%2Fweb.ejemplo.com");
    expect(parseJoin(new URL(link).search)).toEqual({ code: "ABCD2345", api: "https://web.ejemplo.com" });
    expect(parseJoin("?join=abcd-2345&api=https://w.es")).toEqual({ code: "ABCD2345", api: "https://w.es" });
    expect(parseJoin("?join=ABCD0O1I&api=https://w.es")).toBeNull();
    expect(parseJoin("?join=ABCD2345")).toBeNull();
    expect(normalizeCode(" ab cd-23 45 ")).toBe("ABCD2345");
  });
});

describe("ficha de consulta", () => {
  it("no sale del dispositivo del DM", () => {
    const c = { ...comb(), sheet: [{ t: "Acciones", x: "Maza +6" }], web: { campaignId: 1, characterId: 2 } } as Combatant;
    const f = filterCombatant(c);
    expect(f.sheet).toBeUndefined();
    expect(f.web).toBeNull();
    expect(JSON.stringify(f)).not.toContain("Maza");
  });
});
