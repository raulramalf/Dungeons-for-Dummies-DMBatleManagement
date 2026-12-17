import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useBattle } from "../state/store";
import { useUi } from "../state/ui";
import { Icon } from "./Icon";
import { useMenus, type MenuActions } from "./MenuBar";

interface Cmd { id: string; group: string; label: string; hint?: string; icon?: string; checked?: boolean; run: () => void }

const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Paleta de comandos (Ctrl+K): escribe y encuentra cualquier acción de los menús, un combatiente (para ver
 * su ficha) o un mapa (para cambiar a él). ↑ ↓ para moverse, Intro para ejecutar, Esc para cerrar.
 */
export function CommandPalette({ a, onClose }: { a: MenuActions; onClose: () => void }) {
  const menus = useMenus(a);
  const { combatants, maps, activeMapId, setActiveMap } = useBattle(useShallow((s) => ({ combatants: s.combatants, maps: s.maps, activeMapId: s.activeMapId, setActiveMap: s.setActiveMap })));
  const [q, setQ] = useState("");
  const [cur, setCur] = useState(0);
  const dlg = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);

  const all = useMemo<Cmd[]>(() => {
    const out: Cmd[] = [];
    menus.forEach((m) => m.items.forEach((it, i) => {
      if ("sep" in it || "head" in it || it.disabled) return;
      out.push({ id: `${m.id}-${i}`, group: m.label, label: it.label, hint: it.hint, icon: it.icon, checked: it.checked, run: it.run });
    }));
    combatants.forEach((c) => out.push({ id: `c-${c.id}`, group: "Combatientes", label: `Ver la ficha de ${c.revealed ? c.name : "???"}`, hint: `${c.hp}/${c.maxHp} PV · CA ${c.ac}`, icon: c.kind === "enemy" ? "skull" : c.kind === "ally" ? "ally" : "shield", run: () => useUi.getState().set({ selectedId: c.id }) }));
    maps.filter((m) => m.id !== activeMapId && !m.shelved).forEach((m) => out.push({ id: `m-${m.id}`, group: "Mapas", label: `Ir al mapa «${m.name}»`, icon: "map", run: () => setActiveMap(m.id) }));
    return out;
  }, [menus, combatants, maps, activeMapId, setActiveMap]);

  const shown = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return all.filter((c) => { const hay = norm(`${c.group} ${c.label} ${c.hint ?? ""}`); return words.every((w) => hay.includes(w)); }).slice(0, 60);
  }, [all, q]);
  useEffect(() => { setCur(0); }, [q]);
  useEffect(() => { list.current?.children[cur]?.scrollIntoView({ block: "nearest" }); }, [cur]);

  const run = (c?: Cmd) => { if (!c) return; dlg.current?.close(); window.setTimeout(c.run, 0); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setCur((i) => Math.min(shown.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setCur((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); run(shown[cur]); }
  };

  return (
    <dialog ref={dlg} className="palette" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="palette-search">
        <Icon n="target" size={18} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Busca una acción, un combatiente o un mapa…" aria-label="Buscar" role="combobox" aria-expanded aria-controls="palette-list" />
        <kbd>Esc</kbd>
      </div>
      <ul id="palette-list" className="palette-list" role="listbox" ref={list}>
        {shown.length === 0 && <li className="palette-empty">Nada coincide con «{q}».</li>}
        {shown.map((c, i) => (
          <li key={c.id} role="option" aria-selected={i === cur} className={i === cur ? "on" : ""} onMouseMove={() => setCur(i)} onClick={() => run(c)}>
            <span className="pl-ic">{c.icon ? <Icon n={c.icon} size={16} /> : null}</span>
            <span className="pl-lbl">{c.label}{c.hint && <small>{c.hint}</small>}</span>
            {c.checked !== undefined && <span className="pl-state">{c.checked ? "activado" : ""}</span>}
            <span className="pl-group">{c.group}</span>
          </li>
        ))}
      </ul>
      <p className="palette-foot"><kbd>↑</kbd><kbd>↓</kbd> moverse · <kbd>Intro</kbd> ejecutar · <kbd>Ctrl</kbd>+<kbd>K</kbd> abrir en cualquier momento</p>
    </dialog>
  );
}
