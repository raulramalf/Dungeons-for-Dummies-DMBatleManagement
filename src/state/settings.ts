import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Preferencias del DM para este dispositivo: aspecto de la interfaz y de las fichas. */
export type TokenShape = "disc" | "rounded" | "frame";
export type Theme = "dark" | "night";
export type Side = "left" | "right";
export type FeatureStyle = "icon" | "dot";

export interface Settings {
  accent: string;        // color de acento (#rrggbb)
  theme: Theme;
  ui: number;            // tamaño de la interfaz (0.9 – 1.3)
  tokenShape: TokenShape;
  tokenScale: number;    // tamaño de las fichas en el mapa (0.7 – 1.6)
  tokenName: boolean;    // nombre sobre la ficha
  tokenHp: boolean;      // barra de PV en la ficha
  railSide: Side;        // herramientas del mapa a la izquierda o a la derecha
  sidePanel: Side;       // panel de turno e iniciativa
  gridOpacity: number;   // 2D: opacidad de la cuadrícula (0 – 0,8)
  gridColor: string;     // 2D: color de la cuadrícula
  heightNumbers: boolean; // 2D: número de altura en cada casilla elevada
  featureStyle: FeatureStyle; // 2D: cómo se marcan puertas, cofres y demás
  dmFog: number;         // opacidad de la niebla que ve el DM (0,3 – 0,9)
}

export const DEFAULT_SETTINGS: Settings = {
  accent: "#2bb39a", theme: "dark", ui: 1, tokenShape: "disc", tokenScale: 1, tokenName: true, tokenHp: true, railSide: "left", sidePanel: "right",
  gridOpacity: 0.22, gridColor: "#f4ece6", heightNumbers: true, featureStyle: "icon", dmFog: 0.62,
};

export const ACCENTS: { name: string; color: string }[] = [
  { name: "Verdín", color: "#2bb39a" }, { name: "Rojo", color: "#e04a48" }, { name: "Naranja", color: "#e5822f" }, { name: "Ámbar", color: "#d9a53a" },
  { name: "Verde", color: "#3fae6a" }, { name: "Cian", color: "#2fb5c9" }, { name: "Azul", color: "#4d8be5" }, { name: "Violeta", color: "#8b6be5" },
];
export const UI_SIZES: { label: string; value: number }[] = [{ label: "Compacta", value: 0.9 }, { label: "Normal", value: 1 }, { label: "Grande", value: 1.15 }, { label: "Muy grande", value: 1.3 }];
export const SHAPES: { id: TokenShape; label: string }[] = [{ id: "disc", label: "Disco" }, { id: "rounded", label: "Cuadrada" }, { id: "frame", label: "Retrato con marco" }];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);

/** Ajustes leídos del almacenamiento (o de otra ventana): cualquier valor raro vuelve al de por defecto. */
export function cleanSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const num = (v: unknown, lo: number, hi: number, def: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : def);
  return {
    // El carmesí era el acento por defecto anterior: pasa a la paleta nueva.
    accent: isHex(r.accent) && r.accent.toLowerCase() !== "#e5504d" ? r.accent.toLowerCase() : d.accent,
    theme: r.theme === "night" ? "night" : "dark",
    ui: num(r.ui, 0.9, 1.3, d.ui),
    tokenShape: r.tokenShape === "rounded" || r.tokenShape === "frame" ? r.tokenShape : "disc",
    tokenScale: num(r.tokenScale, 0.7, 1.6, d.tokenScale),
    tokenName: typeof r.tokenName === "boolean" ? r.tokenName : d.tokenName,
    tokenHp: typeof r.tokenHp === "boolean" ? r.tokenHp : d.tokenHp,
    railSide: r.railSide === "right" ? "right" : "left",
    sidePanel: r.sidePanel === "left" ? "left" : "right",
    gridOpacity: num(r.gridOpacity, 0, 0.8, d.gridOpacity),
    gridColor: isHex(r.gridColor) ? r.gridColor.toLowerCase() : d.gridColor,
    heightNumbers: typeof r.heightNumbers === "boolean" ? r.heightNumbers : d.heightNumbers,
    featureStyle: r.featureStyle === "dot" ? "dot" : "icon",
    dmFog: num(r.dmFog, 0.3, 0.9, d.dmFog),
  };
}

/** Variantes del acento: normal, claro (texto sobre fondo oscuro) y oscuro (botón pulsado). */
export function accentVars(hex: string): { base: string; light: string; dark: string } {
  const n = parseInt(hex.slice(1), 16), c: [number, number, number] = [n >> 16, (n >> 8) & 255, n & 255];
  const to = (k: number, towards: number) => "#" + c.map((v) => Math.round(v + (towards - v) * k).toString(16).padStart(2, "0")).join("");
  const dk = (k: number) => "#" + c.map((v) => Math.round(v * k).toString(16).padStart(2, "0")).join("");
  return { base: hex, light: to(0.42, 255), dark: dk(0.82) };
}

/** Un acento muy claro no deja leer el texto blanco de los botones: se elige blanco o negro según su luminosidad. */
export const onAccent = (hex: string) => { const n = parseInt(hex.slice(1), 16); const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.68 ? "#14141a" : "#ffffff"; };

export const useSettings = create<Settings & { set(p: Partial<Settings>): void; reset(): void }>()(
  persist(
    (set) => ({ ...DEFAULT_SETTINGS, set: (p) => set((s) => cleanSettings({ ...s, ...p })), reset: () => set({ ...DEFAULT_SETTINGS }) }),
    {
      name: "dfd-settings-v1", version: 1,
      partialize: (s) => { const { set: _s, reset: _r, ...rest } = s; void _s; void _r; return rest; },
      merge: (persisted, current) => ({ ...current, ...cleanSettings(persisted) }),
    },
  ),
);

/** Aplica los ajustes al documento: variables de color, tamaño y datos que usa el CSS. */
export function applySettings(s: Settings, root: HTMLElement = document.documentElement) {
  const a = accentVars(s.accent);
  root.style.setProperty("--c-oro", a.base); root.style.setProperty("--c-oro-claro", a.light); root.style.setProperty("--c-acento-osc", a.dark);
  root.style.setProperty("--c-sobre-acento", onAccent(s.accent));
  root.style.setProperty("--ui", String(s.ui)); root.style.fontSize = `${16 * s.ui}px`;
  root.style.setProperty("--tok", String(s.tokenScale));
  const g = parseInt(s.gridColor.slice(1), 16);
  root.style.setProperty("--grid-line", `rgba(${g >> 16}, ${(g >> 8) & 255}, ${g & 255}, ${s.gridOpacity})`);
  root.dataset.features = s.featureStyle;
  root.dataset.theme = s.theme; root.dataset.rail = s.railSide; root.dataset.side = s.sidePanel; root.dataset.shape = s.tokenShape;
}

/** Arranca: aplica los ajustes, los reaplica al cambiar y sigue los cambios hechos desde otra ventana (la de jugadores). */
export function startSettings() {
  const pick = (): Settings => cleanSettings(useSettings.getState());
  applySettings(pick());
  useSettings.subscribe(() => applySettings(pick()));
  window.addEventListener("storage", (e) => { if (e.key === "dfd-settings-v1") void useSettings.persist.rehydrate(); });
}
