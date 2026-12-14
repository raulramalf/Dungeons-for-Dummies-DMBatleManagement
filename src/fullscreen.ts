import { useCallback, useEffect, useState } from "react";

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };

const fsElement = () => (document as FsDoc).fullscreenElement ?? (document as FsDoc).webkitFullscreenElement ?? null;

/** Pantalla completa de la app. `supported` es false donde el navegador no la ofrece (p. ej. iPhone). */
export function useFullscreen() {
  const root = document.documentElement as FsEl;
  const supported = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const [active, setActive] = useState(() => !!fsElement());

  useEffect(() => {
    const on = () => setActive(!!fsElement());
    document.addEventListener("fullscreenchange", on);
    document.addEventListener("webkitfullscreenchange", on);
    return () => { document.removeEventListener("fullscreenchange", on); document.removeEventListener("webkitfullscreenchange", on); };
  }, []);

  const toggle = useCallback(async () => {
    try {
      if (fsElement()) await (document.exitFullscreen?.() ?? (document as FsDoc).webkitExitFullscreen?.());
      else await (root.requestFullscreen?.() ?? root.webkitRequestFullscreen?.());
    } catch { /* el navegador lo rechazó (p. ej. sin gesto del usuario): no pasa nada */ }
  }, [root]);

  return { supported, active, toggle };
}
