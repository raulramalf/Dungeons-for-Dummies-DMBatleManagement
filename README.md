# Dungeons for Dummies · Gestor de batalla (DM)

App de pantalla única para que el DM lleve combates desde una **tablet o portátil**: iniciativa, PV,
condiciones, narración, registro y **mapas con fichas**, con paneles que se pueden mostrar u ocultar («⚙ Vista»).
Repositorio independiente de la web (Laravel) — comparte la paleta «Carmesí y oro».

## Stack
React 19 · TypeScript · Vite · Zustand (estado + persistencia local + deshacer) · vite-plugin-pwa (Workbox) · Vitest.

## Desarrollo
```bash
npm install
npm run dev        # servidor de desarrollo
npm test           # tests del estado
npm run build      # typecheck + build de producción
```

## PWA (instalable y sin conexión)
- **Instalar:** en Chrome/Edge/Android aparece «⬇ Instalar app» en la barra superior; en iPad/iPhone,
  Safari → Compartir → «Añadir a pantalla de inicio».
- **Sin conexión:** el service worker precachea todo (código, estilos, fuentes e iconos). La primera visita
  necesita red; después arranca y funciona sin ella. Los datos (batalla, mapas, retratos) viven en el
  dispositivo (localStorage + IndexedDB) y se pide al navegador almacenamiento persistente.
- **Actualizaciones:** al publicar una versión nueva sale un aviso «Actualizar»; no recarga en mitad del combate.
- **Despliegue:** requiere HTTPS y servirse desde la raíz del dominio (`start_url`/`scope` = `/`).
  Para otra ruta, cambia `base` en `vite.config.ts` y `start_url`/`scope` del manifiesto.
- **Probar el modo sin conexión:** `npm run build && npm run preview` (el service worker no se registra con `npm run dev`).

## Exportar e importar («💾 Datos»)
- **Exportar** → un único `.dfd.json` con tres alcances: *Todo*, *Solo mapas* (con niebla y escala) o *Solo batalla*.
  Las imágenes de mapas y retratos van incrustadas en base64, así que el archivo es autosuficiente.
- **Importar** → se valida antes de aplicar nada y se muestra un resumen. Modos: *Reemplazar todo*, *Reemplazar la
  batalla* (conserva tus mapas) o *Solo añadir los mapas* (no toca la batalla). Los mapas importados reciben ids nuevos,
  por lo que nunca pisan los existentes.
- **Seguridad:** el archivo se trata como no fiable (`src/state/transfer.ts`): se reconstruye campo a campo con límites
  de rango y tamaño, se descartan referencias rotas y solo se aceptan imágenes PNG/JPEG/WebP/GIF (nunca SVG).

## Estructura
- `src/state/` — `BattleState`, acciones y tests (la lógica vive aquí, no en los componentes).
- `src/components/` — paneles de UI.
- `src/styles/tokens.css` — tokens de diseño (misma paleta que la web).

## Hoja de ruta
1. ✅ MVP: iniciativa, PV (con temporales), condiciones, narración, registro, deshacer, paneles configurables.
   ✅ Mapas: el DM sube una imagen (o crea un tablero vacío), coloca fichas de los combatientes y las arrastra por la cuadrícula (imágenes en IndexedDB).
   ✅ Niebla de guerra (pincel por casillas, «Vista jugadores») y regla para medir (metros o pies, diagonales simples o 1-2-1-2).
   ✅ Fichas con imagen propia (retrato recortado a 256 px, compartido entre copias del mismo enemigo).
   ✅ Plantillas de área (esfera, cono, línea, cubo) con presets de conjuros, arrastrables y giratorias; resaltan y listan las fichas afectadas.
2. PWA instalable + IndexedDB (Dexie) para varias batallas guardadas.
3. Importar bestiario y fichas desde la API de la web (Laravel Sanctum) y devolver la crónica a `sesiones`.
4. Presets de vista («Exploración», «Combate», «Cinemática») y modo pantalla completa para narrar.
   ✅ PWA instalable y sin conexión.
   ✅ Exportar/importar la batalla y los mapas (archivo `.dfd.json` con las imágenes incrustadas).
5. Importar el bestiario y las fichas desde la web (Laravel Sanctum) y devolver la crónica a `sesiones`.
