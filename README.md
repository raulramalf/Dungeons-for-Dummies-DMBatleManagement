# Dungeons for Dummies · Gestor de batalla (DM)

App de pantalla única para que el DM lleve combates desde una **tablet o portátil**: iniciativa, PV,
condiciones, narración, registro y **mapas con fichas**, con paneles que se pueden mostrar u ocultar («⚙ Vista»).
Repositorio independiente de la web (Laravel) — comparte la paleta «Carmesí y oro».

## Stack
React 19 · TypeScript · Vite · Zustand (estado + persistencia local + deshacer) · Vitest.

## Desarrollo
```bash
npm install
npm run dev        # servidor de desarrollo
npm test           # tests del estado
npm run build      # typecheck + build de producción
```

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
5. PWA instalable y sin conexión; exportar/importar la batalla.
