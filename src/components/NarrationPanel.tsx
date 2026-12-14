import { useBattle } from "../state/store";

export function NarrationPanel() {
  const { narration, setNarration } = useBattle();
  return (
    <div>
      <h3 className="panel-title">Narración</h3>
      <input
        className="full"
        placeholder="Título de la escena"
        value={narration.title}
        onChange={(e) => setNarration({ ...narration, title: e.target.value })}
      />
      <textarea
        className="full"
        rows={5}
        placeholder="El techo cruje y una lluvia de polvo cae sobre la mesa…"
        value={narration.text}
        onChange={(e) => setNarration({ ...narration, text: e.target.value })}
      />
    </div>
  );
}
