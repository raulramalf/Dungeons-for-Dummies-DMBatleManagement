import { create } from "zustand";
import { cleanLook, type Look } from "./look";
import { cleanSheet, type Section } from "./sheet";
import { persist } from "zustand/middleware";
import { deferredStorage } from "./deferredStorage";
import { isPlayerView } from "../view";
import { BARRIER, VOID, WALL, WALL_HEIGHT, clampSize, emptyTerrain, isWallMat, resizeTerrain } from "./terrain";
import { generateMap, type GenKind } from "./mapGen";
import { cellCenter, cellOf, landingCell, nearestFreeCell, tokensOn } from "./floors";
import { mapFeatures } from "./features";
import { brushCells, cellKey } from "./geometry";
import { clampVision, discoveredIds, withVision } from "./vision";
import type { Instance } from "./encounters";
import { FRESH_TURN, STANDARD_ACTIONS, stepFeet, turnOf } from "./turn";
import { adjustDamage, deathSave, healUp, opportunityAttackers, rest as restRule, startTurn, takeDamage } from "./rules";
import type { ImportData } from "./transfer";
import { convertedPatch, type Editable } from "./sampleToEditable";
import { FEATURE_KINDS, FEATURE_LABEL, MAX_FEATURES, fitRect } from "./features";
import type { Building, Terrain, Combatant, Feature, LogEntry, MapDef, ModuleId, Narration, Template, Token } from "./types";

type Snapshot = Pick<Battle, "combatants" | "turnIndex" | "round">;

export interface Battle {
  combatants: Combatant[];
  turnIndex: number;
  round: number;
  started: boolean;
  log: LogEntry[];
  narration: Narration;
  maps: MapDef[];
  activeMapId: string | null;
  tokens: Token[];
  templates: Template[];
  modules: Record<ModuleId, boolean>;
  past: Snapshot[];
}

interface Actions {
  addCombatant(c: Omit<Combatant, "id" | "tempHp" | "conditions" | "revealed"> & Partial<Pick<Combatant, "tempHp" | "conditions" | "revealed" | "hidden" | "imageKey" | "web" | "sheet" | "initMod">>): void;
  removeCombatant(id: string): void;
  setInitiative(id: string, value: number): void;
  /** Daño con tipo opcional (aplica resistencias…) y crítico (dos fallos de muerte a 0 PV). */
  damage(id: string, amount: number, type?: string, crit?: boolean): void;
  heal(id: string, amount: number): void;
  setTempHp(id: string, amount: number): void;
  toggleCondition(id: string, condition: string): void;
  toggleReveal(id: string): void;
  /** Oculta o descubre a un combatiente ante los jugadores (su ficha, su nombre y su sitio en la lista). */
  toggleHidden(id: string): void;
  setPortrait(id: string, imageKey: string | null): void;
  /** Cambia el tamaño de la ficha (en casillas) y el encuadre de su imagen. */
  setLook(id: string, look: Look): void;
  /** Sustituye la ficha de consulta (ataques, rasgos…) de un combatiente. Se puede deshacer. */
  setSheet(id: string, sheet: Section[]): void;
  /** Anota una línea en el registro sin tocar el deshacer (para tiradas). */
  addLog(text: string): void;
  /** Vuelve a tirar la iniciativa (d20 + modificador guardado) de todos o solo de los enemigos. */
  rollInitiative(scope: "all" | "enemies", rng?: () => number): void;
  nextTurn(): void;
  prevTurn(): void;
  setNarration(n: Narration): void;
  toggleModule(m: ModuleId): void;
  /** Sustituye de golpe los paneles visibles (presets de vista). */
  setModules(m: Record<ModuleId, boolean>): void;
  addMap(m: { name: string; imageKey: string | null; cols: number; rows: number } & Partial<Pick<MapDef, "unit" | "cellDist" | "diagonal" | "sample">>): string;
  /** Pinta con el pincel (cuadrado de `size` casillas centrado en cx,cy): revela u oculta. */
  paintFog(mapId: string, cx: number, cy: number, size: number, reveal: boolean): void;
  setFogAll(mapId: string, reveal: boolean): void;
  /** Visión de los jugadores en este mapa: con un radio (casillas) la niebla se desvela sola alrededor de sus fichas; null la quita. */
  setVision(mapId: string, radius: number | null): void;
  /** Revela u oculta un conjunto de casillas («x,y») como una unidad (una sala). Al ocultar con la niebla apagada, la enciende con todo lo demás revelado. */
  setRoomVisible(mapId: string, cells: string[], visible: boolean): void;
  /** Abre o cierra una puerta, trampilla, cofre o reja del mapa de ejemplo. */
  toggleFeature(mapId: string, featureId: string): void;
  /** Coloca un objeto propio (puerta, trampilla, cofre o reja) en el mapa. Devuelve su id, o null si el mapa ya tiene el máximo. */
  addFeature(mapId: string, f: Omit<Feature, "id">): string | null;
  /** Cambia nombre, posición o tamaño de un objeto propio (los del mapa de ejemplo no se tocan). */
  updateFeature(mapId: string, id: string, patch: Partial<Omit<Feature, "id" | "kind">>): void;
  removeFeature(mapId: string, id: string): void;
  clearFeatures(mapId: string): void;
  updateMap(id: string, patch: Partial<Omit<MapDef, "id">>): void;
  /** Crea un mapa editable (suelos, materiales y alturas por casilla) a partir de una plantilla generada. Devuelve su id. */
  /** Añade un mapa de ejemplo ya convertido en editable (terreno, objetos y salas). */
  addEditableSample(name: string, cols: number, rows: number, ed: Editable): string;
  /** Convierte un mapa de imagen en uno editable: suelo de losas y la imagen como plantilla para calcar. */
  traceImageMap(mapId: string): void;
  /** Pasa un mapa «dibujado sobre la imagen» a mapa editable completo conservando lo dibujado (lo vacío pasa a suelo y la imagen queda de plantilla). */
  convertOverlay(mapId: string): void;
  /** Activa el dibujo sobre la imagen de un mapa de imagen: la imagen se queda entera y encima se pintan muros, agua, etc. */
  drawOnImage(mapId: string): void;
  /** Vuelve a la imagen original de un mapa convertido (se pierde lo pintado). Solo si conserva su imagen. */
  untraceMap(mapId: string): void;
  /** Hace editable un mapa de ejemplo que ya está en la batalla (conserva fichas, niebla y puertas abiertas). */
  makeEditable(mapId: string, ed: Editable): void;
  createMap(o: { name: string; cols: number; rows: number; kind: GenKind; seed?: number; building?: Building }): string;
  /** Lleva una ficha a otra planta del mismo edificio, junto a la escalera que vuelve (o en la misma casilla). Devuelve false si no se puede. */
  moveTokenToFloor(tokenId: string, mapId: string): boolean;
  /** Sube o baja por una escalera enlazada: las fichas que están sobre ella viajan a la otra planta y esa planta pasa a ser la activa. */
  travelStairs(mapId: string, featureId: string): boolean;
  /** Sustituye el terreno de un mapa editable (el editor lo usa tras cada trazo). */
  setTerrain(mapId: string, terrain: Terrain): void;
  /** Añade una planta (arriba +1 o sótano -1) al edificio del mapa, del mismo tamaño y vacía. Devuelve su id. */
  addFloor(mapId: string, dir: 1 | -1): string | null;
  removeMap(id: string): void;
  /** Elimina varios mapas de golpe (con sus fichas y plantillas). */
  removeMaps(ids: string[]): void;
  /** Oculta o vuelve a mostrar varios mapas a la vez. */
  shelveMaps(ids: string[], shelved: boolean): void;
  setActiveMap(id: string): void;
  /** Coloca una ficha; con `at` (fracciones del tablero) aparece donde se suelta, y si está ocupado, en la casilla libre más cercana. */
  placeToken(combatantId: string, mapId?: string, at?: { x: number; y: number }): void;
  moveToken(id: string, x: number, y: number): void;
  /** Gasta (o devuelve) la acción, la adicional o la reacción de un combatiente. */
  spendTurn(id: string, slot: "action" | "bonus" | "reaction", label?: string, on?: boolean): void;
  /** Usa una acción estándar: gasta la acción y aplica su efecto (Correr dobla el movimiento). */
  standardAction(id: string, actionId: string): void;
  setSpeed(id: string, feet: number): void;
  /** Tira la salvación de muerte (d20) de quien está a 0 PV. */
  rollDeathSave(id: string): void;
  stabilize(id: string): void;
  /** Resuelve la salvación de concentración pendiente: la mantiene o la pierde. */
  resolveConcentration(id: string, kept: boolean): void;
  /** Cambia campos de reglas (defensas, recursos, agotamiento…). */
  setRules(id: string, patch: Partial<Combatant>): void;
  /** Rondas que dura una condición (null = indefinida). */
  setCondRounds(id: string, cond: string, rounds: number | null): void;
  /** Descanso corto o largo para un combatiente, o para todos los personajes si no se da id. */
  rest(kind: "short" | "long", id?: string): void;
  setAttacks(id: string, attacks: import("./attacks").Attack[]): void;
  /** Gasta un dado de golpe: tira el dado + CON y cura eso. */
  spendHitDie(id: string): void;
  resetTurn(id: string): void;
  /** Ajusta a mano lo que ha recorrido (pies). */
  setMoved(id: string, feet: number): void;
  addTemplate(t: Omit<Template, "id" | "mapId">, mapId?: string): string | null;
  updateTemplate(id: string, patch: Partial<Omit<Template, "id" | "mapId">>): void;
  removeTemplate(id: string): void;
  clearTemplates(mapId: string): void;
  removeToken(id: string): void;
  undo(): void;
  /**
   * Aplica datos ya validados (ver transfer.ts). «replace-all» sustituye batalla y mapas;
   * «replace-battle» solo la batalla (conserva los mapas); «add-maps» añade mapas sin tocar la batalla.
   * Los mapas importados reciben ids nuevos, así que nunca chocan con los existentes.
   */
  importData(data: ImportData, mode: "replace-all" | "replace-battle" | "add-maps"): void;
  /** Añade un encuentro guardado (ya preparado con `instantiate`): combatientes y, si trae, su mapa con fichas y áreas. */
  addEncounter(inst: Instance, name: string): void;
  resetBattle(): void;
}

export type BattleStore = Battle & Actions;

const uid = () => Math.random().toString(36).slice(2, 10);
const MAX_UNDO = 50;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Campos opcionales de un objeto ya validados: oculto, puerta doble, giro (múltiplos de 15°) y a qué planta lleva una escalera. */
function featureExtras(kind: Feature["kind"], p: Partial<Pick<Feature, "hidden" | "double" | "rot" | "link">>, maps: MapDef[], map: MapDef, len = 2): Partial<Feature> {
  const out: Partial<Feature> = {};
  if (p.hidden === true) out.hidden = true;
  if (kind === "door" && p.double === true && len >= 2) out.double = true;
  const rot = Number(p.rot);
  if (Number.isFinite(rot) && rot !== 0) out.rot = (((Math.round(rot / 15) * 15) % 360) + 360) % 360 || undefined;
  if (out.rot === undefined) delete out.rot;
  if (kind === "stairs" && typeof p.link === "string" && p.link && map.building && maps.some((m) => m.id === p.link && m.id !== map.id && m.building?.id === map.building!.id)) out.link = p.link;
  return out;
}

/** Una copia suelta de un mapa (p. ej. al cargar un encuentro) no pertenece a ningún edificio ni enlaza con otras plantas. */
function stripFloors<T extends Partial<MapDef>>(m: T): T {
  const { building: _b, ...rest } = m; void _b;
  return { ...rest, ...(m.features ? { features: m.features.map(({ link: _l, ...f }) => { void _l; return f; }) } : {}) } as T;
}

const sortByInitiative = (list: Combatant[]) =>
  [...list].sort((a, b) => b.initiative - a.initiative);

const isOut = (c: Combatant) => c.kind === "enemy" && c.hp <= 0;

const initial = (): Battle => ({
  combatants: [],
  turnIndex: 0,
  round: 1,
  started: false,
  log: [],
  narration: { title: "", text: "" },
  maps: [],
  activeMapId: null,
  tokens: [],
  templates: [],
  modules: { map: true, initiative: true, active: true, narration: true, log: true },
  past: [],
});

export const useBattle = create<BattleStore>()(
  persist(
    (set, get) => {
      /** Aplica un cambio guardando antes una instantánea para poder deshacer. */
      const commit = (fn: (s: Battle) => Partial<Battle>, logText?: string) =>
        set((s) => {
          const snap: Snapshot = { combatants: s.combatants, turnIndex: s.turnIndex, round: s.round };
          const patch = fn(s);
          const round = patch.round ?? s.round;
          const log = logText ? [{ id: uid(), round, text: logText }, ...s.log].slice(0, 200) : s.log;
          return { ...patch, log, past: [...s.past, snap].slice(-MAX_UNDO) };
        });

      const update = (id: string, fn: (c: Combatant) => Combatant) =>
        (s: Battle) => ({ combatants: s.combatants.map((c) => (c.id === id ? fn(c) : c)) });

      const find = (id: string) => get().combatants.find((c) => c.id === id);

      return {
        ...initial(),

        addCombatant: (c) =>
          commit((s) => {
            const activeId = s.combatants[s.turnIndex]?.id;
            const combatants = sortByInitiative([
              ...s.combatants,
              { tempHp: 0, conditions: [], revealed: true, ...c, id: uid() },
            ]);
            const idx = combatants.findIndex((x) => x.id === activeId);
            return { combatants, turnIndex: s.started && idx >= 0 ? idx : 0 };
          }, `${c.name} entra en combate`),

        removeCombatant: (id) =>
          commit((s) => {
            const idx = s.combatants.findIndex((c) => c.id === id);
            const combatants = s.combatants.filter((c) => c.id !== id);
            let turnIndex = s.turnIndex;
            if (idx < turnIndex) turnIndex -= 1;
            if (turnIndex >= combatants.length) turnIndex = 0;
            return { combatants, turnIndex, tokens: s.tokens.filter((t) => t.combatantId !== id) };
          }, `${find(id)?.name ?? "?"} sale del combate`),

        setInitiative: (id, value) =>
          commit((s) => {
            const activeId = s.combatants[s.turnIndex]?.id;
            const combatants = sortByInitiative(update(id, (c) => ({ ...c, initiative: value }))(s).combatants);
            const idx = combatants.findIndex((x) => x.id === activeId);
            return { combatants, turnIndex: s.started && idx >= 0 ? idx : 0 };
          }),

        damage: (id, amount, type, crit) => {
          const target = find(id);
          if (!target || amount <= 0) return;
          const adj = adjustDamage(target, amount, type);
          const res = takeDamage(target, adj.amount, crit);
          commit(
            update(id, () => res.c),
            `${target.name} recibe ${adj.amount} de daño${type ? ` ${type.toLowerCase()}` : ""}${crit ? " (crítico)" : ""}${adj.note}${res.notes.length ? `: ${res.notes.join(", ")}` : ""}`,
          );
        },

        heal: (id, amount) => {
          const target = find(id);
          if (!target || amount <= 0) return;
          commit(
            update(id, (c) => healUp(c, amount)),
            `${target.name} recupera ${amount} PV`,
          );
        },

        setTempHp: (id, amount) => commit(update(id, (c) => ({ ...c, tempHp: Math.max(0, amount) }))),

        toggleCondition: (id, condition) => {
          const target = find(id);
          if (!target) return;
          const has = target.conditions.includes(condition);
          commit(
            update(id, (c) => ({
              ...c,
              conditions: has ? c.conditions.filter((x) => x !== condition) : [...c.conditions, condition],
            })),
            `${target.name}: ${has ? "ya no está" : "queda"} ${condition.toLowerCase()}`,
          );
        },

        setPortrait: (id, imageKey) => commit(update(id, (c) => ({ ...c, imageKey }))),

        setLook: (id, look) => commit(update(id, (c) => { const { size, imgScale, imgX, imgY, ...rest } = c; void size; void imgScale; void imgX; void imgY; return { ...rest, ...cleanLook({ ...c, ...look }) }; })),

        setSheet: (id, sheet) => commit(update(id, (c) => { const { sheet: _old, ...rest } = c; void _old; const s = cleanSheet(sheet); return s.length ? { ...rest, sheet: s } : rest; })),

        addLog: (text) => set((s) => ({ log: [{ id: uid(), round: s.round, text: text.slice(0, 300) }, ...s.log].slice(0, 200) })),

        rollInitiative: (scope, rng = Math.random) =>
          commit((s) => {
            const activeId = s.combatants[s.turnIndex]?.id;
            const combatants = sortByInitiative(s.combatants.map((c) => (scope === "all" || c.kind === "enemy"
              ? { ...c, initiative: Math.max(-99, Math.min(99, 1 + Math.floor(rng() * 20) + (c.initMod ?? 0))) } : c)));
            const idx = combatants.findIndex((x) => x.id === activeId);
            return { combatants, turnIndex: s.started && idx >= 0 ? idx : 0 };
          }, scope === "all" ? "Iniciativa tirada para todos" : "Iniciativa tirada para los enemigos"),

        toggleReveal: (id) => commit(update(id, (c) => ({ ...c, revealed: !c.revealed }))),
        toggleHidden: (id) => commit(update(id, (c) => { const { hidden: _h, ...rest } = c; void _h; return c.hidden ? rest : { ...rest, hidden: true }; })),

        nextTurn: () =>
          commit((s) => {
            const n = s.combatants.length;
            if (n === 0) return {};
            // Primera pulsación: empieza el combate en el de mayor iniciativa.
            const notes: string[] = [];
            const fresh = (list: Combatant[], i: number) => list.map((c, j) => {
              if (j !== i) return c;
              const st = startTurn(c);
              if (st.notes.length) notes.push(`${c.name}: ${st.notes.join(", ")}`);
              return {
                ...st.c, turn: { ...FRESH_TURN },
                // Esquivar dura hasta el inicio de su siguiente turno.
                conditions: st.c.conditions.filter((k) => k !== "Esquivando"),
              };
            });
            const withNotes = (p: Partial<Battle>) => notes.length
              ? { ...p, log: [...notes.map((text) => ({ id: uid(), round: p.round ?? s.round, text })), ...s.log].slice(0, 200) }
              : p;
            if (!s.started) { const combatants = fresh(s.combatants, 0); return withNotes({ started: true, turnIndex: 0, combatants }); }
            let idx = s.turnIndex;
            let round = s.round;
            for (let i = 0; i < n; i++) {
              idx += 1;
              if (idx >= n) { idx = 0; round += 1; }
              if (!isOut(s.combatants[idx])) break;
            }
            const combatants = fresh(s.combatants, idx);
            return withNotes({ turnIndex: idx, round, combatants });
          }),

        prevTurn: () =>
          commit((s) => {
            const n = s.combatants.length;
            if (n === 0) return {};
            let idx = s.turnIndex;
            let round = s.round;
            for (let i = 0; i < n; i++) {
              idx -= 1;
              if (idx < 0) { idx = n - 1; round = Math.max(1, round - 1); }
              if (!isOut(s.combatants[idx])) break;
            }
            return { turnIndex: idx, round };
          }),

        setNarration: (narration) => set({ narration }),

        addMap: (m) => {
          const id = uid();
          set((s) => ({
            maps: [...s.maps, { id, showGrid: true, fogEnabled: false, revealed: [], unit: "m", cellDist: 1.5, diagonal: "simple", ...m, cols: clampSize(m.cols), rows: clampSize(m.rows) }],
            activeMapId: id,
          }));
          return id;
        },

        addEditableSample: (name, cols, rows, ed) => {
          const id = uid();
          set((s) => ({
            maps: [...s.maps, {
              id, name: name.trim().slice(0, 80) || "Mapa", imageKey: null, cols, rows, showGrid: true, fogEnabled: false, revealed: [],
              unit: "m", cellDist: 1.5, diagonal: "simple", terrain: ed.terrain, features: ed.features, rooms: ed.rooms, roomsOnly: ed.roomsOnly,
            }],
            activeMapId: id,
          }));
          return id;
        },

        traceImageMap: (mapId) => set((s) => ({
          // Un mapa de imagen conserva su imagen como plantilla; un tablero vacío empieza con suelo y sin plantilla.
          maps: s.maps.map((m) => (m.id !== mapId || m.terrain || m.sample ? m : { ...m, terrain: emptyTerrain(m.cols, m.rows, 2, 0), ...(m.imageKey ? { underlay: 0.5 } : {}) })),
        })),

        convertOverlay: (mapId) => set((s) => ({
          maps: s.maps.map((m) => {
            if (m.id !== mapId || !m.overlay || !m.terrain || !m.imageKey || m.building || m.sample) return m;
            const mat = m.terrain.mat.map((v) => (v === VOID ? 2 : v === BARRIER ? WALL : v)); // la barrera invisible pasa a muro de verdad
            const h = m.terrain.mat.map((v) => (isWallMat(v) ? WALL_HEIGHT : 0));
            const { overlay: _o, ...rest } = m; void _o;
            return { ...rest, terrain: { ...m.terrain, mat, h }, underlay: 0.5 };
          }),
        })),

        drawOnImage: (mapId) => set((s) => ({
          maps: s.maps.map((m) => (m.id !== mapId || m.terrain || m.sample || !m.imageKey ? m : { ...m, terrain: emptyTerrain(m.cols, m.rows, VOID, 0), overlay: true })),
        })),

        untraceMap: (mapId) => set((s) => ({
          maps: s.maps.map((m) => {
            if (m.id !== mapId || !m.terrain || !m.imageKey || m.building || m.sample) return m;
            const { terrain: _t, underlay: _u, overlay: _o, ...rest } = m; void _t; void _u; void _o;
            return rest;
          }),
        })),

        makeEditable: (mapId, ed) => set((s) => ({
          maps: s.maps.map((m) => {
            if (m.id !== mapId || !m.sample || m.terrain) return m;
            const { sample: _s, ...rest } = m; void _s;
            return { ...rest, ...convertedPatch(m, ed) };
          }),
        })),

        createMap: (o) => {
          const id = uid();
          const cols = clampSize(o.cols), rows = clampSize(o.rows);
          const g = generateMap(o.kind, cols, rows, o.seed ?? Math.floor(Math.random() * 1e6));
          set((s) => ({
            maps: [...s.maps, {
              id, name: o.name.trim().slice(0, 80) || "Mapa nuevo", imageKey: null, cols, rows, showGrid: true, fogEnabled: false, revealed: [],
              unit: "m", cellDist: 1.5, diagonal: "simple", terrain: g.terrain, features: g.features, ...(o.building ? { building: o.building } : {}),
            }],
            activeMapId: id,
          }));
          return id;
        },

        moveTokenToFloor: (tokenId, mapId) => {
          const s = get(), t = s.tokens.find((x) => x.id === tokenId);
          const from = t && s.maps.find((m) => m.id === t.mapId), dest = s.maps.find((m) => m.id === mapId);
          if (!t || !from || !dest || from.id === dest.id || !from.building || from.building.id !== dest.building?.id) return false;
          const others = s.tokens.filter((x) => x.mapId === dest.id).map((x) => cellOf(dest, x));
          const c = landingCell(dest, mapFeatures(dest), from.id, cellOf(from, t), others);
          set({ tokens: s.tokens.map((x) => (x.id === tokenId ? { ...x, mapId: dest.id, ...cellCenter(dest, c) } : x)) });
          return true;
        },

        travelStairs: (mapId, featureId) => {
          const s = get(), from = s.maps.find((m) => m.id === mapId);
          const f = from && mapFeatures(from).find((x) => x.id === featureId);
          const dest = f?.link ? s.maps.find((m) => m.id === f.link) : undefined;
          if (!from || !f || f.kind !== "stairs" || !dest || !from.building || from.building.id !== dest.building?.id) return false;
          const travelers = tokensOn(s.tokens, from, f);
          let tokens = s.tokens;
          for (const t of travelers) {
            const others = tokens.filter((x) => x.mapId === dest.id).map((x) => cellOf(dest, x));
            const c = landingCell(dest, mapFeatures(dest), from.id, cellOf(from, t), others);
            tokens = tokens.map((x) => (x.id === t.id ? { ...x, mapId: dest.id, ...cellCenter(dest, c) } : x));
          }
          set({ tokens, activeMapId: dest.id });
          return true;
        },

        setTerrain: (mapId, terrain) =>
          set((s) => ({ maps: s.maps.map((m) => (m.id === mapId && m.terrain && terrain.mat.length === m.cols * m.rows && terrain.h.length === m.cols * m.rows ? { ...m, terrain } : m)) })),

        addFloor: (mapId, dir) => {
          const src = get().maps.find((m) => m.id === mapId);
          if (!src || src.overlay) return null;
          const bid = src.building?.id ?? `b-${uid()}`;
          const same = get().maps.filter((m) => m.building?.id === bid);
          const levels = same.map((m) => m.building!.level);
          const level = src.building ? (dir === 1 ? Math.max(...levels) + 1 : Math.min(...levels) - 1) : dir;
          if (level > 20 || level < -5) return null;
          const id = uid();
          const label = level === 0 ? "Planta baja" : level > 0 ? `Planta ${level}` : `Sótano ${-level}`;
          set((s) => ({
            maps: [
              ...s.maps.map((m) => (m.id === mapId && !m.building ? { ...m, building: { id: bid, level: 0 } } : m)),
              { id, name: `${src.name.replace(/ · .*$/, "")} · ${label}`, imageKey: null, cols: src.cols, rows: src.rows, showGrid: true, fogEnabled: false, revealed: [],
                unit: src.unit, cellDist: src.cellDist, diagonal: src.diagonal, terrain: { mat: new Array(src.cols * src.rows).fill(0), h: new Array(src.cols * src.rows).fill(0) }, features: [], building: { id: bid, level } },
            ],
            activeMapId: id,
          }));
          return id;
        },

        updateMap: (id, patch) =>
          set((s) => ({
            maps: s.maps.map((m) => {
              if (m.id !== id) return m;
              const cols = clampSize(patch.cols ?? m.cols);
              const rows = clampSize(patch.rows ?? m.rows);
              const next = { ...m, ...patch, cols, rows };
              if (patch.cellDist !== undefined) next.cellDist = Math.max(0.1, Number(patch.cellDist) || m.cellDist);
              // Si cambia la cuadrícula, los objetos propios se ajustan al tablero nuevo.
              if ((cols !== m.cols || rows !== m.rows) && m.features?.length) next.features = m.features.map((f) => ({ ...f, ...fitRect(f.kind, f.x, f.y, f.w, f.h, cols, rows) }));
              if ((cols !== m.cols || rows !== m.rows) && m.terrain) next.terrain = resizeTerrain(m.terrain, m.cols, m.rows, cols, rows);
              // Si cambia la cuadrícula, descarta las casillas reveladas que quedan fuera.
              if (cols !== m.cols || rows !== m.rows) {
                next.revealed = m.revealed.filter((k) => {
                  const [x, y] = k.split(",").map(Number);
                  return x < cols && y < rows;
                });
              }
              return next;
            }),
          })),

        paintFog: (mapId, cx, cy, size, reveal) =>
          set((s) => ({
            maps: s.maps.map((m) => {
              if (m.id !== mapId) return m;
              const set_ = new Set(m.revealed);
              for (const [x, y] of brushCells(cx, cy, size, m.cols, m.rows)) {
                if (reveal) set_.add(cellKey(x, y)); else set_.delete(cellKey(x, y));
              }
              return { ...m, revealed: [...set_] };
            }),
          })),

        setVision: (mapId, radius) =>
          set((s) => ({
            maps: s.maps.map((m) => {
              if (m.id !== mapId) return m;
              if (radius === null) { const { vision: _v, ...rest } = m; void _v; return rest; }
              // Con visión hace falta niebla: se activa y se empieza desvelando lo que ven los jugadores.
              return withVision({ ...m, fogEnabled: true, vision: { radius: clampVision(radius) } }, s.tokens, s.combatants);
            }),
          })),

        setFogAll: (mapId, reveal) =>
          set((s) => ({
            maps: s.maps.map((m) => {
              if (m.id !== mapId) return m;
              const all: string[] = [];
              if (reveal) for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) all.push(cellKey(x, y));
              return { ...m, revealed: all };
            }),
          })),

        setRoomVisible: (mapId, cells, visible) =>
          set((s) => ({
            maps: s.maps.map((m) => {
              if (m.id !== mapId) return m;
              if (visible && !m.fogEnabled) return m; // sin niebla ya se ve todo
              let fog = m.fogEnabled;
              const rev = new Set(m.revealed);
              if (!visible && !fog) { // primera sala que se oculta: la niebla pasa a estar activa con todo lo demás visible
                fog = true;
                for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) rev.add(cellKey(x, y));
              }
              for (const k of cells) {
                const [x, y] = k.split(",").map(Number);
                if (x >= m.cols || y >= m.rows) continue;
                if (visible) rev.add(k); else rev.delete(k);
              }
              return { ...m, fogEnabled: fog, revealed: [...rev] };
            }),
          })),

        toggleFeature: (mapId, featureId) =>
          set((s) => ({
            maps: s.maps.map((m) => {
              if (m.id !== mapId) return m;
              const open = new Set(m.open ?? []);
              if (open.has(featureId)) open.delete(featureId); else open.add(featureId);
              return { ...m, open: [...open] };
            }),
          })),

        addFeature: (mapId, f) => {
          const m = get().maps.find((x) => x.id === mapId);
          if (!m || (m.features?.length ?? 0) >= MAX_FEATURES || !FEATURE_KINDS.includes(f.kind)) return null;
          const id = `c-${uid()}`;
          const feature: Feature = { id, kind: f.kind, name: f.name.trim().slice(0, 40) || FEATURE_LABEL[f.kind], ...fitRect(f.kind, f.x, f.y, f.w, f.h, m.cols, m.rows) };
          const ex = featureExtras(f.kind, f, get().maps, m); Object.assign(feature, ex);
          set((s) => ({ maps: s.maps.map((x) => (x.id === mapId ? { ...x, features: [...(x.features ?? []), feature] } : x)) }));
          return id;
        },

        updateFeature: (mapId, id, patch) =>
          set((s) => ({
            maps: s.maps.map((m) => {
              if (m.id !== mapId || !m.features?.some((f) => f.id === id)) return m;
              return {
                ...m,
                features: m.features.map((f) => {
                  if (f.id !== id) return f;
                  const name = patch.name === undefined ? f.name : patch.name.trim().slice(0, 40) || f.name;
                  const rect = fitRect(f.kind, patch.x ?? f.x, patch.y ?? f.y, patch.w ?? f.w, patch.h ?? f.h, m.cols, m.rows);
                  const next: Feature = { ...f, name, ...rect };
                  for (const k of ["hidden", "double", "rot", "link"] as const) if (k in patch) delete next[k];
                  return { ...next, ...featureExtras(f.kind, { hidden: f.hidden, double: f.double, rot: f.rot, link: f.link, ...patch }, s.maps, m, Math.max(rect.w, rect.h)) };
                }),
              };
            }),
          })),

        removeFeature: (mapId, id) =>
          set((s) => ({
            maps: s.maps.map((m) => (m.id === mapId && m.features?.some((f) => f.id === id)
              ? { ...m, features: m.features.filter((f) => f.id !== id), open: (m.open ?? []).filter((o) => o !== id) }
              : m)),
          })),

        clearFeatures: (mapId) =>
          set((s) => ({
            maps: s.maps.map((m) => {
              if (m.id !== mapId || !m.features?.length) return m;
              const mine = new Set(m.features.map((f) => f.id));
              return { ...m, features: [], open: (m.open ?? []).filter((o) => !mine.has(o)) };
            }),
          })),

        removeMap: (id) => get().removeMaps([id]),

        removeMaps: (ids) =>
          set((s) => {
            const gone = new Set(ids);
            const maps = s.maps.filter((m) => !gone.has(m.id));
            return {
              maps,
              tokens: s.tokens.filter((t) => !gone.has(t.mapId)),
              templates: s.templates.filter((t) => !gone.has(t.mapId)),
              activeMapId: s.activeMapId && !gone.has(s.activeMapId) ? s.activeMapId : (maps.find((m) => !m.shelved)?.id ?? null),
            };
          }),

        shelveMaps: (ids, shelved) =>
          set((s) => {
            const pick = new Set(ids);
            const maps = s.maps.map((m): MapDef => {
              if (!pick.has(m.id) || !!m.shelved === shelved) return m;
              if (shelved) return { ...m, shelved: true };
              const { shelved: _s, ...rest } = m;
              return rest;
            });
            const cur = maps.find((m) => m.id === s.activeMapId);
            const activeMapId = cur && !cur.shelved ? cur.id : (maps.find((m) => !m.shelved)?.id ?? null);
            return { maps, activeMapId };
          }),

        setActiveMap: (id) => set((s) => {
          const m = s.maps.find((x) => x.id === id);
          if (!m) return {};
          // Elegir un mapa oculto lo vuelve a mostrar.
          if (!m.shelved) return { activeMapId: id };
          return { activeMapId: id, maps: s.maps.map((x): MapDef => { if (x.id !== id) return x; const { shelved: _s, ...r } = x; return r; }) };
        }),

        placeToken: (combatantId, mapId, at) =>
          set((s) => {
            const map = s.maps.find((m) => m.id === (mapId ?? s.activeMapId));
            if (!map || !s.combatants.some((c) => c.id === combatantId)) return {};
            if (s.tokens.some((t) => t.mapId === map.id && t.combatantId === combatantId)) return {};
            // Mapas con terreno: casilla transitable libre más cercana al centro (no fuera de la sala). Imágenes: primera libre por filas.
            const taken = s.tokens.filter((t) => t.mapId === map.id).map((t) => cellOf(map, t));
            const want = at
              ? { cx: Math.min(map.cols - 1, Math.max(0, Math.floor(clamp01(at.x) * map.cols))), cy: Math.min(map.rows - 1, Math.max(0, Math.floor(clamp01(at.y) * map.rows))) }
              : { cx: Math.floor(map.cols / 2), cy: Math.floor(map.rows / 2) };
            // Sin sitio elegido, el centro del mapa (no la esquina): la casilla libre más cercana, sin salirse de la sala.
            const { cx, cy } = nearestFreeCell(map, taken, want.cx, want.cy);
            const token: Token = {
              id: uid(), mapId: map.id, combatantId,
              x: (Math.min(cx, map.cols - 1) + 0.5) / map.cols,
              y: (Math.min(cy, map.rows - 1) + 0.5) / map.rows,
            };
            return { tokens: [...s.tokens, token] };
          }),

        moveToken: (id, x, y) =>
          set((s) => {
            const tok = s.tokens.find((t) => t.id === id);
            const tokens = s.tokens.map((t) => (t.id === id ? { ...t, x: clamp01(x), y: clamp01(y) } : t));
            const active = s.started ? s.combatants[s.turnIndex] : undefined;
            const map = tok && s.maps.find((m) => m.id === tok.mapId);
            if (!tok || !active || !map || active.id !== tok.combatantId) return { tokens };
            const ft = stepFeet(map, tok, { x: clamp01(x), y: clamp01(y) });
            if (!ft) return { tokens };
            const combatants = s.combatants.map((c) => c.id === active.id ? { ...c, turn: { ...turnOf(c), moved: turnOf(c).moved + ft } } : c);
            // Aviso de ataques de oportunidad (el DM decide si los hacen): una entrada por enemigo y movimiento.
            const cell = (t: { x: number; y: number }) => ({ cx: Math.floor(t.x * map.cols), cy: Math.floor(t.y * map.rows) });
            const others = s.tokens.filter((t) => t.mapId === map.id && t.id !== id).flatMap((t) => { const c = s.combatants.find((k) => k.id === t.combatantId); return c ? [{ c, ...cell(t) }] : []; });
            const oa = opportunityAttackers(active, cell(tok), cell({ x: clamp01(x), y: clamp01(y) }), others);
            if (!oa.length) return { tokens, combatants };
            const text = `⚠ ${active.name} sale del alcance de ${oa.map((c) => c.name).join(", ")}: ${oa.length > 1 ? "pueden" : "puede"} hacerle un ataque de oportunidad (reacción).`;
            const log = s.log[0]?.text === text ? s.log : [{ id: uid(), round: s.round, text }, ...s.log].slice(0, 200);
            return { tokens, combatants, log };
          }),

        spendTurn: (id, slot, label, on) =>
          set((s) => ({
            combatants: s.combatants.map((c) => {
              if (c.id !== id) return c;
              const t = turnOf(c);
              const v = on ?? !t[slot];
              return { ...c, turn: { ...t, [slot]: v, ...(v && label ? { last: label } : {}) } };
            }),
          })),

        standardAction: (id, actionId) => {
          const a = STANDARD_ACTIONS.find((x) => x.id === actionId);
          const c = find(id);
          if (!a || !c) return;
          set((s) => ({
            combatants: s.combatants.map((x) => x.id !== id ? x : {
              ...x,
              turn: { ...turnOf(x), action: true, last: a.label, ...(actionId === "dash" ? { dash: true } : {}), ...(actionId === "disengage" ? { disengaged: true } : {}) },
              ...(actionId === "dodge" && !x.conditions.includes("Esquivando") ? { conditions: [...x.conditions, "Esquivando"] } : {}),
            }),
          }));
          get().addLog(`${c.name}: ${a.label}.`);
        },

        rollDeathSave: (id) => {
          const c = find(id);
          if (!c) return;
          const d20 = Math.floor(Math.random() * 20) + 1;
          const r = deathSave(c, d20);
          if (!r.text) return;
          commit(update(id, () => r.c), `${c.name} ${r.text}`);
        },
        stabilize: (id) => {
          const c = find(id);
          if (!c || c.hp > 0 || c.death?.dead) return;
          commit(update(id, (x) => ({ ...x, death: { s: 0, f: 0, stable: true } })), `${c.name} queda estable`);
        },
        resolveConcentration: (id, kept) => {
          const c = find(id);
          if (!c) return;
          commit(update(id, (x) => ({ ...x, concDC: null, conditions: kept ? x.conditions : x.conditions.filter((k) => k !== "Concentración") })),
            `${c.name} ${kept ? "mantiene" : "pierde"} la concentración`);
        },
        setRules: (id, patch) => commit(update(id, (c) => ({ ...c, ...patch }))),
        setCondRounds: (id, cond, rounds) => commit(update(id, (c) => {
          const r = { ...(c.condRounds ?? {}) };
          if (rounds && rounds > 0) r[cond] = Math.min(100, Math.round(rounds)); else delete r[cond];
          return { ...c, condRounds: r };
        })),
        rest: (kind, id) => {
          const ids = id ? [id] : get().combatants.filter((c) => c.kind !== "enemy").map((c) => c.id);
          if (!ids.length) return;
          const who = id ? find(id)?.name : "El grupo";
          commit((s) => ({ combatants: s.combatants.map((c) => ids.includes(c.id) ? restRule(c, kind) : c) }),
            `${who} hace un descanso ${kind === "short" ? "corto" : "largo"}`);
        },
        setAttacks: (id, attacks) => set((s) => ({ combatants: s.combatants.map((c) => c.id === id ? { ...c, attacks: attacks.slice(0, 20) } : c) })),
        spendHitDie: (id) => {
          const c = find(id);
          const h = c?.hitDice;
          if (!c || !h || h.used >= h.max || c.hp >= c.maxHp || c.death?.dead) return;
          const r = 1 + Math.floor(Math.random() * h.die), gain = Math.max(0, r + (c.conMod ?? 0));
          commit((s) => ({ combatants: s.combatants.map((x) => x.id === id ? { ...healUp(x, gain), hitDice: { ...h, used: h.used + 1 } } : x) }),
            `${c.name} gasta un dado de golpe: d${h.die}${(c.conMod ?? 0) ? ((c.conMod ?? 0) > 0 ? `+${c.conMod}` : `${c.conMod}`) : ""} = ${gain} PG (${r} en el dado)`);
        },
        setSpeed: (id, feet) => set((s) => ({ combatants: s.combatants.map((c) => c.id === id ? { ...c, speed: Math.max(0, Math.min(300, Math.round(feet))) } : c) })),
        resetTurn: (id) => set((s) => ({ combatants: s.combatants.map((c) => c.id === id ? { ...c, turn: { ...FRESH_TURN } } : c) })),
        setMoved: (id, feet) => set((s) => ({ combatants: s.combatants.map((c) => c.id === id ? { ...c, turn: { ...turnOf(c), moved: Math.max(0, Math.round(feet)) } } : c) })),

        addTemplate: (t, mapId) => {
          const target = mapId ?? get().activeMapId;
          if (!target || !get().maps.some((m) => m.id === target)) return null;
          const id = uid();
          set((s) => ({
            templates: [...s.templates, {
              ...t, id, mapId: target,
              x: clamp01(t.x), y: clamp01(t.y),
              size: Math.max(0.1, t.size), width: Math.max(0.1, t.width),
            }],
          }));
          return id;
        },

        updateTemplate: (id, patch) =>
          set((s) => ({
            templates: s.templates.map((t) => {
              if (t.id !== id) return t;
              const n = { ...t, ...patch };
              n.x = clamp01(n.x); n.y = clamp01(n.y);
              n.size = Math.max(0.1, n.size); n.width = Math.max(0.1, n.width);
              n.angle = ((n.angle % 360) + 360) % 360;
              return n;
            }),
          })),

        removeTemplate: (id) => set((s) => ({ templates: s.templates.filter((t) => t.id !== id) })),
        clearTemplates: (mapId) => set((s) => ({ templates: s.templates.filter((t) => t.mapId !== mapId) })),

        removeToken: (id) => set((s) => ({ tokens: s.tokens.filter((t) => t.id !== id) })),

        setModules: (modules) => set({ modules: { ...modules } }),
        toggleModule: (m) => set((s) => ({ modules: { ...s.modules, [m]: !s.modules[m] } })),

        undo: () =>
          set((s) => {
            const last = s.past[s.past.length - 1];
            if (!last) return {};
            return { ...last, past: s.past.slice(0, -1) };
          }),

        importData: (data, mode) =>
          set((s) => {
            const idMap = new Map<string, string>();
            const named = (data.maps ?? []).map((m) => {
              const id = uid();
              idMap.set(m.id, id);
              return { ...m, id };
            });
            // Las plantas de un edificio y los enlaces de las escaleras se rehacen con los ids nuevos (nunca se mezclan con los de otro archivo).
            const bMap = new Map<string, string>();
            const oldBuilding = new Map<string, string | undefined>((data.maps ?? []).map((m) => [m.id, m.building?.id]));
            const incoming = named.map((m) => {
              const out = { ...m } as typeof m;
              if (m.building) { if (!bMap.has(m.building.id)) bMap.set(m.building.id, `b-${uid()}`); out.building = { ...m.building, id: bMap.get(m.building.id)! }; }
              if (m.features) out.features = m.features.map((f) => {
                if (!f.link) return f;
                const target = f.link, mapped = idMap.get(target);
                const ownOld = [...idMap.entries()].find(([, v]) => v === m.id)?.[0];
                if (!mapped || !ownOld || oldBuilding.get(target) === undefined || oldBuilding.get(target) !== oldBuilding.get(ownOld)) { const { link: _l, ...rest } = f; void _l; return rest; }
                return { ...f, link: mapped };
              });
              return out;
            });
            const patch: Partial<Battle> = {};

            if (mode === "replace-all") {
              patch.maps = incoming;
              patch.activeMapId = idMap.get(data.activeMapId ?? "") ?? incoming[0]?.id ?? null;
            } else if (mode === "add-maps") {
              patch.maps = [...s.maps, ...incoming];
              patch.activeMapId = s.activeMapId ?? incoming[0]?.id ?? null;
            }

            if (mode !== "add-maps" && data.battle) {
              const b = data.battle;
              const keep = mode === "replace-all";
              Object.assign(patch, {
                combatants: b.combatants, turnIndex: b.turnIndex, round: b.round, started: b.started,
                narration: b.narration, log: b.log.map((l) => ({ ...l, id: uid() })), past: [],
                // «replace-battle» conserva los mapas actuales: las fichas/plantillas del archivo no se usan.
                tokens: keep ? b.tokens.filter((t) => idMap.has(t.mapId)).map((t) => ({ ...t, mapId: idMap.get(t.mapId)! })) : [],
                templates: keep ? b.templates.filter((t) => idMap.has(t.mapId)).map((t) => ({ ...t, mapId: idMap.get(t.mapId)! })) : [],
              });
            } else if (mode === "replace-all") {
              Object.assign(patch, { tokens: [], templates: [] });
            }
            return patch;
          }),

        addEncounter: (inst, name) =>
          commit((s) => {
            const activeId = s.combatants[s.turnIndex]?.id;
            const added = inst.combatants.map((c) => ({ ...c, id: uid() }));
            const combatants = sortByInitiative([...s.combatants, ...added]);
            const idx = combatants.findIndex((x) => x.id === activeId);
            const patch: Partial<Battle> = { combatants, turnIndex: s.started && idx >= 0 ? idx : 0 };
            if (inst.map) {
              const mapId = uid();
              const m = inst.map;
              patch.maps = [...s.maps, { ...stripFloors(m), id: mapId, cols: clampSize(m.cols), rows: clampSize(m.rows) }];
              patch.activeMapId = mapId;
              patch.tokens = [...s.tokens, ...inst.tokens.map((t) => ({ id: uid(), mapId, combatantId: added[t.c].id, x: clamp01(t.x), y: clamp01(t.y) }))];
              patch.templates = [...s.templates, ...inst.templates.map((t) => ({ ...t, id: uid(), mapId, x: clamp01(t.x), y: clamp01(t.y) }))];
            }
            return patch;
          }, `Encuentro «${name}» cargado (${inst.combatants.length})`),

        resetBattle: () => set((s) => ({ ...initial(), modules: s.modules, narration: s.narration, maps: s.maps, activeMapId: s.activeMapId })), // las plantillas son del combate: se vacían
      };
    },
    {
      name: "dfd-battle-v1",
      // La ventana de jugadores solo lee: nunca debe escribir en el almacenamiento del DM.
      // Se guarda sin bloquear (ver deferredStorage) y sin el historial de deshacer, que repetía la lista de
      // combatientes hasta 50 veces y era casi todo el tamaño guardado.
      storage: deferredStorage<Partial<Battle>>(() => (isPlayerView ? null : localStorage)),
      partialize: (s) => { const { past: _p, ...rest } = s; void _p; return rest as Partial<Battle>; },
      version: 4,
      // v1 no tenía mapas ni el módulo «map»; v2 no tenía niebla ni escala; v3 no tenía plantillas.
      migrate: (old: any) => ({
        ...old,
        maps: (old?.maps ?? []).map((m: any) => ({
          fogEnabled: false, revealed: [], unit: "m", cellDist: 1.5, diagonal: "simple", ...m,
        })),
        activeMapId: old?.activeMapId ?? null,
        tokens: old?.tokens ?? [],
        templates: old?.templates ?? [],
        modules: { map: true, ...(old?.modules ?? {}) },
      }),
    },
  ),
);

/**
 * Mantiene la niebla desvelada alrededor de las fichas de los jugadores: cada vez que se mueve una ficha, cambia un mapa
 * o entra un personaje, se desvela lo que ven. Solo en la consola del DM (los demás dispositivos reciben el resultado).
 */
const heldVision = new Set<string>();
let rerunVision = () => {};
/**
 * Mientras un jugador arrastra su ficha desde otro dispositivo, esa ficha no desvela niebla por el camino:
 * solo desvela donde la suelta. `hold(true)` al arrastrar, `hold(false)` al soltar (o al perderse la conexión).
 */
export function holdVision(combatantId: string, hold: boolean) {
  if (hold) heldVision.add(combatantId); else if (heldVision.delete(combatantId)) rerunVision();
}

export function startVision(): () => void {
  const apply = (discover = true) => {
    const s = useBattle.getState();
    let changed = false;
    const toks = heldVision.size ? s.tokens.filter((t) => !heldVision.has(t.combatantId)) : s.tokens;
    const maps = s.maps.map((m) => { const n = withVision(m, toks, s.combatants); if (n !== m) changed = true; return n; });
    // Los ocultos que los jugadores ya ven (con su visión activada) quedan descubiertos al mover fichas o mapas;
    // si el DM vuelve a ocultar a uno estando a la vista, se respeta hasta el siguiente movimiento.
    const found = new Set(!discover ? [] : maps.flatMap((m) => discoveredIds(m, toks, s.combatants)));
    if (found.size) {
      const names = s.combatants.filter((c) => found.has(c.id)).map((c) => c.name);
      const combatants = s.combatants.map((c) => { if (!found.has(c.id)) return c; const { hidden: _h, ...rest } = c; void _h; return rest; });
      useBattle.setState({ maps, combatants, log: [{ id: uid(), round: s.round, text: `Los jugadores descubren a ${names.join(", ")}` }, ...s.log].slice(0, 200) });
    } else if (changed) useBattle.setState({ maps });
  };
  rerunVision = () => apply();
  apply();                                                  // al abrir la app: lo que ya ven los jugadores
  return useBattle.subscribe((s, prev) => {
    if (s.tokens !== prev.tokens || s.maps !== prev.maps) apply();
    else if (s.combatants !== prev.combatants) apply(false);
  });
}

