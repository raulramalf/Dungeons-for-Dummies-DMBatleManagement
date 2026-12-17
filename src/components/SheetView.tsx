import { useEffect, useRef, useState } from "react";
import { useBattle } from "../state/store";
import { tokenize } from "../state/dice";
import { useRolls } from "../state/rolls";
import { MAX_SECTIONS, MAX_TEXT, MAX_TITLE, cleanSheet, type Section } from "../state/sheet";
import { Icon } from "./Icon";

/** Ataques, rasgos, reacciones… de un combatiente, como secciones plegables. Es texto plano, nunca HTML. */
export function SheetView({ sheet, open = false, who = "", onAttack }: { sheet?: Section[]; open?: boolean; who?: string; onAttack?: (section: string) => void }) {
  if (!sheet?.length) return null;
  return (
    <div className="sheet">
      {sheet.map((s, i) => (
        <details key={i} open={open || /caracter|salvaci|habilidad|combate|acciones|ataques/i.test(s.t)}>
          <summary>{s.t}</summary>
          <DiceText text={s.x} who={who} onAttack={onAttack && (() => onAttack(s.t))} />
        </details>
      ))}
    </div>
  );
}

/** Texto con las tiradas («+5», «2d8+4») convertidas en botones que tiran el dado. */
export function DiceText({ text, who, onAttack }: { text: string; who: string; onAttack?: () => void }) {
  const roll = useRolls((s) => s.roll);
  return (
    <p>
      {tokenize(text).map((seg, i) => seg.roll ? (
        <button key={i} className={`dice-btn ${seg.roll.kind}`} onClick={() => { roll(who, seg.roll!); if (seg.roll!.kind === "attack") onAttack?.(); }}
          title={seg.roll.kind === "attack" ? "Tirar el ataque (d20)" : seg.roll.kind === "check" ? `Tirar ${seg.roll.label ?? "la habilidad"} (d20)` : "Tirar el daño"}>
          <Icon n="d20" size={13} /> {seg.text.trim()}
        </button>
      ) : <span key={i}>{seg.text}</span>)}
    </p>
  );
}

const QUICK = ["Ataques", "Acciones", "Rasgos", "Reacciones", "Conjuros", "Notas"];

/** Editor de las secciones: título y texto libres, con orden y borrado. */
function SheetEditor({ value, onChange }: { value: Section[]; onChange: (s: Section[]) => void }) {
  const set = (i: number, p: Partial<Section>) => onChange(value.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= value.length) return; const n = [...value]; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  const add = (t: string) => value.length < MAX_SECTIONS && onChange([...value, { t, x: "" }]);
  return (
    <div className="sheet-edit">
      {value.length === 0 && <p className="hint">Aún no hay nada. Añade una sección: ataques, rasgos, reacciones, notas…</p>}
      {value.map((s, i) => (
        <div key={i} className="sheet-sec">
          <div className="sheet-sec-head">
            <input className="full" value={s.t} maxLength={MAX_TITLE} placeholder="Título" aria-label="Título de la sección" onChange={(e) => set(i, { t: e.target.value })} />
            <button className="btn-icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir"><Icon n="up" /></button>
            <button className="btn-icon" onClick={() => move(i, 1)} disabled={i === value.length - 1} aria-label="Bajar"><Icon n="down" /></button>
            <button className="btn-icon" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Quitar sección"><Icon n="trash" /></button>
          </div>
          <textarea className="full" rows={4} value={s.x} maxLength={MAX_TEXT} placeholder="Texto de la sección" aria-label={`Texto de ${s.t || "la sección"}`} onChange={(e) => set(i, { x: e.target.value })} />
        </div>
      ))}
      {value.length < MAX_SECTIONS && (
        <div className="chips" role="group" aria-label="Añadir sección">
          {QUICK.map((q) => <button key={q} className="chip" onClick={() => add(q)}><Icon n="plus" size={14} /> {q}</button>)}
          <button className="chip" onClick={() => add("")}><Icon n="plus" size={14} /> Otra…</button>
        </div>
      )}
    </div>
  );
}

/** Ficha de cualquier combatiente, a demanda y sin cambiar el turno. Se puede editar a mano. */
export function SheetDialog({ id, onClose, edit = false }: { id: string; onClose: () => void; edit?: boolean }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const c = useBattle((s) => s.combatants.find((x) => x.id === id));
  const setSheet = useBattle((s) => s.setSheet);
  const [editing, setEditing] = useState(edit || !c?.sheet?.length);
  const [draft, setDraft] = useState<Section[]>(() => (c?.sheet ?? []).map((s) => ({ ...s })));
  useEffect(() => { dlg.current?.showModal(); }, []);
  if (!c) return null;
  const save = () => { setSheet(id, draft); setEditing(false); if (!cleanSheet(draft).length) dlg.current?.close(); };
  const dirty = JSON.stringify(cleanSheet(draft)) !== JSON.stringify(c.sheet ?? []);
  return (
    <dialog ref={dlg} className="data-dialog" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="panel-title">{c.name}{editing ? " · editar ficha" : ""}</h2>
          <button className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
        </header>
        {editing ? (
          <>
            <SheetEditor value={draft} onChange={setDraft} />
            <div className="dialog-actions">
              <button className="btn btn-primary" onClick={save} disabled={!dirty}>Guardar</button>
              <button className="btn" onClick={() => { setDraft((c.sheet ?? []).map((s) => ({ ...s }))); if (c.sheet?.length) setEditing(false); else dlg.current?.close(); }}>Cancelar</button>
            </div>
          </>
        ) : (
          <>
            <SheetView sheet={c.sheet} open who={c.name} />
            <div className="dialog-actions"><button className="btn" onClick={() => { setDraft((c.sheet ?? []).map((s) => ({ ...s }))); setEditing(true); }}><Icon n="edit" size={16} /> Editar ficha</button></div>
          </>
        )}
      </div>
    </dialog>
  );
}
