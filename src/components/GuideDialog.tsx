import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { GUIDE, searchGuide, type GuideSection } from "../guide/guide";
import { SHORTCUTS } from "./Shortcuts";
import { Icon } from "./Icon";

/** `**negrita**` y `` `tecla` `` → elementos; el resto, texto tal cual (nada de HTML). */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return <>{parts.map((p, i) => p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith("`") ? <kbd key={i}>{p.slice(1, -1)}</kbd> : <Fragment key={i}>{p}</Fragment>)}</>;
}

function Section({ s, chapter }: { s: GuideSection; chapter?: string }) {
  return (
    <section className="guide-sec">
      {chapter && <p className="guide-crumb">{chapter}</p>}
      <h3>{s.h}</h3>
      {s.p && <p><Rich text={s.p} /></p>}
      {s.steps && <ol>{s.steps.map((t, i) => <li key={i}><Rich text={t} /></li>)}</ol>}
      {s.tips && s.tips.map((t, i) => <p key={i} className="guide-tip"><Icon n="wand" size={14} /><span><Rich text={t} /></span></p>)}
    </section>
  );
}

const KEYS_ID = "keys";

/**
 * Guía del DM: capítulos a la izquierda, contenido a la derecha y buscador arriba.
 * Incluye los atajos de teclado como último capítulo.
 */
export function GuideDialog({ onClose, start }: { onClose: () => void; start?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(start ?? GUIDE[0].id);
  const [q, setQ] = useState("");
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [cur, q]);
  const hits = useMemo(() => searchGuide(q), [q]);
  const chapter = GUIDE.find((c) => c.id === cur);
  const searching = q.trim().length > 1;
  const pick = (id: string) => { setCur(id); setQ(""); };

  let content: ReactNode;
  if (searching) {
    content = hits.length
      ? <>{<p className="guide-count">{hits.length} {hits.length === 1 ? "resultado" : "resultados"}</p>}{hits.map((h, i) => <Section key={i} s={h.section} chapter={h.chapter.title} />)}</>
      : <p className="guide-empty">No hay nada con «{q.trim()}». Prueba otra palabra, o busca la acción con <kbd>Ctrl</kbd> <kbd>K</kbd>.</p>;
  } else if (cur === KEYS_ID) {
    content = (
      <>
        <h2 className="guide-title">Atajos de teclado</h2>
        <p className="guide-intro">No funcionan mientras escribes en un campo ni con un diálogo abierto.</p>
        <dl className="shortcut-list">
          {SHORTCUTS.map((s) => <div key={s.keys}><dt>{s.keys.split(" ").map((k, i) => (k === "+" || k === "–" || k === "") ? <span key={i}> {k} </span> : <kbd key={i}>{k}</kbd>)}</dt><dd>{s.what}</dd></div>)}
        </dl>
      </>
    );
  } else if (chapter) {
    const i = GUIDE.indexOf(chapter), next = GUIDE[i + 1];
    content = (
      <>
        <h2 className="guide-title"><Icon n={chapter.icon} size={22} /> {chapter.title}</h2>
        {chapter.intro && <p className="guide-intro"><Rich text={chapter.intro} /></p>}
        {chapter.sections.map((s, k) => <Section key={k} s={s} />)}
        <button className="btn guide-next" onClick={() => pick(next ? next.id : KEYS_ID)}>
          Siguiente: {next ? next.title : "Atajos de teclado"} <Icon n="next" size={16} />
        </button>
      </>
    );
  }

  return (
    <dialog ref={ref} className="guide-dialog" aria-labelledby="guide-h" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div className="dialog-head">
        <h2 id="guide-h"><Icon n="book" /> Guía del DM</h2>
        <input className="guide-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en la guía (niebla, enlace, cuadrícula…)" aria-label="Buscar en la guía" />
        <button className="btn-icon" onClick={() => ref.current?.close()} aria-label="Cerrar"><Icon n="close" /></button>
      </div>
      <div className="guide-wrap">
        <nav className="guide-nav" aria-label="Capítulos de la guía">
          {GUIDE.map((c) => (
            <button key={c.id} className={`guide-ch${!searching && cur === c.id ? " on" : ""}`} aria-current={!searching && cur === c.id ? "page" : undefined} onClick={() => pick(c.id)}>
              <Icon n={c.icon} size={16} /> <span>{c.title}</span>
            </button>
          ))}
          <button className={`guide-ch${!searching && cur === KEYS_ID ? " on" : ""}`} aria-current={!searching && cur === KEYS_ID ? "page" : undefined} onClick={() => pick(KEYS_ID)}>
            <Icon n="settings" size={16} /> <span>Atajos de teclado</span>
          </button>
        </nav>
        <div className="guide-body" ref={body} tabIndex={-1}>{content}</div>
      </div>
    </dialog>
  );
}
