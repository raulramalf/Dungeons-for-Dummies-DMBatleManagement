import { useEffect, useRef, useState } from "react";
import { loadImage, savePortraitBlob } from "../state/images";
import { CropDialog } from "./CropDialog";
import { useBattle } from "../state/store";
import type { Combatant } from "../state/types";
import { imgScaleOf, imgXOf, imgYOf } from "../state/look";

// Los retratos son pequeños y se reutilizan (fichas, lista, panel): una URL por clave, compartida.
const urlCache = new Map<string, Promise<string | null>>();
function portraitUrl(key: string) {
  let p = urlCache.get(key);
  if (!p) {
    p = loadImage(key).then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null);
    urlCache.set(key, p);
  }
  return p;
}

export function usePortraitUrl(key?: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!key) { setUrl(null); return; }
    portraitUrl(key).then((u) => { if (!cancelled) setUrl(u); });
    return () => { cancelled = true; };
  }, [key]);
  return url;
}

const initials = (name: string) => name.trim().slice(0, 2) || "?";

/** Retrato (imagen) o, si no hay, las iniciales. Un combatiente oculto nunca enseña su imagen. */
export function Portrait({ c }: { c: Pick<Combatant, "name" | "imageKey" | "revealed"> & Partial<Pick<Combatant, "imgScale" | "imgX" | "imgY">> }) {
  const url = usePortraitUrl(c.revealed ? c.imageKey : null);
  if (!c.revealed) return <span className="portrait-text">?</span>;
  const sc = imgScaleOf(c), dx = imgXOf(c), dy = imgYOf(c);
  const style = sc !== 1 || dx !== 0 || dy !== 0 ? { transform: `translate(${dx * 50}%, ${dy * 50}%) scale(${sc})` } : undefined;
  return url ? <img className="portrait-img" style={style} src={url} alt="" draggable={false} /> : <span className="portrait-text">{initials(c.name)}</span>;
}

/** Avatar clicable que abre el selector de archivos y guarda el retrato en el combatiente. */
export function PortraitPicker({ c, size = "sm", onSelect }: { c: Combatant; size?: "sm" | "lg"; onSelect?: () => void }) {
  const setPortrait = useBattle((s) => s.setPortrait);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);

  const [picked, setPicked] = useState<File | null>(null);
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) { setError(false); setPicked(file); }
  };
  const done = async (blob: Blob) => {
    setPicked(null);
    try { setPortrait(c.id, await savePortraitBlob(blob)); } catch { setError(true); }
  };

  return (
    <>
      <button
        type="button"
        className={`avatar avatar-${size} kind-${c.kind}`}
        onClick={() => (onSelect ? onSelect() : input.current?.click())}
        aria-label={onSelect ? `Ver la ficha de ${c.name}` : `Cambiar imagen de ${c.name}`}
        title={error ? "No se pudo leer la imagen" : onSelect ? "Ver su ficha" : "Cambiar imagen"}
      >
        <Portrait c={{ ...c, revealed: true }} />
        {error && <span className="avatar-error" aria-hidden>!</span>}
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={onFile} />
      {picked && <CropDialog file={picked} onCancel={() => setPicked(null)} onDone={done} />}
    </>
  );
}
