import { describe, expect, it } from "vitest";
import { parseIceServers } from "./rtc";

describe("servidores ICE opcionales (TURN)", () => {
  it("sin configurar no hay nada", () => {
    expect(parseIceServers(undefined)).toEqual([]);
    expect(parseIceServers("")).toEqual([]);
    expect(parseIceServers("no es json")).toEqual([]);
    expect(parseIceServers("{}")).toEqual([]);
  });
  it("acepta un TURN con credenciales y un STUN sin ellas", () => {
    const r = parseIceServers(JSON.stringify([
      { urls: "turn:turn.ejemplo.com:3478", username: "u", credential: "c" },
      { urls: ["stun:stun.ejemplo.com:3478"] },
    ]));
    expect(r).toEqual([{ urls: ["turn:turn.ejemplo.com:3478"], username: "u", credential: "c" }, { urls: ["stun:stun.ejemplo.com:3478"] }]);
  });
  it("descarta un TURN sin credenciales, esquemas raros y entradas mal formadas", () => {
    const r = parseIceServers(JSON.stringify([
      { urls: "turn:turn.ejemplo.com:3478" },
      { urls: "javascript:alert(1)" },
      { urls: "http://x.com" },
      42, null, { urls: [] }, { urls: 5, username: "u", credential: "c" },
    ]));
    expect(r).toEqual([]);
  });
  it("acota la cantidad y el tamaño", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ urls: `stun:s${i}.ejemplo.com:3478` }));
    expect(parseIceServers(JSON.stringify(many))).toHaveLength(6);
    const big = parseIceServers(JSON.stringify([{ urls: "turn:t.ejemplo.com:3478", username: "u".repeat(999), credential: "c".repeat(999) }]))[0];
    expect((big.username ?? "").length).toBe(200);
    expect((big.credential as string).length).toBe(400);
  });
});
