import { MAX_FEATURES } from "./features";
import { describe, expect, it } from "vitest";
import { buildExport, ImportError, parseImport, referencedImageKeys, remapImageKeys, type ExportSource } from "./transfer";
import { useBattle } from "./store";
import type { Encounter, MapDef, Scene } from "./types";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

const src = (): ExportSource => ({
  combatants: [
    { id: "c1", name: "Thordak", kind: "pc", initiative: 18, hp: 20, maxHp: 34, tempHp: 0, ac: 17, conditions: ["Envenenado"], revealed: true, imageKey: "portrait-a" },
    { id: "c2", name: "Goblin", kind: "enemy", initiative: 12, hp: 7, maxHp: 7, tempHp: 0, ac: 13, conditions: [], revealed: false, imageKey: null },
  ],
  turnIndex: 1, round: 3, started: true, log: [{ id: "l1", round: 2, text: "Algo pasó" }],
  narration: { title: "Emboscada", text: "Salen del bosque" },
  maps: [{ id: "m1", name: "Mazmorra", imageKey: "map-a", cols: 10, rows: 8, showGrid: true, fogEnabled: true, revealed: ["0,0", "3,2"], unit: "m", cellDist: 1.5, diagonal: "simple" }],
  activeMapId: "m1",
  tokens: [{ id: "t1", mapId: "m1", combatantId: "c1", x: 0.25, y: 0.5 }],
  templates: [{ id: "p1", mapId: "m1", shape: "cone", name: "Cono de frío", size: 18, width: 1.5, x: 0.5, y: 0.5, angle: 45, color: "#7fc8ff" }],
});
const imgs = { "portrait-a": PNG, "map-a": PNG, "huerfana": PNG, "map-enc": PNG, "portrait-enc": PNG, "scene-a": PNG, "scene-n": PNG };
const roundtrip = (scope: "all" | "maps" | "battle" | "encounters" | "scenes", s: ExportSource = src()) => parseImport(JSON.stringify(buildExport(s, scope, imgs)));

describe("exportar / importar", () => {
  it("ida y vuelta completa conserva combatientes, mapas, fichas y plantillas", () => {
    const { data, summary } = roundtrip("all");
    expect(summary).toEqual({ combatants: 2, maps: 1, tokens: 1, templates: 1, images: 2, encounters: 0, scenes: 0 });
    expect(data.battle!.combatants.map((c) => c.name)).toEqual(["Thordak", "Goblin"]);
    expect(data.battle!.turnIndex).toBe(1);               // el turno sigue siendo del goblin
    expect(data.battle!.combatants[1].revealed).toBe(false);
    expect(data.maps![0].revealed).toEqual(["0,0", "3,2"]);
    expect(data.battle!.templates[0]).toMatchObject({ shape: "cone", angle: 45 });
  });

  it("el vínculo con el mapa de ejemplo (muros y salas) sobrevive; un valor inventado se descarta", () => {
    const s0 = src(); s0.maps = [{ ...s0.maps[0], sample: "cave" }];
    expect(roundtrip("all", s0).data.maps![0].sample).toBe("cave");
    const raw = JSON.parse(JSON.stringify(buildExport(src(), "all", imgs)));
    raw.maps[0].sample = "<script>"; // archivo hostil
    expect(parseImport(JSON.stringify(raw)).data.maps![0].sample).toBeUndefined();
    expect("sample" in roundtrip("all").data.maps![0]).toBe(false); // un mapa normal no lo trae
  });

  it("las puertas abiertas viajan con el mapa; ids inventados, repetidos o sin mapa de ejemplo se descartan", () => {
    const s0 = src(); s0.maps = [{ ...s0.maps[0], sample: "dungeon", open: ["puerta-sur", "cofre-tesoro"] }];
    expect(roundtrip("all", s0).data.maps![0].open).toEqual(["puerta-sur", "cofre-tesoro"]);
    const raw = JSON.parse(JSON.stringify(buildExport(s0, "all", imgs)));
    raw.maps[0].open = ["puerta-sur", "puerta-sur", "no-existe", 7, "<img>"];
    expect(parseImport(JSON.stringify(raw)).data.maps![0].open).toEqual(["puerta-sur"]);
    raw.maps[0].sample = "otra"; // sin ejemplo válido no hay objetos
    const m = parseImport(JSON.stringify(raw)).data.maps![0];
    expect(m.sample).toBeUndefined(); expect(m.open).toBeUndefined();
  });

  it("los objetos propios viajan con cualquier mapa, también los abiertos", () => {
    const s0 = src();
    s0.maps = [{ ...s0.maps[0], features: [{ id: "c-abc123", kind: "gate", name: "Reja del sótano", x: 2, y: 3, w: 1, h: 3 }, { id: "c-def456", kind: "chest", name: "Cofre", x: 5, y: 5, w: 1, h: 1 }], open: ["c-def456"] }];
    const m = roundtrip("all", s0).data.maps![0];
    expect(m.features).toEqual(s0.maps[0].features);
    expect(m.open).toEqual(["c-def456"]);
    expect(m.sample).toBeUndefined();
  });

  it("archivo hostil: objetos saneados (tipo, tamaño, posición, ids repetidos o raros, nombre, límite) y abiertos que no existen", () => {
    const raw = JSON.parse(JSON.stringify(buildExport(src(), "all", imgs)));
    const many = Array.from({ length: 300 }, (_, i) => ({ id: `c-x${i}`, kind: "chest", name: "c", x: 1, y: 1 }));
    raw.maps[0].features = [
      { id: "c-aaa111", kind: "door", name: "<img src=x onerror=alert(1)>".repeat(10), x: 9999, y: -4, w: 500, h: 9 },
      { id: "c-aaa111", kind: "boom", name: "", x: "no", y: null, w: {}, h: [] },      // id repetido y tipo inválido
      { id: "../../etc", kind: "trapdoor", name: "Trampilla", x: 3, y: 3, w: 9, h: 9 }, // id raro
      "texto", null, 7, [],
      ...many,
    ];
    raw.maps[0].open = ["c-aaa111", "../../etc", "no-existe", 5, null];
    const m = parseImport(JSON.stringify(raw)).data.maps![0];
    const fs = m.features!;
    expect(fs.length).toBe(MAX_FEATURES - 4); // se leen como mucho MAX_FEATURES entradas por mapa: 4 de ellas eran basura y se descartan
    expect(new Set(fs.map((f) => f.id)).size).toBe(fs.length);
    expect(fs.every((f) => /^c-[a-z0-9]{3,12}$/.test(f.id))).toBe(true);
    expect(fs[0].name.length).toBeLessThanOrEqual(40);
    const cols = m.cols, rows = m.rows;
    for (const f of fs) { expect(f.x >= 0 && f.y >= 0 && f.x + f.w <= cols && f.y + f.h <= rows).toBe(true); expect(["door", "trapdoor", "chest", "gate"]).toContain(f.kind); }
    expect(fs[1]).toMatchObject({ kind: "door", name: "Puerta" }); // tipo inválido → puerta; nombre vacío → «Puerta»
    expect(fs[2]).toMatchObject({ kind: "trapdoor", w: 1, h: 1 });
    expect(m.open).toEqual([fs[0].id, fs[2].id]); // «c-aaa111» es del primero (no del duplicado) y el id raro sigue a su objeto
    expect((m.open ?? []).every((id) => fs.some((f) => f.id === id))).toBe(true);
    expect(m.open).not.toContain("no-existe");
  });

  it("solo mapas: sin batalla; solo batalla: sin mapas ni fichas, y solo las imágenes que usa", () => {
    const m = roundtrip("maps");
    expect(m.data.battle).toBeUndefined();
    expect(Object.keys(m.images)).toEqual(["map-a"]);
    const b = roundtrip("battle");
    expect(b.data.maps).toBeUndefined();
    expect(b.data.battle!.tokens).toHaveLength(0);
    expect(Object.keys(b.images)).toEqual(["portrait-a"]);
  });

  it("rechaza archivos ajenos, rotos o de versión futura", () => {
    expect(() => parseImport("no es json")).toThrow(ImportError);
    expect(() => parseImport(JSON.stringify({ app: "otra", version: 1, maps: [] }))).toThrow(/No es un archivo/);
    expect(() => parseImport(JSON.stringify({ app: "dfd-battle", version: 99, maps: [] }))).toThrow(/versión más nueva/);
    expect(() => parseImport(JSON.stringify({ app: "dfd-battle", version: 1 }))).toThrow(/ni escenas/);
  });

  it("sanea datos hostiles: rangos, tipos, SVG y referencias inexistentes", () => {
    const evil = {
      app: "dfd-battle", version: 1,
      images: { a: "data:image/svg+xml;base64,PHN2Zz4=", b: "javascript:alert(1)", c: PNG },
      maps: [{ id: "m1", name: "<img src=x onerror=1>", imageKey: "a", cols: 9999, rows: -5, revealed: ["99,99", "1,1", "x"], unit: "km", cellDist: -3 }, { id: "m1" }, "basura"],
      battle: {
        combatants: [{ id: "c1", name: "A", kind: "dragon", hp: 9999, maxHp: 10, initiative: 1e9, conditions: ["Hackeado", "Cegado"], imageKey: "c" }, null, 7],
        tokens: [
          { mapId: "m1", combatantId: "c1", x: 50, y: -2 },
          { mapId: "m1", combatantId: "c1" },            // duplicada
          { mapId: "nope", combatantId: "c1" },          // mapa inexistente
          { mapId: "m1", combatantId: "fantasma" },      // combatiente inexistente
        ],
        templates: [{ mapId: "m1", shape: "tornado", color: "rojo", angle: -90, size: 1e9 }],
      },
    };
    const { data, images } = parseImport(JSON.stringify(evil));
    expect(Object.keys(images)).toEqual(["c"]);                    // sin SVG ni javascript:
    const m = data.maps![0];
    expect(data.maps).toHaveLength(1);                             // id duplicado y basura fuera
    expect(m).toMatchObject({ cols: 100, rows: 4, unit: "m", imageKey: null });
    expect(m.cellDist).toBeGreaterThan(0);
    expect(m.revealed).toEqual(["1,1"]);
    const c = data.battle!.combatants[0];
    expect(c).toMatchObject({ kind: "enemy", maxHp: 10, hp: 10, initiative: 99, conditions: ["Cegado"], imageKey: "c" });
    expect(data.battle!.tokens).toEqual([expect.objectContaining({ x: 1, y: 0 })]);
    expect(data.battle!.templates[0]).toMatchObject({ shape: "sphere", color: "#ff7a3d", angle: 270 });
    expect(data.battle!.templates[0].size).toBeLessThanOrEqual(10000);
  });

  it("ordena por iniciativa aunque el archivo no lo esté, sin perder el turno activo", () => {
    const s = src();
    s.combatants = [s.combatants[1], s.combatants[0]]; // desordenado: goblin(12), thordak(18)
    s.turnIndex = 0;                                    // turno del goblin
    const { data } = parseImport(JSON.stringify(buildExport(s, "battle", imgs)));
    expect(data.battle!.combatants.map((c) => c.name)).toEqual(["Thordak", "Goblin"]);
    expect(data.battle!.combatants[data.battle!.turnIndex].name).toBe("Goblin");
  });

  it("remapImageKeys deja sin imagen lo que no se pudo restaurar", () => {
    const { data } = roundtrip("all");
    const r = remapImageKeys(data, { "map-a": "map-NUEVA" });
    expect(r.maps![0].imageKey).toBe("map-NUEVA");
    expect(r.battle!.combatants[0].imageKey).toBeNull();
  });
});

describe("encuentros en el archivo", () => {
  const enc = (): Encounter => ({
    id: "e1", name: "Emboscada", savedAt: "2026-12-14T10:00:00.000Z",
    combatants: [
      { name: "Goblin 1", kind: "enemy", initiative: 14, maxHp: 7, ac: 15, imageKey: "portrait-enc", revealed: true },
      { name: "Orco", kind: "enemy", initiative: 9, maxHp: 15, ac: 13, imageKey: null, revealed: false },
    ],
    map: {
      name: "Cripta", imageKey: "map-enc", cols: 12, rows: 9, showGrid: true, fogEnabled: true, revealed: ["1,1"], unit: "m", cellDist: 1.5, diagonal: "simple",
      tokens: [{ c: 0, x: 0.2, y: 0.3 }, { c: 1, x: 0.6, y: 0.6 }],
      templates: [{ shape: "sphere", name: "Bola de fuego", size: 6, width: 6, x: 0.5, y: 0.5, angle: 0, color: "#ff0000" }],
    },
  });
  const withEnc = (): ExportSource => ({ ...src(), encounters: [enc()] });

  it("«Todo» y «Solo encuentros» los incluyen; «Solo mapas» y «Solo batalla» no", () => {
    expect(roundtrip("all", withEnc()).data.encounters).toHaveLength(1);
    expect(roundtrip("encounters", withEnc()).data.encounters).toHaveLength(1);
    expect(buildExport(withEnc(), "maps", imgs).encounters).toBeUndefined();
    expect(buildExport(withEnc(), "battle", imgs).encounters).toBeUndefined();
    // Y «Todo» lleva las imágenes de ambos mundos; «Solo mapas» o «Solo batalla» no llevan las de los encuentros.
    expect(Object.keys(buildExport(withEnc(), "all", imgs).images).sort()).toEqual(["map-a", "map-enc", "portrait-a", "portrait-enc"]);
    expect(Object.keys(buildExport(withEnc(), "maps", imgs).images)).toEqual(["map-a"]);
    expect(Object.keys(buildExport(withEnc(), "battle", imgs).images)).toEqual(["portrait-a"]);
    // En el archivo bruto (antes de que la importación pode lo no usado) un «solo encuentros» tampoco arrastra imágenes ajenas.
    expect(Object.keys(buildExport(withEnc(), "encounters", imgs).images).sort()).toEqual(["map-enc", "portrait-enc"]);
    // Sin encuentros guardados el archivo no lleva la clave.
    expect("encounters" in buildExport(src(), "all", imgs)).toBe(false);
  });

  it("«Solo encuentros» no arrastra la batalla ni los mapas, y lleva solo las imágenes que usan", () => {
    const r = roundtrip("encounters", withEnc());
    expect(r.data.battle).toBeUndefined();
    expect(r.data.maps).toBeUndefined();
    // Las imágenes de la batalla y de sus mapas (map-a, portrait-a) no se cuelan en un archivo de solo encuentros.
    expect(Object.keys(r.images).sort()).toEqual(["map-enc", "portrait-enc"]);
    expect(r.summary).toMatchObject({ encounters: 1, images: 2, combatants: 0 });
  });

  it("ida y vuelta: combatientes, mapa con fichas, niebla y áreas", () => {
    const e = roundtrip("encounters", withEnc()).data.encounters![0];
    expect(e.name).toBe("Emboscada");
    expect(e.combatants.map((c) => c.name)).toEqual(["Goblin 1", "Orco"]);
    expect(e.combatants[0].imageKey).toBe("portrait-enc");
    expect(e.combatants[1].revealed).toBe(false);
    expect(e.map).toMatchObject({ name: "Cripta", cols: 12, rows: 9, fogEnabled: true, revealed: ["1,1"], imageKey: "map-enc" });
    expect(e.map!.tokens).toEqual([{ c: 0, x: 0.2, y: 0.3 }, { c: 1, x: 0.6, y: 0.6 }]);
    expect(e.map!.templates[0]).toMatchObject({ shape: "sphere", name: "Bola de fuego" });
  });

  it("un archivo solo con encuentros es válido", () => {
    expect(() => roundtrip("encounters", withEnc())).not.toThrow();
  });

  it("remapImageKeys cambia las imágenes de los encuentros", () => {
    const r = remapImageKeys(roundtrip("encounters", withEnc()).data, { "portrait-enc": "nuevo-p", "map-enc": "nuevo-m" });
    expect(r.encounters![0].combatants[0].imageKey).toBe("nuevo-p");
    expect(r.encounters![0].map!.imageKey).toBe("nuevo-m");
  });

  it("un archivo hostil se sanea: rangos, fichas sueltas, ids y claves de imagen inexistentes", () => {
    const evil = {
      app: "dfd-battle", version: 1, images: { "portrait-a": PNG },
      encounters: [
        "no soy un objeto", null,
        { name: "x".repeat(500), savedAt: "no-es-fecha", combatants: [] }, // sin combatientes: se descarta
        {
          id: "../../evil", name: "<img src=x onerror=alert(1)>", savedAt: "ayer",
          combatants: [
            { name: "Mal", kind: "dragón", initiative: 99999, maxHp: -5, ac: 9999, imageKey: "no-existe", revealed: "sí" },
            { name: "Bien", kind: "ally", initiative: 3, maxHp: 10, ac: 11, imageKey: "portrait-a" },
          ],
          map: {
            cols: 9999, rows: -3, imageKey: "../../etc/passwd", revealed: ["0,0", "99,99", "x", 7], unit: "km", cellDist: -4,
            tokens: [{ c: 0, x: 5, y: -5 }, { c: 0, x: 0.1, y: 0.1 }, { c: 7, x: 0.5, y: 0.5 }, { c: -1, x: 0, y: 0 }, { c: 1.5, x: 0, y: 0 }, "x"],
            templates: [{ shape: "tornado", size: 1e9, color: "rojo" }, 5],
          },
        },
      ],
    };
    const { data } = parseImport(JSON.stringify(evil));
    expect(data.encounters).toHaveLength(1);
    const e = data.encounters![0];
    expect(e.id).not.toContain("..");
    expect(e.name).toBe("<img src=x onerror=alert(1)>"); // texto plano: React lo escapa al pintarlo
    expect(Number.isNaN(Date.parse(e.savedAt))).toBe(false);
    expect(e.combatants[0]).toMatchObject({ kind: "enemy", initiative: 99, maxHp: 1, ac: 99, imageKey: null, revealed: true });
    expect(e.combatants[1].imageKey).toBe("portrait-a");
    expect(e.map).toMatchObject({ cols: 100, rows: 4, imageKey: null, revealed: ["0,0"], unit: "m" });
    expect(e.map!.cellDist).toBeGreaterThan(0);
    // Solo sobrevive la primera ficha del combatiente 0, con la posición acotada; las de índices raros se descartan.
    expect(e.map!.tokens).toEqual([{ c: 0, x: 1, y: 0 }]);
    expect(e.map!.templates).toHaveLength(1);
    expect(e.map!.templates[0]).toMatchObject({ shape: "sphere", size: 10000, color: "#ff7a3d" });
  });

  it("limita a 100 encuentros por archivo", () => {
    const many = Array.from({ length: 150 }, (_, i) => ({ ...enc(), id: `e${i}`, name: `E${i}` }));
    expect(parseImport(JSON.stringify(buildExport({ ...src(), encounters: many }, "encounters", imgs))).data.encounters).toHaveLength(100);
  });
});

describe("escenas en el archivo", () => {
  const scenes = (): Scene[] => [
    { id: "s1", name: "La cripta", title: "La cripta olvidada", text: "Huele a humedad.\nUna puerta cruje." },
    { id: "s2", name: "El dragón", title: "", text: "Un rugido." },
  ];
  const withScenes = (): ExportSource => ({ ...src(), scenes: scenes() });

  it("«Todo» y «Solo escenas» las incluyen; el resto de ámbitos no", () => {
    expect(roundtrip("all", withScenes()).data.scenes).toHaveLength(2);
    expect(roundtrip("scenes", withScenes()).data.scenes).toHaveLength(2);
    for (const sc of ["maps", "battle", "encounters"] as const) expect(buildExport(withScenes(), sc, imgs).scenes).toBeUndefined();
    expect("scenes" in buildExport(src(), "all", imgs)).toBe(false);
  });

  it("«Solo escenas» no arrastra batalla, mapas ni imágenes, y conserva el texto con sus saltos de línea", () => {
    const r = roundtrip("scenes", withScenes());
    expect(r.data.battle).toBeUndefined();
    expect(r.data.maps).toBeUndefined();
    expect(Object.keys(buildExport(withScenes(), "scenes", imgs).images)).toEqual([]);
    expect(r.data.scenes!.map((x) => [x.name, x.title, x.text])).toEqual([
      ["La cripta", "La cripta olvidada", "Huele a humedad.\nUna puerta cruje."], ["El dragón", "", "Un rugido."],
    ]);
    expect(r.summary).toMatchObject({ scenes: 2, encounters: 0, combatants: 0 });
  });

  it("un archivo solo con escenas es válido", () => {
    expect(() => parseImport(JSON.stringify({ app: "dfd-battle", version: 1, scenes: scenes() }))).not.toThrow();
  });

  it("un archivo hostil se sanea: longitudes, vacías, no-objetos, ids y tope", () => {
    const evil = { app: "dfd-battle", version: 1, scenes: [
      7, null, "x", { name: "vacía", title: "  ", text: "" },
      { id: "../../x", name: "", title: "T".repeat(999), text: "y".repeat(99999) },
      { name: "N".repeat(999), title: "ok", text: 123 },
      ...Array.from({ length: 200 }, (_, i) => ({ name: `s${i}`, title: `t${i}`, text: "" })),
    ] };
    const sc = parseImport(JSON.stringify(evil)).data.scenes!;
    expect(sc).toHaveLength(96);                                // se examinan 100 entradas como máximo; 4 son basura o vacías
    expect(sc[0].id).not.toContain("..");
    expect(sc[0].name).toBe("T".repeat(80));                    // sin nombre: se usa el título, recortado
    expect([sc[0].title.length, sc[0].text.length]).toEqual([200, 5000]);
    expect(sc[1].name.length).toBe(80);
    expect(sc[1].text).toBe("");                                // un texto que no es string se ignora
    expect(new Set(sc.map((x) => x.id)).size).toBe(sc.length);
  });
});

describe("editor de mapas: exportar / importar", () => {
  const mk = () => {
    useBattle.setState({ ...useBattle.getInitialState(), maps: [], tokens: [], templates: [], activeMapId: null });
    const a = useBattle.getState().createMap({ name: "Torre", cols: 20, rows: 12, kind: "room", seed: 1 });
    const b = useBattle.getState().addFloor(a, 1)!;
    useBattle.getState().addFeature(a, { kind: "stairs", name: "Escalera", x: 3, y: 3, w: 1, h: 2, link: b, rot: 90, hidden: true });
    useBattle.getState().addFeature(a, { kind: "door", name: "Doble", x: 5, y: 5, w: 3, h: 1, double: true });
    return { a, b };
  };
  it("el terreno, las plantas, los objetos ocultos, giros, puertas dobles y escaleras sobreviven al viaje", () => {
    mk();
    const st = useBattle.getState();
    const back = parseImport(JSON.stringify(buildExport(st, "all", {}))).data;
    const [ma, mb] = back.maps! as MapDef[];
    expect(ma.terrain!.mat).toEqual(st.maps[0].terrain!.mat);
    expect(ma.building!.level).toBe(0); expect(mb.building!.level).toBe(1);
    expect(ma.building!.id).toBe(mb.building!.id);
    const stairs = ma.features!.find((f) => f.kind === "stairs")!;
    expect(stairs).toMatchObject({ hidden: true, rot: 90 });
    expect(ma.features!.find((f) => f.double)).toBeTruthy();
  });
  it("al importar, las plantas y los enlaces de las escaleras usan ids nuevos y no se mezclan con las del archivo anterior", () => {
    mk();
    const data = parseImport(JSON.stringify(buildExport(useBattle.getState(), "all", {}))).data;
    useBattle.getState().importData(data, "add-maps");
    const maps = useBattle.getState().maps;
    expect(maps).toHaveLength(4);
    const ids = new Set(maps.map((m) => m.building?.id));
    expect(ids.size).toBe(2);                                                   // dos edificios distintos
    const imported = maps.slice(2);
    expect(imported[0].building!.id).toBe(imported[1].building!.id);
    const link = imported[0].features!.find((f) => f.kind === "stairs")!.link!;
    expect(link).toBe(imported[1].id);                                          // enlaza con su propia planta, no con la del original
  });
  it("archivo hostil: terreno del tamaño equivocado, materiales raros, edificio inválido, giro raro y enlace fuera del edificio", () => {
    mk();
    const raw = JSON.parse(JSON.stringify(buildExport(useBattle.getState(), "all", {})));
    raw.maps[0].terrain = { mat: [1, 2, "x", 99999, -5], h: [1e9, "a"] };
    raw.maps[1].building = { id: "../../x", level: 9999 };
    const rawStairs = raw.maps[0].features.find((f: { kind: string }) => f.kind === "stairs"); rawStairs.rot = 7; rawStairs.link = "../../etc";
    const out = parseImport(JSON.stringify(raw)).data.maps!;
    expect(out[0].terrain!.mat).toHaveLength(out[0].cols * out[0].rows);
    expect(out[0].terrain!.mat.every((m) => m >= 0 && m < 14)).toBe(true);
    expect(out[1].building).toBeUndefined();
    const stairs = out[0].features!.find((f) => f.kind === "stairs")!;
    expect(stairs.rot).toBeUndefined(); expect(stairs.link).toBeUndefined();
  });

  it("las salas de un mapa convertido viajan; casillas fuera, repetidas y salas vacías se descartan", () => {
    const s0 = src(); const cols = s0.maps[0].cols, rows = s0.maps[0].rows;
    s0.maps = [{ ...s0.maps[0], rooms: [{ id: "sala-1", name: "Sótano", cells: [[0, 0], [1, 0]] }], roomsOnly: true }];
    const m0 = roundtrip("all", s0).data.maps![0];
    expect(m0.rooms).toEqual([{ id: "sala-1", name: "Sótano", cells: [[0, 0], [1, 0]] }]);
    expect(m0.roomsOnly).toBe(true);
    const raw = JSON.parse(JSON.stringify(buildExport(s0, "all", imgs)));
    raw.maps[0].rooms = [
      { id: "a b!", name: "<img src=x>".repeat(20), cells: [[0, 0], [0, 0], [cols - 1, rows - 1], [cols, rows], [-1, 2], "x", null] },
      { id: "vacía", name: "Nada", cells: [] }, 5, null,
      { id: "a b!", name: "Otra", cells: [[1, 1]] },
    ];
    const m = parseImport(JSON.stringify(raw)).data.maps![0];
    expect(m.rooms!.length).toBe(2);
    expect(m.rooms![0].cells).toEqual([[0, 0], [cols - 1, rows - 1]]);
    expect(m.rooms![0].name.length).toBeLessThanOrEqual(60);
    expect(new Set(m.rooms!.map((r) => r.id)).size).toBe(2);
    expect("rooms" in roundtrip("all").data.maps![0]).toBe(false);
  });
});

describe("tamaño de ficha e imagen", () => {
  it("el tamaño y el encuadre de la imagen viajan en la ida y vuelta", () => {
    const s = src(); s.combatants[0] = { ...s.combatants[0], size: 2, imgScale: 1.5, imgX: 0.3, imgY: -0.2 };
    const c = roundtrip("battle", s).data.battle!.combatants;
    expect(c[0]).toMatchObject({ size: 2, imgScale: 1.5, imgX: 0.3, imgY: -0.2 });
    expect("size" in c[1]).toBe(false); // sin tamaño propio no se añade nada
  });
  it("un archivo hostil no puede colar tamaños ni escalas fuera de rango", () => {
    const raw = JSON.parse(JSON.stringify(buildExport(src(), "battle", imgs)));
    Object.assign(raw.battle.combatants[0], { size: 9999, imgScale: -50, imgX: "mucho", imgY: 77 });
    Object.assign(raw.battle.combatants[1], { size: "grande", imgScale: Infinity });
    const c = parseImport(JSON.stringify(raw)).data.battle!.combatants;
    expect(c[0].size).toBe(6); expect(c[0].imgScale).toBe(0.5); expect("imgX" in c[0]).toBe(false); expect(c[0].imgY).toBe(1);
    expect("size" in c[1]).toBe(false); expect("imgScale" in c[1]).toBe(false);
  });
  it("los encuentros guardados conservan el tamaño de cada criatura", () => {
    const s = src(); s.combatants[1] = { ...s.combatants[1], size: 3 };
    useBattle.setState({ combatants: s.combatants, maps: [], tokens: [], templates: [] } as never);
    const enc = JSON.parse(JSON.stringify({ id: "e1", name: "Ogros", savedAt: new Date().toISOString(), combatants: [{ name: "Ogro", kind: "enemy", initiative: 1, maxHp: 5, ac: 10, imageKey: null, revealed: true, size: 3, imgScale: 2 }] }));
    const file = { ...buildExport(src(), "encounters", imgs), encounters: [enc] };
    const out = parseImport(JSON.stringify(file)).data.encounters![0].combatants[0];
    expect(out).toMatchObject({ size: 3, imgScale: 2 });
  });
});

describe("ficha de consulta en el archivo", () => {
  it("viaja con el combatiente y un archivo manipulado no puede colar basura", () => {
    const s0 = src(); s0.combatants = [{ ...s0.combatants[1], sheet: [{ t: "Acciones", x: "Mordisco +4" }] }];
    expect(roundtrip("battle", s0).data.battle!.combatants[0].sheet).toEqual([{ t: "Acciones", x: "Mordisco +4" }]);
    const raw = JSON.parse(JSON.stringify(buildExport(s0, "battle", imgs)));
    raw.battle.combatants[0].sheet = [{ t: "ok", x: "y".repeat(9000) }, { t: 1, x: "mal" }, "roto", ...Array.from({ length: 40 }, (_, i) => ({ t: `T${i}`, x: "z" }))];
    const sh = parseImport(JSON.stringify(raw)).data.battle!.combatants[0].sheet!;
    expect(sh).toHaveLength(12);
    expect(sh[0].x).toHaveLength(1800);
    raw.battle.combatants[0].sheet = "no es una lista";
    expect("sheet" in parseImport(JSON.stringify(raw)).data.battle!.combatants[0]).toBe(false);
  });
});

describe("imágenes de escena en el archivo", () => {
  const withImg = (): ExportSource => ({
    ...src(),
    narration: { title: "Emboscada", text: "Salen del bosque", imageKey: "scene-n" },
    scenes: [{ id: "s1", name: "Cripta", title: "Cripta", text: "", imageKey: "scene-a" }, { id: "s2", name: "Sin", title: "Sin imagen", text: "x" }],
  });
  it("la imagen de la escena viaja en el archivo y se reconoce al importar", () => {
    const keys = referencedImageKeys(withImg(), "all");
    expect(keys).toEqual(expect.arrayContaining(["scene-a", "scene-n"]));
    const { data, images } = roundtrip("all", withImg());
    expect(data.scenes![0].imageKey).toBe("scene-a");
    expect("imageKey" in data.scenes![1]).toBe(false);
    expect(data.battle!.narration.imageKey).toBe("scene-n");
    expect(Object.keys(images)).toEqual(expect.arrayContaining(["scene-a", "scene-n"]));
  });
  it("una escena que solo tiene imagen no se descarta, y una clave inventada se ignora", () => {
    const file = JSON.parse(JSON.stringify(buildExport(withImg(), "scenes", imgs)));
    file.scenes[1] = { name: "Fantasma", title: "", text: "", imageKey: "no-existe" };
    expect(parseImport(JSON.stringify(file)).data.scenes).toHaveLength(1);
  });
  it("al importar las claves se sustituyen por las nuevas", () => {
    const { data } = roundtrip("all", withImg());
    const r = remapImageKeys(data, { "scene-a": "n1", "scene-n": "n2" });
    expect(r.scenes![0].imageKey).toBe("n1");
    expect(r.battle!.narration.imageKey).toBe("n2");
    expect(remapImageKeys(data, {}).scenes![0].imageKey).toBeNull();
  });
});
