import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { diagnose, type ProbeRow, fetchBestiary, fetchCampaign, fetchCharacters, fetchCampaigns, isConnected, login, logout, createSession, appendChronicle, pushHp, useWeb } from "../api/connection";
import { duplicateCharacters, hpPayload, linkedPcs } from "../api/hpSync";
import { normalizeBaseUrl, resolveImageUrl } from "../api/url";
import { buildChronicle } from "../api/chronicle";
import { characterItem, enemyItem, planCombatants, type ImportItem, type InitiativeMode } from "../api/importPlan";
import { copyPortraitsReport, explainFails } from "../api/portraits";
import type { WebCampaign, WebCampaignSummary, WebCharacter, WebEnemy } from "../api/types";
import { useBattle } from "../state/store";
import { Icon } from "./Icon";
import { NumInput } from "./NumInput";

type Tab = "connection" | "import" | "chronicle";
type Msg = { kind: "ok" | "error"; text: string } | null;

const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Ocurrió un error inesperado.");

function Message({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <p role={msg.kind === "error" ? "alert" : "status"} className={msg.kind === "error" ? "error" : "ok-msg"}>{msg.text}</p>;
}

export function WebDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const web = useWeb();
  const connected = isConnected(web);
  const [tab, setTab] = useState<Tab>(connected ? "import" : "connection");
  const [campaigns, setCampaigns] = useState<WebCampaignSummary[] | null>(null);
  const [campaignsError, setCampaignsError] = useState("");

  useEffect(() => { dlg.current?.showModal(); }, []);
  // Al desconectarse (cierre de sesión o token caducado) se vuelve a la pestaña de conexión.
  useEffect(() => { if (!connected) setTab("connection"); }, [connected]);

  const loadCampaigns = useCallback(async () => {
    setCampaignsError("");
    try { setCampaigns(await fetchCampaigns()); } catch (e) { setCampaignsError(errText(e)); }
  }, []);
  useEffect(() => { if (connected && campaigns === null) void loadCampaigns(); }, [connected, campaigns, loadCampaigns]);

  const tabs: { id: Tab; label: string; needsLogin?: boolean }[] = [
    { id: "connection", label: "Conexión" },
    { id: "import", label: "Importar", needsLogin: true },
    { id: "chronicle", label: "Crónica", needsLogin: true },
  ];

  return (
    <dialog ref={dlg} className="data-dialog web-dialog" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="panel-title">Web de Dungeons for Dummies</h2>
          <button className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
        </header>

        <div className="tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className="tab" disabled={t.needsLogin && !connected} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === "connection" && <ConnectionTab onConnected={() => setTab("import")} />}
        {tab === "import" && connected && <ImportTab campaigns={campaigns} campaignsError={campaignsError} onReload={loadCampaigns} />}
        {tab === "chronicle" && connected && <ChronicleTab campaigns={campaigns} />}
      </div>
    </dialog>
  );
}

// ------------------------------------------------------------------ Conexión

function ConnectionTab({ onConnected }: { onConnected: () => void }) {
  const web = useWeb();
  const connected = isConnected(web);
  const [url, setUrl] = useState(web.baseUrl);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [probe, setProbe] = useState<ProbeRow[] | null>(null);
  const [probing, setProbing] = useState(false);

  const doLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const base = normalizeBaseUrl(url);
    if (!base) { setMsg({ kind: "error", text: "La dirección no es válida. Usa https:// (http solo en localhost)." }); return; }
    setBusy(true); setMsg(null);
    try {
      await login(base, email.trim(), password);
      setPassword("");
      onConnected();
    } catch (err) { setMsg({ kind: "error", text: errText(err) }); } finally { setBusy(false); }
  };

  if (connected) {
    return (
      <section>
        <p>Conectado como <strong>{web.usuario}</strong> a <code>{web.baseUrl}</code>.</p>
        <p className="hint">La conexión caduca el {new Date(web.expira!).toLocaleDateString("es-ES")}. El token se guarda solo en este dispositivo.</p>
        <div className="web-actions">
          <button className="btn" disabled={busy || probing} onClick={async () => { setProbing(true); setProbe(null); try { setProbe(await diagnose()); } catch (e) { setMsg({ kind: "error", text: errText(e) }); } finally { setProbing(false); } }}>
            {probing ? "Probando…" : "Probar conexión"}
          </button>
          <button className="btn btn-danger" disabled={busy} onClick={async () => { setBusy(true); await logout(); setBusy(false); }}>
            Cerrar sesión
          </button>
        </div>
        {probe && (
          <table className="probe" aria-label="Resultado de la prueba de conexión">
            <thead><tr><th>Ruta</th><th>Estado</th><th>Tiempo</th><th>Respuesta</th></tr></thead>
            <tbody>{probe.map((r) => <tr key={r.path} className={r.ok ? "ok" : "bad"}><td><code>{r.path}</code></td><td>{r.status || "sin respuesta"}</td><td>{r.ms} ms</td><td>{r.text}</td></tr>)}</tbody>
          </table>
        )}
        <Message msg={msg} />
      </section>
    );
  }

  return (
    <form className="web-form" onSubmit={doLogin}>
      <p className="hint">Conecta con tu cuenta de la web para importar tu bestiario y tus campañas, y devolver la crónica de los combates.</p>
      <label>Dirección de la web
        <input className="full" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="https://mi-web.com"
          value={url} onChange={(e) => setUrl(e.target.value)} required />
      </label>
      <label>Correo
        <input className="full" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <label>Contraseña
        <input className="full" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Conectando…" : "Conectar"}</button>
      <p className="hint">La contraseña solo se envía a tu web para obtener un acceso; no se guarda.</p>
      <Message msg={msg} />
    </form>
  );
}

// ------------------------------------------------------------------ Importar

const MODES: { id: InitiativeMode; label: string }[] = [
  { id: "mod", label: "Solo el modificador" },
  { id: "zero", label: "Dejar en 0 (la escribo yo)" },
];

function ImportTab({ campaigns, campaignsError, onReload }: { campaigns: WebCampaignSummary[] | null; campaignsError: string; onReload: () => void }) {
  const [source, setSource] = useState<"bestiary" | "characters" | "campaign">("bestiary");
  const [mode, setMode] = useState<InitiativeMode>("mod");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const addCombatant = useBattle((s) => s.addCombatant);
  const combatants = useBattle((s) => s.combatants);

  const run = async (items: ImportItem[]) => {
    const total = items.reduce((n, i) => n + i.count, 0);
    if (total === 0) { setMsg({ kind: "error", text: "No has elegido nada para añadir." }); return; }
    if (total > 100) { setMsg({ kind: "error", text: "Demasiados a la vez (máximo 100)." }); return; }
    setBusy(true); setMsg(null);
    try {
      const base = useWeb.getState().baseUrl;
      const withUrl = items.map((i) => ({ ...i, imageUrl: resolveImageUrl(base, i.imageUrl) }));
      const urls = withUrl.flatMap((i) => (i.imageUrl ? [i.imageUrl] : []));
      const { token } = useWeb.getState();
      const report = await copyPortraitsReport(urls, token ? { baseUrl: base, token } : null);
      const keys: Record<string, string | null> = Object.fromEntries(Object.entries(report).map(([u, r]) => [u, "key" in r ? r.key : null]));
      const failed = Object.values(keys).filter((k) => k === null).length;
      const why = explainFails(Object.values(report));
      const planned = planCombatants(withUrl, useBattle.getState().combatants.map((c) => c.name), mode, keys);
      planned.forEach((c) => addCombatant(c));
      setMsg({ kind: "ok", text: `Añadidos ${planned.length} combatientes${failed ? `. ${failed} ${failed === 1 ? "imagen no se pudo copiar" : "imágenes no se pudieron copiar"}${why ? ` (${why})` : ""}` : ""}.` });
    } catch (e) { setMsg({ kind: "error", text: errText(e) }); } finally { setBusy(false); }
  };

  return (
    <section>
      <div className="chips" role="tablist" aria-label="Origen">
        <button className="chip" role="tab" aria-pressed={source === "bestiary"} onClick={() => { setSource("bestiary"); setMsg(null); }}>Enemigos (bestiario)</button>
        <button className="chip" role="tab" aria-pressed={source === "characters"} onClick={() => { setSource("characters"); setMsg(null); }}>Personajes</button>
        <button className="chip" role="tab" aria-pressed={source === "campaign"} onClick={() => { setSource("campaign"); setMsg(null); }}>Una campaña</button>
      </div>

      <label className="toggle">Iniciativa
        <select value={mode} onChange={(e) => setMode(e.target.value as InitiativeMode)}>
          {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>

      {source === "bestiary" ? <BestiaryPicker busy={busy} onAdd={run} />
        : source === "characters" ? <CharacterPicker busy={busy} onAdd={run} existing={combatants.map((c) => c.name.toLowerCase())} />
        : <CampaignPicker busy={busy} campaigns={campaigns} error={campaignsError} onReload={onReload} onAdd={run} existing={combatants.map((c) => c.name.toLowerCase())} />}
      <Message msg={msg} />
    </section>
  );
}

/** Todos los personajes que el DM puede usar: los suyos y los de las campañas que dirige. */
function CharacterPicker({ busy, onAdd, existing }: { busy: boolean; onAdd: (items: ImportItem[]) => void; existing: string[] }) {
  const [chars, setChars] = useState<WebCharacter[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const load = useCallback(async () => {
    setError(""); setChars(null);
    try { setChars(await fetchCharacters()); } catch (e) { setError(errText(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const shown = useMemo(() => (chars ?? []).filter((c) => c.nombre.toLowerCase().includes(query.trim().toLowerCase())), [chars, query]);
  if (error) return <div><p role="alert" className="error">{error}</p><button className="btn" onClick={load}>Reintentar</button></div>;
  if (!chars) return <p className="hint" role="status">Cargando personajes…</p>;
  if (chars.length === 0) return <p className="empty">No tienes personajes en la web. Crea uno allí o únete a una campaña.</p>;
  const chosen = chars.filter((c) => picked.has(c.id));
  return (
    <>
      <input className="full" type="search" placeholder="Buscar personaje…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar personaje" />
      <ul className="pick-list">
        {shown.map((p) => (
          <li key={p.id} className="pick-row">
            <label className="pick-main check">
              <input type="checkbox" checked={picked.has(p.id)} onChange={(e) => { const n = new Set(picked); if (e.target.checked) n.add(p.id); else n.delete(p.id); setPicked(n); }} />
              <span><strong>{p.nombre}</strong>{existing.includes(p.nombre.toLowerCase()) && <em> · ya en la batalla</em>}
                <small>{[p.raza, p.clase].filter(Boolean).join(" ")} nv. {p.nivel} · {p.pgActuales}/{p.pgMaximos} PG · CA {p.ca}{p.campanaId ? "" : " · sin campaña (no devuelve PG)"}</small></span>
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="empty">Sin resultados.</li>}
      </ul>
      <button className="btn btn-primary" disabled={busy || chosen.length === 0} onClick={() => onAdd(chosen.map((c) => characterItem(c)))}>
        {busy ? "Añadiendo…" : `Añadir a la batalla (${chosen.length})`}
      </button>
    </>
  );
}

function BestiaryPicker({ busy, onAdd }: { busy: boolean; onAdd: (items: ImportItem[]) => void }) {
  const [enemies, setEnemies] = useState<WebEnemy[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [qty, setQty] = useState<Record<number, number>>({});

  const load = useCallback(async () => {
    setError(""); setEnemies(null);
    try { setEnemies(await fetchBestiary()); } catch (e) { setError(errText(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => (enemies ?? []).filter((e) => e.nombre.toLowerCase().includes(query.trim().toLowerCase())), [enemies, query]);
  const chosen = (enemies ?? []).filter((e) => (qty[e.id] ?? 0) > 0);

  if (error) return <div><p role="alert" className="error">{error}</p><button className="btn" onClick={load}>Reintentar</button></div>;
  if (!enemies) return <p className="hint" role="status">Cargando bestiario…</p>;
  if (enemies.length === 0) return <p className="empty">Tu bestiario está vacío. Crea enemigos en la web.</p>;

  return (
    <>
      <input className="full" type="search" placeholder="Buscar enemigo…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar enemigo" />
      <ul className="pick-list">
        {shown.map((e) => (
          <li key={e.id} className="pick-row">
            <span className="pick-main"><span><strong>{e.nombre}</strong>{e.esBoss && <> <Icon n="crown" size={14} /></>}</span><small>CR {e.cr || "?"} · {e.pg} PG · CA {e.ca}</small></span>
            <NumInput className="num qty" int min={0} max={50} value={qty[e.id] ?? 0} aria-label={`Cantidad de ${e.nombre}`} onValue={(n) => setQty({ ...qty, [e.id]: n })} />
          </li>
        ))}
        {shown.length === 0 && <li className="empty">Sin resultados.</li>}
      </ul>
      <button className="btn btn-primary" disabled={busy || chosen.length === 0} onClick={() => onAdd(chosen.map((e) => enemyItem(e, qty[e.id])))}>
        {busy ? "Añadiendo…" : `Añadir a la batalla (${chosen.reduce((n, e) => n + qty[e.id], 0)})`}
      </button>
    </>
  );
}

function CampaignPicker({ busy, campaigns, error, onReload, onAdd, existing }: {
  busy: boolean; campaigns: WebCampaignSummary[] | null; error: string; onReload: () => void;
  onAdd: (items: ImportItem[]) => void; existing: string[];
}) {
  const last = useWeb((s) => s.lastCampaignId);
  const setLast = useWeb((s) => s.setLastCampaign);
  const [id, setId] = useState<number | null>(last);
  const [campaign, setCampaign] = useState<WebCampaign | null>(null);
  const [loadError, setLoadError] = useState("");
  const [pcs, setPcs] = useState<Set<number>>(new Set());
  const [qty, setQty] = useState<Record<number, number>>({});

  useEffect(() => {
    if (id === null) { setCampaign(null); return; }
    let live = true;
    setLoadError(""); setCampaign(null);
    fetchCampaign(id).then((c) => {
      if (!live) return;
      setCampaign(c);
      setPcs(new Set(c.personajes.filter((p) => !existing.includes(p.nombre.toLowerCase())).map((p) => p.id)));
      setQty({});
      setLast(id);
    }).catch((e) => live && setLoadError(errText(e)));
    return () => { live = false; };
    // `existing` solo se usa para preseleccionar al cargar la campaña.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (error) return <div><p role="alert" className="error">{error}</p><button className="btn" onClick={onReload}>Reintentar</button></div>;
  if (!campaigns) return <p className="hint" role="status">Cargando campañas…</p>;
  if (campaigns.length === 0) return <p className="empty">No diriges ninguna campaña en la web.</p>;

  const items: ImportItem[] = campaign ? [
    ...campaign.personajes.filter((p) => pcs.has(p.id)).map((p) => characterItem(p, campaign.id)),
    ...campaign.enemigos.filter((e) => (qty[e.id] ?? 0) > 0).map((e) => enemyItem(e, qty[e.id])),
  ] : [];
  const total = items.reduce((n, i) => n + i.count, 0);

  return (
    <>
      <select className="full" value={id ?? ""} onChange={(e) => setId(e.target.value ? Number(e.target.value) : null)} aria-label="Campaña">
        <option value="">Elige una campaña…</option>
        {campaigns.map((c) => <option key={c.id} value={c.id}>{c.nombre} ({c.personajes} PJ · {c.enemigos} enemigos)</option>)}
      </select>
      {loadError && <p role="alert" className="error">{loadError}</p>}
      {id !== null && !campaign && !loadError && <p className="hint" role="status">Cargando…</p>}
      {campaign && (
        <>
          <h3 className="dialog-sub">Personajes</h3>
          {campaign.personajes.length === 0 ? <p className="empty">Sin personajes en la campaña.</p> : (
            <ul className="pick-list">
              {campaign.personajes.map((p) => {
                const already = existing.includes(p.nombre.toLowerCase());
                return (
                  <li key={p.id} className="pick-row">
                    <label className="pick-main check">
                      <input type="checkbox" checked={pcs.has(p.id)} onChange={(e) => { const n = new Set(pcs); if (e.target.checked) n.add(p.id); else n.delete(p.id); setPcs(n); }} />
                      <span><strong>{p.nombre}</strong>{already && <em> · ya en la batalla</em>}
                        <small>{[p.raza, p.clase].filter(Boolean).join(" ")} nv. {p.nivel} · {p.pgActuales}/{p.pgMaximos} PG · CA {p.ca}</small></span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <h3 className="dialog-sub">Enemigos de la campaña</h3>
          {campaign.enemigos.length === 0 ? <p className="empty">No hay enemigos asignados a esta campaña.</p> : (
            <>
              <ul className="pick-list">
                {campaign.enemigos.map((e) => (
                  <li key={e.id} className="pick-row">
                    <span className="pick-main"><span><strong>{e.nombre}</strong>{e.esBoss && <> <Icon n="crown" size={14} /></>}</span><small>CR {e.cr || "?"} · {e.pg} PG · CA {e.ca}{e.notasDm ? ` · ${e.notasDm}` : ""}</small></span>
                    <NumInput className="num qty" int min={0} max={50} value={qty[e.id] ?? 0} aria-label={`Cantidad de ${e.nombre}`} onValue={(n) => setQty({ ...qty, [e.id]: n })} />
                  </li>
                ))}
              </ul>
              <button className="btn" onClick={() => setQty(Object.fromEntries(campaign.enemigos.map((e) => [e.id, 1])))}>×1 a todos</button>
            </>
          )}
          <p><button className="btn btn-primary" disabled={busy || total === 0} onClick={() => onAdd(items)}>
            {busy ? "Añadiendo…" : `Añadir a la batalla (${total})`}
          </button></p>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Crónica

function ChronicleTab({ campaigns }: { campaigns: WebCampaignSummary[] | null }) {
  const last = useWeb((s) => s.lastCampaignId);
  const setLast = useWeb((s) => s.setLastCampaign);
  const battle = useBattle();
  const [campaignId, setCampaignId] = useState<number | null>(last);
  const [campaign, setCampaign] = useState<WebCampaign | null>(null);
  const [target, setTarget] = useState<"new" | number>("new");
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState("");
  // El texto se genera una vez al abrir la pestaña y queda editable.
  const [text, setText] = useState(() => buildChronicle(battle));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  useEffect(() => {
    if (campaignId === null) { setCampaign(null); return; }
    let live = true;
    setCampaign(null); setTarget("new");
    fetchCampaign(campaignId).then((c) => live && setCampaign(c)).catch((e) => live && setMsg({ kind: "error", text: errText(e) }));
    return () => { live = false; };
  }, [campaignId]);

  const mins = minutes.trim() === "" ? undefined : Math.min(1440, Math.max(0, Math.round(Number(minutes) || 0)));
  const openSessions = campaign?.sesiones.filter((s) => s.estado !== "cancelada") ?? [];

  const send = async () => {
    if (campaignId === null || !text.trim()) return;
    if (target !== "new" && !confirm("Se añadirá la crónica al final del resumen de esa sesión (no se borra lo que ya había). ¿Continuar?")) return;
    setBusy(true); setMsg(null);
    try {
      const r = target === "new"
        ? await createSession(campaignId, { titulo: title.trim() || undefined, resumen: text, duracion_minutos: mins })
        : await appendChronicle(campaignId, target, { texto: text, duracion_minutos: mins });
      setLast(campaignId);
      setMsg({ kind: "ok", text: `Crónica guardada en la sesión ${r.numero}: «${r.titulo}».` });
    } catch (e) { setMsg({ kind: "error", text: errText(e) }); } finally { setBusy(false); }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg({ kind: "ok", text: "Copiada al portapapeles." }); }
    catch { setMsg({ kind: "error", text: "No se pudo copiar; selecciona el texto a mano." }); }
  };

  return (
    <section className="web-form">
      <p className="hint">Envía lo ocurrido en el combate al resumen de una sesión de tu campaña. Puedes editar el texto antes.</p>
      <label>Campaña
        <select className="full" value={campaignId ?? ""} onChange={(e) => { setCampaignId(e.target.value ? Number(e.target.value) : null); setMsg(null); }}>
          <option value="">Elige una campaña…</option>
          {(campaigns ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </label>

      {campaignId !== null && (
        <>
          <label>Destino
            <select className="full" value={target} onChange={(e) => setTarget(e.target.value === "new" ? "new" : Number(e.target.value))} disabled={!campaign}>
              <option value="new">Crear una sesión nueva</option>
              {openSessions.map((s) => <option key={s.id} value={s.id}>Añadir a la sesión {s.numero}: {s.titulo}</option>)}
            </select>
          </label>
          {target === "new" && (
            <label>Título (opcional)
              <input className="full" maxLength={255} placeholder="Combate del …" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
          )}
          <label>Duración en minutos (opcional)
            <input className="num" type="number" min={0} max={1440} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </label>
        </>
      )}

      <label>Crónica
        <textarea className="full" rows={10} maxLength={60000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="quick">
        <button className="btn btn-primary" disabled={busy || campaignId === null || !text.trim()} onClick={send}>{busy ? "Enviando…" : "Enviar a la web"}</button>
        <button className="btn" onClick={copy}>Copiar texto</button>
        <button className="btn" onClick={() => setText(buildChronicle(useBattle.getState()))}>Regenerar</button>
      </div>
      <Message msg={msg} />
      {campaignId !== null && <HpSection campaignId={campaignId} campaign={campaign} />}
    </section>
  );
}

// ------------------------------------------------------------------ PG finales → ficha

/** Devuelve a la ficha de cada personaje los PG con los que termina el combate (solo los de esta campaña). */
function HpSection({ campaignId, campaign }: { campaignId: number; campaign: WebCampaign | null }) {
  const combatants = useBattle((s) => s.combatants);
  const rows = useMemo(() => linkedPcs(combatants, campaignId), [combatants, campaignId]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  if (rows.length === 0) {
    return <p className="hint">Para devolver los PG a las fichas, importa los personajes desde esta campaña en la pestaña «Importar».</p>;
  }

  const chosen = rows.filter((r) => !off.has(r.id));
  const dups = duplicateCharacters(chosen);
  const sheet = (characterId: number) => campaign?.personajes.find((p) => p.id === characterId);

  const save = async () => {
    if (chosen.length === 0 || dups.length > 0) return;
    if (!confirm(`Se sobrescribirán los PG de ${chosen.length} ${chosen.length === 1 ? "ficha" : "fichas"} en la web con los actuales de la batalla. ¿Continuar?`)) return;
    setBusy(true); setMsg(null);
    try {
      const r = await pushHp(campaignId, hpPayload(chosen));
      const skipped = r.sinFicha.length;
      setMsg({ kind: "ok", text: `PG guardados en ${r.cambios.length} ${r.cambios.length === 1 ? "ficha" : "fichas"}${skipped ? `. ${skipped} sin hoja de estadísticas en la web (no se guardó)` : ""}.` });
    } catch (e) { setMsg({ kind: "error", text: errText(e) }); } finally { setBusy(false); }
  };

  return (
    <div className="hp-sync">
      <h3 className="dialog-sub">PG finales de los personajes</h3>
      <ul className="pick-list">
        {rows.map((r) => {
          const f = sheet(r.characterId);
          return (
            <li key={r.id} className="pick-row">
              <label className="pick-main check">
                <input type="checkbox" checked={!off.has(r.id)} onChange={(e) => { const n = new Set(off); if (e.target.checked) n.delete(r.id); else n.add(r.id); setOff(n); }} />
                <span><strong>{r.name}</strong>
                  <small>Batalla: {r.hp}/{r.maxHp} PG{r.tempHp > 0 ? ` +${r.tempHp} temp.` : ""}{f ? ` · Ficha ahora: ${f.pgActuales}/${f.pgMaximos}` : ""}</small></span>
              </label>
            </li>
          );
        })}
      </ul>
      {dups.length > 0 && <p role="alert" className="error">{dups.join(" y ")} salen de la misma ficha: desmarca una.</p>}
      <button className="btn" disabled={busy || chosen.length === 0 || dups.length > 0} onClick={save}>{busy ? "Guardando…" : "Guardar PG en las fichas"}</button>
      <Message msg={msg} />
    </div>
  );
}
