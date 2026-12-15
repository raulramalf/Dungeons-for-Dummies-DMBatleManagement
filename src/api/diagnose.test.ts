import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "./client";
import { diagnose, useWeb } from "./connection";

const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

describe("diagnóstico de la conexión con la web", () => {
  beforeEach(() => { useWeb.getState().connect({ baseUrl: "https://web.test", token: "t", expira: new Date(Date.now() + 864e5).toISOString(), usuario: "DM" }); });
  afterEach(() => { vi.unstubAllGlobals(); useWeb.getState().disconnect(); });

  it("un 500 dice el código y la ruta, no solo «inténtalo más tarde»", async () => {
    vi.stubGlobal("fetch", () => reply(500, { message: "Server Error" }));
    await expect(request("https://web.test", "/personajes", { token: "t" })).rejects.toMatchObject({ status: 500, message: expect.stringContaining("HTTP 500") });
    await expect(request("https://web.test", "/personajes", { token: "t" })).rejects.toThrow("/personajes");
  });

  it("prueba las tres rutas y marca cuáles fallan", async () => {
    vi.stubGlobal("fetch", (url: string) => (String(url).endsWith("/bestiario") ? reply(200, { enemigos: [] }) : reply(500, { message: "Server Error" })));
    const rows = await diagnose();
    expect(rows.map((r) => [r.path, r.ok, r.status])).toEqual([["/bestiario", true, 200], ["/personajes", false, 500], ["/campanas", false, 500]]);
    expect(rows[1].text).toContain("HTTP 500");
  });

  it("sin conexión no prueba nada", async () => {
    useWeb.getState().disconnect();
    await expect(diagnose()).rejects.toMatchObject({ status: 401 });
  });
});
