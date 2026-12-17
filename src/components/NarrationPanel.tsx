import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useShallow } from "zustand/react/shallow";
import { SCENE_ANIMS, animOf, animProp, type SceneAnim } from "../state/sceneAnim";
import { useBattle } from "../state/store";
import { releaseSceneImage, useScenes } from "../state/scenes";
import { makeSceneImage, saveImage } from "../state/images";
import { useImageState, usePortraitUrl } from "./Portrait";
import { SceneDialog, SceneNav } from "./SceneDialog";
import { DEFAULT_READ_SIZE, READ_SIZES, parseReadSize, stepReadSize } from "../state/presets";
import { Icon } from "./Icon";
import { useScreen } from "../sync";
import type { Narration } from "../state/types";

/** La imagen de una escena, con su animación de aparición (se repite cada vez que cambia la imagen). */
export function SceneArt({ imageKey, alt = "" }: { imageKey?: string | null; alt?: string }) {
  const { url, failed, loading, retry } = useImageState(imageKey);
  if (!imageKey) return null;
  if (loading) return <figure className="scene-art scene-wait" role="status" aria-live="polite"><span>Cargando la imagen…</span></figure>;
  if (failed || !url) {
    return (
      <figure className="scene-art scene-wait failed" role="status">
        <span>La imagen no ha llegado.</span>
        <button type="button" className="btn" onClick={retry}>Reintentar</button>
      </figure>
    );
  }
  return <figure className="scene-art" key={imageKey}><img src={url} alt={alt} draggable={false} /></figure>;
}

/** Elegir, cambiar o quitar la imagen de la escena actual. */
function SceneImagePicker() {
  const key = useBattle((s) => s.narration.imageKey ?? null);
  const setNarration = useBattle((s) => s.setNarration);
  const url = usePortraitUrl(key);
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError("");
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { setError("Usa una imagen PNG, JPG, WebP o GIF."); return; }
    try {
      const newKey = await saveImage(await makeSceneImage(f), "scene");
      const old = useBattle.getState().narration;
      setNarration({ ...old, imageKey: newKey });
      releaseSceneImage(old.imageKey);
    } catch { setError("No se pudo leer la imagen."); }
  };
  const remove = () => {
    const old = useBattle.getState().narration;
    setNarration({ ...old, imageKey: null });
    releaseSceneImage(old.imageKey);
  };
  return (
    <div className="scene-image">
      {key && url && <img className="si-thumb" src={url} alt="Imagen de la escena" />}
      <button type="button" className="btn" onClick={() => file.current?.click()}><Icon n="image" /> {key ? "Cambiar imagen" : "Añadir imagen"}</button>
      {key && <button type="button" className="btn" onClick={remove}><Icon n="close" size={16} /> Quitar imagen</button>}
      <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}

/**
 * «Quitar la escena»: los jugadores dejan de ver el texto y el título de la escena y vuelven al mapa.
 * No se pierde nada: «Restaurar» devuelve lo que había (y las escenas guardadas no se tocan).
 */
export function ClearSceneButton() {
  const narration = useBattle((s) => s.narration);
  const setNarration = useBattle((s) => s.setNarration);
  const mode = useScreen((s) => s.mode);
  const [prev, setPrev] = useState<Narration | null>(null);
  const has = !!(narration.title.trim() || narration.text.trim() || narration.imageKey);
  if (!has && !prev && mode !== "narration") return null;
  if (!has && prev) {
    return (
      <div className="scene-clear" role="status">
        <span>Escena quitada.</span>
        <button type="button" className="btn" onClick={() => { setNarration(prev); setPrev(null); }}>Restaurar</button>
      </div>
    );
  }
  return (
    <button type="button" className="btn btn-danger scene-clear-btn" title="Quita el título y el texto de la escena de la pantalla de jugadores y vuelve al mapa" onClick={() => {
      if (has) setPrev(narration);
      setNarration({ title: "", text: "", imageKey: null });
      useScreen.getState().setMode("live");
    }}>
      <Icon n="close" size={16} /> Quitar la escena
    </button>
  );
}

/** Botón «Escenas (N)» que abre el diálogo de escenas guardadas. */
function ScenesButton() {
  const count = useScenes((s) => s.scenes.length);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}><Icon n="film" /> Escenas{count > 0 ? ` (${count})` : ""}</button>
      {open && <SceneDialog onClose={() => setOpen(false)} />}
    </>
  );
}

export function NarrationPanel() {
  const { narration, setNarration } = useBattle(useShallow((s) => ({ narration: s.narration, setNarration: s.setNarration })));
  return (
    <div>
      <div className="narr-head">
        <h3 className="panel-title">Narración</h3>
        <SceneNav compact />
        <ScenesButton />
        <ClearSceneButton />
      </div>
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
      <SceneImagePicker />
      <SceneAnimPicker />
    </div>
  );
}

/** Elegir la animación con la que aparece la escena a los jugadores, y verla antes en la pantalla del DM. */
function SceneAnimPicker() {
  const narration = useBattle((s) => s.narration);
  const setNarration = useBattle((s) => s.setNarration);
  const [preview, setPreview] = useState(0);
  const anim = animOf(narration);
  const info = SCENE_ANIMS.find((a) => a.id === anim)!;
  useEffect(() => {
    if (!preview) return;
    const t = setTimeout(() => setPreview(0), 4500);
    return () => clearTimeout(t);
  }, [preview]);
  const pick = (id: SceneAnim) => {
    const { anim: _old, ...rest } = narration; void _old;
    setNarration({ ...rest, ...animProp(id) });
  };
  return (
    <div className="scene-anim">
      <label>Animación al mostrarla
        <select value={anim} onChange={(e) => pick(e.target.value as SceneAnim)} aria-describedby="scene-anim-hint">
          {SCENE_ANIMS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </label>
      <button type="button" className="btn" onClick={() => setPreview((n) => n + 1)} disabled={!narration.title.trim() && !narration.text.trim() && !narration.imageKey}>
        <Icon n="eye" /> Probar
      </button>
      <small id="scene-anim-hint" className="hint">{info.hint} Se ve al pasar a los jugadores a «Narración» o al cambiar de escena.</small>
      {preview > 0 && (
        <div className="players-narration scene-preview" data-anim={anim} role="dialog" aria-label="Vista previa de la escena" onClick={() => setPreview(0)}>
          <div className="pn-card" key={preview}>
            <SceneArt imageKey={narration.imageKey} alt={narration.title} />
            {narration.title && <h1>{narration.title}</h1>}
            {narration.text && <p>{narration.text}</p>}
            <small className="hint">Vista previa: solo la ves tú. Toca para cerrar.</small>
          </div>
        </div>
      )}
    </div>
  );
}

const SIZE_KEY = "dfd-read-size";
const loadSize = () => {
  try { return parseReadSize(localStorage.getItem(SIZE_KEY)); } catch { return DEFAULT_READ_SIZE; }
};

/**
 * Vista de lectura de la narración (Cinemática): título y texto grandes, sin campos de escritura, para leerlos
 * o enseñarlos en pantalla. «Editar» vuelve al panel de edición y «Listo» a la lectura.
 */
export function NarrationView() {
  const { title, text, imageKey } = useBattle((s) => s.narration);
  const [editing, setEditing] = useState(false);
  const [size, setSize] = useState(loadSize);

  const change = (delta: -1 | 1) => {
    const next = stepReadSize(size, delta);
    setSize(next);
    try { localStorage.setItem(SIZE_KEY, String(next)); } catch { /* sin almacenamiento: solo dura esta sesión */ }
  };

  if (editing) {
    return (
      <div>
        <NarrationPanel />
        <p><button className="btn btn-primary" onClick={() => setEditing(false)}><Icon n="check" /> Listo</button></p>
      </div>
    );
  }

  const empty = !title.trim() && !text.trim() && !imageKey;
  return (
    <article className="narr-read" style={{ "--read-size": `${READ_SIZES[size]}rem` } as CSSProperties} aria-label="Narración">
      <div className="narr-tools">
        <SceneNav />
        <ScenesButton />
        <button className="btn" onClick={() => change(-1)} disabled={size === 0} aria-label="Texto más pequeño">A−</button>
        <button className="btn" onClick={() => change(1)} disabled={size === READ_SIZES.length - 1} aria-label="Texto más grande">A+</button>
        <button className="btn" onClick={() => setEditing(true)}><Icon n="edit" /> Editar</button>
      </div>
      {empty ? (
        <p className="narr-empty">Sin narración. Pulsa «Editar» para escribir la escena.</p>
      ) : (
        <>
          <SceneArt imageKey={imageKey} alt={title} />
          {title.trim() && <h2 className="narr-title">{title}</h2>}
          {text.trim() && <p className="narr-text">{text}</p>}
        </>
      )}
    </article>
  );
}
