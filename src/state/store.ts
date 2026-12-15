import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { isPlayerView } from "../view";
import { brushCells, cellKey } from "./geometry";
import type { Instance } from "./encounters";
import type { ImportData } from "./transfer";
import { FEATURE_KINDS, FEATURE_LABEL, MAX_FEATURES, fitRect } from "./features";
import type { Combatant, Feature, LogEntry, MapDef, ModuleId, Narration, Template, Token } from "./types";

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
  addCombatant(c: Omit<Combatant, "id" | "tempHp" | "conditions" | "revealed"> & Partial<Pick<Combatant, "tempHp" | "conditions" | "revealed" | "imageKey" | "web">>): void;
  removeCombatant(id: string): void;
  setInitiative(id: string, value: number): void;
  damage(id: string, amount: number): void;
  heal(id: string, amount: number): void;
  setTempHp(id: string, amount: number): void;
  toggleCondition(id: string, condition: string): void;
  toggleReveal(id: string): void;
  setPortrait(id: string, imageKey: string | null): void;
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
  removeMap(id: string): void;
  setActiveMap(id: string): void;
  placeToken(combatantId: string, mapId?: string): void;
  moveToken(id: string, x: number, y: number): void;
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
const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n) || lo));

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

        damage: (id, amount) => {
          const target = find(id);
          if (!target || amount <= 0) return;
          const absorbed = Math.min(target.tempHp, amount);
          const real = amount - absorbed;
          commit(
            update(id, (c) => ({ ...c, tempHp: c.tempHp - absorbed, hp: Math.max(0, c.hp - real) })),
            `${target.name} recibe ${amount} de daño`,
          );
        },

        heal: (id, amount) => {
          const target = find(id);
          if (!target || amount <= 0) return;
          commit(
            update(id, (c) => ({ ...c, hp: Math.min(c.maxHp, c.hp + amount) })),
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

        toggleReveal: (id) => commit(update(id, (c) => ({ ...c, revealed: !c.revealed }))),

        nextTurn: () =>
          commit((s) => {
            const n = s.combatants.length;
            if (n === 0) return {};
            // Primera pulsación: empieza el combate en el de mayor iniciativa.
            if (!s.started) return { started: true, turnIndex: 0 };
            let idx = s.turnIndex;
            let round = s.round;
            for (let i = 0; i < n; i++) {
              idx += 1;
              if (idx >= n) { idx = 0; round += 1; }
              if (!isOut(s.combatants[idx])) break;
            }
            return { turnIndex: idx, round };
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
            maps: [...s.maps, { id, showGrid: true, fogEnabled: false, revealed: [], unit: "m", cellDist: 1.5, diagonal: "simple", ...m, cols: clampInt(m.cols, 4, 80), rows: clampInt(m.rows, 4, 80) }],
            activeMapId: id,
          }));
          return id;
        },

        updateMap: (id, patch) =>
          set((s) => ({
            maps: s.maps.map((m) => {
              if (m.id !== id) return m;
              const cols = clampInt(patch.cols ?? m.cols, 4, 80);
              const rows = clampInt(patch.rows ?? m.rows, 4, 80);
              const next = { ...m, ...patch, cols, rows };
              if (patch.cellDist !== undefined) next.cellDist = Math.max(0.1, Number(patch.cellDist) || m.cellDist);
              // Si cambia la cuadrícula, los objetos propios se ajustan al tablero nuevo.
              if ((cols !== m.cols || rows !== m.rows) && m.features?.length) next.features = m.features.map((f) => ({ ...f, ...fitRect(f.kind, f.x, f.y, f.w, f.h, cols, rows) }));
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
                  return { ...f, name, ...fitRect(f.kind, patch.x ?? f.x, patch.y ?? f.y, patch.w ?? f.w, patch.h ?? f.h, m.cols, m.rows) };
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

        removeMap: (id) =>
          set((s) => {
            const maps = s.maps.filter((m) => m.id !== id);
            return {
              maps,
              tokens: s.tokens.filter((t) => t.mapId !== id),
              templates: s.templates.filter((t) => t.mapId !== id),
              activeMapId: s.activeMapId === id ? (maps[0]?.id ?? null) : s.activeMapId,
            };
          }),

        setActiveMap: (id) => set({ activeMapId: id }),

        placeToken: (combatantId, mapId) =>
          set((s) => {
            const map = s.maps.find((m) => m.id === (mapId ?? s.activeMapId));
            if (!map || !s.combatants.some((c) => c.id === combatantId)) return {};
            if (s.tokens.some((t) => t.mapId === map.id && t.combatantId === combatantId)) return {};
            // Primera casilla libre (recorriendo por filas) para no apilar fichas.
            const taken = new Set(
              s.tokens.filter((t) => t.mapId === map.id)
                .map((t) => `${Math.floor(t.x * map.cols)},${Math.floor(t.y * map.rows)}`),
            );
            let cx = 0, cy = 0;
            outer: for (cy = 0; cy < map.rows; cy++) {
              for (cx = 0; cx < map.cols; cx++) if (!taken.has(`${cx},${cy}`)) break outer;
            }
            const token: Token = {
              id: uid(), mapId: map.id, combatantId,
              x: (Math.min(cx, map.cols - 1) + 0.5) / map.cols,
              y: (Math.min(cy, map.rows - 1) + 0.5) / map.rows,
            };
            return { tokens: [...s.tokens, token] };
          }),

        moveToken: (id, x, y) =>
          set((s) => ({
            tokens: s.tokens.map((t) => (t.id === id ? { ...t, x: clamp01(x), y: clamp01(y) } : t)),
          })),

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
            const incoming = (data.maps ?? []).map((m) => {
              const id = uid();
              idMap.set(m.id, id);
              return { ...m, id };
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
              patch.maps = [...s.maps, { ...m, id: mapId, cols: clampInt(m.cols, 4, 80), rows: clampInt(m.rows, 4, 80) }];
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
      storage: createJSONStorage(() => (isPlayerView ? { getItem: () => null, setItem: () => {}, removeItem: () => {} } : localStorage)),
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
