import { useEffect, useRef, useState } from "react";
import { useBattle } from "../state/store";
import { buildEncounter, instantiate, useEncounters, type Encounter, type InitiativeLoad } from "../state/encounters";
import { Icon } from "./Icon";

type Msg = { kind: "ok" | "error"; text: string } | null;

const KIND_ICON = { pc: "shield", ally: "ally", enemy: "skull" } as const;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const when = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

export function EncounterDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);
  const encounters = useEncounters((s) => s.encounters);
  const [msg, setMsg] = useState<Msg>(null);

  return (
    <dialog ref={dlg} className="data-dialog web-dialog" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="panel-title">Encuentros guardados</h2>
          <button className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
        </header>

        <section>
          <h3 className="dialog-sub">Cargar</h3>
          {encounters.length === 0
            ? <p className="empty">Aún no hay encuentros guardados. Prepara uno en la batalla y guárdalo abajo.</p>
            : <ul className="pick-list tall">{encounters.map((e) => <EncounterRow key={e.id} enc={e} onDone={setMsg} />)}</ul>}
        </section>

        <SaveForm onDone={setMsg} />
        {msg && <p role={msg.kind === "error" ? "alert" : "status"} className={msg.kind === "error" ? "error" : "ok-msg"}>{msg.text}</p>}
      </div>
    </dialog>
  );
}

function EncounterRow({ enc, onDone }: { enc: Encounter; onDone: (m: Msg) => void }) {
  const [init, setInit] = useState<InitiativeLoad>("keep");
  const [withMap, setWithMap] = useState(true);
  const rename = useEncounters((s) => s.rename);
  const remove = useEncounters((s) => s.remove);

  const load = () => {
    const names = useBattle.getState().combatants.map((c) => c.name);
    const inst = instantiate(enc, names, { initiative: init, withMap: withMap && !!enc.map });
    useBattle.getState().addEncounter(inst, enc.name);
    onDone({ kind: "ok", text: `«${enc.name}» cargado: ${plural(inst.combatants.length, "combatiente", "combatientes")}${inst.map ? ` y el mapa «${inst.map.name}»` : ""}. Puedes deshacerlo con ↶.` });
  };
  const ren = () => {
    const n = prompt("Nuevo nombre del encuentro", enc.name);
    if (n !== null && n.trim()) rename(enc.id, n);
  };
  const del = () => { if (confirm(`¿Borrar el encuentro «${enc.name}»? No se puede deshacer.`)) remove(enc.id); };

  const count = (k: "pc" | "ally" | "enemy") => enc.combatants.filter((c) => c.kind === k).length;
  const summary = [["pc", "PJ"], ["ally", "aliados"], ["enemy", "enemigos"]].map(([k, l]) => [count(k as "pc"), l] as const).filter(([n]) => n > 0).map(([n, l]) => `${n} ${l}`).join(", ");

  return (
    <li className="pick-row enc-row">
      <span className="pick-main"><span><strong>{enc.name}</strong></span>
        <small>{summary} · {enc.combatants.map((c) => c.name).slice(0, 4).join(", ")}{enc.combatants.length > 4 ? "…" : ""}{enc.map ? ` · mapa «${enc.map.name}»` : ""} · {when(enc.savedAt)}</small></span>
      <div className="enc-actions">
        <select value={init} onChange={(e) => setInit(e.target.value as InitiativeLoad)} aria-label={`Iniciativa de ${enc.name}`}>
          <option value="keep">Iniciativa guardada</option>
          <option value="roll">Tirar d20</option>
        </select>
        {enc.map && <label className="toggle"><input type="checkbox" checked={withMap} onChange={(e) => setWithMap(e.target.checked)} />Con mapa</label>}
        <button className="btn btn-primary" onClick={load}>Cargar</button>
        <button className="btn" onClick={ren} aria-label={`Renombrar ${enc.name}`}><Icon n="edit" /></button>
        <button className="btn btn-danger" onClick={del} aria-label={`Borrar ${enc.name}`}><Icon n="trash" /></button>
      </div>
    </li>
  );
}

function SaveForm({ onDone }: { onDone: (m: Msg) => void }) {
  const combatants = useBattle((s) => s.combatants);
  const hasMap = useBattle((s) => s.maps.some((m) => m.id === s.activeMapId));
  const mapName = useBattle((s) => s.maps.find((m) => m.id === s.activeMapId)?.name);
  const save = useEncounters((s) => s.save);
  const [name, setName] = useState("");
  // Por defecto se guardan los enemigos y aliados: los PJ suelen cambiar de una sesión a otra.
  const [off, setOff] = useState<Set<string>>(() => new Set(useBattle.getState().combatants.filter((c) => c.kind === "pc").map((c) => c.id)));
  const [withMap, setWithMap] = useState(true);

  if (combatants.length === 0) return <section><h3 className="dialog-sub">Guardar el combate actual</h3><p className="empty">No hay combatientes que guardar.</p></section>;

  const chosen = combatants.filter((c) => !off.has(c.id));
  const go = () => {
    if (chosen.length === 0) { onDone({ kind: "error", text: "Elige al menos un combatiente." }); return; }
    const enc = buildEncounter(name || "Encuentro", useBattle.getState(), chosen.map((c) => c.id), withMap && hasMap);
    save(enc);
    setName("");
    onDone({ kind: "ok", text: `Guardado «${enc.name}» (${plural(enc.combatants.length, "combatiente", "combatientes")}${enc.map ? " y su mapa" : ""}), con los PG al máximo.` });
  };

  return (
    <section className="web-form">
      <h3 className="dialog-sub">Guardar el combate actual</h3>
      <label>Nombre
        <input className="full" maxLength={60} placeholder="Emboscada de goblins" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <ul className="pick-list">
        {combatants.map((c) => (
          <li key={c.id} className="pick-row">
            <label className="pick-main check">
              <input type="checkbox" checked={!off.has(c.id)} onChange={(e) => { const n = new Set(off); if (e.target.checked) n.delete(c.id); else n.add(c.id); setOff(n); }} />
              <span><strong><Icon n={KIND_ICON[c.kind]} size={15} /> {c.name}</strong><small>{c.maxHp} PG · CA {c.ac}</small></span>
            </label>
          </li>
        ))}
      </ul>
      {hasMap && (
        <label className="toggle"><input type="checkbox" checked={withMap} onChange={(e) => setWithMap(e.target.checked)} />
          Incluir el mapa «{mapName}» (fichas, niebla y áreas)</label>
      )}
      <button className="btn btn-primary" onClick={go} disabled={chosen.length === 0}>Guardar encuentro</button>
    </section>
  );
}
