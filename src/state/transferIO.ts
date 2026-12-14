import { get } from "idb-keyval";
import { useBattle } from "./store";
import { saveImage } from "./images";
import { buildExport, referencedImageKeys, remapImageKeys, type ImportData, type Parsed, type Scope } from "./transfer";

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Un data URL (ya validado) a Blob, sin pasar por fetch. */
function dataUrlToBlob(url: string): Blob {
  const [head, b64] = url.split(",", 2);
  const mime = /^data:([^;]+);/.exec(head)![1];
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function exportToFile(scope: Scope): Promise<{ name: string; bytes: number }> {
  const state = useBattle.getState();
  const images: Record<string, string> = {};
  for (const key of referencedImageKeys(state, scope)) {
    const blob = await get<Blob>(key);
    if (blob) images[key] = await blobToDataUrl(blob);
  }
  const file = buildExport(state, scope, images);
  const blob = new Blob([JSON.stringify(file)], { type: "application/json" });
  const name = `batalla-${new Date().toISOString().slice(0, 10)}.dfd.json`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { name, bytes: blob.size };
}

/** Guarda las imágenes del archivo en IndexedDB con claves nuevas y aplica los datos al estado. */
export async function applyImport(parsed: Parsed, mode: "replace-all" | "replace-battle" | "add-maps") {
  const keyMap: Record<string, string> = {};
  // «replace-battle» solo usa los retratos; «add-maps» solo las imágenes de mapa.
  const data: ImportData = parsed.data;
  const needs = (key: string) => {
    const isMap = data.maps?.some((m) => m.imageKey === key);
    const isPortrait = data.battle?.combatants.some((c) => c.imageKey === key);
    return mode === "replace-all" ? isMap || isPortrait : mode === "replace-battle" ? isPortrait : isMap;
  };
  for (const [key, url] of Object.entries(parsed.images)) {
    if (!needs(key)) continue;
    const isMap = data.maps?.some((m) => m.imageKey === key);
    keyMap[key] = await saveImage(dataUrlToBlob(url), isMap ? "map" : "portrait");
  }
  useBattle.getState().importData(remapImageKeys(data, keyMap), mode);
}
