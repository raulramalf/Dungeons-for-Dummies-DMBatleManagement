import { useRef, useState } from "react";
import { useLink, useScreen, syncSupported, type ScreenMode } from "../sync";
import { playersUrl } from "../view";
import { Icon } from "./Icon";
import { RemoteDialog } from "./RemoteDialog";
import { ClearSceneButton } from "./NarrationPanel";
import { useDevices } from "../remote/host";
import { useRoom } from "../remote/room";

const MODES: { id: ScreenMode; label: string; icon: string; hint: string }[] = [
  { id: "live", label: "Mapa", icon: "map", hint: "Los jugadores ven el mapa, el orden de iniciativa y el título de la escena." },
  { id: "narration", label: "Narración", icon: "scroll", hint: "Pantalla de lectura con el texto de la escena." },
  { id: "blank", label: "Pausa", icon: "stop", hint: "Pantalla en negro mientras preparas algo." },
];

/** Panel del DM para la pantalla de jugadores: abrirla, ver si está conectada y decidir qué enseña. */
export function PlayersControl() {
  const peers = useLink((s) => s.peers);
  const { mode, setMode } = useScreen();
  const win = useRef<Window | null>(null);
  const [remote, setRemote] = useState(false);
  const nRemote = useDevices((s) => s.devices.filter((d) => d.state === "connected").length);
  const nAsk = useRoom((s) => s.requests.filter((r) => r.state === "espera").length);
  const open = () => {
    // Una ventana con nombre fijo: si ya está abierta, se reutiliza en vez de duplicarla.
    win.current = window.open(playersUrl(), "dfd-players", "popup,width=1280,height=720");
    win.current?.focus();
  };
  return (
    <>
    <details className="players-ctl">
      <summary className="btn" title="Pantalla que ven los jugadores" aria-label="Jugadores"><Icon n="monitor" /> <span className="pc-label">Jugadores</span> <span className={`dot ${peers || nRemote > 0 ? "on" : ""}`} aria-label={peers || nRemote > 0 ? "conectada" : "sin conexión"} /></summary>
      <div className="players-pop">
        <p className="hint">
          {!syncSupported
            ? "Este navegador no admite la sincronización entre ventanas."
            : peers ? "Pantalla de jugadores conectada: ve en vivo lo que haces." : "Abre la pantalla de jugadores y arrástrala a la tele o al proyector (mejor en pantalla completa con F11)."}
        </p>
        <button className="btn btn-primary" onClick={open} disabled={!syncSupported}>{peers ? "Traer al frente" : "Abrir pantalla de jugadores"}</button>
        <button type="button" className="btn" onClick={() => setRemote(true)}><Icon n="link" /> Mostrar en otro dispositivo{nRemote > 0 ? ` (${nRemote})` : ""}{nAsk > 0 && <span className="badge" role="status" aria-label={`${nAsk} jugadores esperan entrar`}>{nAsk}</span>}</button>
        <div className="seg" role="group" aria-label="Qué ven los jugadores">
          {MODES.map((m) => <button key={m.id} className="chip" aria-pressed={mode === m.id} title={m.hint} onClick={() => setMode(m.id)}><Icon n={m.icon} size={16} /> {m.label}</button>)}
        </div>
        <p className="hint">{MODES.find((m) => m.id === mode)?.hint}</p>
        <ClearSceneButton />
        <p className="hint small">La cámara 3D del mapa también se comparte: lo que mueves tú lo ven ellos. Si el navegador bloquea la ventana, permite las ventanas emergentes para este sitio.</p>
      </div>
    </details>
    {remote && <RemoteDialog onClose={() => setRemote(false)} />}
    </>
  );
}
