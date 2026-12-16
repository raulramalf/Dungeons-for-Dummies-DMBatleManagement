import { describe, expect, it } from "vitest";
import { candidateSummary, parseIceServers, rtcLog, useRtcLog } from "./rtc";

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

describe("diagnóstico de la conexión", () => {
  const sdp = [
    "v=0", "a=candidate:1 1 udp 2113937151 ab12cd34-0000-4000-8000-123456789abc.local 55000 typ host generation 0",
    "a=candidate:2 1 udp 1677729535 203.0.113.7 61000 typ srflx raddr 0.0.0.0 rport 0 generation 0",
    "a=candidate:3 1 udp 1677729535 203.0.113.7 61001 typ srflx raddr 0.0.0.0 rport 0 generation 0",
    "a=candidate:4 1 udp 41885439 198.51.100.9 3478 typ relay raddr 0.0.0.0 rport 0 generation 0",
  ].join("\r\n");
  it("cuenta rutas locales, públicas y de retransmisión", () => {
    expect(candidateSummary(sdp)).toBe("rutas: 1 locales (nombre .local), 2 públicas, 1 de retransmisión");
    expect(candidateSummary("")).toBe("rutas: 0 locales, 0 públicas, 0 de retransmisión");
    expect(candidateSummary(undefined)).toContain("0 públicas");
  });
  it("el registro guarda como mucho los 40 últimos pasos", () => {
    useRtcLog.setState({ lines: [] });
    for (let i = 0; i < 55; i++) rtcLog(`paso ${i}`);
    const l = useRtcLog.getState().lines;
    expect(l).toHaveLength(40);
    expect(l[39]).toContain("paso 54");
    expect(l[0]).toContain("paso 15");
  });
});
