/**
 * Calidad del 3D. «Auto» elige según el aparato y baja sola un escalón si el mapa va a trompicones; también se puede
 * fijar a mano. Todo se recuerda en este dispositivo.
 */
export type QualityLevel = "high" | "medium" | "low";
export type QualityPref = "auto" | QualityLevel;

export interface Profile {
  /** Píxeles por píxel de CSS (tope). Es lo que más pesa en tablets de pantalla densa. */
  dpr: number;
  shadows: boolean; shadowSize: number; softShadows: boolean;
  /** Antialiasing: solo se decide al crear el motor. */
  msaa: boolean;
  /** Luces puntuales (antorchas, hogueras): cada una encarece cada píxel. */
  lights: number;
  /** Parpadeo de las llamas (obliga a redibujar varias veces por segundo). */
  flicker: boolean;
  anisotropy: number;
  /** Relieve (bump) en suelos y muros y sombras de contacto en la base de los muros. */
  relief: boolean;
  /** Modelos 3D reales (en vez de formas simples). */
  models: boolean;
}

export const LEVELS: QualityLevel[] = ["high", "medium", "low"];
export const LEVEL_LABEL: Record<QualityPref, string> = { auto: "Auto", high: "Alta", medium: "Media", low: "Baja" };
export const LEVEL_HINT: Record<QualityPref, string> = {
  auto: "Se adapta al aparato y baja de nivel sola si va a trompicones",
  high: "Sombras suaves, antorchas con luz y máxima nitidez",
  medium: "Sombras sencillas, pocas luces y resolución moderada",
  low: "Sin sombras ni luces: lo más fluido para tablets lentas",
};

const dpr = () => (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);
export const PROFILES: Record<QualityLevel, () => Profile> = {
  high: () => ({ dpr: Math.min(2, dpr()), shadows: true, shadowSize: 2048, softShadows: true, msaa: true, lights: 8, flicker: true, anisotropy: 8, relief: true, models: true }),
  medium: () => ({ dpr: Math.min(1.5, dpr()), shadows: true, shadowSize: 1024, softShadows: false, msaa: dpr() <= 1.5, lights: 3, flicker: true, anisotropy: 4, relief: true, models: true }),
  low: () => ({ dpr: 1, shadows: false, shadowSize: 512, softShadows: false, msaa: false, lights: 0, flicker: false, anisotropy: 1, relief: false, models: true }),
};

const PREF_KEY = "dfd-quality", AUTO_KEY = "dfd-quality-auto", SHADOW_KEY = "dfd-shadows";
const subs = new Set<() => void>();
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
const notify = () => subs.forEach((f) => f());

export const getPref = (): QualityPref => { const v = read(PREF_KEY); return v === "high" || v === "medium" || v === "low" ? v : "auto"; };
export function setPref(p: QualityPref) { write(PREF_KEY, p); if (p === "auto") write(AUTO_KEY, guessLevel()); notify(); }

/** Primera suposición para «Auto»: aparatos modestos o táctiles de pantalla densa empiezan en Media. */
export function guessLevel(): QualityLevel {
  const nav = (typeof navigator === "undefined" ? {} : navigator) as Navigator & { deviceMemory?: number };
  const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  const touchDense = typeof window !== "undefined" && "ontouchstart" in window && dpr() >= 2;
  return weak || touchDense ? "medium" : "high";
}
const autoLevel = (): QualityLevel => { const v = read(AUTO_KEY); return v === "high" || v === "medium" || v === "low" ? v : guessLevel(); };

/** Nivel en uso ahora mismo. */
export const currentLevel = (): QualityLevel => { const p = getPref(); return p === "auto" ? autoLevel() : p; };
/** Auto baja un escalón (nunca sube solo, para no oscilar). Devuelve false si ya estaba en el mínimo. */
export function stepDown(): boolean {
  if (getPref() !== "auto") return false;
  const i = LEVELS.indexOf(autoLevel()); if (i >= LEVELS.length - 1) return false;
  write(AUTO_KEY, LEVELS[i + 1]); notify(); return true;
}

/** Sombras: además del nivel, el DM puede quitarlas aparte (botón de la luna). */
export const shadowsOn = (): boolean => read(SHADOW_KEY) !== "0";
export function setShadows(on: boolean) { write(SHADOW_KEY, on ? "1" : "0"); notify(); }
export const profile = (): Profile => { const p = PROFILES[currentLevel()](); return { ...p, shadows: p.shadows && shadowsOn() }; };
export const onQuality = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** Mediana de una lista de intervalos entre fotogramas (ms). */
export const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
/** ¿Va a trompicones? Con suficientes muestras de un movimiento continuo, más de ~30 ms por fotograma (menos de 30 fps). */
export const isSlow = (dts: number[], limit = 34) => dts.length >= 30 && median(dts) > limit;
