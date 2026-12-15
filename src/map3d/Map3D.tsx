import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { loadImage } from "../state/images";
import { DEFAULT_MAPS, roomCellSet, seenThroughFog, type Feature, type WallPiece } from "../state/defaultMaps";
import { mapFeatures } from "../state/features";
import { areaInCells, cellAt, distanceCells, formatDistance, pointInArea, type Area, type Cell } from "../state/geometry";
import type { Combatant, MapDef, Template, Token } from "../state/types";
import { areaYaw, snapToCell, toFraction } from "./coords";
import { getPortrait } from "./portraits";
import { camBus } from "../sync";
import { isPlayerView } from "../view";
import { KIND_COLOR, SPRITE_H, SPRITE_W, drawTokenArt, tokenSignature, type TokenArt } from "./tokenArt";

export type Tool = "move" | "reveal" | "hide" | "measure" | "area" | "feature";
/** Muros de los mapas de ejemplo: altos (con volumen), bajos (no tapan las fichas) u ocultos. */
export type WallMode = "high" | "low" | "off";

export interface Map3DProps {
  map: MapDef; walls: WallMode; snap: boolean; tool: Tool; brush: number; playerView: boolean; hideEnemyHp: boolean; presenting: boolean;
  tokens: Token[]; combatants: Combatant[]; activeId?: string;
  templates: Template[]; selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAddTemplate: (x: number, y: number) => string | null;
  onUpdateTemplate: (id: string, patch: Partial<Omit<Template, "id" | "mapId">>) => void;
  onMove: (id: string, x: number, y: number) => void;
  onPaint: (cx: number, cy: number, reveal: boolean) => void;
  /** Abre o cierra una puerta, trampilla, cofre o reja. */
  onToggleFeature: (id: string) => void;
  /** Herramienta «Objetos»: objeto propio seleccionado, y colocar / mover uno (el punto va en casillas, con decimales). */
  selectedFeatureId: string | null;
  onSelectFeature: (id: string | null) => void;
  onAddFeature: (px: number, py: number) => string | null;
  onUpdateFeature: (id: string, patch: { x: number; y: number }) => void;
  /** WebGL no está disponible: el panel vuelve al mapa 2D. */
  onUnavailable: () => void;
}

interface TokenObj {
  group: THREE.Group; sprite: THREE.Sprite; pedestal: THREE.Mesh; ringActive: THREE.Mesh; ringArea: THREE.Mesh;
  canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; sig: string; portrait: ImageBitmap | null; portraitKey: string | null;
}
interface Label { el: HTMLDivElement; at: THREE.Vector3 }

type Engine = {
  update(): void; dispose(): void;
  camera(action: "left" | "right" | "in" | "out" | "top" | "reset"): void;
};

const FOG_PX = 12;

function createEngine(host: HTMLDivElement, getProps: () => Map3DProps): Engine {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); // lanza si no hay WebGL
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.12;
  controls.minPolarAngle = 0.05; controls.maxPolarAngle = 1.35;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  const world = new THREE.Group(); scene.add(world);        // suelo, rejilla, niebla
  const tokenLayer = new THREE.Group(); scene.add(tokenLayer);
  const wallLayer = new THREE.Group(); scene.add(wallLayer);
  const featLayer = new THREE.Group(); scene.add(featLayer);
  const areaLayer = new THREE.Group(); scene.add(areaLayer);
  scene.add(new THREE.AmbientLight(0xffffff, 1.15));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.9); sun.position.set(-0.6, 1.2, 0.9); scene.add(sun);
  const rulerLayer = new THREE.Group(); scene.add(rulerLayer);
  const labelLayer = document.createElement("div"); labelLayer.className = "map3d-labels"; host.appendChild(labelLayer);

  let dirty = true, raf = 0, disposed = false, mapKey = "", lastMapId = "";
  const mark = () => { dirty = true; };
  controls.addEventListener("change", mark);
  // Cámara compartida: el DM manda la suya y la ventana de jugadores la sigue (sin controles propios).
  let unsubCam = () => {};
  if (isPlayerView) {
    controls.enabled = false;
    unsubCam = camBus.subscribe((c) => {
      controls.target.set(c.t[0], 0, c.t[1]);
      camera.position.set(c.t[0] + c.o[0], c.o[1], c.t[1] + c.o[2]);
      controls.update(); mark();
    });
  } else {
    controls.addEventListener("change", () => {
      const t = controls.target, p = camera.position;
      camBus.send({ t: [t.x, t.z], o: [p.x - t.x, p.y, p.z - t.z] });
    });
  }

  // ---------------------------------------------------------------- suelo, mesa, rejilla y niebla
  let groundTex: THREE.Texture | null = null;
  let ground: THREE.Mesh | null = null, gridLines: THREE.LineSegments | null = null, fogMesh: THREE.Mesh | null = null, fogCv: HTMLCanvasElement | null = null, fogTex: THREE.CanvasTexture | null = null;
  let fogRevealed: unknown = null, fogKey = "";
  let imageToken = 0;

  const disposeObj = (o: THREE.Object3D) => o.traverse((c) => {
    const m = c as THREE.Mesh;
    m.geometry?.dispose?.();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
  });
  const clearGroup = (g: THREE.Group) => { for (const c of [...g.children]) { g.remove(c); disposeObj(c); } };

  const frameCamera = (cols: number, rows: number) => {
    const d = Math.max(cols, rows) * 1.12;
    controls.target.set(cols / 2, 0, rows / 2);
    camera.position.set(cols / 2, d * Math.sin(0.9), rows / 2 + d * Math.cos(0.9));
    controls.minDistance = 4; controls.maxDistance = Math.max(cols, rows) * 2.2;
    controls.update(); mark();
  };

  const buildWorld = (m: MapDef, isNewMap: boolean) => {
    clearGroup(world); groundTex?.dispose(); groundTex = null; ground = null; fogMesh = null; fogTex = null; fogCv = null; fogRevealed = null; fogKey = "";
    const { cols, rows } = m;
    // mesa de madera
    const table = new THREE.Mesh(new THREE.BoxGeometry(cols + 6, 0.4, rows + 6), new THREE.MeshBasicMaterial({ color: 0x241309 }));
    table.position.set(cols / 2, -0.21, rows / 2); world.add(table);
    const plane = new THREE.PlaneGeometry(cols, rows); plane.rotateX(-Math.PI / 2); plane.translate(cols / 2, 0, rows / 2);
    ground = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: 0x2a2230 }));
    world.add(ground);
    // cuadrícula
    const pts: number[] = [];
    for (let i = 0; i <= cols; i++) pts.push(i, 0.012, 0, i, 0.012, rows);
    for (let j = 0; j <= rows; j++) pts.push(0, 0.012, j, cols, 0.012, j);
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    gridLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28 }));
    gridLines.visible = m.showGrid; world.add(gridLines);
    // niebla
    fogCv = document.createElement("canvas"); fogCv.width = cols * FOG_PX; fogCv.height = rows * FOG_PX;
    fogTex = new THREE.CanvasTexture(fogCv); fogTex.colorSpace = THREE.SRGBColorSpace;
    const fp = new THREE.PlaneGeometry(cols, rows); fp.rotateX(-Math.PI / 2); fp.translate(cols / 2, 0.02, rows / 2);
    fogMesh = new THREE.Mesh(fp, new THREE.MeshBasicMaterial({ map: fogTex, transparent: true, depthWrite: false }));
    fogMesh.visible = false; world.add(fogMesh);
    // imagen del mapa (asíncrona; se descarta si mientras tanto cambió el mapa)
    const my = ++imageToken;
    if (m.imageKey) {
      loadImage(m.imageKey).then((b) => (b ? createImageBitmap(b) : null)).then((bmp) => {
        if (!bmp || disposed || my !== imageToken || !ground) return;
        const s = Math.min(1, 4096 / Math.max(bmp.width, bmp.height));
        const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
        cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
        groundTex = new THREE.CanvasTexture(cv); groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        const mat = ground.material as THREE.MeshBasicMaterial; mat.map = groundTex; mat.color.set(0xffffff); mat.needsUpdate = true; mark();
      }).catch(() => {});
    }
    if (isNewMap) frameCamera(cols, rows);
  };

  const updateFog = (m: MapDef, opaque: boolean) => {
    if (!fogMesh || !fogCv || !fogTex) return;
    const key = `${m.fogEnabled}|${opaque}`;
    if (fogRevealed === m.revealed && key === fogKey) return;
    fogRevealed = m.revealed; fogKey = key;
    fogMesh.visible = m.fogEnabled;
    if (!m.fogEnabled) { mark(); return; }
    const ctx = fogCv.getContext("2d")!;
    ctx.clearRect(0, 0, fogCv.width, fogCv.height);
    ctx.fillStyle = opaque ? "rgb(8,4,6)" : "rgba(8,4,6,.62)";
    ctx.fillRect(0, 0, fogCv.width, fogCv.height);
    for (const k of m.revealed) { const [x, y] = k.split(",").map(Number); ctx.clearRect(x * FOG_PX, y * FOG_PX, FOG_PX, FOG_PX); }
    fogTex.needsUpdate = true; mark();
  };

  // ---------------------------------------------------------------- muros con volumen (mapas de ejemplo)
  interface WallObj { obj: THREE.Object3D; x0: number; y0: number; x1: number; y1: number } // x0..y1: casillas que lo «ven»
  let wallObjs: WallObj[] = [];
  let wallKey = "", wallFog: { revealed: unknown; opaque: boolean; mode: WallMode; fog: boolean } | null = null;
  const matCache = new Map<string, THREE.Material>();
  const lambert = (color: string) => { let m = matCache.get(color); if (!m) { m = new THREE.MeshLambertMaterial({ color }); matCache.set(color, m); } return m; };

  const buildWalls = (m: MapDef, mode: WallMode) => {
    clearGroup(wallLayer); wallObjs = []; matCache.forEach((x) => x.dispose()); matCache.clear();
    if (mode === "off" || !m.sample) return;
    const def = DEFAULT_MAPS.find((d) => d.id === m.sample); if (!def) return;
    const k = mode === "low" ? 0.22 : 1;
    const piece = (w: WallPiece): WallObj => {
      if (w.kind === "box") {
        const hh = w.height * k;
        const mats = [lambert(w.color), lambert(w.color), lambert(w.top), lambert(w.color), lambert(w.color), lambert(w.color)];
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w, hh, w.h), mats);
        mesh.position.set(w.x + w.w / 2, hh / 2, w.y + w.h / 2);
        return { obj: mesh, x0: w.x - 1, y0: w.y - 1, x1: w.x + w.w + 1, y1: w.y + w.h + 1 };
      }
      if (w.kind === "cyl") {
        const hh = w.height * k;
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(w.r, w.r, hh, 24), [lambert(w.color), lambert(w.top), lambert(w.color)]);
        mesh.position.set(w.x, hh / 2, w.y);
        return { obj: mesh, x0: w.x - w.r - 1, y0: w.y - w.r - 1, x1: w.x + w.r + 1, y1: w.y + w.r + 1 };
      }
      const g = new THREE.Group(); // árbol: tronco y dos copas cónicas
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(w.r * 0.1, w.r * 0.14, 0.9, 8), lambert("#5a3d24")); trunk.position.y = 0.45;
      const low = new THREE.Mesh(new THREE.ConeGeometry(w.r * 0.85, 1.7, 12), lambert("#2f7a3a")); low.position.y = 1.5;
      const high = new THREE.Mesh(new THREE.ConeGeometry(w.r * 0.6, 1.4, 12), lambert("#3f9a48")); high.position.y = 2.4;
      g.add(trunk, low, high); g.position.set(w.x, 0, w.y); g.scale.y = k;
      return { obj: g, x0: w.x - w.r - 1, y0: w.y - w.r - 1, x1: w.x + w.r + 1, y1: w.y + w.r + 1 };
    };
    for (const w of def.walls()) { const o = piece(w); wallLayer.add(o.obj); wallObjs.push(o); }
    wallFog = null; mark();
  };

  // ---------------------------------------------------------------- puertas, trampillas, cofres y rejas
  interface FeatObj { f: Feature; group: THREE.Group; p: number; target: number; set(p: number): void; b: { x0: number; y0: number; x1: number; y1: number } }
  let featObjs: FeatObj[] = [];
  let featHits: THREE.Object3D[] = [];
  let featKey = "";
  const fmats = new Map<string, THREE.Material>();
  const fl = (color: string) => { let m = fmats.get(color); if (!m) { m = new THREE.MeshLambertMaterial({ color }); fmats.set(color, m); } return m; };
  const box = (w: number, h: number, d: number, color: string) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fl(color));

  const makeFeature = (f: Feature): FeatObj => {
    const g = new THREE.Group();
    const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
    let set: (p: number) => void = () => {};
    if (f.kind === "door") {
      const vertical = f.h > f.w, L = Math.max(f.w, f.h);
      const base = new THREE.Group(); base.position.set(vertical ? f.x + 0.5 : f.x, 0, vertical ? f.y : f.y + 0.5); base.rotation.y = vertical ? -Math.PI / 2 : 0;
      for (const x of [0, L]) { const post = box(0.16, 1.45, 0.24, "#3a2412"); post.position.set(x, 0.72, 0); base.add(post); }
      const lintel = box(L + 0.16, 0.14, 0.24, "#3a2412"); lintel.position.set(L / 2, 1.45, 0); base.add(lintel);
      const swing = new THREE.Group(); base.add(swing);
      const panel = box(L - 0.12, 1.3, 0.12, "#7b5030"); panel.position.set(L / 2, 0.66, 0); swing.add(panel);
      for (let i = 1; i < 4; i++) { const plank = box(0.02, 1.3, 0.14, "#4a2d18"); plank.position.set((L * i) / 4, 0.66, 0); swing.add(plank); }
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), fl("#e0b84a")); knob.position.set(L - 0.3, 0.7, 0.1); swing.add(knob);
      g.add(base);
      set = (p) => { swing.rotation.y = -Math.PI * 0.46 * p; };
    } else if (f.kind === "trapdoor") {
      const hole = new THREE.Mesh(new THREE.BoxGeometry(f.w - 0.08, 0.02, f.h - 0.08), new THREE.MeshBasicMaterial({ color: 0x050204 })); hole.position.set(cx, 0.012, cy); g.add(hole);
      const frame = box(f.w, 0.03, f.h, "#3a2412"); frame.position.set(cx, 0.015, cy); g.add(frame); hole.position.y = 0.032;
      const pivot = new THREE.Group(); pivot.position.set(f.x + 0.02, 0.06, cy); g.add(pivot);
      const panel = box(f.w - 0.1, 0.08, f.h - 0.1, "#7b5030"); panel.position.set((f.w - 0.1) / 2 + 0.02, 0, 0); pivot.add(panel);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 16), fl("#d9b13b")); ring.rotation.x = Math.PI / 2; ring.position.set(f.w * 0.72, 0.06, 0); pivot.add(ring);
      set = (p) => { pivot.rotation.z = Math.PI * 0.56 * p; };
    } else if (f.kind === "chest") {
      const w = 0.82 * f.w, d = 0.56 * f.h;
      const body = box(w, 0.36, d, "#7a4a22"); body.position.set(cx, 0.18, cy); g.add(body);
      const band = box(w + 0.02, 0.37, 0.08, "#d9b13b"); band.position.set(cx, 0.18, cy); g.add(band);
      const gold = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.02, d - 0.12), new THREE.MeshBasicMaterial({ color: 0xffd45a })); gold.position.set(cx, 0.37, cy); g.add(gold);
      const pivot = new THREE.Group(); pivot.position.set(cx, 0.36, cy - d / 2); g.add(pivot);
      const lid = box(w + 0.02, 0.18, d + 0.02, "#8a5a2c"); lid.position.set(0, 0.09, d / 2); pivot.add(lid);
      const lock = box(0.1, 0.12, 0.04, "#e0b84a"); lock.position.set(0, 0.05, d + 0.02); pivot.add(lock);
      set = (p) => { pivot.rotation.x = -Math.PI * 0.62 * p; };
    } else { // gate: reja que sube
      const vertical = f.h > f.w, L = Math.max(f.w, f.h);
      const grid = new THREE.Group(); grid.position.set(cx, 0, cy); grid.rotation.y = vertical ? -Math.PI / 2 : 0;
      const n = Math.max(3, Math.round(L / 0.22));
      for (let i = 0; i <= n; i++) { const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 8), fl("#4d4d55")); bar.position.set(-L / 2 + (L * i) / n, 0.65, 0); grid.add(bar); }
      for (const y of [0.3, 1.0]) { const cross = box(L, 0.05, 0.06, "#3b3b42"); cross.position.set(0, y, 0); grid.add(cross); }
      g.add(grid);
      set = (p) => { grid.position.y = 1.25 * p; };
    }
    const hit = new THREE.Mesh(new THREE.BoxGeometry(f.w, 1.3, f.h), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.set(cx, 0.65, cy); hit.userData.featureId = f.id; g.add(hit); featHits.push(hit);
    return { f, group: g, p: 0, target: 0, set, b: { x0: f.x - 1, y0: f.y - 1, x1: f.x + f.w + 1, y1: f.y + f.h + 1 } };
  };

  let fdrag: { id: string; dx: number; dy: number; x: number; y: number } | null = null;
  const buildFeatures = (m: MapDef, selectedId: string | null) => {
    clearGroup(featLayer); featObjs = []; featHits = []; fmats.forEach((x) => x.dispose()); fmats.clear(); featSeen = null;
    const open = new Set(m.open ?? []);
    for (const f0 of mapFeatures(m)) {
      const f = fdrag && fdrag.id === f0.id ? { ...f0, x: fdrag.x, y: fdrag.y } : f0; // mientras se arrastra, sigue al puntero
      const o = makeFeature(f); o.target = o.p = open.has(f.id) ? 1 : 0; o.set(o.p);
      if (f.id === selectedId) { // marco dorado alrededor del objeto seleccionado
        const pts = [[f.x - 0.06, f.y - 0.06], [f.x + f.w + 0.06, f.y - 0.06], [f.x + f.w + 0.06, f.y + f.h + 0.06], [f.x - 0.06, f.y + f.h + 0.06], [f.x - 0.06, f.y - 0.06]].map(([x, y]) => new THREE.Vector3(x, 0.05, y));
        o.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffe27a })));
      }
      featLayer.add(o.group); featObjs.push(o);
    }
    mark();
  };
  const refreshFeatures = (p: Map3DProps) => {
    const fk = JSON.stringify([p.map.id, p.map.sample ?? "", p.map.features ?? [], fdrag, p.selectedFeatureId, p.map.cols, p.map.rows]);
    if (fk === featKey) return;
    featKey = fk; buildFeatures(p.map, p.selectedFeatureId); wallFog = null;
  };
  const updateFeatureTargets = (m: MapDef) => { const open = new Set(m.open ?? []); for (const o of featObjs) o.target = open.has(o.f.id) ? 1 : 0; };
  let featSeen: { revealed: unknown; opaque: boolean; fog: boolean } | null = null;

  /** Con la niebla opaca (jugadores / presentación) algo solo se ve si alguna casilla de sala junto a él está revelada: así no delata la planta. */
  const updateWallVisibility = (m: MapDef, opaque: boolean, mode: WallMode) => {
    if (wallFog && wallFog.revealed === m.revealed && wallFog.opaque === opaque && wallFog.mode === mode && wallFog.fog === m.fogEnabled) return;
    wallFog = { revealed: m.revealed, opaque, mode, fog: m.fogEnabled };
    applyFogVisibility(m, opaque);
  };
  const applyFogVisibility = (m: MapDef, opaque: boolean) => {
    const rev = new Set(m.revealed), hide = opaque && m.fogEnabled;
    const def = DEFAULT_MAPS.find((d) => d.id === m.sample); const rooms = def ? roomCellSet(def) : null;
    for (const o of wallObjs) o.obj.visible = !hide || seenThroughFog(o, rev, m.cols, m.rows, rooms);
    for (const o of featObjs) o.group.visible = !hide || seenThroughFog(o.b, rev, m.cols, m.rows, rooms);
    mark();
  };

  // ---------------------------------------------------------------- fichas
  const tokenObjs = new Map<string, TokenObj>();
  let hitTargets: THREE.Object3D[] = [];
  let drag: { id: string; x: number; y: number } | null = null;

  const makeToken = (): TokenObj => {
    const group = new THREE.Group();
    const canvas = document.createElement("canvas"); canvas.width = SPRITE_W; canvas.height = SPRITE_H;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sprite.center.set(0.5, 0.02); sprite.scale.set(1.6, (1.6 * SPRITE_H) / SPRITE_W, 1); sprite.position.y = 0.12;
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.44, 0.1, 28), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    pedestal.position.y = 0.05;
    const mkRing = (inner: number, outer: number, color: number) => {
      const g = new THREE.RingGeometry(inner, outer, 40); g.rotateX(-Math.PI / 2);
      const r = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false })); r.position.y = 0.035; r.visible = false; return r;
    };
    const ringActive = mkRing(0.5, 0.62, 0xd9b13b), ringArea = mkRing(0.64, 0.72, 0xffffff);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    shadow.position.y = 0.025;
    group.add(shadow, ringActive, ringArea, pedestal, sprite);
    return { group, sprite, pedestal, ringActive, ringArea, canvas, tex, sig: "", portrait: null, portraitKey: null };
  };

  const redrawToken = (o: TokenObj, art: TokenArt) => {
    drawTokenArt(o.canvas.getContext("2d")!, art, o.portrait); o.tex.needsUpdate = true; mark();
  };

  const updateTokens = (p: Map3DProps) => {
    const m = p.map;
    const seen = new Set<string>();
    const shownTpls = p.templates.map((t) => areaInCells(overrideTpl(t), m));
    const fogSet = new Set(m.revealed);
    hitTargets = [];
    for (const t of p.tokens) {
      const c = p.combatants.find((x) => x.id === t.combatantId);
      if (!c) continue;
      seen.add(t.id);
      let o = tokenObjs.get(t.id);
      if (!o) { o = makeToken(); tokenObjs.set(t.id, o); tokenLayer.add(o.group); o.group.userData.tokenId = t.id; }
      const { cx, cy } = cellAt(m, t.x, t.y);
      const hiddenByFog = m.fogEnabled && !fogSet.has(`${cx},${cy}`);
      const fogOpaque = (p.presenting || p.playerView) && m.fogEnabled;
      o.group.visible = !(fogOpaque && hiddenByFog && c.kind === "enemy");
      const pos = drag?.id === t.id ? drag : t;
      o.group.position.set(pos.x * m.cols, 0, pos.y * m.rows);
      const art: TokenArt = { name: c.name, kind: c.kind, hp: c.hp, maxHp: c.maxHp, tempHp: c.tempHp, revealed: c.revealed, showHp: !(p.hideEnemyHp && c.kind === "enemy"), imageKey: c.imageKey ?? null };
      const wantKey = c.revealed ? (c.imageKey ?? null) : null;
      if (o.portraitKey !== wantKey) {
        o.portraitKey = wantKey; o.portrait = null;
        if (wantKey) getPortrait(wantKey).then((bmp) => { const cur = tokenObjs.get(t.id); if (cur && cur.portraitKey === wantKey && bmp) { cur.portrait = bmp; cur.sig = ""; scheduleUpdate(); } });
      }
      const sig = tokenSignature(art, !!o.portrait);
      if (sig !== o.sig) { o.sig = sig; redrawToken(o, art); }
      const down = c.hp <= 0;
      (o.pedestal.material as THREE.MeshBasicMaterial).color.set(down ? "#555" : KIND_COLOR[c.kind]);
      o.ringActive.visible = !p.presenting && t.combatantId === p.activeId;
      o.ringArea.visible = shownTpls.some((a) => pointInArea(a, t.x * m.cols, t.y * m.rows));
      hitTargets.push(o.sprite, o.pedestal);
      o.sprite.userData.tokenId = t.id; o.pedestal.userData.tokenId = t.id;
    }
    for (const [id, o] of tokenObjs) {
      if (seen.has(id)) continue;
      tokenLayer.remove(o.group); disposeObj(o.group); o.tex.dispose(); tokenObjs.delete(id);
    }
    mark();
  };

  // ---------------------------------------------------------------- plantillas de área
  let tdrag: { id: string; dx: number; dy: number; x: number; y: number } | null = null;
  const overrideTpl = (t: Template): Template => (tdrag && tdrag.id === t.id ? { ...t, x: tdrag.x, y: tdrag.y } : t);
  let areaKey = "";
  const areaLabels: Label[] = [];

  const areaMeshes = (a: Area, color: string, selected: boolean) => {
    const g = new THREE.Group();
    const P = (u: number, v: number) => new THREE.Vector2(u, -v); // tras rotateX(-π/2): (u,-v)→ x=u, z=v
    const shape = new THREE.Shape();
    let outline: THREE.Vector2[] = [];
    switch (a.shape) {
      case "sphere": for (let i = 0; i < 64; i++) outline.push(P(Math.cos((i / 64) * Math.PI * 2) * a.size, Math.sin((i / 64) * Math.PI * 2) * a.size)); break;
      case "cube": outline = [P(-a.size / 2, -a.size / 2), P(a.size / 2, -a.size / 2), P(a.size / 2, a.size / 2), P(-a.size / 2, a.size / 2)]; break;
      case "line": outline = [P(0, -a.width / 2), P(a.size, -a.width / 2), P(a.size, a.width / 2), P(0, a.width / 2)]; break;
      case "cone": outline = [P(0, 0), P(a.size, -a.size / 2), P(a.size, a.size / 2)]; break;
    }
    shape.setFromPoints(outline);
    const fill = new THREE.ShapeGeometry(shape); fill.rotateX(-Math.PI / 2);
    const fm = new THREE.Mesh(fill, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: selected ? 0.42 : 0.3, depthWrite: false, side: THREE.DoubleSide }));
    fm.position.y = 0.03; g.add(fm);
    const lp = outline.map((v) => new THREE.Vector3(v.x, 0.04, -v.y)); lp.push(lp[0].clone());
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(lp), new THREE.LineBasicMaterial({ color: selected ? 0xffe27a : color }));
    g.add(line);
    if (a.shape === "sphere") { // cúpula translúcida: se nota que es un volumen
      const dome = new THREE.Mesh(new THREE.SphereGeometry(a.size, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
      g.add(dome);
    }
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); dot.position.y = 0.1; g.add(dot);
    return g;
  };

  const updateTemplates = (p: Map3DProps) => {
    const key = JSON.stringify([p.templates.map((t) => [t.id, t.shape, t.x, t.y, t.angle, t.size, t.width, t.color, t.name]), p.selectedId, p.presenting, tdrag, p.map.cols, p.map.rows, p.map.cellDist, p.map.unit]);
    if (key === areaKey) return;
    areaKey = key;
    clearGroup(areaLayer);
    areaLabels.splice(0).forEach((l) => l.el.remove());
    for (const t of p.templates) {
      const a = areaInCells(overrideTpl(t), p.map);
      const g = areaMeshes(a, t.color, t.id === p.selectedId);
      g.position.set(a.x, 0, a.y); g.rotation.y = areaYaw(a.angle);
      areaLayer.add(g);
      const el = document.createElement("div"); el.className = "map3d-label"; el.textContent = `${t.name} · ${formatDistance(t.size / p.map.cellDist, p.map.cellDist, p.map.unit)}`;
      labelLayer.appendChild(el); areaLabels.push({ el, at: new THREE.Vector3(a.x, 0.3, a.y) });
    }
    mark();
  };

  // ---------------------------------------------------------------- regla
  let ruler: { a: Cell; b: Cell } | null = null;
  let rulerLabel: Label | null = null;
  const drawRuler = (p: Map3DProps) => {
    clearGroup(rulerLayer); rulerLabel?.el.remove(); rulerLabel = null;
    if (ruler) {
      const A = new THREE.Vector3(ruler.a.cx + 0.5, 0.15, ruler.a.cy + 0.5), B = new THREE.Vector3(ruler.b.cx + 0.5, 0.15, ruler.b.cy + 0.5);
      rulerLayer.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([A, B]), new THREE.LineBasicMaterial({ color: 0xffe27a })));
      for (const v of [A, B]) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffe27a })); s.position.copy(v); rulerLayer.add(s); }
      const cells = distanceCells(ruler.a, ruler.b, p.map.diagonal);
      const el = document.createElement("div"); el.className = "map3d-label ruler"; el.setAttribute("role", "status");
      el.textContent = `${formatDistance(cells, p.map.cellDist, p.map.unit)} · ${cells} ${cells === 1 ? "casilla" : "casillas"}`;
      labelLayer.appendChild(el); rulerLabel = { el, at: A.clone().add(B).multiplyScalar(0.5).setY(0.5) };
    }
    mark();
  };

  // ---------------------------------------------------------------- interacción
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), tmp = new THREE.Vector3(), ndc = new THREE.Vector2();
  const setRay = (e: { clientX: number; clientY: number }) => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  };
  const groundPoint = (e: { clientX: number; clientY: number }) => { setRay(e); return ray.ray.intersectPlane(plane, tmp) ? tmp.clone() : null; };
  const pickToken = (e: { clientX: number; clientY: number }): string | null => {
    setRay(e);
    const hit = ray.intersectObjects(hitTargets, false).find((h) => h.object.visible && h.object.parent?.visible);
    return (hit?.object.userData.tokenId as string | undefined) ?? null;
  };
  const snapFrac = (px: number, py: number, p: Map3DProps) => {
    const f = toFraction(px, py, p.map);
    return p.snap ? snapToCell(f.x, f.y, p.map) : f;
  };

  type Gesture = { kind: "token" | "measure" | "paint" | "area" | "feature" | "fdrag" };
  let featPress: { id: string; x: number; y: number; moved: boolean } | null = null;
  let gesture: Gesture | null = null;
  let lastPaint = "";

  const onMoveWin = (e: PointerEvent) => {
    if (gesture?.kind === "feature" && featPress) { if (Math.hypot(e.clientX - featPress.x, e.clientY - featPress.y) > 6) featPress.moved = true; return; }
    const p = getProps(); const g = groundPoint(e);
    if (!gesture || !g) return;
    if (gesture.kind === "fdrag" && fdrag) { fdrag = { ...fdrag, x: Math.round(g.x + fdrag.dx), y: Math.round(g.z + fdrag.dy) }; refreshFeatures(p); return; }
    if (gesture.kind === "token" && drag) { const f = snapFrac(g.x, g.z, p); drag.x = f.x; drag.y = f.y; updateTokens(p); }
    else if (gesture.kind === "measure" && ruler) { const f = toFraction(g.x, g.z, p.map); ruler = { a: ruler.a, b: cellAt(p.map, f.x, f.y) }; drawRuler(p); }
    else if (gesture.kind === "paint") paintAt(g, p);
    else if (gesture.kind === "area" && tdrag) {
      const f = snapFrac(g.x + tdrag.dx, g.z + tdrag.dy, p); tdrag = { ...tdrag, x: f.x, y: f.y }; updateTemplates(p);
    }
  };
  const paintAt = (g: THREE.Vector3, p: Map3DProps) => {
    const f = toFraction(g.x, g.z, p.map); const { cx, cy } = cellAt(p.map, f.x, f.y); const k = `${cx},${cy}`;
    if (k === lastPaint) return; lastPaint = k; p.onPaint(cx, cy, p.tool === "reveal");
  };
  const endGesture = () => {
    window.removeEventListener("pointermove", onMoveWin); window.removeEventListener("pointerup", onUpWin); window.removeEventListener("pointercancel", onUpWin);
    const p = getProps();
    if (gesture?.kind === "token" && drag) { p.onMove(drag.id, drag.x, drag.y); drag = null; updateTokens(p); }
    if (gesture?.kind === "fdrag" && fdrag) { const d = fdrag; fdrag = null; p.onUpdateFeature(d.id, { x: d.x, y: d.y }); featKey = ""; refreshFeatures({ ...p, map: { ...p.map, features: p.map.features?.map((f) => (f.id === d.id ? { ...f, x: d.x, y: d.y } : f)) } }); }
    if (gesture?.kind === "area" && tdrag) { p.onUpdateTemplate(tdrag.id, { x: tdrag.x, y: tdrag.y }); tdrag = null; areaKey = ""; updateTemplates(p); }
    gesture = null; lastPaint = "";
  };
  const onUpWin = (e: PointerEvent) => {
    // un toque sin arrastrar sobre una puerta, trampilla, cofre o reja la abre o la cierra
    if (e.type === "pointerup" && gesture?.kind === "feature" && featPress && !featPress.moved) getProps().onToggleFeature(featPress.id);
    featPress = null; endGesture();
  };

  const onDown = (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0 || gesture) return;
    const p = getProps();
    const begin = (g: Gesture) => { gesture = g; e.stopPropagation(); window.addEventListener("pointermove", onMoveWin); window.addEventListener("pointerup", onUpWin); window.addEventListener("pointercancel", onUpWin); };
    if (p.tool === "move") {
      const id = pickToken(e);
      if (!id) { // sin ficha: ¿un objeto que se abre? Si no, gira la cámara
        setRay(e); const hit = ray.intersectObjects(featHits, false).find((h) => h.object.parent?.visible);
        if (hit) { featPress = { id: hit.object.userData.featureId as string, x: e.clientX, y: e.clientY, moved: false }; begin({ kind: "feature" }); }
        return;
      }
      const t = p.tokens.find((x) => x.id === id); if (!t) return;
      drag = { id, x: t.x, y: t.y }; begin({ kind: "token" }); return;
    }
    const g = groundPoint(e); if (!g) return;
    if (p.tool === "measure") {
      const f = toFraction(g.x, g.z, p.map); const c = cellAt(p.map, f.x, f.y); ruler = { a: c, b: c }; drawRuler(p); begin({ kind: "measure" }); return;
    }
    if (p.tool === "reveal" || p.tool === "hide") { begin({ kind: "paint" }); paintAt(g, p); return; }
    if (p.tool === "feature") {
      setRay(e); const customIds = new Set((p.map.features ?? []).map((f) => f.id));
      const hit = ray.intersectObjects(featHits, false).map((h) => h.object.userData.featureId as string).find((id) => customIds.has(id));
      const f = hit ? p.map.features!.find((x) => x.id === hit) : undefined;
      if (f) { p.onSelectFeature(f.id); fdrag = { id: f.id, dx: f.x - g.x, dy: f.y - g.z, x: f.x, y: f.y }; begin({ kind: "fdrag" }); return; }
      e.stopPropagation();
      if (p.selectedFeatureId) { p.onSelectFeature(null); return; }
      const id = p.onAddFeature(g.x, g.z); if (id) p.onSelectFeature(id);
      return;
    }
    if (p.tool === "area") {
      const px = g.x, py = g.z;
      for (let i = p.templates.length - 1; i >= 0; i--) {
        const t = p.templates[i];
        if (pointInArea(areaInCells(t, p.map), px, py, 0.35)) {
          p.onSelect(t.id); tdrag = { id: t.id, dx: t.x * p.map.cols - px, dy: t.y * p.map.rows - py, x: t.x, y: t.y }; begin({ kind: "area" }); return;
        }
      }
      e.stopPropagation();
      if (p.selectedId) { p.onSelect(null); return; }
      const f = snapFrac(px, py, p); const id = p.onAddTemplate(f.x, f.y); if (id) p.onSelect(id);
    }
  };
  // en captura sobre el contenedor: se ejecuta antes que OrbitControls (que escucha en el canvas)
  host.addEventListener("pointerdown", onDown, true);
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && ruler) { ruler = null; drawRuler(getProps()); } };
  window.addEventListener("keydown", onKey);

  // ---------------------------------------------------------------- bucle, tamaño y API
  let updateQueued = false;
  const scheduleUpdate = () => { if (updateQueued) return; updateQueued = true; queueMicrotask(() => { updateQueued = false; if (!disposed) api.update(); }); };

  const resize = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
    camera.aspect = w / h; camera.updateProjectionMatrix(); mark();
  };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  const proj = new THREE.Vector3();
  const placeLabels = () => {
    const w = host.clientWidth, h = host.clientHeight;
    for (const l of [...areaLabels, ...(rulerLabel ? [rulerLabel] : [])]) {
      proj.copy(l.at).project(camera);
      const vis = proj.z < 1 && proj.z > -1;
      l.el.style.display = vis ? "" : "none";
      l.el.style.transform = `translate(-50%,-50%) translate(${((proj.x + 1) / 2) * w}px, ${((1 - proj.y) / 2) * h}px)`;
    }
  };
  const loop = () => {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    if (controls.update()) dirty = true;
    for (const o of featObjs) { const d = o.target - o.p; if (Math.abs(d) > 0.002) { o.p += d * 0.2; if (Math.abs(o.target - o.p) <= 0.002) o.p = o.target; o.set(o.p); dirty = true; } }
    if (!dirty) return;
    dirty = false; renderer.render(scene, camera); placeLabels();
  };
  raf = requestAnimationFrame(loop);

  const orbitBy = (angle: number) => {
    const off = camera.position.clone().sub(controls.target); const c = Math.cos(angle), s = Math.sin(angle);
    camera.position.set(controls.target.x + off.x * c + off.z * s, camera.position.y, controls.target.z - off.x * s + off.z * c); controls.update(); mark();
  };

  const api: Engine = {
    update() {
      const p = getProps(); const m = p.map;
      const key = `${m.id}|${m.imageKey ?? ""}|${m.cols}|${m.rows}|${m.showGrid}`;
      if (key !== mapKey) { const isNew = m.id !== lastMapId; mapKey = key; lastMapId = m.id; ruler = null; wallKey = ""; featKey = ""; fdrag = null; buildWorld(m, isNew); areaKey = ""; drawRuler(p); }
      if (gridLines) gridLines.visible = m.showGrid;
      renderer.domElement.style.cursor = p.tool === "move" ? "grab" : p.tool === "measure" ? "copy" : p.tool === "area" || p.tool === "feature" ? "cell" : "crosshair";
      const wk = `${m.id}|${m.sample ?? ""}|${p.walls}|${m.cols}|${m.rows}`;
      if (wk !== wallKey) { wallKey = wk; buildWalls(m, p.walls); }
      refreshFeatures(p);
      updateFeatureTargets(m);
      updateFog(m, (p.presenting || p.playerView) && m.fogEnabled);
      updateWallVisibility(m, (p.presenting || p.playerView) && m.fogEnabled, p.walls);
      if (featSeen === null || featSeen.revealed !== m.revealed || featSeen.opaque !== ((p.presenting || p.playerView) && m.fogEnabled) || featSeen.fog !== m.fogEnabled) {
        featSeen = { revealed: m.revealed, opaque: (p.presenting || p.playerView) && m.fogEnabled, fog: m.fogEnabled }; applyFogVisibility(m, featSeen.opaque);
      }
      updateTokens(p); updateTemplates(p);
      if (ruler && p.tool !== "measure") { ruler = null; drawRuler(p); }
    },
    camera(action) {
      if (action === "reset") frameCamera(getProps().map.cols, getProps().map.rows);
      else if (action === "left") orbitBy(-Math.PI / 4);
      else if (action === "right") orbitBy(Math.PI / 4);
      else if (action === "top") { const d = camera.position.distanceTo(controls.target); camera.position.set(controls.target.x, d, controls.target.z + 0.01); controls.update(); mark(); }
      else { camera.position.sub(controls.target).multiplyScalar(action === "in" ? 0.8 : 1.25).add(controls.target); controls.update(); mark(); }
    },
    dispose() {
      unsubCam();
      disposed = true; cancelAnimationFrame(raf); ro.disconnect();
      host.removeEventListener("pointerdown", onDown, true); window.removeEventListener("keydown", onKey); endGesture();
      controls.dispose(); groundTex?.dispose();
      for (const o of tokenObjs.values()) o.tex.dispose();
      scene.traverse(disposeObjOnly); fmats.forEach((x) => x.dispose()); matCache.forEach((x) => x.dispose()); labelLayer.remove();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    },
  };
  const disposeObjOnly = (c: THREE.Object3D) => { disposeObj(c); };
  return api;
}

export default function Map3D(props: Map3DProps) {
  const host = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props); propsRef.current = props;
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    try { engine.current = createEngine(host.current!, () => propsRef.current); }
    catch { propsRef.current.onUnavailable(); return; }
    engine.current.update();
    return () => { engine.current?.dispose(); engine.current = null; };
  }, []);
  useEffect(() => { engine.current?.update(); });

  const cam = (a: Parameters<Engine["camera"]>[0]) => () => engine.current?.camera(a);
  return (
    <div className={`map3d-wrap${props.presenting ? " presenting" : ""}`}>
      <div ref={host} className="map3d" role="img" aria-label="Mapa en 3D" />
      {!props.presenting && (
        <div className="map3d-hud" role="group" aria-label="Cámara">
          <button className="btn-icon" onClick={cam("left")} aria-label="Girar a la izquierda" title="Girar a la izquierda">⟲</button>
          <button className="btn-icon" onClick={cam("right")} aria-label="Girar a la derecha" title="Girar a la derecha">⟳</button>
          <button className="btn-icon" onClick={cam("in")} aria-label="Acercar" title="Acercar">＋</button>
          <button className="btn-icon" onClick={cam("out")} aria-label="Alejar" title="Alejar">−</button>
          <button className="btn-icon" onClick={cam("top")} aria-label="Vista cenital" title="Vista cenital">⌖</button>
          <button className="btn-icon" onClick={cam("reset")} aria-label="Restablecer cámara" title="Restablecer cámara">⌂</button>
        </div>
      )}
    </div>
  );
}
