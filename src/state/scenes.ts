import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useBattle } from "./store";
import { deleteImage } from "./images";
import type { Narration, Scene } from "./types";
import { animOf, animProp } from "./sceneAnim";

export const MAX_SCENES = 100;
const uid = () => Math.random().toString(36).slice(2, 10);

const clean = (s: string, max: number) => s.slice(0, max);

/** Nombre por defecto de una escena: su título, o el principio del texto, o «Escena». */
export function defaultSceneName(n: Narration): string {
  return (n.title.trim() || n.text.trim().split("\n")[0] || "Escena").slice(0, 80);
}

/** ¿La narración actual es exactamente esta escena? (si el DM la ha tocado después, ya no lo es) */
export const matchesScene = (scene: Scene | undefined, n: Narration) => !!scene && scene.title === n.title && scene.text === n.text && (scene.imageKey ?? null) === (n.imageKey ?? null) && animOf(scene) === animOf(n);

const img = (n: Narration) => ({ ...(n.imageKey ? { imageKey: n.imageKey } : {}), ...animProp(n.anim) });

const withoutImage = (sc: Scene): Scene => { const { imageKey: _i, anim: _a, ...rest } = sc; void _i; void _a; return rest; };

/** Borra la imagen de una escena si ya no la usa nada: ni la narración actual ni ninguna escena guardada. */
export function releaseSceneImage(key: string | null | undefined) {
  if (!key) return;
  if (useBattle.getState().narration.imageKey === key) return;
  if (useScenes.getState().scenes.some((s) => s.imageKey === key)) return;
  void deleteImage(key);
}

interface SceneState {
  scenes: Scene[];
  /** Última escena mostrada o guardada: de ahí parte «anterior / siguiente». */
  currentId: string | null;
  add(name: string, n: Narration): string | null;
  /** Sobrescribe el contenido de una escena con la narración actual. */
  update(id: string, n: Narration): void;
  rename(id: string, name: string): void;
  remove(id: string): void;
  move(id: string, delta: -1 | 1): void;
  /** Copia la escena a la narración actual y la marca como actual. */
  show(id: string): void;
  /** Pasa a la escena anterior/siguiente (sin dar la vuelta). Devuelve false si no hay a dónde ir. */
  step(delta: -1 | 1): boolean;
  addMany(list: Omit<Scene, "id">[]): { added: number; skipped: number };
}

export const useScenes = create<SceneState>()(
  persist(
    (set, get) => ({
      scenes: [],
      currentId: null,
      add: (name, n) => {
        if (get().scenes.length >= MAX_SCENES) return null;
        const id = uid();
        set((s) => ({ scenes: [...s.scenes, { id, name: clean(name.trim() || defaultSceneName(n), 80), title: clean(n.title, 200), text: clean(n.text, 5000), ...img(n) }], currentId: id }));
        return id;
      },
      update: (id, n) => set((s) => ({ scenes: s.scenes.map((x) => (x.id === id ? { ...withoutImage(x), title: clean(n.title, 200), text: clean(n.text, 5000), ...img(n) } : x)), currentId: id })),
      rename: (id, name) => set((s) => ({ scenes: s.scenes.map((x) => (x.id === id ? { ...x, name: clean(name.trim() || x.name, 80) } : x)) })),
      remove: (id) => {
        const gone = get().scenes.find((x) => x.id === id);
        set((s) => ({ scenes: s.scenes.filter((x) => x.id !== id), currentId: s.currentId === id ? null : s.currentId }));
        releaseSceneImage(gone?.imageKey);
      },
      move: (id, delta) => set((s) => {
        const i = s.scenes.findIndex((x) => x.id === id);
        const j = i + delta;
        if (i < 0 || j < 0 || j >= s.scenes.length) return {};
        const scenes = [...s.scenes];
        [scenes[i], scenes[j]] = [scenes[j], scenes[i]];
        return { scenes };
      }),
      show: (id) => {
        const scene = get().scenes.find((x) => x.id === id);
        if (!scene) return;
        useBattle.getState().setNarration({ title: scene.title, text: scene.text, ...(scene.imageKey ? { imageKey: scene.imageKey } : {}), ...animProp(scene.anim) });
        set({ currentId: id });
      },
      step: (delta) => {
        const { scenes, currentId } = get();
        if (scenes.length === 0) return false;
        const i = scenes.findIndex((x) => x.id === currentId);
        // Sin escena actual, «siguiente» empieza por la primera y «anterior» por la última.
        const j = i < 0 ? (delta === 1 ? 0 : scenes.length - 1) : i + delta;
        if (j < 0 || j >= scenes.length) return false;
        get().show(scenes[j].id);
        return true;
      },
      addMany: (list) => {
        const room = Math.max(0, MAX_SCENES - get().scenes.length);
        const take = list.slice(0, room).map((x) => ({ ...x, id: uid() }));
        if (take.length > 0) set((s) => ({ scenes: [...s.scenes, ...take] }));
        return { added: take.length, skipped: list.length - take.length };
      },
    }),
    { name: "dfd-scenes-v1", version: 1 },
  ),
);
