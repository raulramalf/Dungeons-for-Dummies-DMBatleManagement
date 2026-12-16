import { beforeEach, describe, expect, it } from "vitest";
import { MAX_SCENES, defaultSceneName, matchesScene, useScenes } from "./scenes";
import { useBattle } from "./store";

const S = () => useScenes.getState();
const narr = () => useBattle.getState().narration;
const N = (title: string, text = "") => ({ title, text });

beforeEach(() => { useScenes.setState({ scenes: [], currentId: null }); useBattle.getState().setNarration(N("", "")); });

describe("escenas de narración", () => {
  it("guarda la narración actual como escena, con el título como nombre por defecto", () => {
    const id = S().add("", N("La cripta", "Huele a humedad."))!;
    expect(S().scenes).toEqual([{ id, name: "La cripta", title: "La cripta", text: "Huele a humedad." }]);
    expect(S().currentId).toBe(id);
    expect(defaultSceneName(N("", "Primera línea\nSegunda"))).toBe("Primera línea");
    expect(defaultSceneName(N("", ""))).toBe("Escena");
  });

  it("mostrar copia la escena a la narración actual", () => {
    const a = S().add("A", N("Uno", "texto uno"))!;
    S().add("B", N("Dos", "texto dos"));
    S().show(a);
    expect(narr()).toEqual(N("Uno", "texto uno"));
    expect(S().currentId).toBe(a);
  });

  it("editar la narración después de mostrarla no cambia la escena guardada; actualizar sí", () => {
    const a = S().add("A", N("Uno", "x"))!;
    S().show(a);
    useBattle.getState().setNarration(N("Uno", "x editado"));
    expect(matchesScene(S().scenes[0], narr())).toBe(false);
    expect(S().scenes[0].text).toBe("x");
    S().update(a, narr());
    expect(S().scenes[0].text).toBe("x editado");
    expect(matchesScene(S().scenes[0], narr())).toBe(true);
  });

  it("anterior/siguiente recorren la lista sin dar la vuelta", () => {
    ["A", "B", "C"].forEach((n) => S().add(n, N(n)));
    S().show(S().scenes[0].id);
    expect(S().step(1)).toBe(true); expect(narr().title).toBe("B");
    expect(S().step(1)).toBe(true); expect(narr().title).toBe("C");
    expect(S().step(1)).toBe(false); expect(narr().title).toBe("C"); // no pasa del final
    expect(S().step(-1)).toBe(true); expect(narr().title).toBe("B");
    S().show(S().scenes[0].id);
    expect(S().step(-1)).toBe(false); expect(narr().title).toBe("A");
  });

  it("sin escena actual, siguiente empieza por la primera y anterior por la última; sin escenas no hace nada", () => {
    expect(S().step(1)).toBe(false);
    ["A", "B"].forEach((n) => S().add(n, N(n)));
    S().show(S().scenes[0].id); S().remove(S().scenes[0].id); // se borra la actual → currentId null
    expect(S().currentId).toBeNull();
    expect(S().step(1)).toBe(true); expect(narr().title).toBe("B");
    useScenes.setState({ currentId: null });
    expect(S().step(-1)).toBe(true); expect(narr().title).toBe("B"); // la última
  });

  it("reordenar, renombrar (un nombre vacío no lo borra) y borrar", () => {
    ["A", "B", "C"].forEach((n) => S().add(n, N(n)));
    const [a, b] = S().scenes;
    S().move(b.id, -1);
    expect(S().scenes.map((x) => x.name)).toEqual(["B", "A", "C"]);
    S().move(b.id, -1); // ya es la primera
    expect(S().scenes.map((x) => x.name)).toEqual(["B", "A", "C"]);
    S().rename(a.id, "  Nueva  "); expect(S().scenes[1].name).toBe("Nueva");
    S().rename(a.id, "   "); expect(S().scenes[1].name).toBe("Nueva");
    S().remove(a.id); expect(S().scenes.map((x) => x.name)).toEqual(["B", "C"]);
  });

  it("respeta el límite y los máximos de texto; addMany no pisa nada", () => {
    const big = S().add("x".repeat(500), N("t".repeat(500), "y".repeat(9000)))!;
    const sc = S().scenes.find((x) => x.id === big)!;
    expect([sc.name.length, sc.title.length, sc.text.length]).toEqual([80, 200, 5000]);
    useScenes.setState({ scenes: Array.from({ length: MAX_SCENES - 1 }, (_, i) => ({ id: `s${i}`, name: `s${i}`, title: "", text: "" })) });
    const r = S().addMany([{ name: "a", title: "a", text: "" }, { name: "b", title: "b", text: "" }]);
    expect(r).toEqual({ added: 1, skipped: 1 });
    expect(S().scenes).toHaveLength(MAX_SCENES);
    expect(S().add("más", N("más"))).toBeNull();
  });

  it("la imagen se guarda con la escena, se muestra con ella y se puede quitar al actualizar", () => {
    const id = S().add("", { title: "Cripta", text: "x", imageKey: "scene-1" })!;
    expect(S().scenes[0].imageKey).toBe("scene-1");
    S().show(id);
    expect(narr().imageKey).toBe("scene-1");
    expect(matchesScene(S().scenes[0], narr())).toBe(true);
    useBattle.getState().setNarration({ title: "Cripta", text: "x" });
    expect(matchesScene(S().scenes[0], narr())).toBe(false);        // sin la imagen ya no es la misma escena
    S().update(id, { title: "Cripta", text: "x" });
    expect("imageKey" in S().scenes[0]).toBe(false);
  });
});
