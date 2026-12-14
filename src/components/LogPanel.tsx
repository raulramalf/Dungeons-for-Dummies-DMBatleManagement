import { useBattle } from "../state/store";

export function LogPanel() {
  const log = useBattle((s) => s.log);
  return (
    <div>
      <h3 className="panel-title">Registro</h3>
      {log.length === 0 ? (
        <p className="empty">Aún no ha pasado nada.</p>
      ) : (
        <ul className="log">
          {log.slice(0, 30).map((l) => (
            <li key={l.id}><span className="round-tag num">R{l.round}</span> {l.text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
