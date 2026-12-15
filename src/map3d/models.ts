import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Feature } from "../state/types";

/**
 * Modelos 3D reales (KayKit, licencia CC0: Kay Lousberg, kaylousberg.com). Se cargan bajo demanda desde /models,
 * se centran sobre el suelo y se comparten entre todas las copias (la geometría y los materiales no se duplican).
 */
const baseUrl = () => `${import.meta.env.BASE_URL ?? "/"}models/`;

type Entry = { state: "loading" } | { state: "ready"; root: THREE.Group; size: THREE.Vector3 } | { state: "error" };
const cache = new Map<string, Entry>();
const subs = new Set<() => void>();
export const onModelsLoaded = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

const lambertOf = new Map<THREE.Material, THREE.MeshLambertMaterial>();
const toLambert = (src: THREE.Material): THREE.MeshLambertMaterial => {
  let m = lambertOf.get(src); if (m) return m;
  const s = src as THREE.MeshStandardMaterial;
  if (s.map) { s.map.minFilter = THREE.LinearFilter; s.map.generateMipmaps = false; s.map.colorSpace = THREE.SRGBColorSpace; s.map.userData.shared = true; }
  m = new THREE.MeshLambertMaterial({ map: s.map ?? null, color: s.map ? 0xffffff : s.color ?? 0xcccccc, transparent: s.transparent, opacity: s.opacity, side: s.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide });
  m.userData.shared = true; lambertOf.set(src, m); return m;
};
const ghostOf = new Map<THREE.Material, THREE.MeshLambertMaterial>();
/** Versión translúcida (objetos ocultos a los jugadores, que el DM ve en fantasma). */
export function ghostify(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || Array.isArray(m.material)) return;
    const src = m.material as THREE.MeshLambertMaterial; let g = ghostOf.get(src);
    if (!g) { g = src.clone(); g.transparent = true; g.opacity = 0.42; g.depthWrite = false; g.userData.shared = true; ghostOf.set(src, g); }
    m.material = g;
  });
}

const loader = new GLTFLoader();
const normalize = (scene: THREE.Object3D): { root: THREE.Group; size: THREE.Vector3 } => {
  const root = new THREE.Group(); root.add(scene);
  scene.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    m.material = Array.isArray(m.material) ? m.material.map(toLambert) : toLambert(m.material);
    m.geometry.userData.shared = true;
  });
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  scene.position.set(-c.x, -box.min.y, -c.z); root.updateMatrixWorld(true);
  return { root, size };
};

/** Devuelve el modelo si ya está cargado; si no, empieza a cargarlo (y avisa a quien se haya suscrito al terminar). */
export function ensureModel(path: string): { root: THREE.Group; size: THREE.Vector3 } | null {
  const e = cache.get(path);
  if (e?.state === "ready") return e;
  if (e) return null;
  cache.set(path, { state: "loading" });
  loader.load(baseUrl() + path, (gltf) => { const n = normalize(gltf.scene); cache.set(path, { state: "ready", ...n }); subs.forEach((f) => f()); },
    undefined, () => { cache.set(path, { state: "error" }); });
  return null;
}
/** Piezas de un modelo con su transformación ya aplicada a la geometría (para instanciarlas por miles). null si aún no ha cargado. */
const partsCache = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }[]>();
export function modelParts(path: string): { parts: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }[]; size: THREE.Vector3 } | null {
  const m = ensureModel(path); if (!m) return null;
  let p = partsCache.get(path);
  if (!p) {
    m.root.updateMatrixWorld(true); p = [];
    m.root.traverse((o) => {
      const me = o as THREE.Mesh; if (!me.isMesh) return;
      const g = me.geometry.clone().applyMatrix4(me.matrixWorld); g.userData.shared = true;
      p!.push({ geometry: g, material: me.material });
    });
    partsCache.set(path, p);
  }
  return { parts: p, size: m.size };
}
export const modelsPending = (): boolean => [...cache.values()].some((e) => e.state === "loading");

/** Escala uniforme para que un modelo de tamaño `size` quepa en w × d (y, si se pide, en una altura máxima). Con `rotate`, prueba también girado 90°. */
export function fitScale(size: { x: number; y: number; z: number }, w: number, d: number, opt: { maxH?: number; height?: number; rotate?: boolean } = {}): { s: number; turned: boolean } {
  const lim = (sx: number, sz: number) => { let s = Math.min(w / Math.max(sx, 1e-6), d / Math.max(sz, 1e-6)); if (opt.maxH) s = Math.min(s, opt.maxH / Math.max(size.y, 1e-6)); return s; };
  if (opt.height) return { s: opt.height / Math.max(size.y, 1e-6), turned: false };
  const a = lim(size.x, size.z), b = opt.rotate ? lim(size.z, size.x) : 0;
  return b > a ? { s: b, turned: true } : { s: a, turned: false };
}

/** Una copia lista para colocar: centrada en (0,0), apoyada en y=0 y ajustada al hueco que se le da. */
export function modelInstance(plan: ModelPlan): THREE.Group | null {
  const m = ensureModel(plan.file); if (!m) return null;
  const { s, turned } = fitScale(m.size, plan.w, plan.d, plan);
  const inst = m.root.clone(true); inst.scale.setScalar(s); if (turned) inst.rotation.y = Math.PI / 2;
  const g = new THREE.Group(); g.add(inst); g.userData.scale = s; return g;
}

export interface ModelPlan { file: string; w: number; d: number; maxH?: number; height?: number; rotate?: boolean }

const hash = (a: number, b: number) => (Math.imul(a * 73856093 ^ b * 19349663, 2654435761) >>> 24) / 255;

/** Qué modelo usa cada objeto del mapa (null: sigue dibujándose con formas simples). */
export function decorModel(f: Pick<Feature, "kind" | "x" | "y" | "w" | "h">): ModelPlan | null {
  const w = f.w, d = f.h, r = Math.min(w, d), h = hash(f.x, f.y);
  switch (f.kind) {
    case "barrel": return { file: h < 0.5 ? "dungeon/barrel_large.glb" : "dungeon/keg.glb", w: 0.74 * Math.min(1.4, r), d: 0.74 * Math.min(1.4, r) };
    case "crate": return r >= 2 ? { file: "dungeon/crates_stacked.glb", w: w - 0.1, d: d - 0.1 } : { file: h < 0.5 ? "dungeon/box_large.glb" : "dungeon/box_small.glb", w: 0.8 * Math.min(1.5, r), d: 0.8 * Math.min(1.5, r) };
    case "table": {
      const long = Math.max(w, d) >= 3 && Math.min(w, d) <= 2, big = w * d >= 3;
      return { file: long ? "dungeon/table_long.glb" : big ? "dungeon/table_medium.glb" : "dungeon/table_small.glb", w: w - 0.08, d: d - 0.08, rotate: true };
    }
    case "chair": return { file: h < 0.7 ? "dungeon/chair.glb" : "dungeon/stool.glb", w: 0.62, d: 0.62 };
    case "pillar": return { file: "dungeon/pillar.glb", w: 0.95 * Math.min(1.4, r), d: 0.95 * Math.min(1.4, r) };
    case "bed": return { file: "dungeon/bed_decorated.glb", w: w - 0.06, d: d - 0.06, rotate: true };
    case "bookshelf": return { file: "dungeon/shelves.glb", w: w - 0.06, d: Math.min(0.7, d), maxH: 2.1 };
    case "torch": return { file: "dungeon/torch_lit.glb", w: 0.6, d: 0.6, height: 1.45 };
    case "rubble": return { file: h < 0.5 ? "dungeon/rubble_large.glb" : "dungeon/rubble_half.glb", w: w - 0.1, d: d - 0.1, maxH: 0.8 };
    case "tree": { const k = 2.3 + 0.45 * Math.min(r, 3); return { file: r >= 3 ? "hex/trees_A_medium.gltf" : h < 0.5 ? "hex/tree_single_A.gltf" : "hex/tree_single_B.gltf", w: 9, d: 9, height: r >= 3 ? k * 0.9 : k }; }
    case "bush": return { file: h < 0.5 ? "hex/trees_A_small.gltf" : "hex/trees_B_small.gltf", w: 1.5 * Math.min(1.6, r), d: 1.5 * Math.min(1.6, r), maxH: 0.95 };
    case "rock": { const k = ["A", "B", "C", "D", "E"][Math.floor(h * 5) % 5]; return { file: `hex/rock_single_${k}.gltf`, w: 0.95 * Math.min(1.6, r), d: 0.95 * Math.min(1.6, r), maxH: 0.9 }; }
    default: return null;
  }
}
export const chestModel = (f: Pick<Feature, "w" | "h">): ModelPlan => ({ file: "dungeon/chest_gold.glb", w: 0.9 * f.w, d: 0.7 * f.h });
