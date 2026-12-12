// Shared constants: the three maze tiers, the score formula and the palette.
// Everything the HUD prints is derived from these numbers plus run state, so
// a screenshot's arithmetic can always be recomputed from what is on it.

export const TITLE = 'GLOAMLANTERN';
export const TAGLINE = '3 mazes · keys · timed escape';

/** Internal render size. 1280x800 keeps the 256x160 thumbnail ratio exact. */
export const VIEW = { width: 1280, height: 800 };

/**
 * The three mazes of a run, smallest first. `cols`/`rows` are rooms; walls
 * live on the edges between rooms. `braid` is the share of dead ends opened
 * into loops (route choice), `lantern` is the fog reveal radius in cells.
 * Reveal is wall-aware (light never leaks through a wall), so a radius just
 * over 2 also sights two cells down an open corridor.
 */
export const TIERS = [
  { name: 'MAZE 1 · EMBER', cols: 11, rows: 8, braid: 0.10, lantern: 2.05 },
  { name: 'MAZE 2 · GLOAM', cols: 15, rows: 11, braid: 0.14, lantern: 1.95 },
  { name: 'MAZE 3 · DEEP', cols: 19, rows: 13, braid: 0.18, lantern: 1.85 },
];

/** Score formula, printed verbatim on the results frame. */
export const SCORE = {
  base: 3000,
  perSecond: 4,
  perExtraMove: 3,
  perMapPercent: 5,
};

/** Palette: dark slate field, warm lantern light, one amber exit beacon. */
export const COLORS = {
  field: '#0b0f1a',
  panel: '#131a2c',
  panelEdge: '#2a3a5f',
  wall: '#8fa3c7',
  wallDim: '#3d4c6e',
  floorSeen: '#2c3d63',
  floorTrail: '#4a3a1e',
  floorDark: '#101728',
  lantern: '#ffd98a',
  player: '#fff3c4',
  exit: '#ffb02e',
  key: '#ffe45e',
  gate: '#ff7a59',
  text: '#eef2ff',
  muted: '#9db0d4',
  good: '#7fe3a8',
};
