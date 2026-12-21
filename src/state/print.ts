import type { Terrain } from "./types";
import { drawTerrain } from "./terrainDraw";

/** Papeles (mm, vertical). */
export const PAPERS = { A4: [210, 297], A3: [297, 420], Letter: [215.9, 279.4] } as const;
export type Paper = keyof typeof PAPERS;

export interface PrintOpts { paper: Paper; landscape: boolean; marginMm: number; /** Lado de una casilla impresa, en mm (25 mm ≈ 1 pulgada: el tamaño de las miniaturas). */ cellMm: number; grid: boolean }
export interface PrintLayout {
  pageW: number; pageH: number;
  /** Casillas que caben por hoja. */ perCols: number; perRows: number;
  /** Hojas a lo ancho y a lo alto. */ pagesX: number; pagesY: number;
  /** Zona imprimible. */ usableW: number; usableH: number;
}
export function paperSize(o: Pick<PrintOpts, "paper" | "landscape">): [number, number] {
  const [w, h] = PAPERS[o.paper]; return o.landscape ? [h, w] : [w, h];
}
/** Reparte el mapa en hojas: cuántas casillas caben en cada una y cuántas hojas hacen falta. */
export function layoutPages(cols: number, rows: number, o: PrintOpts): PrintLayout {
  const [pageW, pageH] = paperSize(o);
  const usableW = Math.max(10, pageW - 2 * o.marginMm), usableH = Math.max(10, pageH - 2 * o.marginMm - 6); // 6 mm para la etiqueta de la hoja
  const cell = Math.max(3, o.cellMm);
  const perCols = Math.max(1, Math.floor(usableW / cell + 1e-6)), perRows = Math.max(1, Math.floor(usableH / cell + 1e-6));
  return { pageW, pageH, perCols, perRows, pagesX: Math.ceil(cols / perCols), pagesY: Math.ceil(rows / perRows), usableW, usableH };
}
/** Tamaño de casilla (mm) para que el mapa quepa en `pagesX` hojas de ancho. */
export function cellMmForPagesWide(cols: number, o: Pick<PrintOpts, "paper" | "landscape" | "marginMm">, pagesX: number): number {
  const [pageW] = paperSize(o); const usableW = pageW - 2 * o.marginMm;
  // Con p hojas caben perCols = floor(cols / p) casillas en cada una: se busca la casilla más grande que lo permita.
  const perCols = Math.ceil(cols / Math.max(1, pagesX));
  return Math.floor((usableW / perCols) * 10) / 10;
}
/** «A1», «B3»…: columna de hojas con letra, fila con número. */
export const sheetName = (px: number, py: number) => `${String.fromCharCode(65 + (px % 26))}${py + 1}`;

/** Trozo del terreno (casillas x0..x0+w-1, y0..y0+h-1), con sus muros finos. */
export function sliceTerrain(t: Terrain, cols: number, rows: number, x0: number, y0: number, w: number, h: number): Terrain {
  const mat = new Array<number>(w * h).fill(0), hh = new Array<number>(w * h).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const sx = x0 + x, sy = y0 + y; if (sx < 0 || sy < 0 || sx >= cols || sy >= rows) continue; mat[y * w + x] = t.mat[sy * cols + sx]; hh[y * w + x] = t.h[sy * cols + sx]; }
  const out: Terrain = { mat, h: hh };
  for (const k of ["l2", "l3"] as const) {
    const src = t[k]; if (!src) continue;
    const a = new Array<number>(w * h).fill(0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const sx = x0 + x, sy = y0 + y; if (sx >= 0 && sy >= 0 && sx < cols && sy < rows) a[y * w + x] = src[sy * cols + sx] ?? 0; }
    if (a.some(Boolean)) out[k] = a;
  }
  if (t.eh && t.ev) {
    const eh = new Array<number>(w * (h + 1)).fill(0), ev = new Array<number>((w + 1) * h).fill(0);
    for (let y = 0; y <= h; y++) for (let x = 0; x < w; x++) { const sx = x0 + x, sy = y0 + y; if (sx >= 0 && sx < cols && sy >= 0 && sy <= rows) eh[y * w + x] = t.eh[sy * cols + sx] ?? 0; }
    for (let y = 0; y < h; y++) for (let x = 0; x <= w; x++) { const sx = x0 + x, sy = y0 + y; if (sx >= 0 && sx <= cols && sy >= 0 && sy < rows) ev[y * (w + 1) + x] = t.ev[sy * (cols + 1) + sx] ?? 0; }
    if (eh.some(Boolean) || ev.some(Boolean)) { out.eh = eh; out.ev = ev; }
  }
  return out;
}

const canvasOf = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

/** Una hoja lista para imprimir, a `dpi` puntos por pulgada. */
export function renderSheet(t: Terrain, cols: number, rows: number, L: PrintLayout, o: PrintOpts, sx: number, sy: number, dpi: number, label: string): HTMLCanvasElement {
  const mmPx = dpi / 25.4, page = canvasOf(L.pageW * mmPx, L.pageH * mmPx), g = page.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, page.width, page.height);
  const x0 = sx * L.perCols, y0 = sy * L.perRows, w = Math.min(L.perCols, cols - x0), h = Math.min(L.perRows, rows - y0);
  const cellPx = o.cellMm * mmPx, drawPx = Math.max(12, Math.min(160, Math.round(cellPx)));
  // se dibuja con una casilla de margen alrededor: los bordes suaves y las sombras necesitan ver a los vecinos
  const ax = Math.max(0, x0 - 1), ay = Math.max(0, y0 - 1), bx = Math.min(cols, x0 + w + 1), by = Math.min(rows, y0 + h + 1);
  const part = sliceTerrain(t, cols, rows, ax, ay, bx - ax, by - ay);
  const img = drawTerrain(part, bx - ax, by - ay, drawPx, { shading: true, hideBarriers: true, grid: false });
  const left = o.marginMm * mmPx, top = (o.marginMm + 6) * mmPx;
  g.save(); g.beginPath(); g.rect(left, top, w * cellPx, h * cellPx); g.clip();
  const k = cellPx / drawPx; g.imageSmoothingQuality = "high";
  g.drawImage(img, left - (x0 - ax) * cellPx, top - (y0 - ay) * cellPx, img.width * k, img.height * k);
  if (o.grid) {
    g.strokeStyle = "rgba(0,0,0,.4)"; g.lineWidth = Math.max(1, dpi / 150); g.beginPath();
    for (let i = 0; i <= w; i++) { const x = left + i * cellPx; g.moveTo(x, top); g.lineTo(x, top + h * cellPx); }
    for (let j = 0; j <= h; j++) { const y = top + j * cellPx; g.moveTo(left, y); g.lineTo(left + w * cellPx, y); }
    g.stroke();
  }
  g.restore();
  // marco de corte y marcas en las esquinas
  g.strokeStyle = "#000"; g.lineWidth = Math.max(1, dpi / 100); g.strokeRect(left, top, w * cellPx, h * cellPx);
  const m = 3 * mmPx;
  for (const [cx, cy] of [[left, top], [left + w * cellPx, top], [left, top + h * cellPx], [left + w * cellPx, top + h * cellPx]]) {
    g.beginPath(); g.moveTo(cx - m, cy); g.lineTo(cx + m, cy); g.moveTo(cx, cy - m); g.lineTo(cx, cy + m); g.stroke();
  }
  g.fillStyle = "#333"; g.font = `${Math.round(3.4 * mmPx)}px sans-serif`; g.textBaseline = "top";
  g.fillText(label, left, (o.marginMm - 0.5) * mmPx + 1);
  return page;
}

/** Hoja de montaje: el mapa entero con las hojas numeradas, para saber cómo se pegan. */
export function renderOverview(t: Terrain, cols: number, rows: number, L: PrintLayout, o: PrintOpts, included: (sx: number, sy: number) => boolean, dpi: number, title: string): HTMLCanvasElement {
  const mmPx = dpi / 25.4, page = canvasOf(L.pageW * mmPx, L.pageH * mmPx), g = page.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, page.width, page.height);
  const left = o.marginMm * mmPx, top = (o.marginMm + 12) * mmPx, availW = L.usableW * mmPx, availH = (L.pageH - 2 * o.marginMm - 24) * mmPx;
  const k = Math.min(availW / cols, availH / rows), px = Math.max(4, Math.min(24, Math.floor(k)));
  const img = drawTerrain(t, cols, rows, px, { shading: false, hideBarriers: true });
  g.save(); g.translate(left, top); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, cols * k, rows * k);
  g.lineWidth = Math.max(1.5, dpi / 90); g.font = `bold ${Math.round(Math.min(10, Math.max(4, L.perCols * k / mmPx / 3)) * mmPx)}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  for (let sy = 0; sy < L.pagesY; sy++) for (let sx = 0; sx < L.pagesX; sx++) {
    const x = sx * L.perCols * k, y = sy * L.perRows * k, w = Math.min(L.perCols, cols - sx * L.perCols) * k, h = Math.min(L.perRows, rows - sy * L.perRows) * k;
    if (!included(sx, sy)) { g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(x, y, w, h); }
    g.strokeStyle = "#c00"; g.strokeRect(x, y, w, h);
    g.fillStyle = "rgba(0,0,0,.7)"; g.fillText(sheetName(sx, sy), x + w / 2, y + h / 2);
  }
  g.restore();
  g.fillStyle = "#000"; g.textAlign = "left"; g.textBaseline = "top"; g.font = `bold ${Math.round(5 * mmPx)}px sans-serif`; g.fillText(title, left, o.marginMm * mmPx);
  g.font = `${Math.round(3.4 * mmPx)}px sans-serif`; g.fillStyle = "#333";
  g.fillText(`Montaje: ${L.pagesX}×${L.pagesY} hojas · 1 casilla = ${o.cellMm} mm · corta por el marco negro y pega por las marcas de las esquinas`, left, (o.marginMm + 6.5) * mmPx);
  return page;
}

// ------------------------------------------------------------------ PDF (sin librerías: una imagen JPEG por página)
const enc = new TextEncoder();
/** Compone un PDF con una imagen JPEG por hoja (a tamaño de papel completo). */
export function buildPdf(jpegs: { data: Uint8Array; w: number; h: number }[], pageWmm: number, pageHmm: number): Blob {
  const pt = (mm: number) => +(mm * 72 / 25.4).toFixed(2), W = pt(pageWmm), H = pt(pageHmm);
  const parts: Uint8Array[] = []; const offsets: number[] = []; let len = 0;
  const push = (b: Uint8Array | string) => { const u = typeof b === "string" ? enc.encode(b) : b; parts.push(u); len += u.length; };
  const obj = (n: number, body: string | Uint8Array[]) => { offsets[n] = len; push(`${n} 0 obj\n`); if (typeof body === "string") push(body); else body.forEach(push); push("\nendobj\n"); };
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = jpegs.length, kids = jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
  jpegs.forEach((j, i) => {
    const p = 3 + i * 3, c = p + 1, im = p + 2, content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${c} 0 R >>`);
    obj(c, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(im, [enc.encode(`<< /Type /XObject /Subtype /Image /Width ${j.w} /Height ${j.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.data.length} >>\nstream\n`), j.data, enc.encode("\nendstream")]);
  });
  const total = 3 + n * 3, xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
export const canvasToJpeg = (cv: HTMLCanvasElement, quality = 0.9): Promise<Uint8Array> =>
  new Promise((res, rej) => cv.toBlob((b) => (b ? b.arrayBuffer().then((a) => res(new Uint8Array(a))) : rej(new Error("jpeg"))), "image/jpeg", quality));
