/** Calidad del 3D que el DM puede ajustar (se recuerda en este dispositivo). */
const KEY = "dfd-shadows";
const subs = new Set<() => void>();
export const shadowsOn = (): boolean => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } };
export function setShadows(on: boolean) { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* sin almacenamiento */ } subs.forEach((f) => f()); }
export const onQuality = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
