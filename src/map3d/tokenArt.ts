import type { TokenShape } from "../state/settings";
import type { Kind } from "../state/types";

/** Colores por bando, iguales que los bordes de las fichas 2D. */
export const KIND_COLOR: Record<Kind, string> = { pc: "#6fcf7a", ally: "#6fb4ff", enemy: "#f0686b" };

/** Color de la barra de vida según lo que le queda. */
export function hpColor(ratio: number): string {
  if (ratio <= 0.25) return "#e0484c";
  if (ratio <= 0.55) return "#e8b23c";
  return "#5fc46a";
}

export interface TokenArt {
  name: string; kind: Kind; hp: number; maxHp: number; tempHp: number;
  /** false: se muestra «?» y nunca la imagen. */
  revealed: boolean;
  /** false: sin barra ni números de PV (enemigos en la presentación). */
  showHp: boolean;
  /** Clave del retrato (solo para saber cuándo hay que redibujar). */
  imageKey: string | null;
  shape: TokenShape;
  /** false: sin nombre sobre la ficha. */
  showName: boolean;
  /** Encuadre de la imagen: escala y desplazamiento (fracción del radio). */
  imgScale?: number; imgX?: number; imgY?: number;
}

/** Texto que cambia cuando la ficha hay que redibujarla (así no se rehace la textura sin motivo). */
export const tokenSignature = (a: TokenArt, portraitReady: boolean) =>
  [a.name, a.kind, a.hp, a.maxHp, a.tempHp, a.revealed ? 1 : 0, a.showHp ? 1 : 0, a.revealed ? (a.imageKey ?? "") : "", portraitReady ? 1 : 0, a.shape, a.showName ? 1 : 0, a.imgScale ?? 1, a.imgX ?? 0, a.imgY ?? 0].join("|");

export const initialsOf = (name: string) => name.trim().slice(0, 2) || "?";

export const SPRITE_W = 256;
export const SPRITE_H = 280;

type Img = CanvasImageSource & { width: number; height: number };

/** Dibuja la ficha de pie: nombre y barra de vida arriba, retrato circular con el aro del bando abajo. */
export function drawTokenArt(ctx: CanvasRenderingContext2D, a: TokenArt, portrait: Img | null) {
  const W = SPRITE_W, H = SPRITE_H;
  ctx.clearRect(0, 0, W, H);
  const color = KIND_COLOR[a.kind];
  const down = a.hp <= 0;
  const cx = W / 2, cy = 200, r = 74; // el retrato ocupa ~0,93 casillas: la ficha cabe en su casilla

  // Retrato: disco, cuadrado redondeado o retrato con marco, según los ajustes
  const path = () => {
    ctx.beginPath();
    if (a.shape === "disc") ctx.arc(cx, cy, r, 0, Math.PI * 2);
    else ctx.roundRect(cx - r, cy - r, r * 2, r * 2, a.shape === "frame" ? 11 : 26);
    ctx.closePath();
  };
  ctx.save(); path(); ctx.clip();
  ctx.fillStyle = "#2b2d36"; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  if (a.revealed && portrait) {
    const s = Math.max((r * 2) / portrait.width, (r * 2) / portrait.height) * (a.imgScale ?? 1);
    const w = portrait.width * s, h = portrait.height * s;
    ctx.drawImage(portrait, cx - w / 2 + (a.imgX ?? 0) * r, cy - h / 2 + (a.imgY ?? 0) * r, w, h);
  } else {
    ctx.fillStyle = "#eeeef2"; ctx.font = "bold 66px Inter, system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(a.revealed ? initialsOf(a.name) : "?", cx, cy + 3);
  }
  if (down) { ctx.fillStyle = "rgba(10,10,14,.62)"; ctx.fillRect(cx - r, cy - r, r * 2, r * 2); }
  ctx.restore();
  const ring = down ? "#77777f" : color;
  if (a.shape === "frame") { // marco de dos filos: aro del bando y filete interior claro
    ctx.lineWidth = 14; ctx.strokeStyle = ring; path(); ctx.stroke();
    ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.roundRect(cx - r + 9, cy - r + 9, r * 2 - 18, r * 2 - 18, 8); ctx.stroke(); ctx.restore();
    for (const [x, y] of [[cx - r, cy - r], [cx + r, cy - r], [cx - r, cy + r], [cx + r, cy + r]]) { ctx.fillStyle = "#f2f2f5"; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill(); }
  } else { ctx.lineWidth = 12; ctx.strokeStyle = ring; path(); ctx.stroke(); }
  if (down) {
    ctx.fillStyle = "#eeeef2"; ctx.font = "66px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("☠", cx, cy + 3);
  }

  // Nombre
  const label = a.revealed ? a.name : "?";
  if (a.showName) {
  ctx.font = "bold 38px Inter, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  let text = label;
  while (text.length > 1 && ctx.measureText(text).width > W - 16) text = text.slice(0, -1);
  if (text !== label) text = `${text.trimEnd()}…`;
  ctx.lineWidth = 8; ctx.strokeStyle = "rgba(0,0,0,.85)"; ctx.strokeText(text, cx, 28);
  ctx.fillStyle = "#fff"; ctx.fillText(text, cx, 28);
  }

  // Barra de vida
  if (a.showHp && a.maxHp > 0) {
    const bx = 14, by = 62, bw = W - 28, bh = 38, ratio = Math.min(1, Math.max(0, a.hp / a.maxHp));
    const rr = (x: number, y: number, w: number, h: number) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); };
    ctx.fillStyle = "rgba(0,0,0,.7)"; rr(bx - 3, by - 3, bw + 6, bh + 6); ctx.fill();
    ctx.fillStyle = "#3a2a31"; rr(bx, by, bw, bh); ctx.fill();
    if (ratio > 0) { ctx.fillStyle = hpColor(ratio); rr(bx, by, Math.max(bh * 0.6, bw * ratio), bh); ctx.fill(); }
    if (a.tempHp > 0) { ctx.strokeStyle = "#7fd8ff"; ctx.lineWidth = 4; rr(bx, by, bw, bh); ctx.stroke(); }
    ctx.font = "bold 28px Inter, system-ui, sans-serif"; ctx.textBaseline = "middle"; ctx.textAlign = "center";
    const t = `${Math.max(0, a.hp)}/${a.maxHp}${a.tempHp > 0 ? ` +${a.tempHp}` : ""}`;
    ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.8)"; ctx.strokeText(t, cx, by + bh / 2 + 1);
    ctx.fillStyle = "#fff"; ctx.fillText(t, cx, by + bh / 2 + 1);
  }
}
