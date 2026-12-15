/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // «prompt»: la nueva versión espera a que el DM pulse «Actualizar» (no recarga en mitad de un combate).
      registerType: "prompt",
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Dungeons for Dummies · Gestor de batalla",
        short_name: "Batalla DM",
        description: "Gestor de combates para el DM: iniciativa, PV, mapas con fichas, niebla de guerra y plantillas de área.",
        lang: "es",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#150609",
        theme_color: "#150609",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Todo el código, estilos y fuentes (Cinzel, Inter) se precachean: la app arranca sin red.
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,webmanifest,glb,gltf,bin}"],
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: { environment: "node" },
});
