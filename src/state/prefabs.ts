import type { Terrain } from "./types";
import { emptyEdges, frameEdges, setEdges, VOID, WALL_HEIGHT } from "./terrain";

/**
 * Maquetas: estructuras prefabricadas (casas, salas, caminos…) que se colocan de un golpe y luego se editan casilla a casilla.
 * Una maqueta guarda material y altura por casilla (mat −1 = «no tocar lo que haya») y los muros finos de sus bordes.
 */
export interface Prefab {
  id: string; name: string; cat: PrefabCat; w: number; h: number;
  mat: number[]; hh: number[];
  /** Muros finos: igual que en `Terrain` (eh: w×(h+1), ev: (w+1)×h). */
  eh: number[]; ev: number[];
}
export type PrefabCat = "edificios" | "mazmorra" | "exterior" | "copiado";
export const PREFAB_CATS: { id: PrefabCat; label: string }[] = [
  { id: "edificios", label: "Edificios" }, { id: "mazmorra", label: "Mazmorra" }, { id: "exterior", label: "Exterior" },
];

/** Letras de las maquetas → [material, altura]. «.» deja intacto lo que haya debajo. */
const LEGEND: Record<string, [number, number]> = {
  "#": [13, WALL_HEIGHT], B: [37, WALL_HEIGHT], W: [36, WALL_HEIGHT], C: [38, WALL_HEIGHT], R: [40, WALL_HEIGHT], H: [39, WALL_HEIGHT],
  x: [1, 0], s: [2, 0], f: [3, 0], c: [10, 0], m: [11, 0], a: [12, 0], o: [30, 0], p: [31, 0], v: [34, 0],
  g: [4, 0], d: [16, 0], e: [18, 0], l: [19, 0], w: [7, 0], q: [27, 0], t: [3, 1], n: [9, 0], _: [VOID, 0],
};
interface Spec { id: string; name: string; cat: PrefabCat; rows: string[]; /** Muros finos: marco de estilo `s` alrededor del rectángulo [x0,y0,x1,y1] de casillas. */ thin?: { s: number; r: [number, number, number, number] }[] }

export function fromSpec(sp: Spec): Prefab {
  const h = sp.rows.length, w = Math.max(...sp.rows.map((r) => r.length));
  const mat = new Array<number>(w * h).fill(-1), hh = new Array<number>(w * h).fill(0);
  sp.rows.forEach((row, y) => [...row].forEach((ch, x) => { const l = LEGEND[ch]; if (l) { mat[y * w + x] = l[0]; hh[y * w + x] = l[1]; } }));
  let t: Terrain = { mat: mat.map((m) => Math.max(0, m)), h: hh };
  for (const th of sp.thin ?? []) t = setEdges(t, w, h, frameEdges(w, h, th.r[0], th.r[1], th.r[2], th.r[3]), th.s);
  const e = emptyEdges(w, h);
  return { id: sp.id, name: sp.name, cat: sp.cat, w, h, mat, hh, eh: t.eh ?? e.eh, ev: t.ev ?? e.ev };
}

const SPECS: Spec[] = [
  { id: "casa-pequena", name: "Casa pequeña", cat: "edificios", rows: [
    "#######", "#ppppp#", "#ppppp#", "#ppppp#", "#ppppp#", "###p###"] },
  { id: "casa-dos-habitaciones", name: "Casa de dos habitaciones", cat: "edificios", rows: [
    "###########", "#fffff#ffff#", "#fffff#ffff#", "#fffff#ffff#", "#fffffpffff#", "#fffff#ffff#", "#####f#####"] },
  { id: "cabana", name: "Cabaña de madera", cat: "edificios", rows: [
    "WWWWWW", "WffffW", "WffffW", "WffffW", "WWfWWW"] },
  { id: "casa-ladrillo", name: "Casa de ladrillo con tarima", cat: "edificios", rows: [
    "BBBBBBBBB", "BttttfffB", "BttttfffB", "BfffffffB", "BBBBfBBBB"] },
  { id: "taberna", name: "Taberna con barra", cat: "edificios", rows: [
    "#############", "#fffffffffff#", "#ffWWWWWWfff#", "#fffffffffff#", "#fffffffffff#", "#fffffffffff#", "#fffffffffff#", "######f######"] },
  { id: "torre", name: "Torre cuadrada", cat: "edificios", rows: [
    "#####", "#sss#", "#sss#", "#sss#", "##s##"] },
  { id: "torreon", name: "Torreón (esquinas cortadas)", cat: "edificios", rows: [
    ".#####.", "##sss##", "#sssss#", "#sssss#", "#sssss#", "##sss##", ".##s##."] },
  { id: "templo", name: "Templo con nave y altar", cat: "edificios", rows: [
    "#############", "#mmmmmmmmmmm#", "#mmmmtttmmmm#", "#mmmmcccmmmm#", "#mmmmmmmmmmm#", "#mmmmmmmmmmm#", "######m######"] },
  { id: "sala", name: "Sala rectangular", cat: "mazmorra", rows: [
    "#########", "#xxxxxxx#", "#xxxxxxx#", "#xxxxxxx#", "#xxxxxxx#", "####x####"] },
  { id: "pasillo", name: "Pasillo recto", cat: "mazmorra", rows: [
    "#####", "#xxx#", "#xxx#", "#xxx#", "#xxx#", "#xxx#", "#xxx#", "#####"] },
  { id: "cruce", name: "Cruce de pasillos", cat: "mazmorra", rows: [
    "###xxx###", "###xxx###", "###xxx###", "xxxxxxxxx", "xxxxxxxxx", "xxxxxxxxx", "###xxx###", "###xxx###", "###xxx###"] },
  { id: "pasillo-t", name: "Pasillo en T", cat: "mazmorra", rows: [
    "#########", "xxxxxxxxx", "xxxxxxxxx", "xxxxxxxxx", "###xxx###", "###xxx###", "###xxx###"] },
  { id: "pasillo-l", name: "Pasillo en L", cat: "mazmorra", rows: [
    "#####.....", "#xxx#.....", "#xxx#.....", "#xxx######", "#xxxxxxxxx", "#xxxxxxxxx", "##########"] },
  { id: "cripta", name: "Cripta con nichos", cat: "mazmorra", rows: [
    "###############", "#ooooooooooooo#", "#o##o##o##o##o#", "#ooooooooooooo#", "#o##o##o##o##o#", "#ooooooooooooo#", "#######o#######"] },
  { id: "sala-trono", name: "Sala del trono", cat: "mazmorra", rows: [
    "###############", "#cccttttttcccc#", "#cccttttttcccc#", "#ccccccccccccc#", "#ccccccccccccc#", "#ccccccccccccc#", "#ccccccccccccc#", "#######c#######"] },
  { id: "cueva", name: "Caverna irregular", cat: "mazmorra", rows: [
    "..RRRR....", ".RvvvvRR..", "RvvvvvvvR.", "RvvvvvvvvR", ".RvvvvvvvR", "..RvvvvvR.", "...RRvvR..", ".....RvvR.", "......RRR."] },
  { id: "celda", name: "Celdas con reja", cat: "mazmorra", rows: [
    "#############", "#xx#xx#xx#xx#", "#xx#xx#xx#xx#", "#xx#xx#xx#xx#", "#xxxxxxxxxxx#", "#xxxxxxxxxxx#", "######x######"] },
  { id: "patio-valla", name: "Patio con valla", cat: "exterior", rows: [
    "gggggggg", "gggggggg", "gggggggg", "gggggggg", "gggggggg"], thin: [{ s: 4, r: [0, 0, 7, 4] }] },
  { id: "corral", name: "Corral con seto", cat: "exterior", rows: [
    "HHHHHHH", "HgggggH", "HgggggH", "HgggggH", "HHHgHHH"] },
  { id: "plaza", name: "Plaza con fuente", cat: "exterior", rows: [
    "aaaaaaaaa", "aaaaaaaaa", "aaaaaaaaa", "aaaawaaaa", "aaawwwaaa", "aaaawaaaa", "aaaaaaaaa", "aaaaaaaaa", "aaaaaaaaa"] },
  { id: "camino-cruz", name: "Camino en cruz", cat: "exterior", rows: [
    "....ddd....", "....ddd....", "....ddd....", "ddddddddddd", "ddddddddddd", "ddddddddddd", "....ddd....", "....ddd....", "....ddd...."] },
  { id: "puente", name: "Puente de madera sobre río", cat: "exterior", rows: [
    "..ww..", "ffffff", "ffffff", "..ww.."] },
  { id: "ruinas", name: "Ruinas", cat: "exterior", rows: [
    "#..##.#..", "#.......#", "..ssss...", "#.ssss..#", "..ssss...", "#...#.#.."] },
  { id: "estanque", name: "Estanque con orilla", cat: "exterior", rows: [
    ".qqqqq.", "qqwwwqq", "qwwwwwq", "qqwwwqq", ".qqqqq."] },
];
export const PREFABS: Prefab[] = SPECS.map(fromSpec);
export const prefabById = (id: string): Prefab | undefined => PREFABS.find((p) => p.id === id);

/** Gira 90° a la derecha (reloj). Los muros finos giran con la maqueta. */
export function rotate(p: Prefab): Prefab {
  const { w, h } = p, nw = h, nh = w;
  const mat = new Array<number>(nw * nh).fill(-1), hh = new Array<number>(nw * nh).fill(0);
  const e = emptyEdges(nw, nh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const nx = h - 1 - y, ny = x; mat[ny * nw + nx] = p.mat[y * w + x]; hh[ny * nw + nx] = p.hh[y * w + x]; }
  for (let y = 0; y <= h; y++) for (let x = 0; x < w; x++) { const v = p.eh[y * w + x]; if (v) e.ev[x * (nw + 1) + (h - y)] = v; }          // borde horizontal → vertical
  for (let y = 0; y < h; y++) for (let x = 0; x <= w; x++) { const v = p.ev[y * (w + 1) + x]; if (v) e.eh[x * nw + (h - y - 1)] = v; }          // borde vertical → horizontal
  return { ...p, w: nw, h: nh, mat, hh, eh: e.eh, ev: e.ev };
}
/** Espejo izquierda↔derecha. */
export function flip(p: Prefab): Prefab {
  const { w, h } = p, mat = p.mat.slice(), hh = p.hh.slice(), eh = p.eh.slice(), ev = p.ev.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { mat[y * w + x] = p.mat[y * w + (w - 1 - x)]; hh[y * w + x] = p.hh[y * w + (w - 1 - x)]; }
  for (let y = 0; y <= h; y++) for (let x = 0; x < w; x++) eh[y * w + x] = p.eh[y * w + (w - 1 - x)];
  for (let y = 0; y < h; y++) for (let x = 0; x <= w; x++) ev[y * (w + 1) + x] = p.ev[y * (w + 1) + (w - x)];
  return { ...p, mat, hh, eh, ev };
}
export function oriented(p: Prefab, rot: number, mirror: boolean): Prefab {
  let q = mirror ? flip(p) : p;
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) q = rotate(q);
  return q;
}

/** Esquina de arriba a la izquierda para colocar la maqueta con el centro en la casilla tocada. */
export const originFor = (p: Prefab, cx: number, cy: number) => ({ ox: cx - Math.floor(p.w / 2), oy: cy - Math.floor(p.h / 2) });

/** Coloca la maqueta en el terreno (lo que se sale del mapa se recorta). */
export function stamp(t: Terrain, cols: number, rows: number, p: Prefab, ox: number, oy: number): Terrain {
  const mat = t.mat.slice(), h = t.h.slice();
  const base = t.eh && t.ev ? { eh: t.eh, ev: t.ev } : emptyEdges(cols, rows);
  const eh = base.eh.slice(), ev = base.ev.slice();
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const m = p.mat[y * p.w + x], X = ox + x, Y = oy + y; if (m < 0 || X < 0 || Y < 0 || X >= cols || Y >= rows) continue;
    mat[Y * cols + X] = m; h[Y * cols + X] = p.hh[y * p.w + x];
    // lo que había de muros finos en esa casilla se va; los de la maqueta se ponen debajo
  }
  for (let y = 0; y <= p.h; y++) for (let x = 0; x < p.w; x++) { const v = p.eh[y * p.w + x], X = ox + x, Y = oy + y; if (v && X >= 0 && X < cols && Y >= 0 && Y <= rows) eh[Y * cols + X] = v; }
  for (let y = 0; y < p.h; y++) for (let x = 0; x <= p.w; x++) { const v = p.ev[y * (p.w + 1) + x], X = ox + x, Y = oy + y; if (v && X >= 0 && X <= cols && Y >= 0 && Y < rows) ev[Y * (cols + 1) + X] = v; }
  return { ...t, mat, h, ...(eh.some(Boolean) || ev.some(Boolean) ? { eh, ev } : { eh: undefined, ev: undefined }) };
}

/** Copia una zona del mapa como maqueta (las casillas vacías no se pisan al pegar). */
export function copyRegion(t: Terrain, cols: number, rows: number, ax: number, ay: number, bx: number, by: number): Prefab {
  const x0 = Math.max(0, Math.min(ax, bx)), x1 = Math.min(cols - 1, Math.max(ax, bx)), y0 = Math.max(0, Math.min(ay, by)), y1 = Math.min(rows - 1, Math.max(ay, by));
  const w = x1 - x0 + 1, h = y1 - y0 + 1, e = emptyEdges(w, h);
  const mat = new Array<number>(w * h).fill(-1), hh = new Array<number>(w * h).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y0 + y) * cols + x0 + x; if (t.mat[i] !== 0) { mat[y * w + x] = t.mat[i]; hh[y * w + x] = t.h[i]; } }
  for (let y = 0; y <= h; y++) for (let x = 0; x < w; x++) e.eh[y * w + x] = t.eh?.[(y0 + y) * cols + x0 + x] ?? 0;
  for (let y = 0; y < h; y++) for (let x = 0; x <= w; x++) e.ev[y * (w + 1) + x] = t.ev?.[(y0 + y) * (cols + 1) + x0 + x] ?? 0;
  return { id: "copiado", name: "Zona copiada", cat: "copiado", w, h, mat, hh, eh: e.eh, ev: e.ev };
}

/** Terreno para dibujar la vista previa de una maqueta. */
export const prefabTerrain = (p: Prefab): Terrain => ({ mat: p.mat.map((m) => Math.max(0, m)), h: p.hh, ...(p.eh.some(Boolean) || p.ev.some(Boolean) ? { eh: p.eh, ev: p.ev } : {}) });
