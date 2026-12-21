import { useEffect, useRef } from "react";
import { useBattle } from "../state/store";
import { useUi, type Tool } from "../state/ui";
import { history, useEditor } from "../state/editor";
import { Icon } from "./Icon";

export const SHORTCUTS: { keys: string; what: string }[] = [
  { keys: "N", what: "Siguiente turno (o empezar el combate)" },
  { keys: "P", what: "Turno anterior" },
  { keys: "Ctrl + Z", what: "Deshacer el último cambio del combate" },
  { keys: "1 – 7", what: "Herramienta del mapa: mover, medir, áreas, objetos, editar, revelar, ocultar" },
  { keys: "+  −  0", what: "Acercar, alejar y ajustar el mapa 2D" },
  { keys: "V", what: "Cambiar entre mapa 3D y 2D" },
  { keys: "Esc", what: "Soltar la ficha elegida, cerrar un menú o salir de «Solo mapa»" },
  { keys: "Ctrl + K", what: "Buscar cualquier acción (paleta de comandos)" },
  { keys: "?", what: "Esta ayuda" },
];

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

/**
 * Atajos de teclado del DM. No actúan mientras se escribe en un campo ni con un diálogo abierto
 * (salvo Ctrl+K y «?»), y no pisan las flechas de la presentación.
 */
export function useShortcuts(o: { enabled: boolean; help: () => void; palette: () => void }) {
  const ref = useRef(o);
  ref.current = o;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { enabled, help, palette } = ref.current;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); palette(); return; }
      if (typing(e.target) || e.altKey) return;
      if (e.key === "?") { e.preventDefault(); help(); return; }
      if (!enabled || document.querySelector("dialog[open]")) return;
      const b = useBattle.getState(), ui = useUi.getState();
      const mod = e.ctrlKey || e.metaKey, kz = e.key.toLowerCase();
      if (mod && (kz === "z" || kz === "y")) {
        const am = b.maps.find((m) => m.id === b.activeMapId);
        if (ui.tool === "terrain" && am?.terrain) {   // editando el terreno, Ctrl+Z / Ctrl+Y (o Ctrl+Mayús+Z) deshacen y rehacen los trazos
          e.preventDefault();
          const redo = kz === "y" || e.shiftKey;
          const t = redo ? history.redo(am.id, am.terrain) : history.undo(am.id, am.terrain);
          if (t) b.setTerrain(am.id, t);
          return;
        }
      }
      if (mod && kz === "z" && !e.shiftKey) { e.preventDefault(); b.undo(); return; }
      if (e.ctrlKey || e.metaKey) return;
      const map = b.maps.find((m) => m.id === b.activeMapId);
      const k = e.key.toLowerCase();
      const ed = useEditor.getState();
      if (ui.tool === "terrain" && map?.terrain && ed.tool === "stamp" && (k === "r" || k === "f")) { e.preventDefault(); if (k === "r") ed.set({ rot: (ed.rot + 1) % 4 }); else ed.set({ mirror: !ed.mirror }); return; }   // maqueta: R gira, F hace espejo
      if (k === "n") { e.preventDefault(); b.nextTurn(); }
      else if (k === "p") { e.preventDefault(); b.prevTurn(); }
      else if (k === "v") { ui.set({ view: ui.view === "3d" ? "2d" : "3d" }); }
      else if (k === "escape") { if (ui.selectedId) ui.set({ selectedId: null }); }
      else if (ui.view === "2d" && (k === "+" || k === "=")) { ui.set({ zoom: ui.zoom * 1.25 }); }
      else if (ui.view === "2d" && (k === "-" || k === "_")) { ui.set({ zoom: ui.zoom / 1.25 }); }
      else if (ui.view === "2d" && k === "0") { ui.set({ zoom: 1, fitTick: ui.fitTick + 1 }); }
      else if (map && "1234567".includes(k) && k.length === 1) {
        const order: [Tool, boolean][] = [["move", true], ["measure", true], ["area", true], ["feature", true], ["terrain", !!map.terrain], ["reveal", map.fogEnabled], ["hide", map.fogEnabled]];
        const [tool, ok] = order[Number(k) - 1];
        if (ok) ui.set({ tool });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="shortcuts-dialog" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="dialog-head"><h2>Atajos de teclado</h2><button className="btn-icon" onClick={() => ref.current?.close()} aria-label="Cerrar"><Icon n="close" /></button></div>
      <dl className="shortcut-list">
        {SHORTCUTS.map((s) => <div key={s.keys}><dt>{s.keys.split(" ").map((k, i) => (k === "+" || k === "–" || k === "") ? <span key={i}> {k} </span> : <kbd key={i}>{k}</kbd>)}</dt><dd>{s.what}</dd></div>)}
      </dl>
    </dialog>
  );
}
