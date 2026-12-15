import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useBattle } from "../state/store";
import { deleteImage, saveImage } from "../state/images";
import { DEFAULT_ADJ, isDefaultAdj } from "../state/imageAdjust";
import type { ImageAdjust, MapDef } from "../state/types";
import { Icon } from "./Icon";

/** Nombre del mapa: se confirma al salir del campo o con Enter. */
export function MapNameField({ map }: { map: MapDef }) {
  const updateMap = useBattle((s) => s.updateMap);
  const [name, setName] = useState(map.name);
  useEffect(() => setName(map.name), [map.id, map.name]);
  const commit = () => { const n = name.trim().slice(0, 80); if (n && n !== map.name) updateMap(map.id, { name: n }); else setName(map.name); };
  return (
    <label className="toggle map-name">Nombre
      <input type="text" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} aria-label="Nombre del mapa" />
    </label>
  );
}

/**
 * Edición de un mapa subido como imagen: cambiar la imagen, girarla, moverla y escalarla bajo la cuadrícula
 * (para que las casillas dibujadas coincidan con las de la rejilla) y ajustar el brillo.
 * Los deslizadores se aplican al soltar, para no redibujar el mapa en cada paso.
 */
export function ImageAdjustPanel({ map }: { map: MapDef }) {
  const updateMap = useBattle((s) => s.updateMap);
  const traceImageMap = useBattle((s) => s.traceImageMap);
  const cur = map.imgAdj ?? DEFAULT_ADJ;
  const [draft, setDraft] = useState<ImageAdjust>(cur);
  useEffect(() => setDraft(map.imgAdj ?? DEFAULT_ADJ), [map.id, map.imgAdj]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  const commit = (a: ImageAdjust = draft) => updateMap(map.id, { imgAdj: isDefaultAdj(a) ? undefined : a });
  const rotate = (d: 1 | -1) => { const a = { ...draft, rot: ((draft.rot + d + 4) % 4) as ImageAdjust["rot"] }; setDraft(a); commit(a); };
  const reset = () => { setDraft(DEFAULT_ADJ); commit(DEFAULT_ADJ); };

  const replace = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
    setError("");
    try {
      const key = await saveImage(file);
      const old = map.imageKey;
      updateMap(map.id, { imageKey: key });
      if (old && old !== key) deleteImage(old);
    } catch { setError("No se pudo leer la imagen."); }
  };

  const slider = (label: string, k: "dx" | "dy" | "zoom" | "bright", min: number, max: number, step: number, fmt: (n: number) => string) => (
    <label className="adj-row">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={draft[k]} aria-label={label}
        onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })}
        onPointerUp={() => commit()} onKeyUp={() => commit()} onBlur={() => commit()} />
      <output>{fmt(draft[k])}</output>
    </label>
  );

  return (
    <fieldset className="adj-panel">
      <legend>{map.terrain ? "Plantilla para calcar" : "Imagen del mapa"}</legend>
      <div className="adj-actions">
        <button className="btn" onClick={() => fileRef.current?.click()}><Icon n="image" size={16} /> Cambiar imagen</button>
        <button className="btn-icon" onClick={() => rotate(-1)} aria-label="Girar a la izquierda" title="Girar a la izquierda"><Icon n="rotl" /></button>
        <button className="btn-icon" onClick={() => rotate(1)} aria-label="Girar a la derecha" title="Girar a la derecha"><Icon n="rotr" /></button>
        <button className="btn" onClick={reset} disabled={isDefaultAdj(draft) && isDefaultAdj(map.imgAdj)}>Restablecer</button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={replace} />
      </div>
      {map.terrain && (
        <label className="adj-row">
          <span>Visibilidad de la plantilla</span>
          <input type="range" min={0} max={1} step={0.05} value={map.underlay ?? 0.5} aria-label="Visibilidad de la plantilla"
            onChange={(e) => updateMap(map.id, { underlay: Number(e.target.value) })} />
          <output>{Math.round((map.underlay ?? 0.5) * 100)} %</output>
        </label>
      )}
      {slider("Mover a los lados", "dx", -Math.ceil(map.cols / 2), Math.ceil(map.cols / 2), 0.05, (n) => `${n.toFixed(2)} casillas`)}
      {slider("Mover arriba y abajo", "dy", -Math.ceil(map.rows / 2), Math.ceil(map.rows / 2), 0.05, (n) => `${n.toFixed(2)} casillas`)}
      {slider("Tamaño", "zoom", 0.5, 2, 0.01, (n) => `${Math.round(n * 100)} %`)}
      {slider("Brillo", "bright", 0.4, 1.6, 0.05, (n) => `${Math.round(n * 100)} %`)}
      <p className="hint">{map.terrain
        ? "La imagen se ve semitransparente bajo el editor, solo para ti. Pinta suelos y muros encima y ajusta la plantilla hasta que encajen."
        : "Ajusta la imagen bajo la cuadrícula hasta que las casillas del dibujo coincidan con la rejilla. Las columnas y filas (más abajo) fijan cuántas casillas tiene el mapa."}</p>
      {!map.terrain && (
        <button className="btn btn-primary" onClick={() => { if (confirm("Se creará un mapa editable del mismo tamaño y la imagen quedará como plantilla para calcar encima. Las fichas, la niebla y los objetos se conservan. ¿Convertir?")) traceImageMap(map.id); }}>
          <Icon n="wand" size={16} /> Convertir en mapa editable
        </button>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </fieldset>
  );
}
