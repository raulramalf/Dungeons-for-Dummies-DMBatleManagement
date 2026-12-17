/** Animaciones de entrada de una escena de narración, para la pantalla de los jugadores. */
export const SCENE_ANIMS = [
  { id: "rise", label: "Elevar", hint: "La tarjeta sube suave y el texto entra línea a línea." },
  { id: "fade", label: "Fundido lento", hint: "Todo aparece despacio desde la oscuridad." },
  { id: "zoom", label: "Acercamiento", hint: "La escena se acerca desde lejos y se enfoca." },
  { id: "slide", label: "Desde un lado", hint: "La tarjeta entra deslizándose desde la izquierda." },
  { id: "curtain", label: "Telón", hint: "Se abre desde el centro, como un telón." },
  { id: "scroll", label: "Pergamino", hint: "Se despliega de arriba abajo, como un pergamino." },
  { id: "flash", label: "Destello", hint: "Un fogonazo de luz y la escena aparece de golpe." },
  { id: "none", label: "Sin animación", hint: "Aparece al instante." },
] as const;

export type SceneAnim = (typeof SCENE_ANIMS)[number]["id"];
export const DEFAULT_SCENE_ANIM: SceneAnim = "rise";
const IDS = new Set<string>(SCENE_ANIMS.map((a) => a.id));

export const animOf = (n: { anim?: string | null }): SceneAnim =>
  (n.anim && IDS.has(n.anim) ? n.anim : DEFAULT_SCENE_ANIM) as SceneAnim;

/** Para guardar: solo se anota si no es la de siempre (y solo si es válida). */
export const animProp = (raw: unknown): { anim?: SceneAnim } =>
  typeof raw === "string" && IDS.has(raw) && raw !== DEFAULT_SCENE_ANIM ? { anim: raw as SceneAnim } : {};
