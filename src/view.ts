/** La ventana de jugadores es esta misma app abierta con `?view=players`: solo lee, nunca guarda ni edita. */
export const isPlayerView = typeof location !== "undefined" && new URLSearchParams(location.search).get("view") === "players";

export function playersUrl(): string {
  const u = new URL(location.href);
  u.search = "?view=players"; u.hash = "";
  return u.toString();
}
