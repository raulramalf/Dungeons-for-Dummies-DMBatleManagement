import { useEffect, useRef } from "react";
import type { Section } from "../state/sheet";
import { Icon } from "./Icon";

/** Ataques, rasgos, reacciones… de un combatiente, como secciones plegables. Es texto plano, nunca HTML. */
export function SheetView({ sheet, open = false }: { sheet?: Section[]; open?: boolean }) {
  if (!sheet?.length) return null;
  return (
    <div className="sheet">
      {sheet.map((s, i) => (
        <details key={i} open={open || /acciones|ataques/i.test(s.t) && i < 2}>
          <summary>{s.t}</summary>
          <p>{s.x}</p>
        </details>
      ))}
    </div>
  );
}

/** Ficha de cualquier combatiente, a demanda, sin cambiar el turno. */
export function SheetDialog({ name, sheet, onClose }: { name: string; sheet: Section[]; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);
  return (
    <dialog ref={dlg} className="data-dialog" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="panel-title">{name}</h2>
          <button className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
        </header>
        <SheetView sheet={sheet} open />
      </div>
    </dialog>
  );
}
