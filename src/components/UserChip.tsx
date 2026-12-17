import { isConnected, useWeb } from "../api/connection";
import { Icon } from "./Icon";

/** Quién ha iniciado sesión, en la barra superior. Pulsarlo vuelve al inicio (biblioteca o portada). */
export function UserChip({ onOpen }: { onOpen: () => void }) {
  const web = useWeb();
  const on = isConnected(web);
  return (
    <button className={`btn user-chip${on ? " on" : ""}`} onClick={onOpen} title={on ? `Sesión iniciada como ${web.usuario}. Abrir el inicio y tu biblioteca` : "Iniciar sesión con tu cuenta de Dungeons for Dummies"}>
      <span className="user-avatar" aria-hidden="true">{on ? (web.usuario ?? "D").trim().charAt(0).toUpperCase() : <Icon n="home" size={15} />}</span>
      <span className="user-name">{on ? web.usuario : "Entrar"}</span>
    </button>
  );
}
