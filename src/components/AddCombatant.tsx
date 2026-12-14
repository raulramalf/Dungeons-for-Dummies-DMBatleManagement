import { useState, type FormEvent } from "react";
import { useBattle } from "../state/store";
import type { Kind } from "../state/types";

export function AddCombatant() {
  const add = useBattle((s) => s.addCombatant);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("enemy");
  const [initiative, setInitiative] = useState(10);
  const [hp, setHp] = useState(10);
  const [ac, setAc] = useState(12);
  const [copies, setCopies] = useState(1);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const base = name.trim();
    if (!base) return;
    for (let i = 1; i <= copies; i++) {
      add({
        name: copies > 1 ? `${base} ${i}` : base,
        kind, initiative, hp, maxHp: hp, ac,
      });
    }
    setName("");
    setCopies(1);
  };

  const num = (set: (n: number) => void) => (e: React.ChangeEvent<HTMLInputElement>) => set(Number(e.target.value) || 0);

  return (
    <form className="add-form" onSubmit={submit}>
      <input placeholder="Nombre (p. ej. Goblin)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre" />
      <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} aria-label="Tipo">
        <option value="enemy">Enemigo</option>
        <option value="pc">Jugador</option>
        <option value="ally">Aliado</option>
      </select>
      <label>Ini <input className="num" type="number" value={initiative} onChange={num(setInitiative)} /></label>
      <label>PV <input className="num" type="number" min={1} value={hp} onChange={num(setHp)} /></label>
      <label>CA <input className="num" type="number" min={0} value={ac} onChange={num(setAc)} /></label>
      <label>× <input className="num" type="number" min={1} max={20} value={copies} onChange={num((n) => setCopies(Math.min(20, Math.max(1, n))))} /></label>
      <button className="btn btn-primary" type="submit">Añadir</button>
    </form>
  );
}
