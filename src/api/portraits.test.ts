import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../state/images", () => ({ savePortrait: vi.fn(async () => "img-1") }));
import { copyPortraitsReport, explainFails } from "./portraits";

const resp = (body: BlobPart, type: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": type } });

afterEach(() => vi.unstubAllGlobals());

describe("copiar retratos de la web", () => {
  it("distingue una imagen válida, la silueta SVG de archivo perdido, un error HTTP y un bloqueo", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/ok.png")) return resp("x", "image/png");
      if (url.endsWith("/lost.png")) return resp("<svg/>", "image/svg+xml");
      if (url.endsWith("/404.png")) return resp("no", "text/html", 404);
      throw new TypeError("Failed to fetch");
    }));
    const r = await copyPortraitsReport(["https://w/ok.png", "https://w/lost.png", "https://w/404.png", "https://w/cors.png"]);
    expect(r["https://w/ok.png"]).toEqual({ key: "img-1" });
    expect(r["https://w/lost.png"]).toEqual({ fail: "lost" });
    expect(r["https://w/404.png"]).toEqual({ fail: "http", status: 404 });
    expect(r["https://w/cors.png"]).toEqual({ fail: "blocked" });
  });

  it("explica en español por qué fallaron", () => {
    const t = explainFails([{ fail: "lost" }, { fail: "lost" }, { fail: "blocked" }, { key: "a" }]);
    expect(t).toContain("2 ya no están en la web");
    expect(t).toContain("1 quedó bloqueada");
    expect(explainFails([{ key: "a" }])).toBe("");
  });

  it("si el sitio de la imagen no permite CORS, la pide a través de la web con el token", async () => {
    const calls: { url: string; auth?: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, auth: (init?.headers as Record<string, string> | undefined)?.Authorization });
      if (url.startsWith("https://web.example/api/v1/imagen")) return resp("x", "image/png");
      throw new TypeError("Failed to fetch");   // el sitio externo bloquea por CORS
    }));
    const r = await copyPortraitsReport(["https://otro.sitio/a b.png"], { baseUrl: "https://web.example", token: "tk" });
    expect(r["https://otro.sitio/a b.png"]).toEqual({ key: "img-1" });
    expect(calls[1].url).toBe("https://web.example/api/v1/imagen?url=" + encodeURIComponent("https://otro.sitio/a b.png"));
    expect(calls[1].auth).toBe("Bearer tk");
  });

  it("sin conexión con la web no usa el intermediario, y si la web no lo tiene sigue diciendo «bloqueada»", async () => {
    const f = vi.fn(async (url: string) => {
      if (url.includes("/api/v1/imagen")) return resp("no", "application/json", 404);
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", f);
    expect((await copyPortraitsReport(["https://otro.sitio/a.png"]))["https://otro.sitio/a.png"]).toEqual({ fail: "blocked" });
    expect(f).toHaveBeenCalledTimes(1);
    const r = await copyPortraitsReport(["https://otro.sitio/b.png"], { baseUrl: "https://web.example", token: "tk" });
    expect(r["https://otro.sitio/b.png"]).toEqual({ fail: "blocked" });
  });
});
