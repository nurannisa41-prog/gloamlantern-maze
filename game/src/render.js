// Canvas rendering. Layout is fixed to the 1280x800 stage (the 256x160
// thumbnail ratio): a slim top bar with the three HUD counters, the maze
// filling the left two thirds, and a right rail carrying the fog-of-war
// minimap, the objective checklist, the seed and the buttons. The maze is
// on screen from the first frame; there is no menu cover.

import { COLORS, TIERS, TITLE, VIEW } from './config.js';
import { coordsOf, wallBetween, DIRS } from './maze.js';
import { formatTime } from './world.js';

export const LAYOUT = {
  topBar: 58,
  mazeBox: { x: 14, y: 70, w: 972, h: 716 },
  rail: { x: 1002, y: 70, w: 264, h: 716 },
};

/** Clickable buttons in the rail; input.js hit-tests these same rects. */
export const BUTTONS = [
  { id: 'new', label: 'NEW SEED', x: 1018, y: 726, w: 112, h: 40 },
  { id: 'replay', label: 'REPLAY', x: 1142, y: 726, w: 108, h: 40 },
  { id: 'pause', label: 'PAUSE', x: 1018, y: 676, w: 112, h: 40 },
  { id: 'help', label: 'HELP', x: 1142, y: 676, w: 108, h: 40 },
];

function mazeGeometry(world) {
  const box = LAYOUT.mazeBox;
  const cell = Math.floor(Math.min(box.w / world.maze.cols, box.h / world.maze.rows));
  const w = cell * world.maze.cols;
  const h = cell * world.maze.rows;
  return { cell, x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** Convert a stage point to a maze cell index, or -1 outside the maze. */
export function cellAtPoint(world, px, py) {
  const geo = mazeGeometry(world);
  const cx = Math.floor((px - geo.x) / geo.cell);
  const cy = Math.floor((py - geo.y) / geo.cell);
  if (cx < 0 || cy < 0 || cx >= world.maze.cols || cy >= world.maze.rows) return -1;
  return cy * world.maze.cols + cx;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, value, x, y, size, color, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function wrap(ctx, value, x, y, maxWidth, size, color, lineHeight, weight = 600) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  const words = value.split(' ');
  let line = '';
  let cursor = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, cursor, size, color, 'left', weight);
      line = word;
      cursor += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) text(ctx, line, x, cursor, size, color, 'left', weight);
  return cursor + lineHeight;
}

function drawTopBar(ctx, world) {
  // Judged surface first: at the 256x160 thumbnail (stage / 5) the title
  // and the three counter values must still read, so they are sized for
  // that scale and everything smaller was cut from this bar.
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, 0, VIEW.width, LAYOUT.topBar);
  ctx.fillStyle = COLORS.exit;
  ctx.beginPath();
  ctx.arc(32, 29, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.field;
  ctx.beginPath();
  ctx.arc(32, 29, 7, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, TITLE, 56, 30, 34, COLORS.text, 'left', 900);

  const counters = [
    ['TIME', formatTime(world.elapsed)],
    ['MOVES', String(world.moves)],
    ['MAP', `${world.mapPercent}%`],
  ];
  counters.forEach(([label, value], i) => {
    const x = 452 + i * 278;
    roundRect(ctx, x, 6, 264, 46, 10);
    ctx.fillStyle = '#0d1425';
    ctx.fill();
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, label, x + 16, 30, 19, COLORS.lantern, 'left', 900);
    text(ctx, value, x + 248, 30, 34, COLORS.text, 'right', 900);
  });
}

function drawFloors(ctx, world, geo) {
  const { maze } = world;
  for (let index = 0; index < maze.cols * maze.rows; index += 1) {
    const { x, y } = coordsOf(maze, index);
    const px = geo.x + x * geo.cell;
    const py = geo.y + y * geo.cell;
    if (world.visited.has(index)) ctx.fillStyle = COLORS.floorTrail;
    else if (world.explored.has(index)) ctx.fillStyle = COLORS.floorSeen;
    else ctx.fillStyle = COLORS.floorDark;
    ctx.fillRect(px, py, geo.cell, geo.cell);
    if (world.explored.has(index) && maze.motes[index] > 0.72) {
      ctx.fillStyle = 'rgba(255,217,138,0.35)';
      ctx.beginPath();
      ctx.arc(
        px + geo.cell * (0.25 + 0.5 * maze.motes[index]),
        py + geo.cell * (0.3 + 0.4 * ((maze.motes[index] * 7) % 1)),
        Math.max(1.6, geo.cell * 0.045),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
  // Trail dots along the walked route.
  ctx.fillStyle = 'rgba(255,217,138,0.8)';
  for (const index of world.trail) {
    const { x, y } = coordsOf(maze, index);
    ctx.beginPath();
    ctx.arc(geo.x + (x + 0.5) * geo.cell, geo.y + (y + 0.5) * geo.cell,
      Math.max(2, geo.cell * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWalls(ctx, world, geo) {
  const { maze } = world;
  const thick = Math.max(3, geo.cell * 0.13);
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass += 1) {
    ctx.strokeStyle = pass === 0 ? COLORS.wallDim : COLORS.wall;
    ctx.lineWidth = thick;
    ctx.beginPath();
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        const index = y * maze.cols + x;
        const lit = world.explored.has(index);
        if ((pass === 1) !== lit) continue;
        const px = geo.x + x * geo.cell;
        const py = geo.y + y * geo.cell;
        if (wallBetween(maze, x, y, DIRS[1])) {
          ctx.moveTo(px + geo.cell, py);
          ctx.lineTo(px + geo.cell, py + geo.cell);
        }
        if (wallBetween(maze, x, y, DIRS[2])) {
          ctx.moveTo(px, py + geo.cell);
          ctx.lineTo(px + geo.cell, py + geo.cell);
        }
        if (x === 0) {
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + geo.cell);
        }
        if (y === 0) {
          ctx.moveTo(px, py);
          ctx.lineTo(px + geo.cell, py);
        }
      }
    }
    ctx.stroke();
  }
}

function cellCentre(geo, maze, index) {
  const { x, y } = coordsOf(maze, index);
  return { x: geo.x + (x + 0.5) * geo.cell, y: geo.y + (y + 0.5) * geo.cell };
}

/** Big beacon label on a dark pill, sized to read at 256x160. The pill is
 * clamped inside the maze box so edge-column beacons never clip. */
function beaconLabel(ctx, value, x, y, size, color, geo) {
  ctx.font = `900 ${size}px "Segoe UI", system-ui, sans-serif`;
  const w = ctx.measureText(value).width + size * 0.7;
  const cx = geo
    ? Math.min(geo.x + geo.w - w / 2 - 4, Math.max(geo.x + w / 2 + 4, x))
    : x;
  ctx.fillStyle = 'rgba(8,12,22,0.88)';
  roundRect(ctx, cx - w / 2, y - size * 0.72, w, size * 1.44, size * 0.4);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, value, cx, y + 1, size, color, 'center', 900);
}

function drawExit(ctx, world, geo, now) {
  const { maze } = world;
  const c = cellCentre(geo, maze, maze.exit);
  const cell = geo.cell;
  const pulse = 0.75 + 0.25 * Math.sin(now / 280);
  const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, cell * 1.5);
  glow.addColorStop(0, `rgba(255,176,46,${0.55 * pulse})`);
  glow.addColorStop(1, 'rgba(255,176,46,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(c.x - cell * 1.5, c.y - cell * 1.5, cell * 3, cell * 3);
  // Door arch: shape plus label, never colour alone.
  ctx.fillStyle = COLORS.exit;
  roundRect(ctx, c.x - cell * 0.30, c.y - cell * 0.38, cell * 0.60, cell * 0.76, cell * 0.28);
  ctx.fill();
  ctx.fillStyle = '#5c3405';
  roundRect(ctx, c.x - cell * 0.19, c.y - cell * 0.27, cell * 0.38, cell * 0.65, cell * 0.18);
  ctx.fill();
  ctx.fillStyle = COLORS.lantern;
  ctx.beginPath();
  ctx.arc(c.x + cell * 0.10, c.y + cell * 0.05, Math.max(2, cell * 0.05), 0, Math.PI * 2);
  ctx.fill();
  const exitSize = Math.max(20, Math.min(36, cell * 0.52));
  beaconLabel(ctx, 'EXIT', c.x, Math.max(geo.y + exitSize * 0.8, c.y - cell * 0.62),
    exitSize, COLORS.exit, geo);
}

function drawKeyAndGate(ctx, world, geo, now) {
  const { maze } = world;
  const cell = geo.cell;
  if (!world.hasKey) {
    const c = cellCentre(geo, maze, maze.key);
    const bob = Math.sin(now / 320) * cell * 0.05;
    ctx.strokeStyle = COLORS.key;
    ctx.lineWidth = Math.max(3, cell * 0.09);
    ctx.beginPath();
    ctx.arc(c.x - cell * 0.12, c.y - cell * 0.08 + bob, cell * 0.17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c.x + cell * 0.02, c.y + cell * 0.04 + bob);
    ctx.lineTo(c.x + cell * 0.30, c.y + cell * 0.30 + bob);
    ctx.moveTo(c.x + cell * 0.20, c.y + cell * 0.20 + bob);
    ctx.lineTo(c.x + cell * 0.30, c.y + cell * 0.12 + bob);
    ctx.stroke();
    const keySize = Math.max(19, Math.min(34, cell * 0.48));
    beaconLabel(ctx, 'KEY', c.x, Math.max(geo.y + keySize * 0.8, c.y - cell * 0.58),
      keySize, COLORS.key, geo);
  }
  const g = cellCentre(geo, maze, maze.gate);
  if (world.gateOpen) {
    ctx.strokeStyle = 'rgba(255,122,89,0.55)';
    ctx.lineWidth = Math.max(3, cell * 0.08);
    ctx.beginPath();
    ctx.moveTo(g.x - cell * 0.42, g.y - cell * 0.42);
    ctx.lineTo(g.x - cell * 0.10, g.y + cell * 0.30);
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,122,89,0.20)';
    ctx.fillRect(g.x - cell / 2, g.y - cell / 2, cell, cell);
    ctx.strokeStyle = COLORS.gate;
    ctx.lineWidth = Math.max(3, cell * 0.09);
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(g.x + i * cell * 0.26, g.y - cell * 0.42);
      ctx.lineTo(g.x + i * cell * 0.26, g.y + cell * 0.42);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(g.x - cell * 0.42, g.y);
    ctx.lineTo(g.x + cell * 0.42, g.y);
    ctx.stroke();
    const gateSize = Math.max(19, Math.min(34, cell * 0.48));
    beaconLabel(ctx, 'GATE', g.x, Math.max(geo.y + gateSize * 0.8, g.y - cell * 0.66),
      gateSize, COLORS.gate, geo);
  }
}

function drawPlayer(ctx, world, geo, now) {
  const from = cellCentre(geo, world.maze, world.previous);
  const to = cellCentre(geo, world.maze, world.player);
  const t = world.animT;
  const x = from.x + (to.x - from.x) * t;
  const y = from.y + (to.y - from.y) * t;
  const cell = geo.cell;
  const radius = cell * TIERS[world.tier].lantern;
  const glow = ctx.createRadialGradient(x, y, cell * 0.2, x, y, radius);
  glow.addColorStop(0, 'rgba(255,217,138,0.34)');
  glow.addColorStop(1, 'rgba(255,217,138,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  // Hooded lantern-bearer: cloak triangle, bright face, held lantern.
  const bob = Math.sin(now / 240) * cell * 0.02;
  ctx.fillStyle = '#2e6f6a';
  ctx.beginPath();
  ctx.moveTo(x, y - cell * 0.42 + bob);
  ctx.lineTo(x + cell * 0.34, y + cell * 0.40 + bob);
  ctx.lineTo(x - cell * 0.34, y + cell * 0.40 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = COLORS.lantern;
  ctx.lineWidth = Math.max(2, cell * 0.05);
  ctx.stroke();
  ctx.fillStyle = COLORS.player;
  ctx.beginPath();
  ctx.arc(x, y - cell * 0.16 + bob, cell * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.exit;
  ctx.beginPath();
  ctx.arc(x + cell * 0.34, y + cell * 0.14 + bob, cell * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff8dd';
  ctx.beginPath();
  ctx.arc(x + cell * 0.34, y + cell * 0.14 + bob, cell * 0.06, 0, Math.PI * 2);
  ctx.fill();
}

function drawMinimap(ctx, world) {
  const rail = LAYOUT.rail;
  const boxW = rail.w - 32;
  const cell = Math.min(boxW / world.maze.cols, 176 / world.maze.rows);
  const w = cell * world.maze.cols;
  const h = cell * world.maze.rows;
  const x0 = rail.x + (rail.w - w) / 2;
  const y0 = 118;
  ctx.fillStyle = '#0d1425';
  roundRect(ctx, x0 - 8, y0 - 8, w + 16, h + 16, 10);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let index = 0; index < world.maze.cols * world.maze.rows; index += 1) {
    if (!world.explored.has(index)) continue;
    const { x, y } = coordsOf(world.maze, index);
    ctx.fillStyle = world.visited.has(index) ? '#8a6a2f' : '#33507e';
    ctx.fillRect(x0 + x * cell + 0.5, y0 + y * cell + 0.5, cell - 1, cell - 1);
  }
  const mark = (index, color, size) => {
    const { x, y } = coordsOf(world.maze, index);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x0 + (x + 0.5) * cell, y0 + (y + 0.5) * cell, size, 0, Math.PI * 2);
    ctx.fill();
  };
  mark(world.maze.exit, COLORS.exit, Math.max(3.5, cell * 0.42));
  if (!world.hasKey && world.explored.has(world.maze.key)) {
    mark(world.maze.key, COLORS.key, Math.max(3, cell * 0.34));
  }
  if (!world.gateOpen && world.explored.has(world.maze.gate)) {
    mark(world.maze.gate, COLORS.gate, Math.max(3, cell * 0.34));
  }
  mark(world.player, '#ffffff', Math.max(3.5, cell * 0.40));
  return y0 + h + 22;
}

function drawRail(ctx, world, best) {
  const rail = LAYOUT.rail;
  ctx.fillStyle = COLORS.panel;
  roundRect(ctx, rail.x, rail.y, rail.w, rail.h, 14);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Rail microtext cut or enlarged: no line here is below 17px, and the
  // duplicated MAP % / "map fills" caption are gone (the top-bar MAP
  // counter and the minimap itself carry that).
  text(ctx, TIERS[world.tier].name, rail.x + 16, 92, 25, COLORS.lantern, 'left', 900);
  let y = drawMinimap(ctx, world);

  const goals = [
    ['KEY', world.hasKey || world.gateOpen, COLORS.key],
    ['GATE OPEN', world.gateOpen, COLORS.gate],
    ['EXIT', world.phase === 'done' || world.splits.length > world.tier, COLORS.exit],
  ];
  for (const [label, done, color] of goals) {
    ctx.strokeStyle = done ? COLORS.good : color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(rail.x + 30, y + 14, 12, 0, Math.PI * 2);
    ctx.stroke();
    if (done) {
      ctx.strokeStyle = COLORS.good;
      ctx.beginPath();
      ctx.moveTo(rail.x + 23, y + 14);
      ctx.lineTo(rail.x + 28, y + 20);
      ctx.lineTo(rail.x + 38, y + 7);
      ctx.stroke();
    }
    text(ctx, label, rail.x + 54, y + 14, 25, done ? COLORS.good : COLORS.text, 'left', 900);
    y += 40;
  }
  y += 10;
  text(ctx, `SEED ${world.seed}`, rail.x + 16, y, 23, COLORS.text, 'left', 900);
  text(ctx, best ? `BEST ${formatTime(best)}` : 'BEST —', rail.x + rail.w - 16, y, 23, COLORS.muted, 'right', 800);
  y += 32;
  const splits = world.splits.map((split) => `M${split.tier + 1} ${formatTime(split.seconds).slice(0, -2)}`);
  text(ctx, splits.length ? splits.join('  ') : 'No maze cleared yet', rail.x + 16, y, 17, COLORS.muted, 'left', 700);
  y += 36;
  y = wrap(ctx, world.message, rail.x + 16, y, rail.w - 32, 22, COLORS.lantern, 27, 800);
  y += 8;
  // One short controls line; N/R/P/H live on the labelled buttons below
  // and in the H help overlay.
  text(ctx, 'ARROWS · WASD · CLICK', rail.x + 16, y, 19, COLORS.muted, 'left', 800);

  text(ctx, `OPTIMAL ${world.optimalTotal} MOVES`, rail.x + 16, 614, 20, COLORS.muted, 'left', 900);
  for (let tier = 0; tier < TIERS.length; tier += 1) {
    const cx = rail.x + 34 + tier * 62;
    ctx.beginPath();
    ctx.arc(cx, 642, 15, 0, Math.PI * 2);
    ctx.fillStyle = world.splits.length > tier ? COLORS.good
      : tier === world.tier ? COLORS.exit : '#1c2947';
    ctx.fill();
    text(ctx, String(tier + 1), cx, 642, 18, '#0b0f1a', 'center', 900);
  }
  text(ctx, 'of 3', rail.x + 196, 642, 19, COLORS.muted, 'left', 700);

  for (const button of BUTTONS) {
    roundRect(ctx, button.x, button.y, button.w, button.h, 9);
    ctx.fillStyle = '#1c2947';
    ctx.fill();
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    const label = button.id === 'pause' && world.paused ? 'RESUME' : button.label;
    text(ctx, label, button.x + button.w / 2, button.y + button.h / 2, 20, COLORS.text, 'center', 900);
  }
}

function drawResults(ctx, world) {
  const score = world.scoreBreakdown();
  const x = 230;
  const y = 140;
  const w = 600;
  const h = 520;
  ctx.fillStyle = 'rgba(8,12,22,0.92)';
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = COLORS.exit;
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, 'ESCAPED — 3 MAZES CLEAR', x + w / 2, y + 46, 35, COLORS.lantern, 'center', 900);
  text(ctx, `SEED ${world.seed}`, x + w / 2, y + 84, 20, COLORS.muted, 'center', 800);

  let row = y + 128;
  text(ctx, 'MAZE', x + 44, row, 19, COLORS.muted, 'left', 900);
  text(ctx, 'TIME', x + 210, row, 19, COLORS.muted, 'right', 900);
  text(ctx, 'MOVES', x + 330, row, 19, COLORS.muted, 'right', 900);
  text(ctx, 'OPTIMAL', x + 450, row, 19, COLORS.muted, 'right', 900);
  text(ctx, 'MAP', x + w - 44, row, 19, COLORS.muted, 'right', 900);
  row += 34;
  for (const split of world.splits) {
    text(ctx, `Maze ${split.tier + 1}`, x + 44, row, 23, COLORS.text, 'left', 800);
    text(ctx, formatTime(split.seconds), x + 210, row, 23, COLORS.text, 'right', 800);
    text(ctx, String(split.moves), x + 330, row, 23, COLORS.text, 'right', 800);
    text(ctx, String(split.optimal), x + 450, row, 23, COLORS.text, 'right', 800);
    text(ctx, `${split.mapPercent}%`, x + w - 44, row, 23, COLORS.text, 'right', 800);
    row += 36;
  }
  row += 8;
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.beginPath();
  ctx.moveTo(x + 44, row);
  ctx.lineTo(x + w - 44, row);
  ctx.stroke();
  row += 34;
  const lines = [
    [`Time ${formatTime(world.elapsed)} · Moves ${world.moves} · Optimal ${world.optimalTotal}`, ''],
    [`Efficiency ${score.efficiency}%  (= optimal ÷ moves)`, ''],
    [`Score ${score.base} − 4×${score.seconds}s − 3×${score.extraMoves} extra + 5×${score.averageMapPercent}% map`, ''],
  ];
  for (const [line] of lines) {
    text(ctx, line, x + w / 2, row, 22, COLORS.text, 'center', 800);
    row += 34;
  }
  text(ctx, `SCORE ${score.total}`, x + w / 2, row + 22, 58, COLORS.exit, 'center', 900);
  text(ctx, 'N — new seed · R — replay this seed', x + w / 2, y + h - 32, 20, COLORS.muted, 'center', 800);
}

function drawOverlay(ctx, world, ui) {
  if (world.phase === 'banner') {
    ctx.fillStyle = 'rgba(8,12,22,0.55)';
    ctx.fillRect(LAYOUT.mazeBox.x, 330, LAYOUT.mazeBox.w, 110);
    text(ctx, `MAZE ${world.tier + 1} CLEAR`, 500, 372, 44, COLORS.lantern, 'center', 900);
    text(ctx, world.message, 500, 414, 23, COLORS.text, 'center', 800);
  }
  if (world.phase === 'done') drawResults(ctx, world);
  if (world.paused) {
    ctx.fillStyle = 'rgba(8,12,22,0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    text(ctx, 'PAUSED', VIEW.width / 2, 380, 52, COLORS.text, 'center', 900);
    text(ctx, 'P or RESUME to keep walking', VIEW.width / 2, 430, 20, COLORS.muted, 'center', 700);
  }
  if (ui.help) {
    ctx.fillStyle = 'rgba(8,12,22,0.88)';
    roundRect(ctx, 300, 170, 680, 440, 18);
    ctx.fill();
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, 'HOW TO PLAY', 640, 215, 32, COLORS.lantern, 'center', 900);
    const lines = [
      'Clear 3 seeded mazes against the clock.',
      'Each maze: take the KEY, open the GATE, reach the EXIT beacon.',
      'Your lantern lifts the fog; the MAP fills as you explore.',
      'Arrows / WASD step · click a cell to walk there.',
      'N new seed · R replay seed · P pause · H close help.',
      'Score = 3000 − 4 per second − 3 per extra move + 5 per map %.',
    ];
    lines.forEach((line, i) => {
      text(ctx, line, 640, 275 + i * 44, 21, COLORS.text, 'center', 600);
    });
  }
}

/** Draw one full frame. `ui` carries {best, help}; `now` is ms for pulses. */
export function draw(ctx, world, ui, now) {
  ctx.fillStyle = COLORS.field;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const geo = mazeGeometry(world);
  ctx.fillStyle = '#0d1425';
  roundRect(ctx, geo.x - 10, geo.y - 10, geo.w + 20, geo.h + 20, 14);
  ctx.fill();
  drawFloors(ctx, world, geo);
  drawWalls(ctx, world, geo);
  // Beacons and their label pills draw over the walls, never under them.
  drawExit(ctx, world, geo, now);
  drawKeyAndGate(ctx, world, geo, now);
  drawPlayer(ctx, world, geo, now);

  for (const particle of world.particles) {
    ctx.fillStyle = particle.color;
    ctx.globalAlpha = Math.min(1, particle.life * 2);
    ctx.beginPath();
    ctx.arc(geo.x + particle.x * geo.cell, geo.y + particle.y * geo.cell,
      Math.max(2, geo.cell * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const popup of world.popups) {
    ctx.globalAlpha = Math.min(1, popup.life);
    beaconLabel(ctx, popup.text,
      geo.x + popup.x * geo.cell,
      Math.max(geo.y + 26, geo.y + popup.y * geo.cell),
      Math.max(22, geo.cell * 0.5), COLORS.lantern, geo);
  }
  ctx.globalAlpha = 1;
  if (world.flash > 0) {
    ctx.fillStyle = `rgba(255,214,120,${world.flash * 0.28})`;
    ctx.fillRect(geo.x, geo.y, geo.w, geo.h);
  }

  drawTopBar(ctx, world);
  drawRail(ctx, world, ui.best);
  drawOverlay(ctx, world, ui);
}
