import { useEffect, useRef, useState } from "react";
import { useBattle } from "../state/store";
import { ImportError, MAX_FILE_BYTES, parseImport, type Parsed, type Scope } from "../state/transfer";
import { applyImport, exportToFile, type ImportMode } from "../state/transferIO";
import { useEncounters } from "../state/encounters";
import { useScenes } from "../state/scenes";
import { Icon } from "./Icon";

type Mode = ImportMode;

const SCOPES: { id: Scope; label: string; help: string }[] = [
  { id: "all", label: "Todo", help: "Batalla, mapas, fichas, niebla, plantillas, encuentros y escenas guardados e imágenes." },
  { id: "maps", label: "Solo mapas", help: "Mapas con su niebla y escala, para reutilizarlos en otra batalla." },
  { id: "battle", label: "Solo batalla", help: "Combatientes, turno, narración y registro (sin mapas)." },
  { id: "encounters", label: "Solo encuentros", help: "Tus encuentros guardados (biblioteca), con sus mapas e imágenes, para llevarlos a otro dispositivo." },
  { id: "scenes", label: "Solo escenas", help: "Tus escenas de narración guardadas (escenas)." },
];

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;

export function DataDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const state = useBattle();
  const savedEncounters = useEncounters((s) => s.encounters.length);
  const savedScenes = useScenes((s) => s.scenes.length);
  const [withEnc, setWithEnc] = useState(true);
  const [scope, setScope] = useState<Scope>("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [parsed, setParsed] = useState<{ name: string; value: Parsed } | null>(null);
  const [mode, setMode] = useState<Mode>("replace-all");

  useEffect(() => { dlg.current?.showModal(); }, []);

  const doExport = async () => {
    setBusy(true); setMessage(null);
    try {
      const { name, bytes } = await exportToFile(scope);
      setMessage({ kind: "ok", text: `Descargado «${name}» (${mb(bytes)}).` });
    } catch {
      setMessage({ kind: "error", text: "No se pudo exportar." });
    } finally { setBusy(false); }
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMessage(null); setParsed(null);
    if (file.size > MAX_FILE_BYTES) { setMessage({ kind: "error", text: "El archivo es demasiado grande." }); return; }
    setBusy(true);
    try {
      const value = parseImport(await file.text());
      const { battle, maps } = value.data;
      setMode(battle && maps ? "replace-all" : battle ? "replace-battle" : maps ? "add-maps" : "none");
      setWithEnc(true);
      setParsed({ name: file.name, value });
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof ImportError ? err.message : "No se pudo leer el archivo." });
    } finally { setBusy(false); }
  };

  const doImport = async () => {
    if (!parsed) return;
    const replaces = mode === "replace-all" || mode === "replace-battle";
    if (replaces && !confirm("Esto sustituye la batalla actual y no se puede deshacer. ¿Continuar?")) return;
    setBusy(true);
    try {
      const r = await applyImport(parsed.value, mode, withEnc);
      const part = (x: { added: number; skipped: number }, one: string, many: string) =>
        x.added > 0 || x.skipped > 0 ? ` ${x.added} ${x.added === 1 ? one : many}${x.skipped > 0 ? ` (${x.skipped} no caben: el límite es 100)` : ""}.` : "";
      const extra = part(r.encounters, "encuentro añadido", "encuentros añadidos") + part(r.scenes, "escena añadida", "escenas añadidas");
      setMessage({ kind: "ok", text: `Importación completada.${extra}` });
      setParsed(null);
    } catch {
      setMessage({ kind: "error", text: "No se pudo importar: falló el guardado de las imágenes." });
    } finally { setBusy(false); }
  };

  const sum = parsed?.value.summary;
  const hasBattle = !!parsed?.value.data.battle;
  const hasMaps = !!parsed?.value.data.maps;
  const nEnc = sum?.encounters ?? 0, nScn = sum?.scenes ?? 0;
  const hasEnc = nEnc + nScn > 0;
  const empty = state.combatants.length === 0 && state.maps.length === 0 && savedEncounters === 0 && savedScenes === 0;
  const scopeEmpty = scope === "scenes" ? savedScenes === 0 : scope === "encounters" ? savedEncounters === 0 : scope === "all" ? empty : scope === "maps" ? state.maps.length === 0 : state.combatants.length === 0;

  return (
    <dialog ref={dlg} className="data-dialog" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="panel-title">Datos: exportar e importar</h2>
          <button className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
        </header>

        <section>
          <h3 className="dialog-sub">Exportar</h3>
          <div className="radio-list" role="radiogroup" aria-label="Qué exportar">
            {SCOPES.map((o) => (
              <label key={o.id} className={`radio ${scope === o.id ? "on" : ""}`}>
                <input type="radio" name="scope" checked={scope === o.id} onChange={() => setScope(o.id)} />
                <span><strong>{o.label}</strong><small>{o.help}</small></span>
              </label>
            ))}
          </div>
          <button className="btn btn-primary" onClick={doExport} disabled={busy || scopeEmpty}><Icon n="download" /> Descargar archivo</button>
          {scopeEmpty && <span className="hint"> No hay nada de esto que exportar todavía.</span>}
        </section>

        <section>
          <h3 className="dialog-sub">Importar</h3>
          <p className="hint">Elige un archivo <code>.dfd.json</code> exportado desde esta app. Se revisa antes de aplicar nada.</p>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={onFile} />
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}><Icon n="upload" /> Elegir archivo…</button>

          {parsed && sum && (
            <div className="import-preview">
              <p><strong>{parsed.name}</strong></p>
              <ul className="summary">
                {hasBattle && <li>{sum.combatants} combatiente{sum.combatants === 1 ? "" : "s"}</li>}
                {hasMaps && <li>{sum.maps} mapa{sum.maps === 1 ? "" : "s"}</li>}
                {sum.tokens > 0 && <li>{sum.tokens} ficha{sum.tokens === 1 ? "" : "s"}</li>}
                {sum.templates > 0 && <li>{sum.templates} plantilla{sum.templates === 1 ? "" : "s"}</li>}
                {nEnc > 0 && <li>{nEnc} encuentro{nEnc === 1 ? "" : "s"} guardado{nEnc === 1 ? "" : "s"}</li>}
                {nScn > 0 && <li>{nScn} escena{nScn === 1 ? "" : "s"} de narración</li>}
                {sum.images > 0 && <li>{sum.images} {sum.images === 1 ? "imagen" : "imágenes"}</li>}
              </ul>
              <div className="radio-list" role="radiogroup" aria-label="Cómo importar">
                {hasBattle && hasMaps && (
                  <>
                    <label className={`radio ${mode === "replace-all" ? "on" : ""}`}>
                      <input type="radio" name="mode" checked={mode === "replace-all"} onChange={() => setMode("replace-all")} />
                      <span><strong>Reemplazar todo</strong><small>Sustituye la batalla y los mapas actuales por los del archivo.</small></span>
                    </label>
                    <label className={`radio ${mode === "add-maps" ? "on" : ""}`}>
                      <input type="radio" name="mode" checked={mode === "add-maps"} onChange={() => setMode("add-maps")} />
                      <span><strong>Solo añadir los mapas</strong><small>Mantiene tu batalla y suma los mapas del archivo a los que ya tienes.</small></span>
                    </label>
                  </>
                )}
                {hasBattle && !hasMaps && (
                  <label className="radio on">
                    <input type="radio" name="mode" checked readOnly />
                    <span><strong>Reemplazar la batalla</strong><small>Conserva tus mapas actuales; las fichas y plantillas se vacían.</small></span>
                  </label>
                )}
                {!hasBattle && hasMaps && (
                  <label className="radio on">
                    <input type="radio" name="mode" checked readOnly />
                    <span><strong>Añadir los mapas</strong><small>Se suman a los que ya tienes; tu batalla no cambia.</small></span>
                  </label>
                )}
                {mode === "none" && (
                  <label className="radio on">
                    <input type="radio" name="mode" checked readOnly />
                    <span><strong>Añadir lo guardado</strong><small>Se suma a tus encuentros y escenas guardados; no cambia nada más.</small></span>
                  </label>
                )}
              </div>
              {hasEnc && mode !== "none" && (
                <label className="toggle"><input type="checkbox" checked={withEnc} onChange={(e) => setWithEnc(e.target.checked)} />
                  Añadir también {[nEnc > 0 && `${nEnc} ${nEnc === 1 ? "encuentro" : "encuentros"}`, nScn > 0 && `${nScn} ${nScn === 1 ? "escena" : "escenas"}`].filter(Boolean).join(" y ")} guardados (se suman a los tuyos, no los sustituyen)</label>
              )}
              <button className={`btn ${mode === "add-maps" || mode === "none" ? "btn-primary" : "btn-danger"}`} onClick={doImport} disabled={busy}>
                {mode === "add-maps" ? "Añadir" : mode === "none" ? "Añadir" : "Reemplazar e importar"}
              </button>
            </div>
          )}
        </section>

        {message && <p role={message.kind === "error" ? "alert" : "status"} className={message.kind === "error" ? "error" : "ok-msg"}>{message.text}</p>}
        {busy && <p className="hint" role="status">Procesando…</p>}
      </div>
    </dialog>
  );
}
