import { releaseMapImages } from "../state/mapImages";
import { useShallow } from "zustand/react/shallow";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useBattle } from "../state/store";
import { useUi, type Tool } from "../state/ui";
import { VIEW_PRESETS, activePreset } from "../state/presets";
import type { ModuleId } from "../state/types";
import { LEVEL_LABEL, getPref, onQuality, setPref, setShadows, shadowsOn, type QualityPref } from "../map3d/quality";
import { Icon } from "./Icon";
import { InstallButton } from "../pwa";
import { useRolls } from "../state/rolls";

const MODULE_LABELS: Record<ModuleId, string> = { map: "Mapa", initiative: "Iniciativa", active: "Combatiente activo", narration: "Narración", log: "Registro" };

/** Una entrada del menú: acción, interruptor (checked) o separador/título. */
type Item =
  | { sep: true }
  | { head: string }
  | { label: string; icon?: string; run: () => void; checked?: boolean; disabled?: boolean; hint?: string; key?: string; keep?: boolean };

export interface MenuActions {
  presentable: boolean; hasMap: boolean;
  present: () => void; mapOnly: () => void; settings: () => void; encounters: () => void; web: () => void; data: () => void;
  guide: (chapter?: string) => void;
  home: () => void;
  maps: () => void;
  fullscreen: { supported: boolean; active: boolean; toggle: () => void };
}

/**
 * Barra de menús superior: todas las opciones de la app agrupadas en desplegables
 * (Archivo, Mapa, Herramientas, Vista, Combate). Es una puerta a lo que ya existe: el mapa
 * se controla a través del estado compartido `useUi`, así que menú y mapa no se desincronizan.
 */
export type Menu = { id: string; label: string; icon: string; items: Item[]; extra?: ReactNode };
export type { Item as MenuItem };

/** Todos los menús de la app como datos: los usan la barra de menús y la paleta de comandos (Ctrl+K). */
export function useMenus(a: MenuActions): Menu[] {
  const b = useBattle(useShallow((s) => ({ activeMapId: s.activeMapId, addFloor: s.addFloor, combatants: s.combatants, convertOverlay: s.convertOverlay, drawOnImage: s.drawOnImage, maps: s.maps, modules: s.modules, nextTurn: s.nextTurn, past: s.past, prevTurn: s.prevTurn, removeMap: s.removeMap, removeMaps: s.removeMaps, resetBattle: s.resetBattle, rollInitiative: s.rollInitiative, setFogAll: s.setFogAll, setModules: s.setModules, shelveMaps: s.shelveMaps, started: s.started, toggleModule: s.toggleModule, traceImageMap: s.traceImageMap, undo: s.undo, updateMap: s.updateMap })));
  const ui = useUi();
  const pref = useSyncExternalStore(onQuality, getPref, getPref);
  const shadows = useSyncExternalStore(onQuality, shadowsOn, shadowsOn);
  const map = b.maps.find((m) => m.id === b.activeMapId);
  const preset = activePreset(b.modules);
  const hasMap = !!map;

  const tool = (id: Tool, label: string, icon: string, off?: boolean): Item => ({ label, icon, checked: ui.tool === id, disabled: !hasMap || off, run: () => ui.set({ tool: id }) });
  const confirmReset = () => { if (confirm("¿Vaciar la batalla actual?")) b.resetBattle(); };

  const menus: Menu[] = [
    { id: "file", label: "Archivo", icon: "save", items: [
      { label: "Inicio y biblioteca…", icon: "home", run: a.home, hint: "Entrar con tu cuenta y tus carpetas de partidas, mapas y campañas" },
      { label: "Exportar / importar…", icon: "save", run: a.data, hint: "Batalla, mapas, escenas y encuentros en un archivo" },
      { label: "Encuentros guardados…", icon: "book", run: a.encounters },
      { label: "Imprimir el mapa… (PDF por hojas)", icon: "download", disabled: !map?.terrain || !!map.overlay, run: () => ui.set({ printMap: true }), hint: "Reparte el mapa en hojas A4 (u otro papel) para imprimirlo y pegarlo" },
      { label: "Conectar con la web…", icon: "link", run: a.web, hint: "Importar bestiario y campañas; enviar la crónica" },
      { sep: true },
      { label: "Vaciar batalla", icon: "trash", run: confirmReset, hint: "Quita combatientes y fichas; conserva los mapas" },
    ], extra: <InstallButton /> },
    { id: "map", label: "Mapa", icon: "map", items: [
      { label: "Nuevo mapa editable…", icon: "wand", run: () => ui.set({ newMap: true }), hint: "Mazmorra, cueva, castillo… del tamaño que quieras" },
      { label: "Mapas de ejemplo…", icon: "map", run: () => ui.set({ samples: true }) },
      { label: "Ajustar la cuadrícula y los metros…", icon: "grid", checked: ui.gridPanel, disabled: !map, run: () => ui.set({ gridPanel: !ui.gridPanel }), hint: "Columnas, filas, metros por casilla y alinear la rejilla con la imagen" },
      { label: "Importar tileset…", icon: "upload", run: () => ui.set({ tilesets: true }), hint: "Sube una imagen con tiles (como RPG Maker): se escalan solos a una casilla" },
      { label: "Subir una imagen…", icon: "image", run: () => ui.set({ uploadTick: ui.uploadTick + 1 }) },
      { label: "Tablero vacío", icon: "grid", run: () => ui.set({ blankTick: ui.blankTick + 1 }) },
      map?.terrain
        ? { label: map.overlay ? "Editar el dibujo sobre la imagen" : "Editar este mapa", icon: "pencil", checked: ui.tool === "terrain", run: () => ui.set({ tool: "terrain" }), hint: map.overlay ? "Ya dibujas sobre esta imagen: pinta muros, agua y terreno con la herramienta «Editar mapa» (lápiz, tecla 5). Para quitarlo todo: Ajustes del mapa → «Quitar el dibujo»." : "Este mapa ya es editable: usa la herramienta «Editar mapa» (lápiz, tecla 5)." }
        : { label: "Dibujar sobre la imagen", icon: "pencil", disabled: !map || !map.imageKey || !!map.sample, run: () => map && b.drawOnImage(map.id), hint: "La imagen se queda y pintas encima muros, agua y terreno; los muros frenan a los jugadores" },
      { label: "Convertir en mapa editable", icon: "wand", disabled: !map || !!map.sample || (!!map.terrain && !map.overlay), run: () => { if (!map) return; if (map.overlay) b.convertOverlay(map.id); else b.traceImageMap(map.id); }, hint: map?.overlay ? "Conserva lo que dibujaste; lo vacío pasa a suelo de losas y la imagen queda de plantilla para calcar" : "El mapa de imagen pasa a suelos y muros editables, con la imagen de plantilla" },
      { sep: true },
      { label: "Niebla de guerra", icon: "cloud", checked: !!map?.fogEnabled, disabled: !hasMap, run: () => map && b.updateMap(map.id, { fogEnabled: !map.fogEnabled }) },
      { label: "Revelar todo", icon: "sun", disabled: !map?.fogEnabled, run: () => map && b.setFogAll(map.id, true) },
      { label: "Ocultar todo", icon: "cloud", disabled: !map?.fogEnabled, run: () => map && b.setFogAll(map.id, false) },
      { sep: true },
      { label: "Mostrar cuadrícula", icon: "grid", checked: !!map?.showGrid, disabled: !hasMap, run: () => map && b.updateMap(map.id, { showGrid: !map.showGrid }) },
      { label: "Ajustar a casilla", icon: "target", checked: ui.snap, run: () => ui.set({ snap: !ui.snap }) },
      { label: "Planta arriba", icon: "up", disabled: !map?.terrain || !!map.overlay, run: () => map && b.addFloor(map.id, 1) },
      { label: "Sótano", icon: "down", disabled: !map?.terrain || !!map.overlay, run: () => map && b.addFloor(map.id, -1) },
      { sep: true },
      { label: "Eliminar este mapa", icon: "trash", disabled: !hasMap, run: () => { if (map && confirm(`¿Eliminar «${map.name}»?`)) { b.removeMap(map.id); releaseMapImages([map.imageKey]); } } },
      { label: "Gestionar mapas…", icon: "layers", disabled: b.maps.length === 0, run: a.maps, hint: "Ocultar, mostrar o eliminar varios mapas a la vez" },
      { label: "Ocultar todos los mapas", icon: "eyeoff", disabled: !b.maps.some((m) => !m.shelved), run: () => b.shelveMaps(b.maps.map((m) => m.id), true), hint: "Se guardan; vuelven con «Mostrar todos los mapas»" },
      { label: "Mostrar todos los mapas", icon: "eye", disabled: !b.maps.some((m) => m.shelved), run: () => b.shelveMaps(b.maps.map((m) => m.id), false) },
      { label: "Eliminar todos los mapas…", icon: "trash", disabled: b.maps.length === 0, run: () => { if (confirm(`¿Eliminar los ${b.maps.length} mapas con sus fichas, áreas y niebla? No se puede deshacer.`)) { const keys = b.maps.map((m) => m.imageKey); b.removeMaps(b.maps.map((m) => m.id)); releaseMapImages(keys); } } },
    ] },
    { id: "tools", label: "Herramientas", icon: "hand", items: [
      tool("move", "Mover fichas", "hand"),
      tool("measure", "Medir distancias", "ruler"),
      tool("area", "Áreas de conjuro", "blast"),
      tool("feature", "Puertas y objetos", "door"),
      { sep: true },
      tool("reveal", "Revelar niebla", "sun", !map?.fogEnabled),
      tool("hide", "Ocultar con niebla", "cloud", !map?.fogEnabled),
      tool("terrain", "Editar mapa", "pencil", !map?.terrain),
      { sep: true },
      { head: "Al medir" },
      { label: "Línea entre dos puntos", icon: "line", checked: ui.measureMode === "line", run: () => ui.set({ measureMode: "line", tool: "measure" }) },
      { label: "Radio de zona (esfera)", icon: "circle", checked: ui.measureMode === "radius", run: () => ui.set({ measureMode: "radius", tool: "measure" }) },
    ] },
    { id: "view", label: "Vista", icon: "cube", items: [
      { label: "Mapa en 3D", icon: "cube", checked: ui.view === "3d", run: () => ui.set({ view: "3d" }) },
      { label: "Mapa en 2D", icon: "grid", checked: ui.view === "2d", run: () => ui.set({ view: "2d" }) },
      { sep: true },
      { head: "Zoom del mapa 2D" },
      { keep: true, label: "Acercar", icon: "plus", disabled: ui.view !== "2d", run: () => ui.set({ zoom: ui.zoom * 1.25 }), key: "+" },
      { keep: true, label: "Alejar", icon: "minus", disabled: ui.view !== "2d", run: () => ui.set({ zoom: ui.zoom / 1.25 }), key: "−" },
      { label: "Ajustar a la ventana", icon: "target", disabled: ui.view !== "2d", run: () => ui.set({ zoom: 1, fitTick: ui.fitTick + 1 }), key: "0" },
      { sep: true },
      { head: "Muros en 3D" },
      { label: "Altos", checked: ui.walls === "high", run: () => ui.set({ walls: "high" }) },
      { label: "Bajos", checked: ui.walls === "low", run: () => ui.set({ walls: "low" }) },
      { label: "Ocultos", checked: ui.walls === "off", run: () => ui.set({ walls: "off" }) },
      { sep: true },
      { head: "Calidad del 3D" },
      ...(["auto", "high", "medium", "low"] as QualityPref[]).map((q): Item => ({ label: LEVEL_LABEL[q], icon: "gauge", checked: pref === q, run: () => setPref(q) })),
      { label: "Sombras", icon: "shadow", checked: shadows, run: () => setShadows(!shadows) },
    ] },
    { id: "layout", label: "Pantalla", icon: "layers", items: [
      { head: "Qué se ve" },
      ...VIEW_PRESETS.map((p): Item => ({ label: p.label, checked: preset === p.id, hint: p.hint, run: () => b.setModules(p.modules) })),
      { sep: true },
      ...(Object.keys(MODULE_LABELS) as ModuleId[]).map((m): Item => ({ label: MODULE_LABELS[m], checked: b.modules[m], run: () => b.toggleModule(m) })),
      { sep: true },
      { label: "Solo mapa", icon: "map", disabled: !a.hasMap, run: a.mapOnly, hint: "El mapa ocupa toda la ventana (Esc para volver)" },
      { label: "Presentar", icon: "clapper", disabled: !a.presentable, run: a.present, hint: "Disponible en la vista Cinemática" },
      ...(a.fullscreen.supported ? [{ label: a.fullscreen.active ? "Salir de pantalla completa" : "Pantalla completa", icon: a.fullscreen.active ? "exitfull" : "full", run: a.fullscreen.toggle } as Item] : []),
      { sep: true },
      { label: "Ajustes…", icon: "settings", run: a.settings, hint: "Colores, tamaño, fichas, mapa 2D y calidad" },
    ] },
    { id: "combat", label: "Combate", icon: "swords", items: [
      { label: b.started ? "Siguiente turno" : "Empezar combate", icon: "next", run: b.nextTurn },
      { label: "Turno anterior", icon: "prev", disabled: !b.started, run: b.prevTurn },
      { label: "Deshacer último cambio", icon: "undo", disabled: b.past.length === 0, run: b.undo },
      { sep: true },
      { label: "Tirar dados…", icon: "d20", run: () => useRolls.getState().show(true), hint: "Dados libres, objetivo, ventaja y crítico" },
      { label: "Tirar iniciativa de todos", icon: "swords", disabled: b.combatants.length === 0, run: () => b.rollInitiative("all"), hint: "d20 + el modificador guardado de cada uno" },
      { label: "Tirar iniciativa de los enemigos", icon: "skull", disabled: !b.combatants.some((c) => c.kind === "enemy"), run: () => b.rollInitiative("enemies") },
    ] },
    { id: "help", label: "Ayuda", icon: "book", items: [
      { label: "Guía del DM", icon: "book", run: () => a.guide(), hint: "Cómo usar cada parte de la app, paso a paso" },
      { label: "Primeros pasos", icon: "d20", run: () => a.guide("start") },
      { label: "Lo que ven los jugadores", icon: "monitor", run: () => a.guide("players") },
      { label: "Problemas frecuentes", icon: "scroll", run: () => a.guide("faq") },
      { label: "Atajos de teclado", icon: "settings", run: () => a.guide("keys"), key: "?" },
    ] },
  ];
  return menus;
}

export function MenuBar({ a }: { a: MenuActions }) {
  const [open, setOpen] = useState<string | null>(null);
  const bar = useRef<HTMLElement>(null);
  const menus = useMenus(a);

  // Cerrar al tocar fuera o con Esc.
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("pointerdown", down); window.removeEventListener("keydown", key); };
  }, [open]);

  return (
    <nav className="menubar" ref={bar} aria-label="Menú principal">
      {menus.map((m) => (
        <div key={m.id} className={`mb-menu${open === m.id ? " open" : ""}`}>
          <button className="mb-btn" aria-haspopup="menu" aria-expanded={open === m.id}
            onClick={() => setOpen(open === m.id ? null : m.id)}
            onPointerEnter={(e) => { if (open && e.pointerType === "mouse") setOpen(m.id); }}>
            <Icon n={m.icon} size={16} /> {m.label}<Icon n="down" size={12} />
          </button>
          {open === m.id && (
            <div className="mb-pop" role="menu">
              {m.items.map((it, i) => (
                <Fragment key={i}>
                  {"sep" in it ? <hr /> : "head" in it ? <p className="eyebrow">{it.head}</p> : (
                    <button role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={it.checked} disabled={it.disabled}
                      className={`mb-item${it.checked ? " on" : ""}`} title={it.hint}
                      onClick={() => { it.run(); if (it.checked === undefined && !it.keep) setOpen(null); }}>
                      <span className="mb-ic">{it.icon ? <Icon n={it.icon} size={16} /> : null}</span>
                      <span className="mb-lbl">{it.label}{it.hint && <small>{it.hint}</small>}</span>
                      {it.key && <kbd>{it.key}</kbd>}
                      {it.checked !== undefined && <span className="mb-chk" aria-hidden>{it.checked ? <Icon n="check" size={16} /> : null}</span>}
                    </button>
                  )}
                </Fragment>
              ))}
              {m.extra}
            </div>
          )}
        </div>
      ))}
    </nav>
  );
}
