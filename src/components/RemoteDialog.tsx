import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { ApiError } from "../api/client";
import { createPairing, isConnected, pairingAnswer, useWeb } from "../api/connection";
import { assignDevice, dropDevice, startPairing, useDevices } from "../remote/host";
import { useBattle } from "../state/store";
import { MOVE_LABEL, MOVE_MODES, usePlay } from "../state/play";
import { joinLink } from "../remote/protocol";
import { admit, openRoom, reject, setAuto, setRoomStun, shutRoom, useRoom } from "../remote/room";
import { rtcSupported } from "../remote/rtc";
import { Icon } from "./Icon";
import { RtcDetails } from "./RtcDetails";

type Pending = { id: number; offer: string; finish(answer: string): Promise<void>; cancel(): void };
const errText = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Ocurrió un error inesperado.");

/** Conectar otro dispositivo (la tele, un portátil) a esta consola: con un código corto o copiando códigos a mano. */
/** Crea un personaje de jugador con el nombre del dispositivo y se lo asigna (atajo para cuando aún no hay ninguno). */
function createPcFor(deviceId: number, name: string) {
  const st = useBattle.getState();
  st.addCombatant({ name, kind: "pc", initiative: 0, hp: 10, maxHp: 10, ac: 10 });
  const made = useBattle.getState().combatants.filter((c) => c.kind === "pc" && c.name === name).at(-1);
  if (made) assignDevice(deviceId, made.id);
}

export function RemoteDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const web = useWeb();
  const online = isConnected(web);
  const devices = useDevices((s) => s.devices);
  const pcs = useBattle((s) => s.combatants).filter((c) => c.kind === "pc");
  const { mode: moveMode, setMode: setMoveMode } = usePlay();
  // Activado por defecto: para el enlace de invitación los jugadores casi siempre están en otra red (la elección se recuerda).
  const [stun, setStun] = useState(() => localStorage.getItem("dfd-stun") !== "0");
  const [mode, setMode] = useState<"code" | "manual" | "room">(online ? "room" : "manual");
  const [pending, setPending] = useState<Pending | null>(null);
  const [code, setCode] = useState<{ value: string; link: string; qr: string; left: number } | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const alive = useRef(true);

  useEffect(() => { dlg.current?.showModal(); alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { localStorage.setItem("dfd-stun", stun ? "1" : "0"); }, [stun]);
  useEffect(() => { if (!online && mode !== "manual") setMode("manual"); }, [online, mode]);

  const reset = () => { pending?.cancel(); setPending(null); setCode(null); setAnswer(""); setMsg(null); };
  // Si se cierra el diálogo con un intento a medias, se descarta (los dispositivos ya conectados siguen).
  const pendingRef = useRef<Pending | null>(null);
  pendingRef.current = pending;
  useEffect(() => () => { const p = pendingRef.current; if (p && useDevices.getState().devices.find((d) => d.id === p.id)?.state === "waiting") p.cancel(); }, []);

  // Con código de la web: se espera a que el otro dispositivo deje su respuesta.
  useEffect(() => {
    if (!pending || !code) return;
    let stop = false;
    const tick = async () => {
      let left = code.left;
      while (!stop && alive.current && left > 0) {
        await new Promise((r) => setTimeout(r, 1500)); left -= 1.5;
        if (stop) return;
        try {
          const a = await pairingAnswer(code.value);
          if (a) { await pending.finish(a); if (!stop) { setMsg({ kind: "ok", text: "Dispositivo conectando…" }); setCode(null); setPending(null); } return; }
        } catch (e) { if (!stop) { setMsg({ kind: "error", text: errText(e) }); setCode(null); } return; }
      }
      if (!stop) { setMsg({ kind: "error", text: "El código caducó. Crea uno nuevo." }); setCode(null); }
    };
    void tick();
    return () => { stop = true; };
  }, [pending, code]);

  const create = async () => {
    reset(); setBusy(true);
    try {
      const p = await startPairing(stun); setPending(p);
      if (mode === "code") {
        const c = await createPairing(p.offer);
        const link = joinLink(location.href, c.baseUrl, c.code);
        const qr = await QRCode.toDataURL(link, { margin: 1, width: 220, errorCorrectionLevel: "M" });
        setCode({ value: c.code, link, qr, left: c.expiresIn });
      }
    } catch (e) { setPending((p) => { p?.cancel(); return null; }); setMsg({ kind: "error", text: errText(e) }); }
    finally { setBusy(false); }
  };
  const connectManual = async () => {
    if (!pending) return; setBusy(true); setMsg(null);
    try { await pending.finish(answer); setMsg({ kind: "ok", text: "Conectando…" }); setPending(null); setAnswer(""); }
    catch (e) { setMsg({ kind: "error", text: errText(e) }); }
    finally { setBusy(false); }
  };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setMsg({ kind: "ok", text: "Copiado." }); } catch { setMsg({ kind: "error", text: "No se pudo copiar: selecciona el texto y cópialo a mano." }); } };

  return (
    <dialog ref={dlg} className="data-dialog web-dialog remote-dialog" onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 className="panel-title">Mostrar en otro dispositivo</h2>
          <button type="button" className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
        </header>
        {!rtcSupported && <p role="alert" className="error">Este navegador no admite conexiones entre dispositivos.</p>}
        <p className="hint">La tele o el portátil abren esta misma app como «pantalla de jugadores». Los datos van directos de un dispositivo a otro; no pasan por ningún servidor. Los jugadores no reciben los PG ni la CA de los enemigos, ni los objetos ocultos.</p>

        {devices.length > 0 && (
          <ul className="devices" aria-label="Dispositivos">
            {devices.map((d) => (
              <li key={d.id}><span className={`dot ${d.state === "connected" ? "on" : ""}`} aria-hidden /> <strong>{d.label}</strong> <small>{d.state === "connected" ? "conectado" : "esperando…"}</small>
                {d.state === "connected" && pcs.length === 0 && (
                  <p className="hint dev-nopc" role="status">
                    No hay personajes de tipo «Jugador» en la batalla, así que {d.label} no puede elegir a nadie.{" "}
                    <button type="button" className="btn primary" onClick={() => createPcFor(d.id, d.label)}>Crear «{d.label}» y asignárselo</button>
                    {" "}O añade personajes desde la pestaña «Añadir» (tipo Jugador) o impórtalos de la web.
                  </p>
                )}
                {d.state === "connected" && (
                  <label className="field inline">Lleva a
                    <select value={d.player ?? ""} onChange={(e) => assignDevice(d.id, e.target.value || null)} aria-label={`Personaje de ${d.label}`}>
                      <option value="">— nadie (solo mira) —</option>
                      {pcs.map((c) => <option key={c.id} value={c.id} disabled={devices.some((o) => o.id !== d.id && o.player === c.id)}>{c.name}</option>)}
                    </select>
                  </label>
                )}
                <button type="button" className="btn" onClick={() => { if (pending?.id === d.id) reset(); else dropDevice(d.id); }}>Quitar</button></li>
            ))}
          </ul>
        )}

        {devices.length > 0 && (
          <div className="seg" role="group" aria-label="Movimiento de los jugadores" title="Quién puede mover su ficha en el mapa">
            {MOVE_MODES.map((m) => <button key={m} type="button" className="chip" aria-pressed={moveMode === m} onClick={() => setMoveMode(m)}>{MOVE_LABEL[m]}</button>)}
          </div>
        )}

        <div className="seg" role="group" aria-label="Cómo conectar">
          <button type="button" className="chip" aria-pressed={mode === "room"} disabled={!online} onClick={() => { reset(); setMode("room"); }} title={online ? "Un solo enlace para todos los jugadores" : "Conecta con la web (Menú → Web) para crear un enlace"}>Enlace para todos</button>
          <button type="button" className="chip" aria-pressed={mode === "code"} disabled={!online} onClick={() => { reset(); setMode("code"); }} title={online ? "" : "Conecta con la web (Menú → Web) para usar códigos cortos"}>Con código corto</button>
          <button type="button" className="chip" aria-pressed={mode === "manual"} onClick={() => { reset(); setMode("manual"); }}>Copiando códigos</button>
        </div>
        {!online && <p className="hint small">Para los códigos cortos hay que conectar con la web (Menú → Web). Sin ella, copia los códigos a mano.</p>}
        <label className="opt"><input type="checkbox" checked={stun} onChange={(e) => { setStun(e.target.checked); setRoomStun(e.target.checked); }} /><span>Conectar desde otra red<small>Usa un servidor público de Google solo para descubrir la dirección. Actívalo también en el otro dispositivo.</small></span></label>

        {devices.some((d) => d.state === "waiting") && <p className="hint small" role="status">Si un dispositivo se queda en «esperando…», lo normal es que no consiga conectar: estáis en redes distintas y falta activar «Conectar desde otra red» en los dos lados, o algún router no lo permite. Se descarta solo a los 2 minutos.</p>}
        <RtcDetails />
        {mode !== "room" && !pending && <button type="button" className="btn btn-primary" onClick={create} disabled={busy || !rtcSupported}>{busy ? "Preparando…" : mode === "code" ? "Crear código" : "Crear código de conexión"}</button>}

        {mode === "room" && <RoomPanel stun={stun} />}

        {pending && mode === "code" && code && (
          <div className="remote-code">
            <p className="hint">En el otro dispositivo, abre la app en <em>modo jugadores</em> y escribe este código (válido 10 minutos, un solo uso), o escanea el QR:</p>
            <div className="code-row"><strong className="code-big" aria-label={`Código ${code.value.split("").join(" ")}`}>{code.value}</strong><img src={code.qr} width={160} height={160} alt="QR para unirse" /></div>
            <div className="code-actions">
              <button type="button" className="btn" onClick={() => copy(code.value)}>Copiar código</button>
              <button type="button" className="btn" onClick={() => copy(code.link)}>Copiar enlace</button>
              <button type="button" className="btn" onClick={reset}>Cancelar</button>
            </div>
            <p className="hint small">Esperando al otro dispositivo…</p>
          </div>
        )}

        {pending && mode === "manual" && (
          <div className="remote-code">
            <p className="hint"><strong>1.</strong> Copia este código y pégalo en el otro dispositivo (abre la app con «modo jugadores» → «Copiando códigos»):</p>
            <textarea readOnly rows={4} value={pending.offer} onFocus={(e) => e.currentTarget.select()} aria-label="Código de conexión" />
            <button type="button" className="btn" onClick={() => copy(pending.offer)}>Copiar</button>
            <p className="hint"><strong>2.</strong> Pega aquí el código de respuesta que te da el otro dispositivo:</p>
            <textarea rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Código de respuesta" aria-label="Código de respuesta" />
            <div className="code-actions">
              <button type="button" className="btn btn-primary" onClick={connectManual} disabled={busy || !answer.trim()}>Conectar</button>
              <button type="button" className="btn" onClick={reset}>Cancelar</button>
            </div>
          </div>
        )}
        {msg && <p role={msg.kind === "error" ? "alert" : "status"} className={msg.kind === "error" ? "error" : "ok-msg"}>{msg.text}</p>}
      </div>
    </dialog>
  );
}

/** Enlace de invitación: un solo enlace para todos; el DM admite a cada jugador cuando entra. */
function RoomPanel({ stun }: { stun: boolean }) {
  const { code, link, requests, auto, error, busy } = useRoom();
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => { setRoomStun(stun); }, [stun]);
  useEffect(() => {
    let live = true;
    if (!link) { setQr(""); return; }
    QRCode.toDataURL(link, { margin: 1, width: 220, errorCorrectionLevel: "M" }).then((u) => { if (live) setQr(u); }).catch(() => {});
    return () => { live = false; };
  }, [link]);
  const copy = async () => { try { await navigator.clipboard.writeText(link ?? ""); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* sin portapapeles */ } };
  const waiting = requests.filter((r) => r.state === "espera");

  if (!code) return (
    <div className="room-panel">
      <p className="hint">Crea <strong>un solo enlace</strong> y mándalo al grupo. Cada jugador lo abre, escribe su nombre y tú le das paso desde aquí. Dura 4 horas.</p>
      <button type="button" className="btn btn-primary" onClick={() => void openRoom()} disabled={busy || !rtcSupported}>{busy ? "Creando…" : "Crear enlace de invitación"}</button>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
  return (
    <div className="room-panel">
      <p className="hint">Manda este enlace a tus jugadores o que escaneen el QR. Se ve aquí quién pide entrar.</p>
      <div className="code-row">
        <div className="room-link"><code>{link}</code></div>
        {qr && <img src={qr} width={160} height={160} alt="QR para unirse a la sala" />}
      </div>
      <div className="code-actions">
        <button type="button" className="btn" onClick={copy}>{copied ? "Copiado" : "Copiar enlace"}</button>
        <button type="button" className="btn" onClick={() => void shutRoom()}>Cerrar enlace</button>
      </div>
      <label className="opt"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /><span>Admitir automáticamente<small>Entra cualquiera que tenga el enlace, sin que lo apruebes.</small></span></label>
      <h3 className="panel-title">Solicitudes {waiting.length > 0 && <span className="badge">{waiting.length}</span>}</h3>
      {requests.length === 0 ? <p className="hint small" role="status">Nadie ha pedido entrar todavía.</p> : (
        <ul className="room-requests" aria-label="Solicitudes para entrar">
          {requests.map((r) => (
            <li key={r.ticket}><strong>{r.label}</strong>{" "}
              {r.state === "espera"
                ? <><button type="button" className="btn btn-primary" onClick={() => void admit(r.ticket)}>Admitir</button> <button type="button" className="btn" onClick={() => void reject(r.ticket)}>Rechazar</button></>
                : <small>conectando…</small>}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}
