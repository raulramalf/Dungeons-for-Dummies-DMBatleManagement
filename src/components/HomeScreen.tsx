import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError } from "../api/client";
import { isConnected, login, logout, useWeb } from "../api/connection";
import { DEFAULT_WEB, normalizeBaseUrl } from "../api/url";
import {
  createFolder, deleteFolder, deleteItem, fetchLibrary, fmtBytes, ITEM_KINDS, KIND_LABEL, openItem, saveItem, updateFolder, updateItem,
  type ItemKind, type LibItem, type Library,
} from "../api/library";
import { nothingToSave, packItem, unpackItem } from "../state/libraryIO";
import { useShallow } from "zustand/react/shallow";
import { useBattle } from "../state/store";
import { Icon } from "./Icon";

const errText = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Ocurrió un error inesperado.");
const KIND_ICON: Record<ItemKind, string> = { partida: "swords", mapa: "map", encuentros: "book", escenas: "film" };
const SKIP_KEY = "dfd-home-skip";
export const homeOnStart = () => localStorage.getItem(SKIP_KEY) !== "1";

type Msg = { kind: "ok" | "error"; text: string } | null;
/** «all» = todo; «none» = sin carpeta; número = esa carpeta. */
type Sel = "all" | "none" | number;

/** Pantalla de entrada: iniciar sesión con la cuenta de Dungeons for Dummies y la biblioteca con carpetas. */
export function HomeScreen({ onEnter }: { onEnter: () => void }) {
  const web = useWeb();
  const connected = isConnected(web);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onEnter(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onEnter]);

  return (
    <div className="home" role="dialog" aria-modal="true" aria-labelledby="home-h">
      <div className="home-inner">
        <header className="home-head">
          <div className="home-brand">
            <Icon n="d20" size={30} />
            <div><h1 id="home-h">Gestor de batalla</h1><p>Dungeons for Dummies</p></div>
          </div>
          <div className="home-head-actions">
            {connected && <span className="home-user"><Icon n="ally" size={16} /> {web.usuario}</span>}
            {connected && <button className="btn" onClick={() => void logout()}>Cerrar sesión</button>}
            <button className="btn btn-primary" onClick={onEnter}>Ir a la batalla <Icon n="next" /></button>
          </div>
        </header>
        {connected ? <LibraryView onEnter={onEnter} /> : <LoginView onEnter={onEnter} />}
        <label className="home-skip">
          <input type="checkbox" defaultChecked={!homeOnStart()} onChange={(e) => localStorage.setItem(SKIP_KEY, e.target.checked ? "1" : "0")} />
          No mostrar esta pantalla al abrir la app (se abre desde <strong>Archivo → Inicio y biblioteca</strong>)
        </label>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ entrar

function LoginView({ onEnter }: { onEnter: () => void }) {
  const web = useWeb();
  const [url, setUrl] = useState(web.baseUrl || DEFAULT_WEB);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const counts = useBattle(useShallow((s) => ({ c: s.combatants.length, m: s.maps.length })));
  const hasBattle = counts.c > 0 || counts.m > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const base = normalizeBaseUrl(url);
    if (!base) { setMsg({ kind: "error", text: "La dirección de la web no es válida (usa https://)." }); return; }
    setBusy(true); setMsg(null);
    try { await login(base, email.trim(), password); setPassword(""); }
    catch (err) { setMsg({ kind: "error", text: errText(err) }); }
    finally { setBusy(false); }
  };

  return (
    <div className="home-login">
      <form className="home-card home-form" onSubmit={submit}>
        <h2><Icon n="link" /> Entra con tu cuenta</h2>
        <p className="hint">Usa el correo y la contraseña de <strong>Dungeons for Dummies</strong>. Tendrás tus carpetas con partidas, mapas, encuentros y escenas en cualquier dispositivo, y podrás importar tus personajes, enemigos y campañas.</p>
        <label>Correo<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <details className="home-url">
          <summary>Dirección de la web</summary>
          <input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Dirección de la web" />
        </details>
        {msg && <p className={`msg ${msg.kind}`} role="alert">{msg.text}</p>}
        <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? "Entrando…" : "Iniciar sesión"}</button>
        <p className="hint">La contraseña no se guarda: la app recibe un permiso de la web que caduca y que puedes cerrar con «Cerrar sesión».</p>
      </form>
      <div className="home-card home-offline">
        <h2><Icon n="hand" /> Sin cuenta</h2>
        <p className="hint">Todo funciona sin iniciar sesión, pero lo guardado se queda solo en este dispositivo.</p>
        <button className="btn btn-lg" onClick={onEnter}>
          <Icon n="swords" /> {hasBattle ? `Seguir con la batalla (${counts.c} ${counts.c === 1 ? "combatiente" : "combatientes"} · ${counts.m} ${counts.m === 1 ? "mapa" : "mapas"})` : "Empezar una batalla"}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ biblioteca

function LibraryView({ onEnter }: { onEnter: () => void }) {
  const [lib, setLib] = useState<Library | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel>("all");
  const [kind, setKind] = useState<ItemKind | "all">("all");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newFolder, setNewFolder] = useState<{ nombre: string; campana: string } | null>(null);
  const [saving, setSaving] = useState<{ tipo: ItemKind; nombre: string; mapId: string | null } | null>(null);
  const maps = useBattle((s) => s.maps);
  const activeMapId = useBattle((s) => s.activeMapId);

  const reload = useCallback(async () => {
    try { setLib(await fetchLibrary()); setLoadErr(null); } catch (e) { setLoadErr(errText(e)); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const folderId = typeof sel === "number" ? sel : null;
  const folder = lib?.carpetas.find((c) => c.id === folderId) ?? null;
  const items = useMemo(() => (lib?.elementos ?? []).filter((e) =>
    (sel === "all" || (sel === "none" ? e.carpetaId === null : e.carpetaId === sel)) && (kind === "all" || e.tipo === kind)), [lib, sel, kind]);
  const countIn = (s: Sel) => (lib?.elementos ?? []).filter((e) => s === "all" || (s === "none" ? e.carpetaId === null : e.carpetaId === s)).length;

  const run = async (label: string, fn: () => Promise<string | void>) => {
    setBusy(label); setMsg(null);
    try { const t = await fn(); if (t) setMsg({ kind: "ok", text: t }); await reload(); }
    catch (e) { setMsg({ kind: "error", text: errText(e) }); }
    finally { setBusy(null); }
  };

  const defaultName = (t: ItemKind, mapId: string | null) => {
    const date = new Date().toLocaleDateString("es-ES");
    if (t === "mapa") return maps.find((m) => m.id === mapId)?.name ?? "Mapa";
    return `${KIND_LABEL[t]} ${date}`;
  };
  const startSave = (t: ItemKind) => {
    const mapId = t === "mapa" ? (activeMapId ?? maps[0]?.id ?? null) : null;
    const why = nothingToSave(t, mapId);
    if (why) { setMsg({ kind: "error", text: why }); return; }
    setSaving({ tipo: t, nombre: defaultName(t, mapId), mapId });
  };
  const doSave = (s: NonNullable<typeof saving>) => run("save", async () => {
    const { datos, resumen } = await packItem(s.tipo, s.mapId);
    if (lib && datos.length > lib.maxDatos) throw new Error(`Pesa ${fmtBytes(datos.length)} y el máximo es ${fmtBytes(lib.maxDatos)}. Usa imágenes más ligeras o guarda los mapas por separado.`);
    await saveItem({ tipo: s.tipo, nombre: s.nombre.trim() || defaultName(s.tipo, s.mapId), resumen, carpetaId: folderId, datos });
    setSaving(null);
    return `Guardado en ${folder ? `«${folder.nombre}»` : "tu biblioteca"}.`;
  });

  const open = (it: LibItem) => {
    if (it.tipo === "partida" && !confirm(`Abrir «${it.nombre}» sustituye la batalla y los mapas de este dispositivo. ¿Seguir?`)) return;
    void run(`open-${it.id}`, async () => {
      const r = await unpackItem(it.tipo, await openItem(it.id));
      if (it.tipo === "partida" || it.tipo === "mapa") { onEnter(); return; }
      const got = it.tipo === "encuentros" ? r.encounters : r.scenes;
      return `Añadidos ${got.added}${got.skipped ? ` (${got.skipped} ya los tenías)` : ""}.`;
    });
  };
  const overwrite = (it: LibItem) => {
    const mapId = it.tipo === "mapa" ? activeMapId : null;
    const why = nothingToSave(it.tipo, mapId);
    if (why) { setMsg({ kind: "error", text: why }); return; }
    if (!confirm(`¿Sustituir «${it.nombre}» por ${it.tipo === "mapa" ? "el mapa abierto" : it.tipo === "partida" ? "la partida actual" : `tus ${it.tipo} actuales`}?`)) return;
    void run(`over-${it.id}`, async () => {
      const { datos, resumen } = await packItem(it.tipo, mapId);
      if (lib && datos.length > lib.maxDatos) throw new Error(`Pesa ${fmtBytes(datos.length)} y el máximo es ${fmtBytes(lib.maxDatos)}.`);
      await updateItem(it.id, { datos, resumen });
      return `«${it.nombre}» actualizado.`;
    });
  };
  const rename = (it: LibItem) => {
    const n = prompt("Nuevo nombre", it.nombre)?.trim();
    if (n && n !== it.nombre) void run(`ren-${it.id}`, async () => { await updateItem(it.id, { nombre: n.slice(0, 120) }); });
  };
  const move = (it: LibItem, to: string) => void run(`mv-${it.id}`, async () => { await updateItem(it.id, { carpeta_id: to === "" ? null : Number(to) }); });
  const remove = (it: LibItem) => {
    if (confirm(`¿Borrar «${it.nombre}» de tu biblioteca? No se puede deshacer.`)) void run(`del-${it.id}`, async () => { await deleteItem(it.id); return "Borrado."; });
  };

  const addFolder = (f: NonNullable<typeof newFolder>) => run("folder", async () => {
    const c = await createFolder(f.nombre.trim().slice(0, 80) || "Carpeta", f.campana ? Number(f.campana) : null);
    setNewFolder(null); setSel(c.id);
  });
  const renameFolder = () => {
    if (!folder) return;
    const n = prompt("Nombre de la carpeta", folder.nombre)?.trim();
    if (n && n !== folder.nombre) void run("folder", async () => { await updateFolder(folder.id, { nombre: n.slice(0, 80) }); });
  };
  const linkFolder = (v: string) => folder && void run("folder", async () => { await updateFolder(folder.id, { campana_id: v ? Number(v) : null }); });
  const removeFolder = () => {
    if (!folder) return;
    const n = countIn(folder.id);
    if (!confirm(n ? `¿Borrar la carpeta «${folder.nombre}»? Sus ${n} elementos pasan a «Sin carpeta».` : `¿Borrar la carpeta «${folder.nombre}»?`)) return;
    void run("folder", async () => { await deleteFolder(folder.id, false); setSel("all"); return "Carpeta borrada."; });
  };

  if (!lib) {
    return <div className="home-card">{loadErr
      ? <><p className="msg error" role="alert">{loadErr}</p><button className="btn" onClick={() => void reload()}>Reintentar</button></>
      : <p className="hint">Cargando tu biblioteca…</p>}</div>;
  }

  return (
    <div className="home-lib">
      <nav className="home-folders" aria-label="Carpetas">
        <h2>Carpetas</h2>
        {([["all", "Todo"], ["none", "Sin carpeta"]] as const).map(([s, label]) => (
          <button key={s} className={`folder${sel === s ? " on" : ""}`} onClick={() => setSel(s)} aria-current={sel === s}>
            <Icon n={s === "all" ? "layers" : "save"} size={16} /> <span>{label}</span> <small>{countIn(s)}</small>
          </button>
        ))}
        {lib.carpetas.map((c) => (
          <button key={c.id} className={`folder${sel === c.id ? " on" : ""}`} onClick={() => setSel(c.id)} aria-current={sel === c.id}>
            <Icon n={c.campanaId ? "crown" : "book"} size={16} /> <span>{c.nombre}{c.campana && <em>{c.campana}</em>}</span> <small>{countIn(c.id)}</small>
          </button>
        ))}
        {newFolder ? (
          <form className="folder-new" onSubmit={(e) => { e.preventDefault(); void addFolder(newFolder); }}>
            <input autoFocus placeholder="Nombre de la carpeta" maxLength={80} value={newFolder.nombre} onChange={(e) => setNewFolder({ ...newFolder, nombre: e.target.value })} />
            <select value={newFolder.campana} onChange={(e) => setNewFolder({ ...newFolder, campana: e.target.value })} aria-label="Campaña">
              <option value="">Sin campaña</option>
              {lib.campanas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
            <div className="row"><button className="btn btn-primary" disabled={busy === "folder"}>Crear</button><button type="button" className="btn" onClick={() => setNewFolder(null)}>Cancelar</button></div>
          </form>
        ) : <button className="btn folder-add" onClick={() => setNewFolder({ nombre: "", campana: "" })}><Icon n="plus" /> Nueva carpeta</button>}
        {lib.campanas.length > 0 && !lib.carpetas.some((c) => c.campanaId) && (
          <p className="hint">Consejo: crea una carpeta por campaña ({lib.campanas.map((c) => c.nombre).join(", ")}).</p>
        )}
      </nav>

      <section className="home-main">
        <div className="home-main-head">
          <h2>{sel === "all" ? "Todo" : sel === "none" ? "Sin carpeta" : folder?.nombre}{folder?.campana && <span className="chip">{folder.campana}</span>}</h2>
          {folder && (
            <div className="row">
              <button className="btn" onClick={renameFolder}><Icon n="edit" /> Renombrar</button>
              <select value={folder.campanaId ?? ""} onChange={(e) => linkFolder(e.target.value)} aria-label="Campaña de la carpeta">
                <option value="">Sin campaña</option>
                {lib.campanas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
              <button className="btn btn-danger" onClick={removeFolder}><Icon n="trash" /> Borrar carpeta</button>
            </div>
          )}
        </div>

        <div className="home-save" role="group" aria-label="Guardar en esta carpeta">
          <span>Guardar aquí:</span>
          {ITEM_KINDS.map((t) => (
            <button key={t} className="btn" onClick={() => startSave(t)} disabled={!!busy}>
              <Icon n={KIND_ICON[t]} /> {t === "partida" ? "Partida actual" : t === "mapa" ? "Un mapa" : `Mis ${t}`}
            </button>
          ))}
        </div>
        {saving && (
          <form className="home-card home-saving" onSubmit={(e) => { e.preventDefault(); void doSave(saving); }}>
            <strong><Icon n={KIND_ICON[saving.tipo]} /> Guardar {KIND_LABEL[saving.tipo].toLowerCase()} en {folder ? `«${folder.nombre}»` : sel === "none" || sel === "all" ? "«Sin carpeta»" : ""}</strong>
            {saving.tipo === "mapa" && (
              <select value={saving.mapId ?? ""} onChange={(e) => setSaving({ ...saving, mapId: e.target.value, nombre: defaultName("mapa", e.target.value) })} aria-label="Mapa">
                {maps.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            )}
            <input autoFocus maxLength={120} value={saving.nombre} onChange={(e) => setSaving({ ...saving, nombre: e.target.value })} aria-label="Nombre" />
            <div className="row">
              <button className="btn btn-primary" disabled={busy === "save"}>{busy === "save" ? "Subiendo…" : "Guardar"}</button>
              <button type="button" className="btn" onClick={() => setSaving(null)}>Cancelar</button>
            </div>
          </form>
        )}
        {msg && <p className={`msg ${msg.kind}`} role={msg.kind === "error" ? "alert" : "status"}>{msg.text}</p>}

        <div className="home-filter" role="group" aria-label="Filtrar por tipo">
          {(["all", ...ITEM_KINDS] as const).map((t) => (
            <button key={t} className={`chip${kind === t ? " on" : ""}`} aria-pressed={kind === t} onClick={() => setKind(t)}>{t === "all" ? "Todos" : KIND_LABEL[t]}</button>
          ))}
        </div>

        {items.length === 0 ? (
          <p className="hint home-empty">Aquí no hay nada todavía. Usa <strong>Guardar aquí</strong> para subir tu partida actual, un mapa, tus encuentros o tus escenas.</p>
        ) : (
          <ul className="home-items">
            {items.map((it) => (
              <li key={it.id} className="home-item">
                <div className="home-item-top">
                  <span className={`kind kind-${it.tipo}`}><Icon n={KIND_ICON[it.tipo]} size={15} /> {KIND_LABEL[it.tipo]}</span>
                  <small>{it.actualizado ? new Date(it.actualizado).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" }) : ""} · {fmtBytes(it.tamano)}</small>
                </div>
                <strong className="home-item-name">{it.nombre}</strong>
                {it.resumen && <p className="hint">{it.resumen}</p>}
                <div className="home-item-actions">
                  <button className="btn btn-primary" disabled={!!busy} onClick={() => open(it)}>{busy === `open-${it.id}` ? "Abriendo…" : it.tipo === "partida" ? "Abrir" : "Añadir"}</button>
                  <button className="btn" disabled={!!busy} onClick={() => overwrite(it)} title="Sustituir por lo que tienes ahora">Guardar encima</button>
                  <button className="btn-icon" disabled={!!busy} onClick={() => rename(it)} title="Renombrar" aria-label={`Renombrar ${it.nombre}`}><Icon n="edit" /></button>
                  <select value={it.carpetaId ?? ""} disabled={!!busy} onChange={(e) => move(it, e.target.value)} aria-label={`Carpeta de ${it.nombre}`} title="Mover a otra carpeta">
                    <option value="">Sin carpeta</option>
                    {lib.carpetas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                  <button className="btn-icon" disabled={!!busy} onClick={() => remove(it)} title="Borrar" aria-label={`Borrar ${it.nombre}`}><Icon n="trash" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
