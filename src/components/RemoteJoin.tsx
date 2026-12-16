import { useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { useWeb } from "../api/connection";
import { joinWithOffer, leave, useViewer } from "../remote/viewer";
import { entryStatus, fetchOffer, postAnswer, postEntryAnswer, requestEntry } from "../remote/relay";
import { parseJoin, parseRoom } from "../remote/protocol";
import { rtcSupported } from "../remote/rtc";
import { RtcDetails } from "./RtcDetails";

const errText = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Ocurrió un error inesperado.");
const initial = () => parseJoin(location.search);
const initialRoom = () => parseRoom(location.search);
const NAME_KEY = "dfd-player-name";

/** Pantalla de jugadores en otro dispositivo: unirse a la consola del DM con su código. */
export function RemoteJoin({ onClose }: { onClose?: () => void }) {
  const status = useViewer((s) => s.status), viewerError = useViewer((s) => s.error);
  const webBase = useWeb((s) => s.baseUrl);
  const url = useRef(initial());
  const [tab, setTab] = useState<"code" | "manual">("code");
  const [api, setApi] = useState(() => url.current?.api ?? localStorage.getItem("dfd-join-api") ?? webBase ?? "");
  const [code, setCode] = useState(url.current?.code ?? "");
  const [stun, setStun] = useState(() => localStorage.getItem("dfd-stun") === "1");
  const [offer, setOffer] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const auto = useRef(false);

  // Enlace de invitación (sala): nombre → pedir entrar → esperar al DM → conectar.
  const room = useRef(initialRoom());
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const [ask, setAsk] = useState<"form" | "waiting" | "rejected" | "connecting" | "failed">("form");
  const [roomStun, setRoomStun] = useState(() => localStorage.getItem("dfd-stun") !== "0");
  const run = useRef(0);
  useEffect(() => () => { run.current++; }, []);
  const enterRoom = async () => {
    const r = room.current; if (!r) return;
    const my = ++run.current;
    setErr(""); setAsk("waiting");
    try {
      localStorage.setItem(NAME_KEY, name.trim()); localStorage.setItem("dfd-stun", roomStun ? "1" : "0");
      const t = await requestEntry(r.api, r.code, name.trim() || "Jugador");
      for (let waited = 0; run.current === my && waited < 11 * 60_000; waited += 1500) {
        const st = await entryStatus(t.base, t.code, t.ticket);
        if (run.current !== my) return;
        if (st.state === "rechazada") { setAsk("rejected"); return; }
        if (st.state === "admitida" && st.offer) {
          setAsk("connecting");
          const a = await joinWithOffer(st.offer, roomStun);
          await postEntryAnswer(t.base, t.code, t.ticket, a);
          return;
        }
        await new Promise((res) => setTimeout(res, 1500));
      }
      if (run.current === my) { setErr("El DM no te ha dado paso a tiempo. Vuelve a intentarlo."); setAsk("form"); }
    } catch (e) { if (run.current === my) { leave(); setErr(errText(e)); setAsk("form"); } }
  };
  const cancelRoom = () => { run.current++; leave(); setErr(""); setAsk("form"); };
  // Admitido pero sin conexión: o se corta, o pasa demasiado tiempo. En vez de quedarse «Conectando…» para siempre, se explica y se deja reintentar.
  useEffect(() => {
    if (!room.current || ask !== "connecting") return;
    if (status === "lost") { setAsk("failed"); return; }
    const t = setTimeout(() => { if (useViewer.getState().status !== "connected") { run.current++; leave(); setAsk("failed"); } }, 45_000);
    return () => clearTimeout(t);
  }, [ask, status]);

  const joinByCode = async () => {
    setBusy(true); setErr("");
    try {
      localStorage.setItem("dfd-stun", stun ? "1" : "0");
      const o = await fetchOffer(api, code);
      const a = await joinWithOffer(o, stun);
      await postAnswer(api, code, a);
      localStorage.setItem("dfd-join-api", api.trim());
    } catch (e) { leave(); setErr(errText(e)); }
    finally { setBusy(false); }
  };
  const joinManual = async () => {
    setBusy(true); setErr("");
    try { localStorage.setItem("dfd-stun", stun ? "1" : "0"); setAnswer(await joinWithOffer(offer, stun)); }
    catch (e) { setErr(errText(e)); }
    finally { setBusy(false); }
  };
  // Enlace con código y dirección (el que da el DM): se conecta solo.
  useEffect(() => { if (!auto.current && !room.current && url.current && rtcSupported) { auto.current = true; void joinByCode(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); } catch { setErr("No se pudo copiar: selecciona el texto y cópialo a mano."); } };
  const connecting = status === "connecting";

  if (room.current) return (
    <div className="remote-join" role="dialog" aria-label="Entrar en la partida">
      <h2>Entrar en la partida</h2>
      {!rtcSupported && <p role="alert" className="error">Este navegador no admite conexiones entre dispositivos.</p>}
      {ask === "form" && status === "lost" && <p role="alert" className="error">{viewerError ?? "Se perdió la conexión con el DM."} Vuelve a pedir entrar.</p>}
      {ask === "form" && (

        <form onSubmit={(e) => { e.preventDefault(); void enterRoom(); }}>
          <label>Tu nombre<input type="text" autoComplete="nickname" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Cómo te llama el DM" autoFocus /></label>
          <label className="opt"><input type="checkbox" checked={roomStun} onChange={(e) => setRoomStun(e.target.checked)} /><span>Conectar desde otra red<small>Déjalo activado si no estáis en la misma wifi.</small></span></label>
          <button className="btn btn-primary" disabled={!rtcSupported || !name.trim()}>Pedir entrar</button>
        </form>
      )}
      {ask === "waiting" && <><p role="status" className="ok-msg">Esperando a que el DM te dé paso…</p><button type="button" className="btn" onClick={cancelRoom}>Cancelar</button></>}
      {ask === "connecting" && <><p role="status" className="ok-msg">El DM te ha admitido. Conectando…</p><RtcDetails /></>}
      {ask === "failed" && (<>
        <p role="alert" className="error">{viewerError ?? "No se pudo establecer la conexión con el DM."}</p>
        <p className="hint small">Suele pasar cuando el DM y tú estáis en redes distintas y alguno de los routers no deja conectar directo. Prueba: que los dos activéis «Conectar desde otra red», o que os pongáis en la misma wifi, o usar datos móviles en uno de los dos.</p>
        <RtcDetails title="Detalles técnicos (enséñaselos al DM)" />
        <button type="button" className="btn btn-primary" onClick={cancelRoom}>Volver a intentar</button>
      </>)}
      {ask === "rejected" && <><p role="alert" className="error">El DM no te ha admitido.</p><button type="button" className="btn" onClick={cancelRoom}>Volver a intentar</button></>}
      {err && <p role="alert" className="error">{err}</p>}
    </div>
  );

  return (
    <div className="remote-join" role="dialog" aria-label="Conectar con el DM">
      <h2>Conectar con el DM</h2>
      {!rtcSupported && <p role="alert" className="error">Este navegador no admite conexiones entre dispositivos.</p>}
      {status === "lost" && <p role="alert" className="error">{viewerError ?? "Se perdió la conexión con el DM."} Pídele un código nuevo.</p>}
      {connecting && <p role="status" className="ok-msg">Conectando con el DM…</p>}
      <div className="seg" role="group" aria-label="Cómo conectar">
        <button type="button" className="chip" aria-pressed={tab === "code"} onClick={() => setTab("code")}>Con código</button>
        <button type="button" className="chip" aria-pressed={tab === "manual"} onClick={() => setTab("manual")}>Copiando códigos</button>
      </div>
      {tab === "code" ? (
        <form onSubmit={(e) => { e.preventDefault(); void joinByCode(); }}>
          <label>Dirección de la web del DM<input type="text" inputMode="url" autoComplete="off" value={api} onChange={(e) => setApi(e.target.value)} placeholder="https://tu-web.com" /></label>
          <label>Código<input className="code-input" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD2345" /></label>
          <button className="btn btn-primary" disabled={busy || !rtcSupported || !api.trim() || !code.trim()}>{busy ? "Conectando…" : "Conectar"}</button>
        </form>
      ) : (
        <div>
          <p className="hint"><strong>1.</strong> Pega el código que te da el DM:</p>
          <textarea rows={4} value={offer} onChange={(e) => setOffer(e.target.value)} placeholder="Código del DM" aria-label="Código del DM" />
          <button type="button" className="btn btn-primary" onClick={joinManual} disabled={busy || !rtcSupported || !offer.trim()}>{busy ? "Preparando…" : "Generar respuesta"}</button>
          {answer && (<>
            <p className="hint"><strong>2.</strong> Copia esta respuesta y pégala en la consola del DM:</p>
            <textarea readOnly rows={4} value={answer} onFocus={(e) => e.currentTarget.select()} aria-label="Código de respuesta" />
            <button type="button" className="btn" onClick={() => copy(answer)}>Copiar respuesta</button>
          </>)}
        </div>
      )}
      <label className="opt"><input type="checkbox" checked={stun} onChange={(e) => setStun(e.target.checked)} /><span>Conectar desde otra red<small>Actívalo también en la consola del DM.</small></span></label>
      {err && <p role="alert" className="error">{err}</p>}
      {onClose && <button type="button" className="btn" onClick={onClose}>Cerrar</button>}
    </div>
  );
}
