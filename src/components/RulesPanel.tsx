import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useBattle } from "../state/store";
import { useRolls } from "../state/rolls";
import type { Combatant } from "../state/types";
import { DAMAGE_TYPES, RECHARGE_LABEL, type Recharge } from "../state/rules";
import { NumInput } from "./NumInput";

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Muerte y concentración: avisos que mandan en el momento. */
export function RulesAlerts({ c }: { c: Combatant }) {
  const { rollDeathSave, stabilize, resolveConcentration } = useBattle(useShallow((s) => ({ rollDeathSave: s.rollDeathSave, stabilize: s.stabilize, resolveConcentration: s.resolveConcentration })));
  const roll = useRolls((s) => s.roll);
  const d = c.death;
  return (
    <>
      {c.hp <= 0 && c.kind !== "enemy" && (
        <section className={`rule-alert ${d?.dead ? "dead" : d?.stable ? "stable" : ""}`} aria-label="Salvaciones de muerte">
          <strong>{d?.dead ? "Muerto" : d?.stable ? "Estable a 0 PV" : "A 0 PV: salvaciones de muerte"}</strong>
          {!d?.dead && !d?.stable && (
            <>
              <div className="death-pips">
                <span>Éxitos</span>{[0, 1, 2].map((i) => <i key={i} className={i < (d?.s ?? 0) ? "ok" : ""} />)}
                <span>Fallos</span>{[0, 1, 2].map((i) => <i key={i} className={i < (d?.f ?? 0) ? "bad" : ""} />)}
              </div>
              <div className="rule-row">
                <button className="btn btn-primary" onClick={() => rollDeathSave(c.id)}>Tirar salvación (d20)</button>
                <button className="btn" onClick={() => stabilize(c.id)} title="Medicina CD 10 o un efecto que lo estabilice">Estabilizar</button>
              </div>
              <small>10 o más: éxito · 1: dos fallos · 20: recupera 1 PV. Curarle lo levanta.</small>
            </>
          )}
        </section>
      )}
      {!!c.concDC && (
        <section className="rule-alert conc" aria-label="Concentración">
          <strong>Salvación de concentración · CD {c.concDC}</strong>
          <div className="rule-row">
            <button className="btn btn-primary" onClick={() => roll(c.name, { kind: "check", n: 1, d: 20, mod: c.conSave ?? 0, label: `Concentración (CD ${c.concDC})` })}>
              Tirar CON {signed(c.conSave ?? 0)}
            </button>
            <button className="btn" onClick={() => resolveConcentration(c.id, true)}>La mantiene</button>
            <button className="btn btn-danger" onClick={() => resolveConcentration(c.id, false)}>La pierde</button>
          </div>
        </section>
      )}
    </>
  );
}

/** Defensas, duraciones, agotamiento, inspiración, espacios de conjuro, usos y descansos. */
export function RulesPanel({ c }: { c: Combatant }) {
  const { setRules, setCondRounds, rest, spendHitDie } = useBattle(useShallow((s) => ({ setRules: s.setRules, setCondRounds: s.setCondRounds, rest: s.rest, spendHitDie: s.spendHitDie })));
  const [newUse, setNewUse] = useState({ name: "", max: 1, recharge: "long" as Recharge });
  const slots = c.slots ?? Array(9).fill(0);
  const used = c.slotsUsed ?? Array(9).fill(0);
  const toggleType = (k: "resist" | "vuln" | "immune", t: string) => {
    const cur = c[k] ?? [];
    setRules(c.id, { [k]: cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t] });
  };
  const setSlot = (lvl: number, max: number) => {
    const s = slots.slice(); s[lvl] = max;
    setRules(c.id, { slots: s, slotsUsed: used.map((u, i) => Math.min(u, s[i] ?? 0)) });
  };
  const spendSlot = (lvl: number, i: number) => {
    const u = used.slice(); u[lvl] = i < u[lvl] ? i : i + 1;
    setRules(c.id, { slotsUsed: u });
  };
  const defenses = [...(c.resist ?? []).map((t) => `resiste ${t.toLowerCase()}`), ...(c.vuln ?? []).map((t) => `vulnerable a ${t.toLowerCase()}`), ...(c.immune ?? []).map((t) => `inmune a ${t.toLowerCase()}`)];
  return (
    <section className="rules-panel">
      <div className="rule-row wrap">
        <label className="rule-inline">Agotamiento
          <NumInput className="num" int min={0} max={6} value={c.exhaustion ?? 0} onValue={(v) => setRules(c.id, { exhaustion: v })} aria-label="Nivel de agotamiento" />
        </label>
        {!!c.exhaustion && <small className="rule-warn">−{2 * c.exhaustion} a las pruebas d20 · −{5 * c.exhaustion} pies{c.exhaustion >= 6 ? " · muere" : ""}</small>}
        <button className={`chip ${c.inspiration ? "on" : ""}`} aria-pressed={!!c.inspiration} onClick={() => setRules(c.id, { inspiration: !c.inspiration })} title="Inspiración heroica: repite una tirada">
          ★ Inspiración
        </button>
      </div>

      {c.conditions.length > 0 && (
        <details>
          <summary>Duración de condiciones</summary>
          <div className="rule-list">
            {c.conditions.map((k) => (
              <label key={k} className="rule-inline">{k}
                <NumInput className="num" int min={0} max={100} placeholder="∞" value={c.condRounds?.[k] ?? 0}
                  onValue={(v) => setCondRounds(c.id, k, v || null)} aria-label={`Rondas de ${k}`} /> rondas
              </label>
            ))}
            <small>Se descuenta al empezar su turno y se quita sola al llegar a 0. Vacío o 0: hasta que la quites.</small>
          </div>
        </details>
      )}

      <details>
        <summary>Defensas{defenses.length ? <span className="rule-sum"> · {defenses.join(", ")}</span> : null}</summary>
        {(["resist", "vuln", "immune"] as const).map((k) => (
          <div key={k} className="rule-types">
            <p className="eyebrow">{k === "resist" ? "Resistencia (mitad)" : k === "vuln" ? "Vulnerabilidad (doble)" : "Inmunidad (nada)"}</p>
            <div className="chips">
              {DAMAGE_TYPES.map((t) => <button key={t} className="chip sm" aria-pressed={!!c[k]?.includes(t)} onClick={() => toggleType(k, t)}>{t}</button>)}
            </div>
          </div>
        ))}
        <label className="rule-inline">Salvación de CON
          <NumInput className="num" int min={-10} max={20} value={c.conSave ?? 0} onValue={(v) => setRules(c.id, { conSave: v })} aria-label="Bonificador de salvación de Constitución" />
        </label>
      </details>

      <details open={slots.some(Boolean)}>
        <summary>Espacios de conjuro</summary>
        <div className="slot-grid">
          {slots.slice(0, Math.min(9, Math.max(1, slots.reduce((n, m, i) => (m ? i + 2 : n), 1)))).map((max, lvl) => (
            <div key={lvl} className="slot-row">
              <span className="slot-lvl">{lvl + 1}.º</span>
              <NumInput className="num" int min={0} max={9} value={max} onValue={(v) => setSlot(lvl, v)} aria-label={`Espacios de nivel ${lvl + 1}`} />
              <span className="slot-pips">
                {Array.from({ length: max }, (_, i) => (
                  <button key={i} className={`pip ${i < used[lvl] ? "used" : ""}`} onClick={() => spendSlot(lvl, i)}
                    aria-label={`Espacio ${i + 1} de nivel ${lvl + 1}: ${i < used[lvl] ? "gastado" : "libre"}`} />
                ))}
              </span>
            </div>
          ))}
        </div>
        <small>Pon cuántos tiene de cada nivel; al rellenar uno aparece el siguiente. Toca un círculo para gastarlo.</small>
      </details>

      <details open={!!c.uses?.length || !!c.legendary}>
        <summary>Usos, recargas y acciones legendarias</summary>
        <div className="rule-list">
          {(c.uses ?? []).map((u) => (
            <div key={u.id} className="use-row">
              <span className="use-name" title={RECHARGE_LABEL[u.recharge]}>{u.name} <small>{RECHARGE_LABEL[u.recharge]}</small></span>
              <span className="slot-pips">
                {Array.from({ length: u.max }, (_, i) => (
                  <button key={i} className={`pip ${i < u.used ? "used" : ""}`} aria-label={`${u.name} ${i + 1}: ${i < u.used ? "gastado" : "libre"}`}
                    onClick={() => setRules(c.id, { uses: c.uses!.map((x) => x.id === u.id ? { ...x, used: i < x.used ? i : i + 1 } : x) })} />
                ))}
              </span>
              <button className="btn-icon danger" aria-label={`Quitar ${u.name}`} onClick={() => setRules(c.id, { uses: c.uses!.filter((x) => x.id !== u.id) })}>×</button>
            </div>
          ))}
          <form className="use-add" onSubmit={(e) => {
            e.preventDefault();
            const name = newUse.name.trim(); if (!name) return;
            setRules(c.id, { uses: [...(c.uses ?? []), { id: Math.random().toString(36).slice(2, 10), name: name.slice(0, 40), max: newUse.max, used: 0, recharge: newUse.recharge }] });
            setNewUse({ ...newUse, name: "" });
          }}>
            <input value={newUse.name} onChange={(e) => setNewUse({ ...newUse, name: e.target.value })} placeholder="Furia, Aliento de fuego…" aria-label="Nombre del uso" />
            <NumInput className="num" int min={1} max={20} value={newUse.max} onValue={(v) => setNewUse({ ...newUse, max: v })} aria-label="Usos máximos" />
            <select value={newUse.recharge} onChange={(e) => setNewUse({ ...newUse, recharge: e.target.value as Recharge })} aria-label="Recuperación">
              {(Object.keys(RECHARGE_LABEL) as Recharge[]).map((r) => <option key={r} value={r}>{RECHARGE_LABEL[r]}</option>)}
            </select>
            <button className="btn">Añadir</button>
          </form>
          <div className="use-row">
            <span className="use-name">Acciones legendarias</span>
            <NumInput className="num" int min={0} max={5} value={c.legendary?.max ?? 0}
              onValue={(v) => setRules(c.id, { legendary: v ? { max: v, used: Math.min(v, c.legendary?.used ?? 0) } : undefined })} aria-label="Acciones legendarias por ronda" />
            <span className="slot-pips">
              {Array.from({ length: c.legendary?.max ?? 0 }, (_, i) => (
                <button key={i} className={`pip ${i < (c.legendary?.used ?? 0) ? "used" : ""}`} aria-label={`Acción legendaria ${i + 1}`}
                  onClick={() => setRules(c.id, { legendary: { max: c.legendary!.max, used: i < c.legendary!.used ? i : i + 1 } })} />
              ))}
            </span>
          </div>
          <small>Las legendarias y los usos «cada turno» se recuperan al empezar su turno; las recargas 5–6 se tiran solas.</small>
        </div>
      </details>

      <details>
        <summary>Dados de golpe{c.hitDice ? ` · ${c.hitDice.max - c.hitDice.used}/${c.hitDice.max} d${c.hitDice.die}` : ""}</summary>
        <div className="rule-row wrap">
          <label className="rule-inline">Dado
            <select value={c.hitDice?.die ?? 8} onChange={(e) => setRules(c.id, { hitDice: { die: Number(e.target.value), max: c.hitDice?.max ?? 1, used: c.hitDice?.used ?? 0 } })} aria-label="Tipo de dado de golpe">
              {[6, 8, 10, 12].map((d) => <option key={d} value={d}>d{d}</option>)}
            </select>
          </label>
          <label className="rule-inline">Cuántos
            <NumInput className="num" int min={0} max={30} value={c.hitDice?.max ?? 0} onValue={(v) => setRules(c.id, { hitDice: v ? { die: c.hitDice?.die ?? 8, max: v, used: Math.min(c.hitDice?.used ?? 0, v) } : undefined })} aria-label="Número de dados de golpe" />
          </label>
          <label className="rule-inline">Mod. CON
            <NumInput className="num" int min={-5} max={10} value={c.conMod ?? 0} onValue={(v) => setRules(c.id, { conMod: v })} aria-label="Modificador de Constitución" />
          </label>
          <button className="btn" onClick={() => spendHitDie(c.id)} disabled={!c.hitDice || c.hitDice.used >= c.hitDice.max || c.hp >= c.maxHp}
            title="En un descanso corto: tira el dado + CON y cura eso">Gastar un dado</button>
        </div>
        <small className="hint">Se gastan en el descanso corto, de uno en uno. El descanso largo los devuelve todos.</small>
      </details>

      <div className="rule-row">
        <button className="btn" onClick={() => rest("short", c.id)} title="Recupera los usos de descanso corto">Descanso corto</button>
        <button className="btn" onClick={() => rest("long", c.id)} title="PV al máximo, espacios y usos, y −1 agotamiento">Descanso largo</button>
      </div>
    </section>
  );
}
