import { useRef, useState, type FormEvent } from "react";
import { savePortraitBlob } from "../state/images";
import { useBattle } from "../state/store";
import type { Kind } from "../state/types";
import { CropDialog } from "./CropDialog";
import { Icon } from "./Icon";
import { CREATURE_SIZES } from "../state/look";
import { NumInput } from "./NumInput";

export function AddCombatant() {
  const add = useBattle((s) => s.addCombatant);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("enemy");
  const [initiative, setInitiative] = useState(10);
  const [hp, setHp] = useState(10);
  const [ac, setAc] = useState(12);
  const [copies, setCopies] = useState(1);
  const [size, setSize] = useState(1);
  const [hidden, setHidden] = useState(false);
  const [image, setImage] = useState<Blob | null>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const base = name.trim();
    if (!base) return;
    setError("");
    // Una sola imagen procesada y compartida por todas las copias.
    let imageKey: string | null = null;
    if (image) {
      try { imageKey = await savePortraitBlob(image); }
      catch { setError("No se pudo leer la imagen; se añade sin ella."); }
    }
    for (let i = 1; i <= copies; i++) {
      add({
        name: copies > 1 ? `${base} ${i}` : base,
        kind, initiative, hp, maxHp: hp, ac, imageKey, ...(size !== 1 ? { size } : {}), ...(hidden && kind !== "pc" ? { hidden: true } : {}),
      });
    }
    setName("");
    setCopies(1);
    setImage(null);
    setSize(1);
  };

  return (
    <form className="add-form" onSubmit={submit}>
      <input placeholder="Nombre (p. ej. Goblin)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre" />
      <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} aria-label="Tipo">
        <option value="enemy">Enemigo</option>
        <option value="pc">Jugador</option>
        <option value="ally">Aliado</option>
      </select>
      <label>Ini <NumInput className="num" int value={initiative} onValue={setInitiative} /></label>
      <label>PV <NumInput className="num" int min={1} value={hp} onValue={setHp} /></label>
      <label>CA <NumInput className="num" int min={0} value={ac} onValue={setAc} /></label>
      <label title="Casillas que ocupa su ficha en el mapa">Tamaño
        <select value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Tamaño de la ficha">{CREATURE_SIZES.map((p) => <option key={p.v} value={p.v}>{p.label}</option>)}</select>
      </label>
      {kind !== "pc" && (
        <label className="chk" title="Los jugadores no ven su ficha ni su nombre hasta que lo descubras o lo vean">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> Oculto a los jugadores
        </label>
      )}
      <label>× <NumInput className="num" int min={1} max={20} value={copies} onValue={setCopies} /></label>
      <button type="button" className="btn" onClick={() => fileRef.current?.click()} aria-label="Elegir imagen de la ficha">
        <Icon n="image" /> {image ? "Imagen lista" : "Imagen"}
      </button>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { setPicked(e.target.files?.[0] ?? null); e.target.value = ""; }} />
      {picked && <CropDialog file={picked} onCancel={() => setPicked(null)} onDone={(b) => { setImage(b); setPicked(null); }} />}
      <button className="btn btn-primary" type="submit">Añadir</button>
      {error && <p role="alert" className="error full">{error}</p>}
    </form>
  );
}
