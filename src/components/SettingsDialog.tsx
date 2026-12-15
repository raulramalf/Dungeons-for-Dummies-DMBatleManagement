import { useEffect, useRef, useState } from "react";
import { ACCENTS, SHAPES, UI_SIZES, useSettings, type Side } from "../state/settings";
import { LEVEL_HINT, LEVEL_LABEL, currentLevel, getPref, onQuality, setPref, setShadows, shadowsOn, type QualityPref } from "../map3d/quality";
import { Icon } from "./Icon";

const Seg = <T extends string | number>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) => (
  <div className="seg-row" role="group" aria-label={label}>
    {options.map((o) => <button key={String(o.id)} type="button" className="chip" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>)}
  </div>
);
const sides: { id: Side; label: string }[] = [{ id: "left", label: "Izquierda" }, { id: "right", label: "Derecha" }];

/** Ajustes del DM: aspecto de la interfaz, de las fichas y distribución. Se guardan en este dispositivo. */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const s = useSettings();
  const [pref, setPrefState] = useState<QualityPref>(getPref());
  const [lvl, setLvl] = useState(currentLevel());
  useEffect(() => onQuality(() => { setPrefState(getPref()); setLvl(currentLevel()); }), []);
  useEffect(() => { dlg.current?.showModal(); }, []);

  return (
    <dialog ref={dlg} className="data-dialog settings-dialog" onClose={onClose}>
      <header className="dialog-head"><h2>Ajustes</h2><button className="btn-icon" onClick={() => dlg.current?.close()} aria-label="Cerrar"><Icon n="close" /></button></header>
      <p className="hint">Se guardan en este dispositivo y la pantalla de jugadores los sigue al instante.</p>

      <section className="set-sec">
        <h3>Aspecto</h3>
        <div className="set-row"><span>Color de acento</span>
          <div className="swatches" role="group" aria-label="Color de acento">
            {ACCENTS.map((a) => <button key={a.color} type="button" className="swatch" style={{ background: a.color }} aria-pressed={s.accent === a.color} title={a.name} aria-label={a.name} onClick={() => s.set({ accent: a.color })} />)}
            <label className="swatch custom" title="Otro color"><input type="color" value={s.accent} onChange={(e) => s.set({ accent: e.target.value })} aria-label="Otro color" /></label>
          </div>
        </div>
        <div className="set-row"><span>Fondo</span><Seg label="Fondo" value={s.theme} options={[{ id: "dark", label: "Gris oscuro" }, { id: "night", label: "Negro" }]} onChange={(theme) => s.set({ theme })} /></div>
        <div className="set-row"><span>Tamaño de la interfaz</span><Seg label="Tamaño" value={s.ui} options={UI_SIZES.map((u) => ({ id: u.value, label: u.label }))} onChange={(ui) => s.set({ ui })} /></div>
      </section>

      <section className="set-sec">
        <h3>Fichas</h3>
        <div className="set-row"><span>Forma</span><Seg label="Forma" value={s.tokenShape} options={SHAPES} onChange={(tokenShape) => s.set({ tokenShape })} /></div>
        <div className="set-row"><span>Tamaño en el mapa</span>
          <label className="range"><input type="range" min={0.7} max={1.6} step={0.05} value={s.tokenScale} onChange={(e) => s.set({ tokenScale: Number(e.target.value) })} aria-label="Tamaño de las fichas" /><output>{Math.round(s.tokenScale * 100)}%</output></label>
        </div>
        <div className="set-row"><span>Mostrar</span>
          <div className="seg-row">
            <label className="toggle"><input type="checkbox" checked={s.tokenName} onChange={(e) => s.set({ tokenName: e.target.checked })} />Nombre</label>
            <label className="toggle"><input type="checkbox" checked={s.tokenHp} onChange={(e) => s.set({ tokenHp: e.target.checked })} />Barra de vida</label>
          </div>
        </div>
        <p className="hint">En la presentación a jugadores los enemigos no enseñan su vida, tengas esto como lo tengas.</p>
      </section>

      <section className="set-sec">
        <h3>Mapa 2D</h3>
        <div className="set-row"><span>Cuadrícula</span>
          <div className="seg-row">
            <label className="range"><input type="range" min={0} max={0.8} step={0.02} value={s.gridOpacity} onChange={(e) => s.set({ gridOpacity: Number(e.target.value) })} aria-label="Opacidad de la cuadrícula" /><output>{Math.round(s.gridOpacity * 100)}%</output></label>
            <label className="swatch custom" title="Color de la cuadrícula"><input type="color" value={s.gridColor} onChange={(e) => s.set({ gridColor: e.target.value })} aria-label="Color de la cuadrícula" /></label>
          </div>
        </div>
        <div className="set-row"><span>Puertas, cofres y objetos</span><Seg label="Marcadores" value={s.featureStyle} options={[{ id: "icon", label: "Con icono" }, { id: "dot", label: "Punto discreto" }]} onChange={(featureStyle) => s.set({ featureStyle })} /></div>
        <div className="set-row"><span>Niebla que ves tú</span>
          <label className="range"><input type="range" min={0.3} max={0.9} step={0.02} value={s.dmFog} onChange={(e) => s.set({ dmFog: Number(e.target.value) })} aria-label="Opacidad de la niebla del DM" /><output>{Math.round(s.dmFog * 100)}%</output></label>
        </div>
        <div className="set-row"><span>Alturas</span>
          <label className="toggle"><input type="checkbox" checked={s.heightNumbers} onChange={(e) => s.set({ heightNumbers: e.target.checked })} />Número de altura en las casillas elevadas</label>
        </div>
        <p className="hint">Con la rueda del ratón, los botones +/− o pellizcando con dos dedos acercas el mapa; arrástralo para moverte y pulsa 0 para ajustarlo.</p>
      </section>

      <section className="set-sec">
        <h3>Distribución</h3>
        <div className="set-row"><span>Herramientas del mapa</span><Seg label="Herramientas" value={s.railSide} options={sides} onChange={(railSide) => s.set({ railSide })} /></div>
        <div className="set-row"><span>Panel de turno e iniciativa</span><Seg label="Panel" value={s.sidePanel} options={sides} onChange={(sidePanel) => s.set({ sidePanel })} /></div>
        <div className="set-row"><span>Calidad del 3D</span>
          <Seg label="Calidad del 3D" value={pref} options={(["auto", "high", "medium", "low"] as QualityPref[]).map((id) => ({ id, label: LEVEL_LABEL[id] }))} onChange={setPref} />
        </div>
        <p className="hint">{LEVEL_HINT[pref]}{pref === "auto" ? ` (ahora: ${LEVEL_LABEL[lvl]})` : ""}.</p>
        <div className="set-row"><span>Sombras en el 3D</span>
          <label className="toggle"><input type="checkbox" defaultChecked={shadowsOn()} onChange={(e) => setShadows(e.target.checked)} />Activadas (quítalas si la tablet va justa)</label>
        </div>
      </section>

      <div className="dialog-actions">
        <button className="btn" onClick={() => s.reset()}>Restablecer</button>
        <button className="btn btn-primary" onClick={() => dlg.current?.close()}>Listo</button>
      </div>
    </dialog>
  );
}
