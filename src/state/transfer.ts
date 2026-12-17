import { CONDITIONS } from "./types";
import { attacksProp } from "./attacks";
import { animProp } from "./sceneAnim";
import { cleanLook } from "./look";
import { imageUrlProp, initModProp, sheetProp, speedProp } from "./sheet";
import { rulesProp } from "./rules";
import { DEFAULT_MAPS } from "./defaultMaps";
import { FEATURE_KINDS, FEATURE_LABEL, MAX_FEATURES, fitRect } from "./features";
import type { Combatant, Encounter, Feature, EncounterCombatant, EncounterMap, Kind, LogEntry, MapDef, Narration, Room, Scene, Shape, Template, Token } from "./types";
import { MAX_SIZE, cleanTerrain } from "./terrain";
import { cleanAdj } from "./imageAdjust";
import { clampVision } from "./vision";

/**
 * Formato de intercambio (un único archivo .json con las imágenes incrustadas en base64).
 * Todo lo que se importa se trata como NO fiable: se valida y se reconstruye campo a campo.
 */
export const FILE_APP = "dfd-battle";
export const FILE_VERSION = 1;
export const MAX_FILE_BYTES = 150 * 1024 * 1024;
const MAX_IMAGE_CHARS = 40 * 1024 * 1024;

export type Scope = "all" | "maps" | "battle" | "encounters" | "scenes";
export const MAX_ENCOUNTERS_IN_FILE = 100;

export interface BattleData {
  combatants: Combatant[];
  turnIndex: number;
  round: number;
  started: boolean;
  log: LogEntry[];
  narration: Narration;
  tokens: Token[];
  templates: Template[];
}

export interface ImportData {
  /** Escenas de narración guardadas: siempre se añaden a las que ya hay. */
  scenes?: Scene[];
  /** Encuentros guardados: siempre se añaden a los que ya hay, nunca los sustituyen. */
  encounters?: Encounter[];
  battle?: BattleData;
  maps?: MapDef[];
  activeMapId?: string | null;
}

export interface ExportSource {
  combatants: Combatant[]; turnIndex: number; round: number; started: boolean;
  log: LogEntry[]; narration: Narration;
  maps: MapDef[]; activeMapId: string | null; tokens: Token[]; templates: Template[];
  encounters?: Encounter[];
  scenes?: Scene[];
}

export interface ExportFile extends ImportData {
  app: typeof FILE_APP;
  version: number;
  exportedAt: string;
  scope: Scope;
  images: Record<string, string>;
}

export class ImportError extends Error {}

// ---------- exportar ----------

export function referencedImageKeys(src: ExportSource, scope: Scope): string[] {
  const keys = new Set<string>();
  if (scope === "all" || scope === "maps") for (const m of src.maps) if (m.imageKey) keys.add(m.imageKey);
  if (scope === "all" || scope === "battle") for (const c of src.combatants) if (c.imageKey) keys.add(c.imageKey);
  if ((scope === "all" || scope === "battle") && src.narration?.imageKey) keys.add(src.narration.imageKey);
  if (scope === "all" || scope === "scenes") for (const sc of src.scenes ?? []) if (sc.imageKey) keys.add(sc.imageKey);
  if (scope === "all" || scope === "encounters") {
    for (const e of src.encounters ?? []) {
      for (const c of e.combatants) if (c.imageKey) keys.add(c.imageKey);
      if (e.map?.imageKey) keys.add(e.map.imageKey);
    }
  }
  return [...keys];
}

export function buildExport(src: ExportSource, scope: Scope, images: Record<string, string>): ExportFile {
  const withMaps = scope === "all" || scope === "maps";
  const withBattle = scope === "all" || scope === "battle";
  const withEncounters = (scope === "all" || scope === "encounters") && (src.encounters?.length ?? 0) > 0;
  const keys = new Set(referencedImageKeys(src, scope));
  const file: ExportFile = {
    app: FILE_APP, version: FILE_VERSION, exportedAt: new Date().toISOString(), scope,
    images: Object.fromEntries(Object.entries(images).filter(([k]) => keys.has(k))),
  };
  if (withBattle) {
    file.battle = {
      // El vínculo con la web es de esta cuenta y este dispositivo: no viaja en los archivos.
      combatants: src.combatants.map(({ web: _web, ...c }) => c), turnIndex: src.turnIndex, round: src.round, started: src.started,
      log: src.log, narration: src.narration,
      // Las fichas y plantillas solo tienen sentido junto a sus mapas.
      tokens: withMaps ? src.tokens : [], templates: withMaps ? src.templates : [],
    };
  }
  if (withMaps) { file.maps = src.maps; file.activeMapId = src.activeMapId; }
  if (withEncounters) file.encounters = src.encounters;
  if ((scope === "all" || scope === "scenes") && (src.scenes?.length ?? 0) > 0) file.scenes = src.scenes;
  return file;
}

// ---------- importar (validación) ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const str = (v: unknown, max: number, def = "") => (typeof v === "string" ? v.slice(0, max) : def);
const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
const num = (v: unknown, lo: number, hi: number, def: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : def;
  return Math.min(hi, Math.max(lo, n));
};
const int = (v: unknown, lo: number, hi: number, def: number) => Math.round(num(v, lo, hi, def));
const oneOf = <T extends string>(v: unknown, opts: readonly T[], def: T): T =>
  (opts as readonly unknown[]).includes(v) ? (v as T) : def;
const ID = /^[\w-]{1,40}$/;
const validId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const fresh = () => Math.random().toString(36).slice(2, 10);
const COLOR = /^#[0-9a-f]{6}$/i;
const IMAGE_URL = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

const KINDS = ["pc", "ally", "enemy"] as const satisfies readonly Kind[];
const SHAPES = ["sphere", "cone", "line", "cube"] as const satisfies readonly Shape[];

function parseCombatants(raw: unknown, imageKeys: Set<string>): Combatant[] {
  const seen = new Set<string>();
  const out: Combatant[] = [];
  for (const r of arr(raw, 500)) {
    if (!isObj(r)) continue;
    let id = validId(r.id) ? r.id : fresh();
    while (seen.has(id)) id = fresh();
    seen.add(id);
    const maxHp = int(r.maxHp, 1, 9999, 1);
    const key = typeof r.imageKey === "string" && imageKeys.has(r.imageKey) ? r.imageKey : null;
    out.push({
      id, name: str(r.name, 60, "Sin nombre") || "Sin nombre",
      kind: oneOf(r.kind, KINDS, "enemy"),
      initiative: int(r.initiative, -99, 99, 0),
      maxHp, hp: int(r.hp, 0, maxHp, maxHp), tempHp: int(r.tempHp, 0, 9999, 0),
      ac: int(r.ac, 0, 99, 10),
      conditions: [...new Set(arr(r.conditions, 30).filter((c): c is string => (CONDITIONS as readonly string[]).includes(c as string)))],
      revealed: bool(r.revealed, true),
      ...(r.hidden === true ? { hidden: true } : {}),
      imageKey: key,
      ...cleanLook(r), ...sheetProp(r.sheet), ...initModProp(r.initMod), ...speedProp(r.speed), ...rulesProp(r), ...attacksProp(r.attacks), ...imageUrlProp(r.imageUrl),
    });
  }
  return out;
}

/** Un mapa del archivo (sin id), con rangos acotados y solo las casillas reveladas que caben en la cuadrícula. */
/** Objetos propios del archivo: tipo, nombre y rectángulo saneados dentro del tablero. Devuelve también cómo se renombraron los ids. */
function cleanFeatures(raw: unknown, cols: number, rows: number): { features: Feature[]; ids: Map<string, string> } {
  const features: Feature[] = [], ids = new Map<string, string>(), used = new Set<string>();
  for (const f of arr(raw, MAX_FEATURES)) {
    if (!isObj(f)) continue;
    const kind = oneOf(f.kind, FEATURE_KINDS, "door");
    let id = typeof f.id === "string" && /^c-[a-z0-9]{3,12}$/.test(f.id) && !used.has(f.id) ? f.id : `c-${fresh()}`;
    while (used.has(id)) id = `c-${fresh()}`;
    used.add(id);
    if (typeof f.id === "string" && !ids.has(f.id)) ids.set(f.id, id); // con ids repetidos, el estado «abierto» es del primero
    const rot = num(f.rot, 0, 359, 0);
    features.push({
      id, kind, name: str(f.name, 40).trim() || FEATURE_LABEL[kind], ...fitRect(kind, num(f.x, 0, MAX_SIZE, 0), num(f.y, 0, MAX_SIZE, 0), num(f.w, 1, MAX_SIZE, 1), num(f.h, 1, MAX_SIZE, 1), cols, rows),
      ...(f.hidden === true ? { hidden: true } : {}),
      ...(kind === "door" && f.double === true ? { double: true } : {}),
      ...(rot % 15 === 0 && rot !== 0 ? { rot } : {}),
      ...(kind === "stairs" && validId(f.link) ? { link: f.link } : {}),
    });
  }
  return { features, ids };
}

/** El mapa de ejemplo de origen, los objetos propios y los ids abiertos (solo los que existen de verdad). */
function cleanObjects(r: Obj, cols: number, rows: number): Pick<MapDef, "sample" | "open" | "features"> {
  const def = typeof r.sample === "string" ? DEFAULT_MAPS.find((d) => d.id === r.sample) : undefined;
  const { features, ids } = cleanFeatures(r.features, cols, rows);
  const known = new Set([...(def?.features().map((f) => f.id) ?? []), ...features.map((f) => f.id)]);
  const open = [...new Set(arr(r.open, 200).flatMap((x) => (typeof x === "string" ? [ids.get(x) ?? x] : [])).filter((x) => known.has(x)))];
  // «double» solo vale en puertas de 2 o más casillas.
  for (const f of features) if (f.double && Math.max(f.w, f.h) < 2) delete f.double;
  return { ...(def ? { sample: def.id } : {}), ...(features.length ? { features } : {}), ...(open.length ? { open } : {}) };
}

/** Terreno editable (materiales y alturas) y planta del edificio. */
function cleanTerrainAndBuilding(r: Obj, cols: number, rows: number): Pick<MapDef, "terrain" | "building" | "overlay"> {
  const terrain = cleanTerrain(r.terrain, cols, rows);
  const b = isObj(r.building) ? r.building : null;
  const building = b && typeof b.id === "string" && /^b-[a-z0-9]{3,20}$/.test(b.id) ? { id: b.id, level: int(b.level, -5, 20, 0) } : undefined;
  const overlay = r.overlay === true && !!terrain && !building && typeof r.imageKey === "string" && r.imageKey.length > 0;
  return { ...(terrain ? { terrain } : {}), ...(building && terrain ? { building } : {}), ...(overlay ? { overlay: true } : {}) };
}

function cleanMapDef(r: Obj, imageKeys: Set<string>): Omit<MapDef, "id"> {
  const cols = int(r.cols, 4, MAX_SIZE, 24), rows = int(r.rows, 4, MAX_SIZE, 16);
  const revealed = new Set<string>();
  for (const k of arr(r.revealed, cols * rows)) {
    const m = typeof k === "string" ? /^(\d{1,3}),(\d{1,3})$/.exec(k) : null;
    if (m && Number(m[1]) < cols && Number(m[2]) < rows) revealed.add(k as string);
  }
  return {
    name: str(r.name, 80, "Mapa") || "Mapa",
    imageKey: typeof r.imageKey === "string" && imageKeys.has(r.imageKey) ? r.imageKey : null,
    cols, rows, showGrid: bool(r.showGrid, true),
    fogEnabled: bool(r.fogEnabled, false), revealed: [...revealed],
    unit: oneOf(r.unit, ["m", "ft"] as const, "m"),
    cellDist: num(r.cellDist, 0.1, 1000, 1.5),
    diagonal: oneOf(r.diagonal, ["simple", "alterna"] as const, "simple"),
    ...cleanObjects(r, cols, rows),
    ...cleanTerrainAndBuilding(r, cols, rows),
    ...cleanRooms(r, cols, rows),
    ...(isObj(r.vision) ? { vision: { radius: clampVision(num(r.vision.radius, 1, 30, 6)) } } : {}),
    ...(cleanAdj(r.imgAdj) ? { imgAdj: cleanAdj(r.imgAdj) } : {}),
    ...(r.shelved === true ? { shelved: true } : {}),
    ...(typeof r.underlay === "number" && Number.isFinite(r.underlay) ? { underlay: Math.min(1, Math.max(0, r.underlay)) } : {}),
  };
}

/** Salas propias del mapa: nombres acotados y solo casillas dentro del mapa, sin repetir. */
function cleanRooms(r: Obj, cols: number, rows: number): Pick<MapDef, "rooms" | "roomsOnly"> {
  const rooms: Room[] = [];
  const ids = new Set<string>();
  for (const x of arr(r.rooms, 40)) {
    if (!isObj(x)) continue;
    const seen = new Set<string>(), cells: [number, number][] = [];
    for (const c of arr(x.cells, cols * rows)) {
      if (!Array.isArray(c)) continue;
      const cx = Number(c[0]), cy = Number(c[1]);
      if (!Number.isInteger(cx) || !Number.isInteger(cy) || cx < 0 || cy < 0 || cx >= cols || cy >= rows) continue;
      const k = `${cx},${cy}`; if (seen.has(k)) continue;
      seen.add(k); cells.push([cx, cy]);
    }
    if (cells.length === 0) continue;
    let id = str(x.id, 40).replace(/[^a-zA-Z0-9_-]/g, "") || `sala-${rooms.length + 1}`;
    while (ids.has(id)) id += "x";
    ids.add(id);
    rooms.push({ id, name: str(x.name, 60, "Sala").trim() || "Sala", cells });
  }
  return rooms.length ? { rooms, roomsOnly: bool(r.roomsOnly, false) } : {};
}

/** Un área de conjuro del archivo (sin id ni mapa). */
function cleanTemplate(t: Obj): Omit<Template, "id" | "mapId"> {
  return {
    shape: oneOf(t.shape, SHAPES, "sphere"), name: str(t.name, 60, "Área"),
    size: num(t.size, 0.1, 10000, 6), width: num(t.width, 0.1, 10000, 1.5),
    x: num(t.x, 0, 1, 0.5), y: num(t.y, 0, 1, 0.5),
    angle: ((num(t.angle, -100000, 100000, 0) % 360) + 360) % 360,
    color: typeof t.color === "string" && COLOR.test(t.color) ? t.color : "#ff7a3d",
  };
}

function parseMaps(raw: unknown, imageKeys: Set<string>): MapDef[] {
  const seen = new Set<string>();
  const out: MapDef[] = [];
  for (const r of arr(raw, 50)) {
    if (!isObj(r) || !validId(r.id) || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push({ id: r.id, ...cleanMapDef(r, imageKeys) });
  }
  return out;
}

function parseScenes(raw: unknown, imageKeys: Set<string>): Scene[] {
  const out: Scene[] = [];
  for (const r of arr(raw, MAX_ENCOUNTERS_IN_FILE)) {
    if (!isObj(r)) continue;
    const title = str(r.title, 200), text = str(r.text, 5000);
    const imageKey = typeof r.imageKey === "string" && imageKeys.has(r.imageKey) ? r.imageKey : null;
    if (!title.trim() && !text.trim() && !imageKey) continue; // una escena vacía no sirve para nada
    out.push({ id: fresh(), name: str(r.name, 80).trim() || title.trim().slice(0, 80) || "Escena", title, text, ...(imageKey ? { imageKey } : {}), ...animProp(r.anim) });
  }
  return out;
}

function parseEncounters(raw: unknown, imageKeys: Set<string>): Encounter[] {
  const out: Encounter[] = [];
  for (const r of arr(raw, MAX_ENCOUNTERS_IN_FILE)) {
    if (!isObj(r)) continue;
    const combatants: EncounterCombatant[] = [];
    for (const c of arr(r.combatants, 200)) {
      if (!isObj(c)) continue;
      combatants.push({
        name: str(c.name, 60, "Sin nombre") || "Sin nombre", kind: oneOf(c.kind, KINDS, "enemy"),
        initiative: int(c.initiative, -99, 99, 0), maxHp: int(c.maxHp, 1, 9999, 1), ac: int(c.ac, 0, 99, 10),
        imageKey: typeof c.imageKey === "string" && imageKeys.has(c.imageKey) ? c.imageKey : null,
        revealed: bool(c.revealed, true), ...(c.hidden === true ? { hidden: true } : {}), ...cleanLook(c), ...sheetProp(c.sheet), ...initModProp(c.initMod), ...speedProp(c.speed), ...rulesProp(c), ...attacksProp(c.attacks), ...imageUrlProp(c.imageUrl),
      });
    }
    if (combatants.length === 0) continue; // un encuentro sin combatientes no sirve para nada
    const savedAt = typeof r.savedAt === "string" && !Number.isNaN(Date.parse(r.savedAt)) ? new Date(r.savedAt).toISOString() : new Date().toISOString();
    const enc: Encounter = { id: fresh(), name: str(r.name, 60, "Encuentro") || "Encuentro", savedAt, combatants };
    if (isObj(r.map)) {
      const tokens: EncounterMap["tokens"] = [];
      const used = new Set<number>();
      for (const t of arr(r.map.tokens, 2000)) {
        // Cada ficha apunta a un combatiente por su posición: si no existe o ya tiene ficha, se descarta.
        if (!isObj(t) || typeof t.c !== "number" || !Number.isInteger(t.c) || t.c < 0 || t.c >= combatants.length || used.has(t.c)) continue;
        used.add(t.c);
        tokens.push({ c: t.c, x: num(t.x, 0, 1, 0.5), y: num(t.y, 0, 1, 0.5) });
      }
      enc.map = {
        ...cleanMapDef(r.map, imageKeys), tokens,
        templates: arr(r.map.templates, 100).filter(isObj).map(cleanTemplate),
      };
    }
    out.push(enc);
  }
  return out;
}

function parseBattle(raw: unknown, mapIds: Set<string>, imageKeys: Set<string>): BattleData {
  if (!isObj(raw)) throw new ImportError("La sección de batalla del archivo no es válida.");
  let combatants = parseCombatants(raw.combatants, imageKeys);
  const requested = int(raw.turnIndex, 0, Math.max(0, combatants.length - 1), 0);
  const activeId = combatants[requested]?.id;
  combatants = [...combatants].sort((a, b) => b.initiative - a.initiative); // el resto de la app supone el orden
  const ids = new Set(combatants.map((c) => c.id));
  const n = isObj(raw.narration) ? raw.narration : {};

  const tokens: Token[] = [];
  const tokenSeen = new Set<string>();
  for (const t of arr(raw.tokens, 2000)) {
    if (!isObj(t) || !validId(t.mapId) || !mapIds.has(t.mapId) || !validId(t.combatantId) || !ids.has(t.combatantId)) continue;
    const key = `${t.mapId}|${t.combatantId}`;
    if (tokenSeen.has(key)) continue;
    tokenSeen.add(key);
    tokens.push({ id: validId(t.id) ? t.id : fresh(), mapId: t.mapId, combatantId: t.combatantId, x: num(t.x, 0, 1, 0.5), y: num(t.y, 0, 1, 0.5) });
  }

  const templates: Template[] = [];
  for (const t of arr(raw.templates, 500)) {
    if (!isObj(t) || !validId(t.mapId) || !mapIds.has(t.mapId)) continue;
    templates.push({ id: validId(t.id) ? t.id : fresh(), mapId: t.mapId, ...cleanTemplate(t) });
  }

  const log: LogEntry[] = [];
  for (const l of arr(raw.log, 200)) {
    if (isObj(l)) log.push({ id: fresh(), round: int(l.round, 1, 9999, 1), text: str(l.text, 300) });
  }

  return {
    combatants,
    turnIndex: Math.max(0, combatants.findIndex((c) => c.id === activeId)),
    round: int(raw.round, 1, 9999, 1),
    started: bool(raw.started, false),
    log, tokens, templates,
    narration: { title: str(n.title, 200), text: str(n.text, 5000), ...(typeof n.imageKey === "string" && imageKeys.has(n.imageKey) ? { imageKey: n.imageKey } : {}), ...animProp(n.anim) },
  };
}

export interface Parsed {
  data: ImportData;
  /** Imágenes ya validadas (data URL), por su clave original. */
  images: Record<string, string>;
  summary: { combatants: number; maps: number; tokens: number; templates: number; images: number; encounters: number; scenes: number };
}

export function parseImport(text: string): Parsed {
  if (text.length > MAX_FILE_BYTES) throw new ImportError("El archivo es demasiado grande.");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new ImportError("El archivo no es un JSON válido."); }
  if (!isObj(raw) || raw.app !== FILE_APP) throw new ImportError("No es un archivo de este gestor de batalla.");
  if (typeof raw.version !== "number" || raw.version < 1) throw new ImportError("El archivo no tiene versión.");
  if (raw.version > FILE_VERSION) throw new ImportError("El archivo es de una versión más nueva: actualiza la app.");
  if (raw.battle === undefined && raw.maps === undefined && raw.encounters === undefined && raw.scenes === undefined) throw new ImportError("El archivo no contiene batalla, mapas, encuentros ni escenas.");

  // Solo se aceptan imágenes PNG/JPEG/WebP/GIF en base64 (nunca SVG) y de tamaño razonable.
  const images: Record<string, string> = {};
  if (isObj(raw.images)) {
    for (const [k, v] of Object.entries(raw.images).slice(0, 600)) {
      if (validId(k) && typeof v === "string" && v.length <= MAX_IMAGE_CHARS && IMAGE_URL.test(v)) images[k] = v;
    }
  }
  const keys = new Set(Object.keys(images));

  const data: ImportData = {};
  if (raw.maps !== undefined) {
    data.maps = parseMaps(raw.maps, keys);
    data.activeMapId = validId(raw.activeMapId) && data.maps.some((m) => m.id === raw.activeMapId) ? raw.activeMapId : (data.maps[0]?.id ?? null);
  }
  const mapIds = new Set((data.maps ?? []).map((m) => m.id));
  if (raw.battle !== undefined) data.battle = parseBattle(raw.battle, mapIds, keys);
  if (raw.encounters !== undefined) data.encounters = parseEncounters(raw.encounters, keys);
  if (raw.scenes !== undefined) data.scenes = parseScenes(raw.scenes, keys);

  // Solo se conservan las imágenes que algo usa.
  const used = new Set<string>();
  for (const m of data.maps ?? []) if (m.imageKey) used.add(m.imageKey);
  if (data.battle?.narration.imageKey) used.add(data.battle.narration.imageKey);
  for (const sc of data.scenes ?? []) if (sc.imageKey) used.add(sc.imageKey);
  for (const c of data.battle?.combatants ?? []) if (c.imageKey) used.add(c.imageKey);
  for (const e of data.encounters ?? []) {
    for (const c of e.combatants) if (c.imageKey) used.add(c.imageKey);
    if (e.map?.imageKey) used.add(e.map.imageKey);
  }
  const kept = Object.fromEntries(Object.entries(images).filter(([k]) => used.has(k)));

  return {
    data, images: kept,
    summary: {
      combatants: data.battle?.combatants.length ?? 0,
      maps: data.maps?.length ?? 0,
      tokens: data.battle?.tokens.length ?? 0,
      templates: data.battle?.templates.length ?? 0,
      images: Object.keys(kept).length,
      encounters: data.encounters?.length ?? 0,
      scenes: data.scenes?.length ?? 0,
    },
  };
}

/** Sustituye las claves de imagen del archivo por las nuevas claves de IndexedDB. */
export function remapImageKeys(data: ImportData, keyMap: Record<string, string>): ImportData {
  const map = (k?: string | null) => (k && keyMap[k] ? keyMap[k] : null);
  return {
    ...data,
    maps: data.maps?.map((m) => ({ ...m, imageKey: map(m.imageKey) })),
    scenes: data.scenes?.map((sc) => ({ ...sc, imageKey: map(sc.imageKey) })),
    encounters: data.encounters?.map((e) => ({
      ...e,
      combatants: e.combatants.map((c) => ({ ...c, imageKey: map(c.imageKey) })),
      map: e.map && { ...e.map, imageKey: map(e.map.imageKey) },
    })),
    battle: data.battle && {
      ...data.battle,
      combatants: data.battle.combatants.map((c) => ({ ...c, imageKey: map(c.imageKey) })),
      narration: { ...data.battle.narration, imageKey: map(data.battle.narration.imageKey) },
    },
  };
}
