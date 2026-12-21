import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { loadImage } from "../state/images";
import { DEFAULT_MAPS, roomCellSet, roomCellsOf, seenThroughFog, type Feature, type WallPiece } from "../state/defaultMaps";
import { isOpenable, mapFeatures } from "../state/features";
import { THIN, customRevision, groundY, isVisibleWallMat, isWallMat, matOf, maxTop, topY, type Material } from "../state/terrain";
import { useTilesReady } from "../state/customTiles";
import { TerrainCanvas } from "../state/terrainDraw";
import { paintThin } from "../state/matArt";
import { areaInCells, cellAt, formatDistance, pointInArea, type Area, type Cell } from "../state/geometry";
import { cellOfToken, measure } from "../state/measure";
import { sizeOf, snapCenter } from "../state/look";
import { useUi, type MeasureMode } from "../state/ui";
import type { Combatant, MapDef, Template, Terrain, Token } from "../state/types";
import { areaYaw, toFraction } from "./coords";
import { getPortrait } from "./portraits";
import { camBus } from "../sync";
import { isPlayerView } from "../view";
import { KIND_COLOR, SPRITE_H, SPRITE_W, drawTokenArt, tokenSignature, type TokenArt } from "./tokenArt";
import { Icon } from "../components/Icon";
import { paintSide, paintTile, tintOf, variantOf } from "../state/matArt";
import { adjKey, drawAdjusted } from "../state/imageAdjust";
import { LEVEL_HINT, LEVEL_LABEL, currentLevel, getPref, isSlow, onQuality, profile, setPref, setShadows, shadowsOn, stepDown, type QualityPref } from "./quality";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useSettings } from "../state/settings";

export type Tool = "move" | "reveal" | "hide" | "measure" | "area" | "feature" | "terrain";
/** Muros de los mapas de ejemplo: altos (con volumen), bajos (no tapan las fichas) u ocultos. */
export type { WallMode } from "../state/ui";
import type { WallMode } from "../state/ui";
import { chestModel, decorModel, ensureModel, ghostify, modelInstance, modelParts, onModelsLoaded } from "./models";

export interface Map3DProps {
  measureMode: MeasureMode;
  map: MapDef; walls: WallMode; snap: boolean; tool: Tool; brush: number; playerView: boolean; hideEnemyHp: boolean; presenting: boolean;
  tokens: Token[]; combatants: Combatant[]; activeId?: string;
  templates: Template[]; selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAddTemplate: (x: number, y: number) => string | null;
  onUpdateTemplate: (id: string, patch: Partial<Omit<Template, "id" | "mapId">>) => void;
  onMove: (id: string, x: number, y: number) => void;
  /** Mientras se arrastra una ficha (la pantalla de un jugador pide el movimiento al DM en directo). */
  onDrag?: (id: string, x: number, y: number) => void;
  /** Qué fichas se pueden arrastrar (sin esto, todas). */
  canMove?: (id: string) => boolean;
  onPaint: (cx: number, cy: number, reveal: boolean) => void;
  /** Editor de terreno: pulsar, arrastrar y soltar sobre casillas. */
  onTerrain: (phase: "down" | "move" | "up", cx: number, cy: number, fx?: number, fy?: number, erase?: boolean) => void;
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
  group: THREE.Group; sprite: THREE.Sprite; pedestal: THREE.Mesh; ringActive: THREE.Mesh; ringArea: THREE.Mesh; shadow: THREE.Mesh;
  canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; sig: string; portrait: ImageBitmap | null; portraitKey: string | null;
}
interface Label { el: HTMLDivElement; at: THREE.Vector3 }

type Engine = {
  update(): void; dispose(): void;
  camera(action: "left" | "right" | "in" | "out" | "top" | "reset"): void;
};

const FOG_PX = 12;
/** Con terreno editable, la mesa queda por debajo del fondo de las casillas (que llegan hasta CELL_BOTTOM). */
const TABLE_Y = -2.65, CELL_BOTTOM = -2.45;

function createEngine(host: HTMLDivElement, getProps: () => Map3DProps): Engine {
  let P = profile();
  const renderer = new THREE.WebGLRenderer({ antialias: P.msaa, alpha: true, powerPreference: "high-performance" }); // lanza si no hay WebGL
  renderer.setPixelRatio(P.dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = P.shadows; renderer.shadowMap.type = P.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  // Las sombras no cambian al mover la cámara: solo se recalculan cuando cambia la escena (fichas, puertas…). Es el mayor ahorro.
  renderer.shadowMap.autoUpdate = false;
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
  const terrainLayer = new THREE.Group(); scene.add(terrainLayer);
  const modelLayer = new THREE.Group(); scene.add(modelLayer); // suelos y muros con modelos reales, encima del terreno de cajas
  const wallLayer = new THREE.Group(); scene.add(wallLayer);
  const featLayer = new THREE.Group(); scene.add(featLayer);
  const areaLayer = new THREE.Group(); scene.add(areaLayer);
  // Hemisferio (cielo cálido, suelo frío) + una luz ambiente corta: las caras verticales quedan algo más oscuras que las de arriba y se lee el volumen.
  scene.add(new THREE.HemisphereLight(0xfff4e2, 0x7a86a8, 0.95), new THREE.AmbientLight(0xffffff, 0.55));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.9); sun.position.set(-0.6, 1.2, 0.9); scene.add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(P.shadowSize, P.shadowSize); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04; sun.shadow.radius = 3;
  /** Encaja la cámara de sombras en el mapa: así la resolución no se desperdicia fuera del tablero. */
  const fitSun = (cols: number, rows: number) => {
    const cx = cols / 2, cz = rows / 2, k = Math.max(cols, rows), cam = sun.shadow.camera;
    sun.target.position.set(cx, 0, cz); sun.position.set(cx - 0.6 * k, 1.2 * k, cz + 0.9 * k);
    cam.left = -k * 0.85; cam.right = k * 0.85; cam.top = k * 0.85; cam.bottom = -k * 0.85; cam.near = 0.5; cam.far = k * 4; cam.updateProjectionMatrix();
  };
  const shadowify = (root: THREE.Object3D, receive = false) => root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.noShadow && !(m.material as THREE.Material).transparent) { m.castShadow = true; if (receive) m.receiveShadow = true; } });
  /** Aplica el nivel de calidad vigente: resolución, sombras y cuántas luces tienen las antorchas. */
  const applyQuality = () => {
    const prev = P; P = profile();
    renderer.setPixelRatio(P.dpr); resize();
    renderer.shadowMap.enabled = P.shadows; renderer.shadowMap.type = P.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (prev.shadowSize !== P.shadowSize) { sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.set(P.shadowSize, P.shadowSize); }
    scene.traverse((o) => { const mt = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => { x.needsUpdate = true; }); });
    if (prev.relief !== P.relief) { terrKey = ""; scheduleUpdate(); }
    if (prev.lights !== P.lights) { featKey = ""; scheduleUpdate(); } // las luces puntuales se crean al construir los objetos
    mark();
  };
  const unsubQuality = onQuality(applyQuality);
  const rulerLayer = new THREE.Group(); scene.add(rulerLayer);
  const labelLayer = document.createElement("div"); labelLayer.className = "map3d-labels"; host.appendChild(labelLayer);

  let dirty = true, raf = 0, disposed = false, mapKey = "", lastMapId = "";
  let shadowDirty = true;
  /** Cambió la escena (y por tanto las sombras). */
  const mark = () => { dirty = true; shadowDirty = true; };
  /** Solo se movió la cámara: se redibuja, pero las sombras siguen valiendo. */
  const markCam = () => { dirty = true; };
  controls.addEventListener("change", markCam);
  // Cámara compartida: el DM manda la suya y la ventana de jugadores la sigue (sin controles propios).
  let unsubCam = () => {};
  if (isPlayerView) {
    // El jugador puede orbitar, acercar y desplazar por su cuenta; si el DM mueve su cámara, la suya la sigue.
    controls.enabled = true;
    unsubCam = camBus.subscribe((c) => {
      controls.target.set(c.t[0], 0, c.t[1]);
      camera.position.set(c.t[0] + c.o[0], c.o[1], c.t[1] + c.o[2]);
      controls.update(); markCam();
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
    if (!m.geometry?.userData?.shared) m.geometry?.dispose?.();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => { if (!x.userData?.shared) x.dispose(); });
  });
  const clearGroup = (g: THREE.Group) => { for (const c of [...g.children]) { g.remove(c); disposeObj(c); } };

  const frameCamera = (cols: number, rows: number) => {
    // Encuadre según la forma de la ventana: un mapa ancho en un panel estrecho necesita más distancia para verse entero.
    const d = Math.max((cols * 1.5) / Math.max(0.6, camera.aspect), rows * 1.15) * 1.12;
    controls.target.set(cols / 2, 0, rows / 2);
    camera.position.set(cols / 2, d * Math.sin(0.9), rows / 2 + d * Math.cos(0.9));
    controls.minDistance = 4; controls.maxDistance = Math.max(cols, rows) * 2.2;
    controls.update(); markCam();
  };

  const buildWorld = (m: MapDef, isNewMap: boolean) => {
    clearGroup(world); groundTex?.dispose(); groundTex = null; ground = null; fogMesh = null; fogTex = null; fogCv = null; fogRevealed = null; fogKey = "";
    const { cols, rows } = m;
    fitSun(cols, rows);
    // mesa de madera
    const table = new THREE.Mesh(new THREE.BoxGeometry(cols + 6, 0.4, rows + 6), new THREE.MeshBasicMaterial({ color: 0x1b1c22 }));
    table.position.set(cols / 2, m.terrain && !m.overlay ? TABLE_Y : -0.21, rows / 2); world.add(table);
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
        const cv = document.createElement("canvas");
        if (adjKey(m.imgAdj) !== "") drawAdjusted(cv, bmp, m.cols, m.rows, m.imgAdj, 4096); // giro, zoom, desplazamiento y brillo
        else {
          const s = Math.min(1, 4096 / Math.max(bmp.width, bmp.height));
          cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
          cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
        }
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
    fogTex.needsUpdate = true; markCam();               // la niebla no proyecta sombras
  };

  // ---------------------------------------------------------------- terreno editable (materiales y alturas por casilla)
  const terrTex = new Map<string, THREE.CanvasTexture>();
  let terrKey = "";
  let overlayTop = 0;
  /** Terreno que se levanta en 3D: con dibujo sobre una imagen solo los muros (lo demás se ve en la propia imagen). */
  const wallCache = new WeakMap<object, { mat: number[]; h: number[] }>();
  const view3d = (m: MapDef) => {
    const t = m.terrain; if (!t || !m.overlay) return t;
    let v = wallCache.get(t);
    if (!v) { v = { mat: t.mat.map((id) => (isVisibleWallMat(id) ? id : 0)), h: t.h }; wallCache.set(t, v); }
    return v;
  };
  /** El suelo sobre el que pisan fichas y objetos: con dibujo sobre una imagen es siempre la imagen (plana). */
  const gt = (m: MapDef) => (m.overlay ? undefined : m.terrain);
  let terrainRef: unknown = null, terrainGrid = true, terrainHits: { mesh: THREE.InstancedMesh; cells: number[] }[] = [];
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const toTexture = (cv: HTMLCanvasElement): THREE.CanvasTexture => { const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso; return tex; };
  /** Mapa de relieve sacado de la propia textura: lo claro sube, lo oscuro (juntas, grietas) baja. */
  const bumpOf = (cv: HTMLCanvasElement, strength: number): THREE.CanvasTexture => {
    const S = cv.width, out = document.createElement("canvas"); out.width = out.height = S;
    const g = out.getContext("2d")!, src = cv.getContext("2d")!.getImageData(0, 0, S, S), d = src.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255, v = Math.max(0, Math.min(255, Math.round(128 + (l - 0.5) * 255 * strength)));
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(src, 0, 0);
    const tex = new THREE.CanvasTexture(out); tex.anisotropy = maxAniso; return tex;
  };
  const bumpTex = new Map<string, THREE.CanvasTexture>();
  /** Fuerza del relieve por material: la roca y el adoquín marcan mucho, el agua y el vacío nada. */
  const bumpStrength = (mt: Material): number => mt.id === 0 || mt.glow || mt.pattern === "water" || mt.pattern === "lava" || mt.pattern === "none" ? 0 : mt.pattern === "rock" || mt.pattern === "cobble" || mt.pattern === "flags" ? 1.5 : mt.pattern === "grass" ? 0.7 : 1;
  const sideBump = (mt: Material, tex: THREE.CanvasTexture): THREE.CanvasTexture | null => {
    const k = bumpStrength(mt); if (!P.relief || !k) return null;
    const key = `${mt.id}|side`; let b = bumpTex.get(key); if (!b) { b = bumpOf(tex.image as HTMLCanvasElement, k); b.wrapS = THREE.RepeatWrapping; bumpTex.set(key, b); } return b;
  };
  const topBump = (mt: Material, tex: THREE.CanvasTexture, key0: string): THREE.CanvasTexture | null => {
    const k = bumpStrength(mt); if (!P.relief || !k) return null;
    let b = bumpTex.get(key0); if (!b) { b = bumpOf(tex.image as HTMLCanvasElement, k); bumpTex.set(key0, b); } return b;
  };
  /** Cara superior: una de las variantes del dibujo del material. Los muros llevan una cornisa de losas. */
  const matTexture = (mt: Material, grid: boolean, variant = 0): THREE.CanvasTexture => {
    const key = `${mt.id}|${grid}|${variant}|${customRevision()}`; const hit = terrTex.get(key); if (hit) return hit;
    const S = 128, cv = document.createElement("canvas"); cv.width = cv.height = S;
    const art = !mt.wall || mt.pattern === "custom" ? mt : mt.pattern === "rock" ? { ...mt, color: "#8a8174" } : { ...mt, pattern: "flags" as const, color: "#8c8a92" };
    paintTile(cv.getContext("2d")!, art, variant, S, grid);
    const tex = toTexture(cv); terrTex.set(key, tex); return tex;
  };
  /** Cara lateral (tarimas, fosos, muros). */
  const sideTexture = (mt: Material): THREE.CanvasTexture => {
    const key = `${mt.id}|side|${customRevision()}`; const hit = terrTex.get(key); if (hit) return hit;
    const S = 128, cv = document.createElement("canvas"); cv.width = cv.height = S;
    paintSide(cv.getContext("2d")!, mt, S);
    const tex = toTexture(cv); tex.wrapS = THREE.RepeatWrapping; terrTex.set(key, tex); return tex;
  };
  /** Suelos de piedra, madera y tierra y caras de muro con modelos KayKit (instanciados). El terreno de cajas queda debajo: sirve para apuntar y de respaldo mientras cargan. */
  let curMap: MapDef | null = null, modelTimer = 0;
  const FLOORS: Record<number, { files: [string, number][]; turn: boolean; tint: number }> = {
    1: { files: [["floor_tile_small", 74], ["floor_tile_small_broken_A", 10], ["floor_tile_small_broken_B", 8], ["floor_tile_small_weeds_A", 5], ["floor_tile_small_weeds_B", 3]], turn: true, tint: 1 },
    2: { files: [["floor_tile_small", 80], ["floor_tile_small_broken_A", 10], ["floor_tile_small_broken_B", 10]], turn: true, tint: 1.1 },
    11: { files: [["floor_tile_small", 92], ["floor_tile_small_broken_A", 8]], turn: true, tint: 1.55 },
    12: { files: [["floor_tile_small", 70], ["floor_tile_small_broken_A", 14], ["floor_tile_small_broken_B", 10], ["floor_tile_small_weeds_A", 6]], turn: true, tint: 0.82 },
    3: { files: [["floor_wood_small", 88], ["floor_wood_small_dark", 12]], turn: false, tint: 1 },
    5: { files: [["floor_dirt_small_A", 30], ["floor_dirt_small_B", 30], ["floor_dirt_small_C", 20], ["floor_dirt_small_D", 20]], turn: true, tint: 1 },
  };
  const WALLS: [string, number][] = [["wall", 86], ["wall_cracked", 14]];
  const pickFile = (list: [string, number][], r: number): string => { let a = r * 100; for (const [f, w] of list) { if ((a -= w) < 0) return f; } return list[0][0]; };
  const clearModelLayer = () => { for (const c of [...modelLayer.children]) { modelLayer.remove(c); const o = c as THREE.InstancedMesh & THREE.LineSegments; if (o.isInstancedMesh) o.dispose(); else { o.geometry?.dispose(); (o.material as THREE.Material)?.dispose(); } } };
  const buildTerrainModels = (m: MapDef) => {
    clearModelLayer();
    const t = view3d(m); if (!t || !P.models) return;
    const { cols, rows } = m; const walls = new Map<string, { mat: THREE.Matrix4; tint: number }[]>(); const floors = new Map<string, { mat: THREE.Matrix4; tint: number }[]>();
    const put = (g: Map<string, { mat: THREE.Matrix4; tint: number }[]>, f: string, mat: THREE.Matrix4, tint: number) => { const a = g.get(f) ?? []; a.push({ mat, tint }); g.set(f, a); };
    const rnd = (x: number, y: number, k: number) => { let h = Math.imul(x * 73856093 ^ y * 19349663 ^ k * 83492791, 2654435761); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
    const D = new THREE.Object3D(); const grid: number[] = [];
    const sizeOfFile = (f: string) => modelParts(`dungeon/${f}.glb`)?.size ?? null;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x, id = t.mat[i]; if (id === 0) continue;
      const top = topY(id, t.h[i]);
      if (id === 13) { // muro de ladrillo: una pieza de pared en cada cara que da a un suelo
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const ni = ny * cols + nx, nm = t.mat[ni]; if (isWallMat(nm)) continue;
          const y0 = Math.max(nm === 0 ? 0 : topY(nm, t.h[ni]), 0), hh = top - y0 - 0.004; if (hh < 0.12) continue;
          const f = pickFile(WALLS, rnd(x, y, dx * 3 + dy + 7)), sz = sizeOfFile(f) ?? { x: 4, y: 4, z: 1 };
          D.position.set(x + 0.5 + dx * (0.5 + 0.004 - 0.15), y0, y + 0.5 + dy * (0.5 + 0.004 - 0.15));
          D.rotation.set(0, Math.atan2(dx, dy), 0); D.scale.set(1 / sz.x, hh / sz.y, 0.3 / sz.z); D.updateMatrix();
          put(walls, f, D.matrix.clone(), 0.9 + rnd(x, y, 3) * 0.2);
        }
        continue;
      }
      const fl = FLOORS[id]; if (!fl) continue;
      const f = pickFile(fl.files, rnd(x, y, 11)), sz = sizeOfFile(f) ?? { x: 2, y: 0.15, z: 2 }, s = 1 / Math.max(sz.x, sz.z);
      D.position.set(x + 0.5, top + 0.003 - sz.y * s, y + 0.5); D.rotation.set(0, fl.turn ? Math.floor(rnd(x, y, 5) * 4) * Math.PI / 2 : 0, 0); D.scale.setScalar(s); D.updateMatrix();
      put(floors, f, D.matrix.clone(), fl.tint * (0.92 + rnd(x, y, 9) * 0.16));
      if (m.showGrid) { const e = top + 0.009; grid.push(x, e, y, x + 1, e, y, x + 1, e, y, x + 1, e, y + 1, x + 1, e, y + 1, x, e, y + 1, x, e, y + 1, x, e, y); }
    }
    const col = new THREE.Color();
    const make = (g: Map<string, { mat: THREE.Matrix4; tint: number }[]>) => {
      for (const [f, list] of g) {
        const mp = modelParts(`dungeon/${f}.glb`); if (!mp) continue; // aún cargando: al llegar, se reconstruye
        for (const part of mp.parts) {
          const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
          list.forEach((it, k) => { im.setMatrixAt(k, it.mat); im.setColorAt(k, col.setRGB(it.tint, it.tint, it.tint)); });
          im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); im.frustumCulled = false;
          im.castShadow = false; im.receiveShadow = true; modelLayer.add(im);
        }
      }
    };
    // Los modelos que faltan por cargar se piden ya; mientras tanto se ve el terreno de cajas.
    for (const f of new Set([...Object.values(FLOORS).flatMap((fl) => fl.files.map(([n]) => n)), ...WALLS.map(([n]) => n)])) ensureModel(`dungeon/${f}.glb`);
    make(walls); make(floors);
    if (grid.length) {
      const gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.Float32BufferAttribute(grid, 3));
      const ln = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false })); ln.frustumCulled = false; modelLayer.add(ln);
    }
    mark();
  };
  const scheduleModelBuild = () => { if (modelTimer) return; modelTimer = window.setTimeout(() => { modelTimer = 0; if (curMap?.terrain) buildTerrainModels(curMap); }, 60); };
  const clearTerrain = () => { clearModelLayer(); curMap = null; for (const c of [...terrainLayer.children]) { terrainLayer.remove(c); const im = c as THREE.InstancedMesh; (Array.isArray(im.material) ? im.material : [im.material]).forEach((x) => x.dispose()); im.geometry.dispose(); im.dispose?.(); } terrainHits = []; };
  // ---- textura de tapa del terreno (todo el mapa en un lienzo) y muros finos
  const topCanvas = new TerrainCanvas();
  let topTex: THREE.CanvasTexture | null = null, topSize = "";
  const topUniform = { value: new THREE.Vector2(1, 1) };
  /** Material de la cara de arriba: lee la textura del mapa entero según la posición en el mundo (así cada casilla toma su trozo). */
  const topMaterial = (glow: boolean): THREE.Material => {
    const mat = new THREE.MeshLambertMaterial({ map: topTex, emissive: glow ? new THREE.Color(0xff5a1a) : new THREE.Color(0x000000), emissiveMap: glow ? topTex : null, emissiveIntensity: glow ? 0.9 : 1 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTerrSize = topUniform;
      sh.vertexShader = "uniform vec2 uTerrSize;\n" + sh.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
        vec4 wTop = modelMatrix * instanceMatrix * vec4( position, 1.0 );
        vec2 tUv = vec2( wTop.x / uTerrSize.x, 1.0 - wTop.z / uTerrSize.y );
        #ifdef USE_MAP
          vMapUv = tUv;
        #endif
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv = tUv;
        #endif`);
    };
    mat.customProgramCacheKey = () => "terrain-top" + (glow ? "-glow" : "");
    return mat;
  };
  const topPx = (m: MapDef) => Math.max(12, Math.min(64, Math.floor(4096 / Math.max(m.cols, m.rows))));
  /** Pinta (solo lo que cambió) la textura de tapa y la sube a la GPU. */
  const refreshTopTexture = (m: MapDef) => {
    if (!m.terrain || m.overlay) return;
    topCanvas.update(m.terrain, m.cols, m.rows, topPx(m), { shading: true, grid: m.showGrid });
    if (topTex) topTex.needsUpdate = true;
  };
  const ensureTopTexture = (m: MapDef) => {
    const size = `${m.cols}x${m.rows}@${topPx(m)}`;
    refreshTopTexture(m);
    if (!topTex || size !== topSize) {
      topTex?.dispose(); topSize = size;
      topTex = new THREE.CanvasTexture(topCanvas.canvas); topTex.colorSpace = THREE.SRGBColorSpace; topTex.anisotropy = maxAniso; topTex.generateMipmaps = true; topTex.minFilter = THREE.LinearMipmapLinearFilter;
    }
    topUniform.value.set(m.cols, m.rows);
  };
  const thinLayer = new THREE.Group(); scene.add(thinLayer);
  const thinTex = new Map<number, THREE.CanvasTexture>();
  const thinMaterial = (id: number): THREE.Material => {
    const st = THIN[id]; let tex = thinTex.get(id);
    if (!tex) { const cv = document.createElement("canvas"); cv.width = cv.height = 64; paintThin(cv.getContext("2d")!, st.kind, st.color, 64); tex = toTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; thinTex.set(id, tex); }
    const cut = st.kind === "bars" || st.kind === "fence";
    return new THREE.MeshLambertMaterial({ map: tex, transparent: st.kind === "glass" || st.kind === "curtain", opacity: st.kind === "glass" ? 0.55 : 1, alphaTest: cut ? 0.5 : 0, side: cut || st.kind === "glass" ? THREE.DoubleSide : THREE.FrontSide });
  };
  const clearThin = () => { for (const c of [...thinLayer.children]) { thinLayer.remove(c); const im = c as THREE.InstancedMesh; (im.material as THREE.Material).dispose(); im.geometry?.dispose(); im.dispose?.(); } };
  /** Muros finos: una caja delgada por borde, alineada con la cuadrícula; sube desde el suelo más bajo de sus dos lados. */
  const buildThin = (m: MapDef) => {
    clearThin();
    const t = m.terrain; if (!t || m.overlay || (!t.eh && !t.ev)) { mark(); return; }
    const { cols, rows } = m;
    const topAt = (x: number, y: number) => (x < 0 || y < 0 || x >= cols || y >= rows || t.mat[y * cols + x] === 0 ? 0 : topY(t.mat[y * cols + x], t.h[y * cols + x]));
    const per = new Map<number, THREE.Matrix4[]>(), D = new THREE.Object3D();
    const add = (id: number, cx: number, cz: number, horiz: boolean, ta: number, tb: number) => {
      const st = THIN[id]; if (!st || id === 0) return;
      const lo = Math.min(ta, tb), hi = Math.max(ta, tb), hgt = hi - lo + st.h;
      D.position.set(cx, lo + hgt / 2, cz); D.rotation.set(0, 0, 0); D.scale.set(horiz ? 1 + st.th : st.th, hgt, horiz ? st.th : 1 + st.th); D.updateMatrix();
      const a = per.get(id) ?? []; a.push(D.matrix.clone()); per.set(id, a);
    };
    for (let y = 0; y <= rows; y++) for (let x = 0; x < cols; x++) { const id = t.eh?.[y * cols + x] ?? 0; if (id) add(id, x + 0.5, y, true, topAt(x, y - 1), topAt(x, y)); }
    for (let y = 0; y < rows; y++) for (let x = 0; x <= cols; x++) { const id = t.ev?.[y * (cols + 1) + x] ?? 0; if (id) add(id, x, y + 0.5, false, topAt(x - 1, y), topAt(x, y)); }
    const geo = new THREE.BoxGeometry(1, 1, 1);
    for (const [id, list] of per) {
      const im = new THREE.InstancedMesh(geo, thinMaterial(id), list.length);
      list.forEach((mx, k) => im.setMatrixAt(k, mx));
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; im.raycast = () => {};
      thinLayer.add(im);
    }
    mark();
  };
  /**
   * Cambio de terreno sin rehacer el mundo: la textura se actualiza al momento (se ve lo pintado) y las mallas, que cuestan más,
   * se reconstruyen un instante después de que pare el trazo. Solo cambian de forma si cambian alturas, huecos o muros.
   */
  let lastCustomRev = 0;
  let built: MapDef | null = null, rebuildTimer = 0, rebuildFirst = 0, modelsOnly = false;
  const structural = (a: Terrain, b: Terrain): "none" | "models" | "mesh" => {
    let out: "none" | "models" = "none";
    for (let i = 0; i < a.mat.length; i++) {
      if (a.h[i] !== b.h[i]) return "mesh" as const;
      const ma = a.mat[i], mb = b.mat[i]; if (ma === mb) continue;
      if ((ma === 0) !== (mb === 0) || isWallMat(ma) !== isWallMat(mb)) return "mesh";
      if (a.h[i] !== 0 || matOf(ma).glow !== matOf(mb).glow || matOf(ma).id !== matOf(mb).id) out = "models";
    }
    return out;
  };
  const syncTerrain = (m: MapDef) => {
    const prev = built;
    if (!prev || !prev.terrain || !m.terrain || m.overlay || prev.overlay || prev.cols !== m.cols || prev.rows !== m.rows || prev.id !== m.id || prev.showGrid !== m.showGrid) { built = m; buildTerrain(m); buildThin(m); return; }
    refreshTopTexture(m); mark();
    if (prev.terrain!.eh !== m.terrain.eh || prev.terrain!.ev !== m.terrain.ev) buildThin(m);
    const how = structural(prev.terrain!, m.terrain);
    latestMap = m;
    if (how === "none") { if (!rebuildTimer) built = m; return; }
    if (how === "mesh") modelsOnly = false; else if (!rebuildTimer) modelsOnly = true;
    const now = performance.now(); if (!rebuildTimer) rebuildFirst = now;
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(() => {
      rebuildTimer = 0; const cur = latestMap ?? m;
      if (modelsOnly) { curMap = cur; buildTerrainModels(cur); } else buildTerrain(cur);
      built = cur; modelsOnly = false;
    }, Math.max(0, Math.min(160, 520 - (now - rebuildFirst))));
  };
  let latestMap: MapDef | null = null;
  const buildTerrain = (m: MapDef) => {
    clearTerrain();
    if (!m.terrain) { mark(); return; }
    const { cols } = m, t = view3d(m)!;
    // Sin imagen debajo, la cara de arriba de todas las casillas es UNA textura del mapa entero (la misma que la vista 2D: caminos y orillas
    // redondeados incluidos). Con dibujo sobre una imagen se mantiene una malla por material y variante.
    const useTop = !m.overlay;
    const topMats: { plain?: THREE.Material; glow?: THREE.Material } = {};
    if (useTop) ensureTopTexture(m);
    const buckets = new Map<string, { id: number; v: number; cells: number[] }>();
    for (let i = 0; i < t.mat.length; i++) {
      const x = i % cols, y = (i - x) / cols, id = t.mat[i], v = id === 0 || useTop ? 0 : variantOf(x, y);
      if (m.overlay && id === 0) continue;     // sobre una imagen no hay «vacío» que tapar
      const k = `${id}|${v}`; const b = buckets.get(k) ?? { id, v, cells: [] }; b.cells.push(i); buckets.set(k, b);
    }
    const geo = new THREE.BoxGeometry(1, 1, 1); const dummy = new THREE.Object3D(); const col = new THREE.Color();
    curMap = m;
    for (const { id, v, cells } of buckets.values()) {
      const mt = matOf(id);
      const top = useTop ? null : matTexture(mt, m.showGrid, v);
      const opts = (map: THREE.Texture, bump: THREE.Texture | null) => new THREE.MeshLambertMaterial({ map, bumpMap: bump, bumpScale: bump ? 1.6 : 0, emissive: mt.glow ? new THREE.Color(0xff5a1a) : new THREE.Color(0x000000), emissiveMap: mt.glow ? map : null, emissiveIntensity: mt.glow ? 0.9 : 1 });
      const sideT = id === 0 ? (top ?? matTexture(mt, false, 0)) : sideTexture(mt);
      const sideMat = opts(sideT, id === 0 ? null : sideBump(mt, sideT));
      const topMat = useTop ? (mt.glow ? (topMats.glow ??= topMaterial(true)) : (topMats.plain ??= topMaterial(false))) : opts(top!, topBump(mt, top!, `${mt.id}|${m.showGrid}|${v}`));
      const im = new THREE.InstancedMesh(geo, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat], cells.length);
      cells.forEach((ci, k) => {
        const x = ci % cols, y = (ci - x) / cols;
        const topH = id === 0 ? -0.02 : topY(id, t.h[ci]);
        const hgt = topH - CELL_BOTTOM;
        dummy.position.set(x + 0.5, CELL_BOTTOM + hgt / 2, y + 0.5); dummy.scale.set(1, hgt, 1); dummy.updateMatrix(); im.setMatrixAt(k, dummy.matrix);
        const tn = id === 0 || mt.glow || useTop ? 1 : tintOf(x, y); im.setColorAt(k, col.setRGB(tn, tn, tn));
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); im.frustumCulled = false;
      im.castShadow = id !== 0; im.receiveShadow = true;
      terrainLayer.add(im); terrainHits.push({ mesh: im, cells });
    }
    if (P.relief && !m.overlay) addContactShadows(m);
    if (m.overlay) addOverlayTint(m);
    buildTerrainModels(m);
    overlayTop = m.overlay ? maxTop(t) : 0;
    if (fogMesh) fogMesh.position.y = maxTop(t) + 0.04;
    mark();
  };
  /** Sombras de contacto: una franja oscura en el suelo al pie de cada muro, escalón o borde más alto que la casilla. */
  const addContactShadows = (m: MapDef) => {
    const t = m.terrain; if (!t) return;
    const { cols, rows } = m, pos: number[] = [], col: number[] = [], index: number[] = [];
    const top = (i: number) => (t.mat[i] === 0 ? -1 : topY(t.mat[i], t.h[i]));
    const W = 0.34, A = 0.55;
    const quad = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number, y: number, a: number) => {
      const v = pos.length / 3;
      pos.push(ax, y, az, bx, y, bz, bx + nx * W, y, bz + nz * W, ax + nx * W, y, az + nz * W);
      col.push(0.02, 0.02, 0.03, a, 0.02, 0.02, 0.03, a, 0.02, 0.02, 0.03, 0, 0.02, 0.02, 0.03, 0);
      index.push(v, v + 1, v + 2, v, v + 2, v + 3);
    };
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x, ty = top(i); if (ty < 0) continue;
      const lift = ty + 0.004;
      // vecino más alto que esta casilla: el pie de esa pared proyecta sombra hacia dentro
      const nb = (nx: number, ny: number) => (nx < 0 || ny < 0 || nx >= cols || ny >= rows ? -1 : top(ny * cols + nx));
      const dh = (n: number) => (n > ty + 0.2 ? Math.min(1, (n - ty) / 1.2) : 0);
      let k;
      if ((k = dh(nb(x - 1, y)))) quad(x, y, x, y + 1, 1, 0, lift, A * k);
      if ((k = dh(nb(x + 1, y)))) quad(x + 1, y, x + 1, y + 1, -1, 0, lift, A * k);
      if ((k = dh(nb(x, y - 1)))) quad(x, y, x + 1, y, 0, 1, lift, A * k);
      if ((k = dh(nb(x, y + 1)))) quad(x, y + 1, x + 1, y + 1, 0, -1, lift, A * k);
    }
    if (!index.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 4)); geo.setIndex(index);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 2; mesh.userData.noShadow = true; mesh.raycast = () => {}; mesh.frustumCulled = false;
    terrainLayer.add(mesh);
  };

  /** Dibujo sobre una imagen: lo pintado que no es muro (suelo, agua, lava…) se ve como una mancha de color traslúcida sobre la imagen. */
  const addOverlayTint = (m: MapDef) => {
    const t = m.terrain; if (!t) return;
    const { cols } = m, pos: number[] = [], col: number[] = [], index: number[] = [], c = new THREE.Color();
    for (let i = 0; i < t.mat.length; i++) {
      const id = t.mat[i]; if (id === 0 || isWallMat(id)) continue;
      const mt = matOf(id), x = i % cols, y = (i - x) / cols, v = pos.length / 3;
      c.set(mt.color); const a = mt.liquid ? 0.62 : 0.5;
      pos.push(x, 0.012, y, x + 1, 0.012, y, x + 1, 0.012, y + 1, x, 0.012, y + 1);
      for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b, a);
      index.push(v, v + 2, v + 1, v, v + 3, v + 2);
    }
    if (!index.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 4)); geo.setIndex(index);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    mesh.renderOrder = 1; mesh.userData.noShadow = true; mesh.raycast = () => {}; mesh.frustumCulled = false;
    terrainLayer.add(mesh);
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
    for (const w of def.walls()) { const o = piece(w); wallLayer.add(o.obj); shadowify(o.obj, true); wallObjs.push(o); }
    wallFog = null; mark();
  };

  // ---------------------------------------------------------------- puertas, trampillas, cofres y rejas
  interface FeatObj { f: Feature; group: THREE.Group; p: number; target: number; set(p: number): void; b: { x0: number; y0: number; x1: number; y1: number } }
  let featObjs: FeatObj[] = [];
  let featHits: THREE.Object3D[] = [];
  let featKey = "";
  const fmats = new Map<string, THREE.Material>();
  /** Los objetos ocultos a los jugadores se ven «en fantasma» para el DM. */
  let ghost = false;
  const fl = (color: string) => { const key = color + (ghost ? "|g" : ""); let m = fmats.get(key); if (!m) { m = new THREE.MeshLambertMaterial({ color, transparent: ghost, opacity: ghost ? 0.42 : 1, depthWrite: !ghost }); fmats.set(key, m); } return m; };
  const box = (w: number, h: number, d: number, color: string) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fl(color));
  const cyl = (rt: number, rb: number, h: number, color: string, seg = 16) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), fl(color));
  const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => { o.position.set(x, y, z); return o; };

  /** Llamas (antorchas, hogueras, braseros): parpadean y, las primeras, iluminan de verdad. */
  let flames: { mesh: THREE.Object3D; light: THREE.PointLight | null; base: number }[] = [];
  let lightBudget = 0, lastFlick = 0;
  const flame = (g: THREE.Group, x: number, y: number, z: number, size: number, power: number, lightOnly = false) => {
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.16 * size, 0.5 * size, 10), new THREE.MeshBasicMaterial({ color: ghost ? 0x88553a : 0xffa63a }));
    mesh.position.set(x, y, z); mesh.userData.noShadow = true; mesh.visible = !lightOnly; g.add(mesh);
    let light: THREE.PointLight | null = null;
    if (!ghost && lightBudget > 0) { lightBudget--; light = new THREE.PointLight(0xffa24a, power, 7.5, 2); light.position.set(x, y + 0.25, z); g.add(light); }
    flames.push({ mesh, light, base: power });
  };
  const prng = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const blob = (rad: number, color: string, sy = 0.8) => { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 0), fl(color)); m.scale.y = sy; return m; };

  /** Mobiliario y decorado, centrado en (0,0) y de pie sobre y=0; w × h son las casillas que ocupa. */
  const makeDecor = (f: Feature): THREE.Group => {
    const g = new THREE.Group(); const w = f.w, d = f.h; const r = Math.min(w, d);
    const plan = P.models ? decorModel(f) : null;
    if (plan) { const inst = modelInstance(plan); if (inst) { if (ghost) ghostify(inst); g.add(inst); if (f.kind === "torch") flame(g, 0, 1.05, 0, 0.01, 26, true); return g; } }
    switch (f.kind) {
      case "pillar": { const k = 0.34 * Math.min(1.4, r); g.add(at(cyl(k * 1.35, k * 1.45, 0.16, "#8d8a92", 20), 0, 0.08, 0), at(cyl(k, k, 1.7, "#b9b6bd", 20), 0, 1.0, 0), at(cyl(k * 1.3, k * 1.3, 0.16, "#8d8a92", 20), 0, 1.92, 0)); break; }
      case "table": { g.add(at(box(w - 0.1, 0.09, d - 0.1, "#8a5a2c"), 0, 0.76, 0)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.1, 0.72, 0.1, "#5c3a1c"), sx * (w / 2 - 0.16), 0.36, sz * (d / 2 - 0.16))); break; }
      case "chair": { g.add(at(box(0.5, 0.07, 0.5, "#8a5a2c"), 0, 0.42, 0), at(box(0.5, 0.55, 0.07, "#6a4220"), 0, 0.72, -0.22)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.07, 0.4, 0.07, "#5c3a1c"), sx * 0.2, 0.2, sz * 0.2)); break; }
      case "barrel": { g.add(at(cyl(0.3, 0.3, 0.78, "#7a4a22"), 0, 0.39, 0)); for (const y of [0.18, 0.6]) g.add(at(cyl(0.315, 0.315, 0.06, "#2f2f35"), 0, y, 0)); break; }
      case "crate": { const k = 0.78 * Math.min(1.5, r); g.add(at(box(k, k, k, "#9a6a35"), 0, k / 2, 0), at(box(k + 0.02, 0.06, k + 0.02, "#6a4220"), 0, k * 0.5, 0)); break; }
      case "tree": { const k = Math.min(1.8, 0.8 + r * 0.25); g.add(at(cyl(0.1 * k, 0.16 * k, 1.0 * k, "#5a3d24", 8), 0, 0.5 * k, 0), at(new THREE.Mesh(new THREE.ConeGeometry(0.85 * k, 1.7 * k, 12), fl("#2f7a3a")), 0, 1.6 * k, 0), at(new THREE.Mesh(new THREE.ConeGeometry(0.6 * k, 1.4 * k, 12), fl("#3f9a48")), 0, 2.5 * k, 0)); break; }
      case "bush": { const m = new THREE.Mesh(new THREE.SphereGeometry(0.42 * Math.min(1.6, r), 14, 10), fl("#3a8a40")); m.scale.y = 0.75; g.add(at(m, 0, 0.3, 0)); break; }
      case "rock": { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4 * Math.min(1.6, r), 0), fl("#7d7b80")); m.scale.set(1.1, 0.8, 0.95); g.add(at(m, 0, 0.28, 0)); break; }
      case "bed": { g.add(at(box(w - 0.1, 0.3, d - 0.1, "#6a4220"), 0, 0.2, 0), at(box(w - 0.22, 0.14, d - 0.5, "#c9c2b0"), 0, 0.4, 0.14), at(box(w - 0.3, 0.1, 0.34, "#e8e4d8"), 0, 0.46, -(d / 2 - 0.3)), at(box(w - 0.1, 0.55, 0.08, "#4e3118"), 0, 0.45, -(d / 2 - 0.04))); break; }
      case "bookshelf": { g.add(at(box(w - 0.08, 1.7, 0.42, "#5c3a1c"), 0, 0.85, 0)); const cols = ["#8b2f2f", "#2f5a8b", "#3a7a3a", "#a98a2a"]; for (let i = 0; i < 4; i++) g.add(at(box(w - 0.3, 0.16, 0.3, cols[i]), 0, 0.3 + i * 0.4, 0.06)); break; }
      case "statue": { g.add(at(box(0.7, 0.3, 0.7, "#7d7b80"), 0, 0.15, 0), at(cyl(0.2, 0.28, 1.1, "#b5b2ba"), 0, 0.85, 0), at(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), fl("#b5b2ba")), 0, 1.58, 0)); break; }
      case "altar": { g.add(at(box(w * 0.85, 0.8, d * 0.6, "#9d9aa2"), 0, 0.4, 0), at(box(w * 0.95, 0.1, d * 0.7, "#8d8a92"), 0, 0.85, 0), at(box(w * 0.6, 0.02, d * 0.5, "#8f1d2a"), 0, 0.91, 0)); break; }
      case "brazier": { g.add(at(cyl(0.3, 0.12, 0.45, "#3b3b42"), 0, 0.5, 0), at(cyl(0.05, 0.05, 0.3, "#3b3b42"), 0, 0.15, 0)); flame(g, 0, 0.95, 0, 1.3, 24); break; }
      case "well": { g.add(at(cyl(0.8 * Math.min(1, r / 2) + 0.1, 0.8 * Math.min(1, r / 2) + 0.1, 0.6, "#8d8a92", 22), 0, 0.3, 0), at(cyl(0.6 * Math.min(1, r / 2) + 0.05, 0.6 * Math.min(1, r / 2) + 0.05, 0.02, "#1f4f8a", 22), 0, 0.62, 0)); break; }
      case "rug": { g.add(at(box(w - 0.1, 0.03, d - 0.1, "#8f1d2a"), 0, 0.02, 0), at(box(w - 0.4, 0.035, d - 0.4, "#c0a14a"), 0, 0.025, 0)); break; }
      case "stairs": { // sube hacia el «norte» (y menor); con el giro, hacia donde quieras
        const n = Math.max(4, Math.round(d * 2)); for (let i = 0; i < n; i++) { const hh = ((i + 1) / n) * 1.0, dz = d / n; g.add(at(box(w - 0.08, hh, dz, i % 2 ? "#8d8a92" : "#9d9aa2"), 0, hh / 2, d / 2 - dz * (i + 0.5))); }
        break;
      }
      case "torch": { g.add(at(cyl(0.05, 0.06, 1.25, "#5a3d24", 8), 0, 0.62, 0), at(cyl(0.13, 0.07, 0.16, "#2f2f35", 10), 0, 1.3, 0)); flame(g, 0, 1.6, 0, 1.15, 26); break; }
      case "campfire": {
        const rr = prng(f.x * 73 + f.y * 151);
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.add(at(blob(0.13 + rr() * 0.05, "#7d7b80"), Math.cos(a) * 0.42, 0.08, Math.sin(a) * 0.42)); }
        for (const a of [0.5, 2.1, 3.7]) { const l = cyl(0.06, 0.06, 0.8, "#4a2d18", 8); l.rotation.z = Math.PI / 2 - 0.3; l.rotation.y = a; g.add(at(l, 0, 0.14, 0)); }
        flame(g, 0, 0.5, 0, 1.6, 16); break;
      }
      case "rubble": { const rr = prng(f.x * 31 + f.y * 97); for (let i = 0; i < 6 + Math.round(w * d); i++) g.add(at(blob(0.1 + rr() * 0.16, rr() < 0.5 ? "#7d7b80" : "#66646a", 0.7), (rr() - 0.5) * (w - 0.3), 0.07, (rr() - 0.5) * (d - 0.3))); break; }
      case "bones": {
        const rr = prng(f.x * 53 + f.y * 11);
        g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 9), fl("#e8e2cf")), -0.15, 0.13, 0.05), at(box(0.1, 0.07, 0.1, "#e8e2cf"), -0.15, 0.06, 0.15));
        for (let i = 0; i < 4; i++) { const b = cyl(0.025, 0.025, 0.4 + rr() * 0.2, "#e8e2cf", 6); b.rotation.z = Math.PI / 2; b.rotation.y = rr() * 3; g.add(at(b, 0.1 + (rr() - 0.5) * 0.4, 0.04, (rr() - 0.5) * 0.5)); }
        break;
      }
      case "pot": { const m = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), fl("#b5693a")); m.scale.y = 1.1; g.add(at(m, 0, 0.3, 0), at(cyl(0.12, 0.17, 0.14, "#9a5530", 12), 0, 0.62, 0)); break; }
      case "log": { const l = cyl(0.2, 0.2, Math.max(1, w) - 0.1, "#6a4a2c", 10); l.rotation.z = Math.PI / 2; g.add(at(l, 0, 0.2, 0)); for (const sx of [-1, 1]) { const e = cyl(0.17, 0.17, 0.02, "#c9a56b", 10); e.rotation.z = Math.PI / 2; g.add(at(e, sx * ((Math.max(1, w) - 0.1) / 2), 0.2, 0)); } break; }
      case "stalagmite": { const rr = prng(f.x * 17 + f.y * 61); for (let i = 0; i < 3; i++) { const hh = 0.5 + rr() * 0.9; g.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.16 + rr() * 0.12, hh, 8), fl(i % 2 ? "#6f6a64" : "#85807a")), (rr() - 0.5) * 0.5, hh / 2, (rr() - 0.5) * 0.5)); } break; }
      case "mushroom": {
        const rr = prng(f.x * 29 + f.y * 83), cap = rr() < 0.5 ? "#c9473c" : "#7a6bd0";
        for (let i = 0; i < 4; i++) { const s = 0.5 + rr() * 0.7, x = (rr() - 0.5) * 0.6, z = (rr() - 0.5) * 0.6; g.add(at(cyl(0.04 * s, 0.05 * s, 0.3 * s, "#e8dfc8", 8), x, 0.15 * s, z)); const c = new THREE.Mesh(new THREE.SphereGeometry(0.15 * s, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), fl(cap)); g.add(at(c, x, 0.3 * s, z)); }
        break;
      }
      case "flowers": {
        const rr = prng(f.x * 13 + f.y * 71); const cols = ["#f5f0e6", "#f2c94c", "#e86a92", "#8e7be8"];
        for (let i = 0; i < 6 + Math.round(w * d * 2); i++) { const x = (rr() - 0.5) * (w - 0.2), z = (rr() - 0.5) * (d - 0.2), hh = 0.15 + rr() * 0.12; g.add(at(cyl(0.012, 0.012, hh, "#3f8a3a", 4), x, hh / 2, z), at(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), fl(cols[Math.floor(rr() * cols.length)])), x, hh + 0.02, z)); }
        break;
      }
      default: break;
    }
    return g;
  };

  /**
   * El decorado no se anima: se junta en una sola malla por material (un árbol pasa de ~4 llamadas de dibujo a 3, una mesa
   * con sus sillas de ~10 a 2…). Las llamas, que parpadean, se quedan aparte.
   */
  const mergeStatic = (root: THREE.Group) => {
    root.updateMatrixWorld(true);
    const groups = new Map<THREE.Material, THREE.BufferGeometry[]>(); const merged: THREE.Mesh[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.userData.noShadow || Array.isArray(m.material) || m.matrixWorld.determinant() <= 0) return;
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
      g.applyMatrix4(m.matrixWorld);
      const list = groups.get(m.material); if (list) list.push(g); else groups.set(m.material, [g]);
      merged.push(m);
    });
    if (merged.length < 2) { for (const l of groups.values()) l.forEach((g) => g.dispose()); return; }
    for (const m of merged) { m.parent?.remove(m); m.geometry.dispose(); }
    for (const [mat, list] of groups) { const geo = mergeGeometries(list, false); if (geo) root.add(new THREE.Mesh(geo, mat)); list.forEach((g) => g.dispose()); }
  };
  const hitMat = new THREE.MeshBasicMaterial({ visible: false }); // material compartido e invisible para las cajas de clic
  const makeFeature = (f: Feature, yOff: number): FeatObj => {
    const g = new THREE.Group();
    const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
    const inner = new THREE.Group(); inner.position.set(-cx, 0, -cy); g.add(inner);
    g.position.set(cx, yOff, cy); g.rotation.y = -((f.rot ?? 0) * Math.PI) / 180;
    let set: (p: number) => void = () => {};
    if (f.kind === "door") {
      const vertical = f.h > f.w, L = Math.max(f.w, f.h);
      const base = new THREE.Group(); base.position.set(vertical ? f.x + 0.5 : f.x, 0, vertical ? f.y : f.y + 0.5); base.rotation.y = vertical ? -Math.PI / 2 : 0;
      for (const x of [0, L]) { const post = box(0.16, 1.45, 0.24, "#3a2412"); post.position.set(x, 0.72, 0); base.add(post); }
      const lintel = box(L + 0.16, 0.14, 0.24, "#3a2412"); lintel.position.set(L / 2, 1.45, 0); base.add(lintel);
      const leaf = (len: number, fromRight: boolean) => {
        const swing = new THREE.Group(); swing.position.x = fromRight ? L : 0; base.add(swing);
        const dir = fromRight ? -1 : 1;
        const panel = box(len - 0.1, 1.3, 0.12, "#7b5030"); panel.position.set(dir * len / 2, 0.66, 0); swing.add(panel);
        for (let i = 1; i < 4; i++) { const plank = box(0.02, 1.3, 0.14, "#4a2d18"); plank.position.set((dir * len * i) / 4, 0.66, 0); swing.add(plank); }
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), fl("#e0b84a")); knob.position.set(dir * (len - 0.3), 0.7, 0.1); swing.add(knob);
        return swing;
      };
      if (f.double && L >= 2) { const a = leaf(L / 2, false), b = leaf(L / 2, true); set = (p) => { a.rotation.y = -Math.PI * 0.46 * p; b.rotation.y = Math.PI * 0.46 * p; }; }
      else { const a = leaf(L, false); set = (p) => { a.rotation.y = -Math.PI * 0.46 * p; }; }
      inner.add(base);
    } else if (f.kind === "trapdoor") {
      const hole = new THREE.Mesh(new THREE.BoxGeometry(f.w - 0.08, 0.02, f.h - 0.08), new THREE.MeshBasicMaterial({ color: 0x050204 })); hole.position.set(cx, 0.012, cy); inner.add(hole);
      const frame = box(f.w, 0.03, f.h, "#3a2412"); frame.position.set(cx, 0.015, cy); inner.add(frame); hole.position.y = 0.032;
      const pivot = new THREE.Group(); pivot.position.set(f.x + 0.02, 0.06, cy); inner.add(pivot);
      const panel = box(f.w - 0.1, 0.08, f.h - 0.1, "#7b5030"); panel.position.set((f.w - 0.1) / 2 + 0.02, 0, 0); pivot.add(panel);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 16), fl("#d9b13b")); ring.rotation.x = Math.PI / 2; ring.position.set(f.w * 0.72, 0.06, 0); pivot.add(ring);
      set = (p) => { pivot.rotation.z = Math.PI * 0.56 * p; };
    } else if (f.kind === "chest" && P.models && ensureModel(chestModel(f).file)) {
      const inst = modelInstance(chestModel(f))!; if (ghost) ghostify(inst); inst.position.set(cx, 0, cy); inner.add(inst);
      const lid = inst.getObjectByName("chest_gold_lid");
      set = (p) => { if (lid) lid.rotation.x = -Math.PI * 0.62 * p; };
    } else if (f.kind === "chest") {
      if (P.models) ensureModel(chestModel(f).file);
      const w = 0.82 * f.w, d = 0.56 * f.h;
      const body = box(w, 0.36, d, "#7a4a22"); body.position.set(cx, 0.18, cy); inner.add(body);
      const band = box(w + 0.02, 0.37, 0.08, "#d9b13b"); band.position.set(cx, 0.18, cy); inner.add(band);
      const gold = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.02, d - 0.12), new THREE.MeshBasicMaterial({ color: 0xffd45a })); gold.position.set(cx, 0.37, cy); inner.add(gold);
      const pivot = new THREE.Group(); pivot.position.set(cx, 0.36, cy - d / 2); inner.add(pivot);
      const lid = box(w + 0.02, 0.18, d + 0.02, "#8a5a2c"); lid.position.set(0, 0.09, d / 2); pivot.add(lid);
      const lock = box(0.1, 0.12, 0.04, "#e0b84a"); lock.position.set(0, 0.05, d + 0.02); pivot.add(lock);
      set = (p) => { pivot.rotation.x = -Math.PI * 0.62 * p; };
    } else if (f.kind === "gate") { // reja que sube
      const vertical = f.h > f.w, L = Math.max(f.w, f.h);
      const grid = new THREE.Group(); grid.position.set(cx, 0, cy); grid.rotation.y = vertical ? -Math.PI / 2 : 0;
      const n = Math.max(3, Math.round(L / 0.22));
      for (let i = 0; i <= n; i++) { const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 8), fl("#4d4d55")); bar.position.set(-L / 2 + (L * i) / n, 0.65, 0); grid.add(bar); }
      for (const y of [0.3, 1.0]) { const cross = box(L, 0.05, 0.06, "#3b3b42"); cross.position.set(0, y, 0); grid.add(cross); }
      inner.add(grid);
      set = (p) => { grid.position.y = 1.25 * p; };
    } else { // mobiliario y decorado
      const d = makeDecor(f); mergeStatic(d); d.position.set(cx, 0, cy); inner.add(d);
    }
    const clickable = isOpenable(f.kind) || (f.kind === "stairs" && !!f.link);
    const tall = f.kind === "tree" ? 2.6 : f.kind === "pillar" || f.kind === "statue" || f.kind === "bookshelf" ? 1.8 : 1.3;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(f.w, tall, f.h), hitMat); // caja de clic: se puede apuntar pero no se dibuja
    hit.position.set(cx, tall / 2, cy); hit.userData.featureId = f.id; hit.userData.clickable = clickable; inner.add(hit); featHits.push(hit);
    const turn = Math.abs(Math.sin(((f.rot ?? 0) * Math.PI) / 180)) > 0.2 ? Math.max(f.w, f.h) : 0;
    return { f, group: g, p: 0, target: 0, set, b: { x0: f.x - 1 - turn / 2, y0: f.y - 1 - turn / 2, x1: f.x + f.w + 1 + turn / 2, y1: f.y + f.h + 1 + turn / 2 } };
  };

  let fdrag: { id: string; dx: number; dy: number; x: number; y: number } | null = null;
  const buildFeatures = (m: MapDef, selectedId: string | null, hideHidden: boolean) => {
    clearGroup(featLayer); featObjs = []; featHits = []; flames = []; lightBudget = P.lights; fmats.forEach((x) => x.dispose()); fmats.clear(); featSeen = null;
    const open = new Set(m.open ?? []);
    for (const f0 of mapFeatures(m)) {
      if (f0.hidden && hideHidden) continue;
      const f = fdrag && fdrag.id === f0.id ? { ...f0, x: fdrag.x, y: fdrag.y } : f0; // mientras se arrastra, sigue al puntero
      ghost = !!f.hidden;
      const o = makeFeature(f, groundY(gt(m), m.cols, m.rows, f.x + f.w / 2, f.y + f.h / 2)); o.target = o.p = open.has(f.id) ? 1 : 0; o.set(o.p);
      ghost = false;
      if (f.id === selectedId) { // marco dorado alrededor del objeto seleccionado
        const y0 = groundY(gt(m), m.cols, m.rows, f.x + f.w / 2, f.y + f.h / 2) + 0.05;
        const pts = [[f.x - 0.06, f.y - 0.06], [f.x + f.w + 0.06, f.y - 0.06], [f.x + f.w + 0.06, f.y + f.h + 0.06], [f.x - 0.06, f.y + f.h + 0.06], [f.x - 0.06, f.y - 0.06]].map(([x, y]) => new THREE.Vector3(x, y0, y));
        const frame = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffe27a }));
        featLayer.add(frame);
      }
      featLayer.add(o.group); shadowify(o.group); featObjs.push(o);
    }
    mark();
  };
  /** Firma barata del terreno: la altura de las casillas bajo los objetos importa, así que cambiarla los recoloca. */
  let tSigRef: unknown = null, tSigVal = "";
  const featTerrainSig = (t: Terrain) => { if (tSigRef !== t) { tSigRef = t; tSigVal = String(++tSigCount); } return tSigVal; };
  let tSigCount = 0;
  const refreshFeatures = (p: Map3DProps) => {
    const hideHidden = p.presenting || p.playerView;
    const fk = JSON.stringify([p.map.id, p.map.sample ?? "", p.map.features ?? [], fdrag, p.selectedFeatureId, p.map.cols, p.map.rows, hideHidden]) + (p.map.terrain ? featTerrainSig(p.map.terrain) : "");
    if (fk === featKey) return;
    featKey = fk; buildFeatures(p.map, p.selectedFeatureId, hideHidden); wallFog = null;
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
    const def = DEFAULT_MAPS.find((d) => d.id === m.sample); const rooms = def ? roomCellSet(def) : roomCellsOf(m);
    for (const o of wallObjs) o.obj.visible = !hide || seenThroughFog(o, rev, m.cols, m.rows, rooms);
    for (const o of featObjs) o.group.visible = !hide || seenThroughFog(o.b, rev, m.cols, m.rows, rooms);
    mark();
  };

  // ---------------------------------------------------------------- fichas
  const tokenObjs = new Map<string, TokenObj>();
  let tokenShape = "";
  let hitTargets: THREE.Object3D[] = [];
  let drag: { id: string; x: number; y: number; size: number } | null = null;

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
    return { group, sprite, pedestal, ringActive, ringArea, shadow, canvas, tex, sig: "", portrait: null, portraitKey: null };
  };

  const redrawToken = (o: TokenObj, art: TokenArt) => {
    drawTokenArt(o.canvas.getContext("2d")!, art, o.portrait); o.tex.needsUpdate = true; markCam(); // la textura no cambia las sombras
  };

  const updateTokens = (p: Map3DProps) => {
    const m = p.map;
    const st = useSettings.getState();
    const seen = new Set<string>();
    const shownTpls = p.templates.map((t) => areaInCells(overrideTpl(t), m));
    const fogSet = new Set(m.revealed);
    hitTargets = [];
    for (const t of p.tokens) {
      const c = p.combatants.find((x) => x.id === t.combatantId);
      if (!c) continue;
      seen.add(t.id);
      let o = tokenObjs.get(t.id);
      if (!o) { o = makeToken(); tokenObjs.set(t.id, o); tokenLayer.add(o.group); shadowify(o.group); o.group.userData.tokenId = t.id; }
      const { cx, cy } = cellAt(m, t.x, t.y);
      const hiddenByFog = m.fogEnabled && !fogSet.has(`${cx},${cy}`);
      const fogOpaque = (p.presenting || p.playerView) && m.fogEnabled;
      o.group.visible = !(fogOpaque && hiddenByFog && c.kind === "enemy");
      const pos = drag?.id === t.id ? drag : t;
      o.group.position.set(pos.x * m.cols, groundY(gt(m), m.cols, m.rows, pos.x * m.cols, pos.y * m.rows), pos.y * m.rows);
      const art: TokenArt = { name: c.name, kind: c.kind, hp: c.hp, maxHp: c.maxHp, tempHp: c.tempHp, revealed: c.revealed, showHp: st.tokenHp && !(p.hideEnemyHp && c.kind === "enemy"), imageKey: c.imageKey ?? null, shape: st.tokenShape, showName: st.tokenName, imgScale: c.imgScale, imgX: c.imgX, imgY: c.imgY };
      const wantKey = c.revealed ? (c.imageKey ?? null) : null;
      if (o.portraitKey !== wantKey) {
        o.portraitKey = wantKey; o.portrait = null;
        if (wantKey) getPortrait(wantKey).then((bmp) => { const cur = tokenObjs.get(t.id); if (cur && cur.portraitKey === wantKey && bmp) { cur.portrait = bmp; cur.sig = ""; scheduleUpdate(); } });
      }
      const k = sizeOf(c) * st.tokenScale; // casillas de lado × ajuste del usuario
      o.sprite.scale.set(1.6 * k, (1.6 * k * SPRITE_H) / SPRITE_W, 1); o.pedestal.scale.set(k, 1, k);
      o.ringActive.scale.set(k, 1, k); o.ringArea.scale.set(k, 1, k); o.shadow.scale.set(k, 1, k);
      const sig = tokenSignature(art, !!o.portrait);
      if (sig !== o.sig) { o.sig = sig; redrawToken(o, art); }
      const down = c.hp <= 0;
      (o.pedestal.material as THREE.MeshBasicMaterial).color.set(down ? "#555" : KIND_COLOR[c.kind]);
      o.ringActive.visible = !p.presenting && t.combatantId === p.activeId;
      o.ringArea.visible = shownTpls.some((a) => pointInArea(a, t.x * m.cols, t.y * m.rows));
      hitTargets.push(o.sprite, o.pedestal);
      o.sprite.userData.tokenId = t.id; o.pedestal.userData.tokenId = t.id;
    }
    let removed = false;
    for (const [id, o] of tokenObjs) {
      if (seen.has(id)) continue;
      tokenLayer.remove(o.group); disposeObj(o.group); o.tex.dispose(); tokenObjs.delete(id); removed = true;
    }
    // Las sombras solo se recalculan si alguna ficha se movió, cambió de tamaño, apareció o desapareció
    // (un cambio de vida o de turno solo repinta): recalcularlas era la mitad del coste de cada clic.
    let shape = "";
    for (const [id, o] of tokenObjs) { const g = o.group; shape += `${id}:${g.position.x.toFixed(3)},${g.position.y.toFixed(3)},${g.position.z.toFixed(3)},${o.pedestal.scale.x},${g.visible};`; }
    if (removed || shape !== tokenShape) { tokenShape = shape; mark(); } else markCam();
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
  let lastMode: MeasureMode = "line";
  let rulerPending = false; // regla «de dos toques»: ya hay punto A y se espera el B
  let measureDown: { x: number; y: number; moved: boolean } | null = null;
  const cellY = (m: MapDef, c: Cell) => groundY(gt(m), m.cols, m.rows, c.cx + 0.5, c.cy + 0.5) + 0.15;
  const drawRuler = (p: Map3DProps) => {
    clearGroup(rulerLayer); rulerLabel?.el.remove(); rulerLabel = null;
    if (ruler) {
      const A = new THREE.Vector3(ruler.a.cx + 0.5, cellY(p.map, ruler.a), ruler.a.cy + 0.5), B = new THREE.Vector3(ruler.b.cx + 0.5, cellY(p.map, ruler.b), ruler.b.cy + 0.5);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe27a });
      const m = measure(ruler.a, ruler.b, p.measureMode, p.map, p.tokens, p.combatants);
      const dot = (v: THREE.Vector3) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), mat); s.position.copy(v); rulerLayer.add(s); };
      dot(A);
      if (p.measureMode === "radius") {
        const r = Math.max(0.01, m.cells), y = A.y + 0.04;
        const ring = new THREE.Mesh(new THREE.RingGeometry(Math.max(0, r - 0.07), r + 0.07, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
        const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
        ring.position.set(A.x, y, A.z); disc.position.set(A.x, y - 0.01, A.z); rulerLayer.add(ring, disc);
        rulerLayer.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([A, B]), new THREE.LineBasicMaterial({ color: 0xffe27a })));
      } else {
        rulerLayer.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([A, B]), new THREE.LineBasicMaterial({ color: 0xffe27a })));
        dot(B);
      }
      const el = document.createElement("div"); el.className = "map3d-label ruler"; el.setAttribute("role", "status");
      el.textContent = rulerPending ? `${m.label} · toca el destino` : m.label;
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
  const groundPoint = (e: { clientX: number; clientY: number }) => {
    setRay(e);
    if (terrainHits.length) { // con relieve, el suelo es lo que se ve: se apunta a la casilla tocada (también en la pared lateral de una tarima)
      const hits = ray.intersectObjects(terrainHits.map((h) => h.mesh), false).filter((h) => h.object.visible);
      const h0 = hits[0];
      if (h0 && h0.face) { const p = h0.point.clone(); p.addScaledVector(h0.face.normal, -0.02); p.y = 0; return p; }
    }
    return ray.ray.intersectPlane(plane, tmp) ? tmp.clone() : null;
  };
  const pickToken = (e: { clientX: number; clientY: number }): string | null => {
    setRay(e);
    const hit = ray.intersectObjects(hitTargets, false).find((h) => h.object.visible && h.object.parent?.visible);
    return (hit?.object.userData.tokenId as string | undefined) ?? null;
  };
  const snapFrac = (px: number, py: number, p: Map3DProps, size = 1) => {
    const f = toFraction(px, py, p.map);
    return p.snap ? snapCenter(f.x, f.y, p.map.cols, p.map.rows, size) : f;
  };

  type Gesture = { kind: "token" | "measure" | "paint" | "area" | "feature" | "fdrag" | "terrain" };
  let lastTerr = { cx: 0, cy: 0 };
  let featPress: { id: string; x: number; y: number; moved: boolean } | null = null;
  let gesture: Gesture | null = null;
  let lastPaint = "";

  const onMoveWin = (e: PointerEvent) => {
    if (gesture?.kind === "feature" && featPress) { if (Math.hypot(e.clientX - featPress.x, e.clientY - featPress.y) > 6) featPress.moved = true; return; }
    const p = getProps(); const g = groundPoint(e);
    if (!gesture || !g) return;
    if (gesture.kind === "fdrag" && fdrag) { fdrag = { ...fdrag, x: Math.round(g.x + fdrag.dx), y: Math.round(g.z + fdrag.dy) }; refreshFeatures(p); return; }
    if (gesture.kind === "token" && drag) { const f = snapFrac(g.x, g.z, p, drag.size); drag.x = f.x; drag.y = f.y; updateTokens(p); p.onDrag?.(drag.id, f.x, f.y); }
    else if (gesture.kind === "measure" && ruler) { if (measureDown && Math.hypot(e.clientX - measureDown.x, e.clientY - measureDown.y) > 6) measureDown.moved = true; const f = toFraction(g.x, g.z, p.map); ruler = { a: ruler.a, b: cellAt(p.map, f.x, f.y) }; drawRuler(p); }
    else if (gesture.kind === "paint") paintAt(g, p);
    else if (gesture.kind === "terrain") { const f = toFraction(g.x, g.z, p.map); const c = cellAt(p.map, f.x, f.y); lastTerr = c; p.onTerrain("move", c.cx, c.cy, g.x, g.z); }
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
    if (gesture?.kind === "terrain") p.onTerrain("up", lastTerr.cx, lastTerr.cy);
    gesture = null; lastPaint = "";
  };
  const onUpWin = (e: PointerEvent) => {
    // un toque sin arrastrar sobre una puerta, trampilla, cofre o reja la abre o la cierra
    if (e.type === "pointerup" && gesture?.kind === "feature" && featPress && !featPress.moved) getProps().onToggleFeature(featPress.id);
    // un toque suelto con la regla deja el punto A fijado y espera un segundo toque (así se mide sin arrastrar, también con el dedo)
    if (e.type === "pointerup" && gesture?.kind === "measure" && measureDown && !measureDown.moved && ruler) { rulerPending = true; drawRuler(getProps()); }
    measureDown = null; featPress = null; endGesture();
  };
  /** Con el ratón, entre los dos toques la regla sigue al puntero. */
  const onHover = (e: PointerEvent) => {
    if (!rulerPending || !ruler || gesture || e.pointerType !== "mouse") return;
    const p = getProps(); if (p.tool !== "measure") return;
    const g = groundPoint(e); if (!g) return;
    const f = toFraction(g.x, g.z, p.map); const c = cellAt(p.map, f.x, f.y);
    if (c.cx !== ruler.b.cx || c.cy !== ruler.b.cy) { ruler = { a: ruler.a, b: c }; drawRuler(p); }
  };

  const onDown = (e: PointerEvent) => {
    if (!e.isPrimary || gesture) return;
    const p = getProps();
    if (e.button !== 0 && !(e.button === 2 && p.tool === "terrain")) return;
    const begin = (g: Gesture) => { gesture = g; e.stopPropagation(); window.addEventListener("pointermove", onMoveWin); window.addEventListener("pointerup", onUpWin); window.addEventListener("pointercancel", onUpWin); };
    if (p.tool === "move") {
      const id = pickToken(e);
      if (!id) { // sin ficha: ¿un objeto que se abre? Si no, gira la cámara
        setRay(e); const hit = ray.intersectObjects(featHits, false).find((h) => h.object.userData.clickable && h.object.parent?.visible && h.object.parent.parent?.visible);
        if (hit) { featPress = { id: hit.object.userData.featureId as string, x: e.clientX, y: e.clientY, moved: false }; begin({ kind: "feature" }); }
        return;
      }
      const t = p.tokens.find((x) => x.id === id); if (!t) return;
      if (p.canMove && !p.canMove(id)) return;                  // la ficha de otro: no se arrastra (la cámara sigue girando)
      useUi.getState().set({ selectedId: t.combatantId });
      drag = { id, x: t.x, y: t.y, size: sizeOf(p.combatants.find((x) => x.id === t.combatantId)) }; begin({ kind: "token" }); return;
    }
    const g = groundPoint(e); if (!g) return;
    if (p.tool === "measure") {
      const tid = pickToken(e), tk = tid ? p.tokens.find((x) => x.id === tid) : undefined; // sobre una ficha: mide desde su casilla
      const f = toFraction(g.x, g.z, p.map); const c = tk ? cellOfToken(p.map, tk) : cellAt(p.map, f.x, f.y);
      if (rulerPending && ruler) { e.stopPropagation(); rulerPending = false; ruler = { a: ruler.a, b: c }; drawRuler(p); return; } // segundo toque: fija el destino
      ruler = { a: c, b: c }; rulerPending = false; measureDown = { x: e.clientX, y: e.clientY, moved: false }; drawRuler(p); begin({ kind: "measure" }); return;
    }
    if (p.tool === "reveal" || p.tool === "hide") { begin({ kind: "paint" }); paintAt(g, p); return; }
    if (p.tool === "terrain") { const f = toFraction(g.x, g.z, p.map); const c = cellAt(p.map, f.x, f.y); lastTerr = c; begin({ kind: "terrain" }); p.onTerrain("down", c.cx, c.cy, g.x, g.z, e.button === 2); return; }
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
  host.addEventListener("contextmenu", (e) => { if (getProps().tool === "terrain") e.preventDefault(); });
  host.addEventListener("pointermove", onHover);
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && ruler) { ruler = null; rulerPending = false; drawRuler(getProps()); } };
  window.addEventListener("keydown", onKey);

  // ---------------------------------------------------------------- bucle, tamaño y API
  let updateQueued = false;
  const scheduleUpdate = () => { if (updateQueued) return; updateQueued = true; queueMicrotask(() => { updateQueued = false; if (!disposed) api.update(); }); };
  const unsubModels = onModelsLoaded(() => { featKey = ""; scheduleUpdate(); scheduleModelBuild(); }); // al llegar un modelo, se reconstruyen los objetos

  const resize = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
    camera.aspect = w / h; camera.updateProjectionMatrix(); markCam();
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
  // Gancho de diagnóstico (solo lectura): permite medir llamadas de dibujo y tiempo por fotograma desde las pruebas.
  (host as unknown as { __dfd?: unknown }).__dfd = {
    info: renderer.info,
    render: () => renderer.render(scene, camera),
    /** Dibuja n fotogramas moviendo la cámara (como al orbitar) y espera a que la GPU termine: tiempo medio por fotograma en ms. */
    bench: (n: number) => {
      const gl = renderer.getContext(); const t0 = performance.now();
      for (let i = 0; i < n; i++) { camera.position.x += Math.sin(i) * 0.01; camera.updateMatrixWorld(); renderer.render(scene, camera); }
      gl.finish(); return (performance.now() - t0) / n;
    },
  };
  // Medición de fluidez (solo el DM, solo en «Auto»): intervalos entre fotogramas seguidos mientras algo se mueve.
  let lastDraw = 0, lastTickDrew = false, lastDrop = 0; const dts: number[] = [];
  const loop = () => {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    if (controls.update()) dirty = true;
    if (P.flicker && flames.length) { const now = performance.now(); if (now - lastFlick > 130) { lastFlick = now; for (const f of flames) { const k = 0.82 + Math.random() * 0.36; if (f.light) f.light.intensity = f.base * k; f.mesh.scale.set(0.9 + Math.random() * 0.2, 0.8 + Math.random() * 0.4, 0.9 + Math.random() * 0.2); } dirty = true; } }
    for (const o of featObjs) { const d = o.target - o.p; if (Math.abs(d) > 0.002) { o.p += d * 0.2; if (Math.abs(o.target - o.p) <= 0.002) o.p = o.target; o.set(o.p); dirty = true; shadowDirty = true; } }
    if (!dirty) { lastTickDrew = false; return; }
    dirty = false;
    if (shadowDirty) { shadowDirty = false; renderer.shadowMap.needsUpdate = true; }
    const t = performance.now();
    renderer.render(scene, camera); placeLabels();
    if (!isPlayerView && getPref() === "auto") {
      if (lastTickDrew) { const dt = t - lastDraw; if (dt < 120) { dts.push(dt); if (dts.length > 60) dts.shift(); } }
      if (isSlow(dts) && t - lastDrop > 4000 && stepDown()) { lastDrop = t; dts.length = 0; }
    }
    lastDraw = t; lastTickDrew = true;
  };
  raf = requestAnimationFrame(loop);

  const orbitBy = (angle: number) => {
    const off = camera.position.clone().sub(controls.target); const c = Math.cos(angle), s = Math.sin(angle);
    camera.position.set(controls.target.x + off.x * c + off.z * s, camera.position.y, controls.target.z - off.x * s + off.z * c); controls.update(); markCam();
  };

  const api: Engine = {
    update() {
      const p = getProps(); const m = p.map;
      const key = `${m.id}|${m.imageKey ?? ""}|${m.cols}|${m.rows}|${m.showGrid}|${adjKey(m.imgAdj)}`;
      if (key !== mapKey) { const isNew = m.id !== lastMapId; mapKey = key; lastMapId = m.id; ruler = null; rulerPending = false; wallKey = ""; featKey = ""; fdrag = null; buildWorld(m, isNew); areaKey = ""; drawRuler(p); }
      const crev = customRevision();
      if (m.terrain !== terrainRef || m.showGrid !== terrainGrid || mapKey !== terrKey || crev !== lastCustomRev) { const fresh = mapKey !== terrKey || m.showGrid !== terrainGrid || crev !== lastCustomRev; lastCustomRev = crev; terrainRef = m.terrain; terrainGrid = m.showGrid; terrKey = mapKey; latestMap = m; if (fresh) { built = m; buildTerrain(m); buildThin(m); } else syncTerrain(m); }
      if (ground) ground.visible = !m.terrain || !!m.overlay;
      if (gridLines) gridLines.visible = m.showGrid && (!m.terrain || !!m.overlay);
      if (fogMesh && (!m.terrain || m.overlay)) fogMesh.position.y = m.overlay && overlayTop > 0 ? overlayTop + 0.04 : 0;
      renderer.domElement.style.cursor = p.tool === "move" ? "grab" : p.tool === "measure" ? "copy" : p.tool === "area" || p.tool === "feature" || p.tool === "terrain" ? "cell" : "crosshair";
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
      if (ruler && p.tool !== "measure") { ruler = null; rulerPending = false; drawRuler(p); }
      else if (ruler && lastMode !== p.measureMode) { lastMode = p.measureMode; drawRuler(p); }
    },
    camera(action) {
      if (action === "reset") frameCamera(getProps().map.cols, getProps().map.rows);
      else if (action === "left") orbitBy(-Math.PI / 4);
      else if (action === "right") orbitBy(Math.PI / 4);
      else if (action === "top") { const d = camera.position.distanceTo(controls.target); camera.position.set(controls.target.x, d, controls.target.z + 0.01); controls.update(); markCam(); }
      else { camera.position.sub(controls.target).multiplyScalar(action === "in" ? 0.8 : 1.25).add(controls.target); controls.update(); markCam(); }
    },
    dispose() {
      unsubCam(); unsubQuality(); unsubModels(); if (modelTimer) clearTimeout(modelTimer); clearModelLayer();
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
  const [shadows, setShadowsState] = useState(shadowsOn());
  const [pref, setPrefState] = useState<QualityPref>(getPref());
  const [lvl, setLvl] = useState(currentLevel());
  useEffect(() => onQuality(() => { setShadowsState(shadowsOn()); setPrefState(getPref()); setLvl(currentLevel()); }), []);
  const cycle = () => setPref(({ auto: "high", high: "medium", medium: "low", low: "auto" } as Record<QualityPref, QualityPref>)[pref]);

  useEffect(() => {
    try { engine.current = createEngine(host.current!, () => propsRef.current); }
    catch { propsRef.current.onUnavailable(); return; }
    engine.current.update();
    return () => { engine.current?.dispose(); engine.current = null; };
  }, []);
  useTilesReady((s) => s.n);   // repinta el suelo cuando acaban de cargar las imágenes de los tiles propios
  useSettings((s) => `${s.tokenShape}|${s.tokenScale}|${s.tokenName}|${s.tokenHp}`); // repinta las fichas al cambiar su aspecto
  useEffect(() => { engine.current?.update(); });

  const cam = (a: Parameters<Engine["camera"]>[0]) => () => engine.current?.camera(a);
  return (
    <div className={`map3d-wrap${props.presenting ? " presenting" : ""}`}>
      <div ref={host} className="map3d" role="img" aria-label="Mapa en 3D" />
      {!props.presenting && (
        <div className="map3d-hud" role="group" aria-label="Cámara">
          <button className="btn-icon" onClick={cam("left")} aria-label="Girar a la izquierda" title="Girar a la izquierda"><Icon n="rotl" /></button>
          <button className="btn-icon" onClick={cam("right")} aria-label="Girar a la derecha" title="Girar a la derecha"><Icon n="rotr" /></button>
          <button className="btn-icon" onClick={cam("in")} aria-label="Acercar" title="Acercar"><Icon n="plus" /></button>
          <button className="btn-icon" onClick={cam("out")} aria-label="Alejar" title="Alejar"><Icon n="minus" /></button>
          <button className="btn-icon" onClick={cam("top")} aria-label="Vista cenital" title="Vista cenital"><Icon n="target" /></button>
          <button className="btn-icon" onClick={cam("reset")} aria-label="Restablecer cámara" title="Restablecer cámara"><Icon n="home" /></button>
          {!isPlayerView && <button className="btn-icon quality-btn" onClick={cycle} aria-label={`Calidad del 3D: ${LEVEL_LABEL[pref]}`} title={`Calidad del 3D: ${LEVEL_LABEL[pref]}${pref === "auto" ? ` (ahora ${LEVEL_LABEL[lvl]})` : ""}. ${LEVEL_HINT[pref]}. Pulsa para cambiar.`}><Icon n="gauge" /><span>{pref === "auto" ? `Auto · ${LEVEL_LABEL[lvl]}` : LEVEL_LABEL[pref]}</span></button>}
          {!isPlayerView && <button className="btn-icon" aria-pressed={shadows} onClick={() => setShadows(!shadows)} aria-label="Sombras" title={shadows ? "Quitar sombras (más fluido en tablets lentas)" : "Activar sombras"}><Icon n="shadow" /></button>}
        </div>
      )}
    </div>
  );
}
