import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { Icon } from "./components/Icon";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Pide al navegador que no borre los datos (mapas, retratos) cuando falte espacio. */
export function requestPersistentStorage() {
  navigator.storage?.persist?.().catch(() => {});
}

/** Botón «Instalar» (Chrome/Edge/Android). En iOS no existe el evento: se explica con una pista. */
export function InstallButton() {
  const [ev, setEv] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(
    () => window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true,
  );
  const [showIosHint, setShowIosHint] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setEv(e as InstallEvent); };
    const onInstalled = () => { setInstalled(true); setEv(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

  if (ev) {
    return (
      <button className="btn" onClick={async () => { await ev.prompt(); await ev.userChoice; setEv(null); }}>
        <Icon n="install" /> Instalar app
      </button>
    );
  }
  if (isIos) {
    return (
      <>
        <button className="btn" onClick={() => setShowIosHint((v) => !v)} aria-expanded={showIosHint}><Icon n="install" /> Instalar</button>
        {showIosHint && (
          <p className="hint ios-hint" role="note">
            En Safari: toca «Compartir» y luego «Añadir a pantalla de inicio».
          </p>
        )}
      </>
    );
  }
  return null;
}

/** Avisos: «lista sin conexión» y «hay una versión nueva». */
export function PwaToasts() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!offlineReady) return;
    const t = setTimeout(() => setOfflineReady(false), 6000);
    return () => clearTimeout(t);
  }, [offlineReady, setOfflineReady]);

  if (!offlineReady && !needRefresh) return null;
  return (
    <div className="toast" role="status">
      {needRefresh ? (
        <>
          <span>Hay una versión nueva. Tu batalla no se pierde al actualizar.</span>
          <button className="btn btn-primary" disabled={updating} onClick={() => {
            setUpdating(true);
            // Pide al service worker nuevo que tome el control y recarga. Si el navegador no
            // lo hace (worker atascado o ya reemplazado), se recarga igualmente a los 3 s.
            updateServiceWorker(true).catch(() => {});
            setTimeout(() => window.location.reload(), 3000);
          }}>{updating ? "Actualizando…" : "Actualizar"}</button>
          <button className="btn" onClick={() => setNeedRefresh(false)}>Luego</button>
        </>
      ) : (
        <span><Icon n="check" /> Lista para usar sin conexión.</span>
      )}
    </div>
  );
}
