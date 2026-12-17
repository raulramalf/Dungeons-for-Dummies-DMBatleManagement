import type { PersistStorage, StorageValue } from "zustand/middleware";

/**
 * Almacenamiento para `persist` que no bloquea la interfaz: cada cambio del estado solo apunta «hay que guardar» y
 * la copia (pasar todo a texto y escribirla en localStorage) se hace una vez, cuando la app lleva un momento quieta.
 * Antes se copiaba la batalla entera en cada clic, en cada turno y en cada paso de una ficha: con mapas, niebla y
 * fichas largas eran decenas de milisegundos por cambio. Al cerrar o esconder la pestaña se guarda al instante.
 */
export function deferredStorage<S>(store: () => Storage | null, delay = 700): PersistStorage<S> {
  let pending: { name: string; value: StorageValue<S> } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    const p = pending; pending = null;
    if (!p) return;
    try { store()?.setItem(p.name, JSON.stringify(p.value)); } catch { /* sin espacio o sin almacenamiento: se reintenta en el siguiente cambio */ }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  }

  return {
    getItem: (name) => {
      if (pending?.name === name) return pending.value;
      try { const raw = store()?.getItem(name); return raw ? (JSON.parse(raw) as StorageValue<S>) : null; } catch { return null; }
    },
    setItem: (name, value) => {
      pending = { name, value };
      if (!timer) timer = setTimeout(flush, delay);
    },
    removeItem: (name) => {
      if (pending?.name === name) pending = null;
      try { store()?.removeItem(name); } catch { /* nada */ }
    },
  };
}

