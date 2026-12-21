import type { SVGProps } from "react";
import { GAME_ICONS } from "./gameIcons";

/**
 * Iconos propios (trazo uniforme de 1,8 sobre una rejilla de 24), en lugar de emojis.
 * Se pintan con `currentColor`, así heredan el color del botón.
 */
const P: Record<string, string> = {
  // flechas y acciones
  prev: "M14.5 6 8.5 12l6 6",
  next: "M9.5 6l6 6-6 6",
  play: "M8 5.5v13l10.5-6.5z",
  up: "M12 19V6m-6 6 6-6 6 6",
  down: "M12 5v13m-6-6 6 6 6-6",
  swap: "M8 4 4 8l4 4M4 8h13M16 20l4-4-4-4m4 4H7",
  undo: "M9 6 4.5 10.5 9 15M5 10.5h8.5a5 5 0 0 1 0 10H11",
  redo: "m15 6 4.5 4.5L15 15m4-4.5h-8.5a5 5 0 0 0 0 10H13",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  check: "m5 12.5 4.5 4.5L19 7.5",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  edit: "M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17zm9-13 4 4",
  trash: "M5 7h14M10 7V5h4v2m-8 0 1 12h10l1-12M10 11v5m4-5v5",
  download: "M12 4v11m-5-4 5 5 5-5M5 20h14",
  upload: "M12 16V5m-5 4 5-5 5 5M5 20h14",
  save: "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6",
  link: "M10 14a4 4 0 0 0 5.5 0l3-3a4 4 0 0 0-5.5-5.5l-1 1M14 10a4 4 0 0 0-5.5 0l-3 3A4 4 0 0 0 11 18.500l1-1",
  full: "M4 9V4h5M20 9V4h-5M4 15v5h5m11-5v5h-5",
  exitfull: "M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5",
  eye: "M2.5 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  eyeoff: "M4 4l16 16M9.500 6A9.500 9.500 0 0 1 12 5.500C18 5.500 21.500 12 21.500 12a17 17 0 0 1-3 3.800M6.200 8A17 17 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 3.500-.7M10 10a2.500 2.500 0 0 0 3.500 3.500",
  // herramientas del mapa
  hand: "M8 12V6a1.500 1.500 0 0 1 3 0v5m0-1V4.500a1.500 1.500 0 0 1 3 0V11m0-4a1.500 1.500 0 0 1 3 0v6m0-2.500a1.500 1.500 0 0 1 3 0V15a7 7 0 0 1-7 7h-1.500A6 6 0 0 1 6 18.500L3.500 14a1.500 1.500 0 0 1 2.500-1.500L8 15",
  ruler: "m4 17 13-13 3 3L7 20zM8.500 12.500l2 2M11.500 9.500l2 2M14.500 6.500l2 2",
  blast: "M12 4l1.800 4.500L18.500 6l-1.800 4.700L21 12l-4.300 1.300L18.500 18l-4.700-2.500L12 20l-1.800-4.500L5.500 18l1.800-4.700L3 12l4.300-1.300L5.500 6l4.700 2.500z",
  door: "M6 20V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v15M4 20h16M14.500 12.500h.01",
  sun: "M12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400",
  cloud: "M7 18.500a4 4 0 0 1-.7-7.900 5.500 5.500 0 0 1 10.600-1A4.800 4.800 0 0 1 17.500 18.500z",
  pencil: "M4 20l1-4L16.500 4.500a2 2 0 0 1 3 3L8 19zM14 7l3 3",
  brush: "M18.500 3.500 10 12l2 2 8.500-8.500a1.400 1.400 0 0 0-2-2zM9 13c-2.500 0-4 1.500-4 3.500 0 1.500-1 2.500-2 3 3.500 1 7-.5 7-3.500a3 3 0 0 0-1-2.500z",
  mountain: "m3 19 6-11 4 7 2.500-4L21 19zM8 8.500 9 8l1 .5",
  brick: "M3.500 5.500h17v13h-17zM3.500 10h17M3.500 14.500h17M9 5.500V10m6 0v4.500M9 14.500v4",
  thinwall: "M3 12h18M7 8v8m5-8v8m5-8v8",
  pipette: "m14.500 4.500 5 5-2.500 2.500-5-5zM12 7 4.500 14.500V19.500h5L17 12M16.500 3.500l4 4",
  eraser: "m15 4 5 5-9 9H6.500L4 15.500zM9 10l5 5M13 20h7",
  // vistas y paneles
  map: "M3.500 6.500 9 4.500l6 2 5.500-2v13L15 19.500l-6-2-5.500 2zM9 4.500v13M15 6.500v13",
  grid: "M4 4h16v16H4zM4 9.300h16M4 14.700h16M9.300 4v16M14.700 4v16",
  cube: "M12 3 4 7.500v9L12 21l8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9",
  book: "M5 4.500h10.500A3.500 3.500 0 0 1 19 8v12.500H8.500A3.500 3.500 0 0 1 5 17zM5 17a3.500 3.500 0 0 1 3.500-3.500H19M9 8h6",
  film: "M4 5h16v14H4zM8 5v14M16 5v14M4 9.500h4M4 14.500h4M16 9.500h4M16 14.500h4",
  scroll: "M8 4.500h10a2 2 0 0 1 2 2V8H10V6.500a2 2 0 0 0-2-2zm0 0A2.500 2.500 0 0 0 5.500 7v10a2 2 0 0 0 4 0V8M10 8v9.500a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V16h-6.500M12.500 11.500h4",
  monitor: "M3.500 5h17v11h-17zM9 20h6M12 16v4",
  stop: "M6 6h12v12H6z",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M9 9.500h.01",
  install: "M12 4v10m-4-3.500 4 4 4-4M5 17v3h14v-3",
  clapper: "M4 9.500h16V19H4zM4 9.500 5.500 5l4 1-1.500 4.500M9.500 6l4 1-1.500 4.500M14 7l4 1-1.500 4",
  layers: "m12 4 9 5-9 5-9-5zM3 14l9 5 9-5",
  target: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 3v4m0 10v4M3 12h4m10 0h4",
  home: "M4 11 12 4l8 7M6 9.500V20h12V9.500M10 20v-6h4v6",
  wand: "M4 20 15 9m-1.500-4.500L15 3l1.500 1.500L18 3m0 6 1.500-.5M16 7l3 3M8 3.500l.5 1.500M3.500 8 5 8.500M9 9l1-2",
  // tipos de combatiente
  shield: "M12 3.500 5 6v5.500c0 4.500 3 7.500 7 9 4-1.500 7-4.500 7-9V6z",
  ally: "M12 20s-7.500-4.500-7.500-10A4 4 0 0 1 12 8a4 4 0 0 1 7.500 2c0 5.500-7.500 10-7.500 10z",
  skull: "M12 3.500a7.500 7.500 0 0 0-4 13.800V20h8v-2.700A7.500 7.500 0 0 0 12 3.500zM9.500 12.500h.01M14.500 12.500h.01M12 14.500v1.500M10 20v-2m4 2v-2",
  crown: "m4 8 4.500 4L12 5.500 15.500 12 20 8l-1.500 10.500h-13z",
  d20: "M12 2.500l8.500 4.750v9.500L12 21.500l-8.500-4.750v-9.500zM12 8l4.500 7.800h-9zM12 2.500V8m8.500-.750-4 8.550m-9-8.550 4 8.550",
  rotl: "M5 11a7 7 0 1 1 2 5M5 5v6h6",
  rotr: "M19 11a7 7 0 1 0-2 5M19 5v6h-6",
  shadow: "M12 3.500a8.500 8.500 0 1 0 0 17zM12 3.500v17",
  swords: "M5 19 17 7V4h3v3L8 19zm0 0-1.500 1.500M19 19 7 7V4H4v3l12 12zm0 0 1.500 1.500",
  // objetos del mapa
  trapdoor: "M4.500 5h15v14h-15zM8 8.500h8v7H8zM12 8.500v7",
  chest: "M4 10a8 5 0 0 1 16 0v9H4zM4 12.500h16M12 12.500v2.500",
  gate: "M5 20V6a7 7 0 0 1 14 0v14M9 20V8m6 12V8M5 12.500h14M5 17h14",
  stairs: "M4 20v-4h4v-4h4V8h4V4h4",
  pillar: "M8 4.500h8M9 4.500v15m6-15v15M7 19.500h10",
  table: "M3.500 8.500h17M6 8.500V19M18 8.500V19M3.500 8.500 5 5.500h14l1.500 3",
  chair: "M8 4.500v8h9v7M8 12.500v7M12.500 12.500v7M8 4.500H6",
  barrel: "M7 4.500h10c1 4.500 1 10 0 15H7c-1-5-1-10.500 0-15zM6.500 9h11M6.500 15h11",
  crate: "M4.500 5.500h15v14h-15zM4.500 5.500l15 14m0-14-15 14",
  tree: "M12 3 6.500 11h3L5.500 17h13l-4-6h3zM12 17v4",
  rock: "M4.500 18.500 7 11l4-4.500 5 2.500 3.500 4.500-1 5z",
  bush: "M5 18a3.500 3.500 0 0 1 1-6.700A4.500 4.500 0 0 1 14.500 9a4 4 0 0 1 4.500 4.500A2.500 2.500 0 0 1 17.500 18zM12 18v3",
  bed: "M3.500 18.500v-11M3.500 14h17v4.500M20.500 14v-2.500a2 2 0 0 0-2-2H11v4.500M6.500 11a1.500 1.500 0 1 0 0 .01",
  shelf: "M5 4h14v16H5zM5 9.300h14M5 14.700h14M8.500 9.300V6m3 3.300V5.500m3.500 3.800V6.500M8 14.700v-3m4 3v-3.500",
  statue: "M9 20h6M8 20v-3h8v3M10 17v-5.500a2 2 0 1 1 4 0V17M10 12.500 7 15m7-2.500 3 2.500M12 7.500V6",
  altar: "M4 7h16v3H4zM6.500 10v8m11-8v8M4.500 18h15M12 3.500v2.500",
  brazier: "M5 10h14l-2 5H7zM12 15v5m-4 0h8M12 3.500c2 2 3 3 3 4.500a3 3 0 0 1-6 0c0-1.500 1.500-2 1-3.500",
  well: "M6.500 12h11v8h-11zM6.500 12 12 8l5.500 4M7 8V4m10 4V4m-10 0h10M11 16h2",
  rug: "M4 7h16v10H4zM7 10h10v4H7z",
  torch: "M12 21v-9M9.500 12h5l-1 3h-3zM12 3.500c2 2 3 3.500 3 5.200a3 3 0 0 1-6 0c0-1.700 1.500-2.200 1-4.500",
  campfire: "M4 20l16-4M20 20 4 16M12 14c2-1.500 3-3 3-4.800 0-1.700-1.500-2.700-1-5.200-3 1.500-5 4-5 6.500a3 3 0 0 0 3 3.500z",
  rubble: "M4 19l3-6 4 2 2-5 4 3 3 6zM9 19v-3m5 3v-4",
  bones: "M5 18a2 2 0 1 1 3-2l8-8a2 2 0 1 1 3-2 2 2 0 1 1-2 3l-8 8a2 2 0 1 1-4 1z",
  pot: "M9 4.500h6M10 4.500v3c-3 1-5 3.500-5 7a5.500 5.500 0 0 0 5.500 5.500h3A5.500 5.500 0 0 0 19 14.500c0-3.500-2-6-5-7v-3",
  log: "M3 9h14a3 3 0 0 1 0 6H3a3 3 0 0 1 0-6zM17 10.500a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3z",
  stalagmite: "M4 20 8.500 9 12 20M10 20 14.500 4 19 20M3 20h18",
  mushroom: "M4 12a8 7 0 0 1 16 0zM10 12v7h4v-7",
  flowers: "M12 20v-9M12 11a3 3 0 1 0-3-3 3 3 0 0 0 3 3zM12 15c-3 0-5-1.500-5-3.500M12 17c3 0 5-1.500 5-3.500",
  gauge: "M4 18a8 8 0 1 1 16 0M12 18l4-5M6.500 12l1 .5M12 8v1.500M17.500 12l-1 .5",
  settings: "M4 7h9m4 0h3M4 17h3m4 0h9M15 4.500v5M9 14.500v5",
  circle: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z",
  cone: "M12 4 19 20H5z",
  line: "M5 19 19 5",
  square: "M5.500 5.500h13v13h-13z",
  hole: "M4 12a8 4 0 1 0 16 0 8 4 0 0 0-16 0zM7 12a5 2 0 1 0 10 0 5 2 0 0 0-10 0z",
};

export type IconName = keyof typeof P | string;

export function Icon({ n, size = 18, ...rest }: { n: IconName; size?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  // Los iconos temáticos (dados, armas, mobiliario…) son siluetas rellenas de game-icons; los de acción, trazo propio.
  const g = GAME_ICONS[n];
  if (g) {
    return <svg className="ico ico-fill" width={size} height={size} viewBox="0 0 512 512" fill="currentColor" aria-hidden focusable="false" {...rest} dangerouslySetInnerHTML={{ __html: g }} />;
  }
  const d = P[n] ?? P.circle;
  return (
    <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" {...rest}>
      <path d={d} />
    </svg>
  );
}

export const hasIcon = (n: string) => n in P || n in GAME_ICONS;
