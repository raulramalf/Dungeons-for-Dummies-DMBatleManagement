import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/cinzel";
import "@fontsource-variable/inter";
import "./styles/tokens.css";
import "./styles/app.css";
import { App } from "./App";
import { requestPersistentStorage } from "./pwa";
import { startSync } from "./sync";
import { isPlayerView } from "./view";
import { PlayerView } from "./components/PlayerView";

requestPersistentStorage();
startSync();
if (isPlayerView) document.documentElement.classList.add("players-root");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isPlayerView ? <PlayerView /> : <App />}
  </StrictMode>,
);
