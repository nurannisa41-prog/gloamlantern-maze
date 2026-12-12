// Maze generation and graph queries.
//
// A maze is a grid of rooms. `right[i]` is true when a wall stands between
// room i and its right neighbour, `down[i]` when a wall stands below it;
// the outer boundary is always walled. Generation is a recursive-backtracker
// carve followed by "braiding" (opening some dead ends into loops so routes
// offer real choices), then placement of spawn, exit, a locked gate and its
// key. Placement is graph-checked: the gate must sit on a cell whose removal
// disconnects the exit, and the key must be reachable without passing the
// gate, so no generated maze can soft-lock.

import { TIERS } from './config.js';
import { streamFor } from './random.js';

export const DIRS = [
  { dx: 0, dy: -1, name: 'up' },
  { dx: 1, dy: 0, name: 'right' },
  { dx: 0, dy: 1, name: 'down' },
  { dx: -1, dy: 0, name: 'left' },
];

export function indexOf(maze, x, y) {
  return y * maze.cols + x;
}

export function coordsOf(maze, index) {
  return { x: index % maze.cols, y: Math.floor(index / maze.cols) };
}

/** True when a wall blocks leaving cell (x, y) in direction `dir`. */
export function wallBetween(maze, x, y, dir) {
  const nx = x + dir.dx;
  const ny = y + dir.dy;
  if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) return true;
  if (dir.dx === 1) return maze.right[indexOf(maze, x, y)];
  if (dir.dx === -1) return maze.right[indexOf(maze, nx, ny)];
  if (dir.dy === 1) return maze.down[indexOf(maze, x, y)];
  return maze.down[indexOf(maze, nx, ny)];
}

/** Open neighbours of a cell, honouring an optional set of blocked cells. */
export function neighbours(maze, index, blocked) {
  const { x, y } = coordsOf(maze, index);
  const open = [];
  for (const dir of DIRS) {
    if (wallBetween(maze, x, y, dir)) continue;
    const next = indexOf(maze, x + dir.dx, y + dir.dy);
    if (blocked && blocked.has(next)) continue;
    open.push(next);
  }
  return open;
}

/**
 * Breadth-first search from `start`. Returns distances and parents for every
 * reached cell; unreachable cells keep distance -1.
 */
export function bfs(maze, start, blocked) {
  const total = maze.cols * maze.rows;
  const dist = new Array(total).fill(-1);
  const parent = new Array(total).fill(-1);
  const queue = [start];
  dist[start] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head];
    for (const next of neighbours(maze, cell, blocked)) {
      if (dist[next] !== -1) continue;
      dist[next] = dist[cell] + 1;
      parent[next] = cell;
      queue.push(next);
    }
  }
  return { dist, parent };
}

/** Shortest path (list of cells, start first) or null when unreachable. */
export function shortestPath(maze, start, goal, blocked) {
  if (start === goal) return [start];
  const { dist, parent } = bfs(maze, start, blocked);
  if (dist[goal] === -1) return null;
  const path = [];
  for (let cell = goal; cell !== -1; cell = parent[cell]) path.push(cell);
  return path.reverse();
}

function carve(cols, rows, rng) {
  const total = cols * rows;
  const right = new Array(total).fill(true);
  const down = new Array(total).fill(true);
  const seen = new Array(total).fill(false);
  const stack = [0];
  seen[0] = true;
  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const x = cell % cols;
    const y = Math.floor(cell / cols);
    const options = [];
    for (const dir of DIRS) {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!seen[ny * cols + nx]) options.push(dir);
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = rng.pick(options);
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (dir.dx === 1) right[cell] = false;
    if (dir.dx === -1) right[ny * cols + nx] = false;
    if (dir.dy === 1) down[cell] = false;
    if (dir.dy === -1) down[ny * cols + nx] = false;
    seen[ny * cols + nx] = true;
    stack.push(ny * cols + nx);
  }
  return { right, down };
}

function degree(maze, index) {
  return neighbours(maze, index, null).length;
}

function braid(maze, share, rng) {
  const total = maze.cols * maze.rows;
  let opened = 0;
  for (let cell = 0; cell < total; cell += 1) {
    if (degree(maze, cell) !== 1) continue;
    if (rng.next() >= share) continue;
    const { x, y } = coordsOf(maze, cell);
    const walled = DIRS.filter((dir) => {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      return nx >= 0 && ny >= 0 && nx < maze.cols && ny < maze.rows
        && wallBetween(maze, x, y, dir);
    });
    if (walled.length === 0) continue;
    const dir = rng.pick(walled);
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (dir.dx === 1) maze.right[cell] = false;
    if (dir.dx === -1) maze.right[indexOf(maze, nx, ny)] = false;
    if (dir.dy === 1) maze.down[cell] = false;
    if (dir.dy === -1) maze.down[indexOf(maze, nx, ny)] = false;
    opened += 1;
  }
  return opened;
}

/**
 * Try to place exit, gate and key on a carved maze. Returns null when this
 * carve offers no gate cell that truly guards the exit, so the caller can
 * carve again with the next deterministic attempt.
 */
function place(maze) {
  const spawn = indexOf(maze, 0, maze.rows - 1);
  const fromSpawn = bfs(maze, spawn, null);
  let exit = spawn;
  for (let cell = 0; cell < fromSpawn.dist.length; cell += 1) {
    if (fromSpawn.dist[cell] > fromSpawn.dist[exit]) exit = cell;
  }
  const route = shortestPath(maze, spawn, exit, null);
  if (!route || route.length < 8) return null;

  // Gate candidates: route cells (not near either end) whose removal makes
  // the exit unreachable. Prefer one about two thirds along the route.
  let gate = -1;
  let gateScore = Infinity;
  for (let i = 3; i < route.length - 2; i += 1) {
    const candidate = route[i];
    const probe = bfs(maze, spawn, new Set([candidate]));
    if (probe.dist[exit] !== -1) continue;
    const score = Math.abs(i / (route.length - 1) - 0.66);
    if (score < gateScore) {
      gateScore = score;
      gate = candidate;
    }
  }
  if (gate === -1) return null;

  // Key: reachable with the gate shut, in a side passage off the main route
  // about a third of the way along it — a real detour (a few steps each way)
  // without doubling the maze's optimal length.
  const shut = bfs(maze, spawn, new Set([gate]));
  const onRoute = new Set(route);
  const routeDist = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [];
  for (const cell of route) {
    routeDist[cell] = 0;
    queue.push(cell);
  }
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head];
    for (const next of neighbours(maze, cell, null)) {
      if (routeDist[next] !== -1) continue;
      routeDist[next] = routeDist[cell] + 1;
      queue.push(next);
    }
  }
  const targetDepth = 0.35 * (route.length - 1);
  let key = -1;
  let keyScore = -Infinity;
  for (let cell = 0; cell < shut.dist.length; cell += 1) {
    if (shut.dist[cell] < 3 || cell === exit || cell === gate) continue;
    if (onRoute.has(cell) || routeDist[cell] < 2 || routeDist[cell] > 7) continue;
    const deadEndBonus = degree(maze, cell) === 1 ? 4 : 0;
    const score = deadEndBonus + routeDist[cell]
      - 0.6 * Math.abs(shut.dist[cell] - targetDepth);
    if (score > keyScore) {
      keyScore = score;
      key = cell;
    }
  }
  if (key === -1) return null;

  const legA = shortestPath(maze, spawn, key, new Set([gate]));
  const legB = shortestPath(maze, key, exit, null);
  if (!legA || !legB) return null;
  const optimal = legA.length - 1 + (legB.length - 1);
  let deadEnds = 0;
  for (let cell = 0; cell < maze.cols * maze.rows; cell += 1) {
    if (degree(maze, cell) === 1) deadEnds += 1;
  }
  return { spawn, exit, gate, key, optimal, deadEnds, routeLength: route.length - 1 };
}

/**
 * Build the maze for one tier of a seeded run. Deterministic: the same
 * (seed, tier) always yields the same walls and placements. Decoration is
 * drawn from its own stream after the layout is fixed.
 */
export function buildMaze(seed, tierIndex) {
  const tier = TIERS[tierIndex];
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const rng = streamFor(seed + attempt * 7919, 'layout', tierIndex);
    const carved = carve(tier.cols, tier.rows, rng);
    const maze = {
      cols: tier.cols,
      rows: tier.rows,
      right: carved.right,
      down: carved.down,
      tier: tierIndex,
      seed,
      attempt,
    };
    maze.loops = braid(maze, tier.braid, rng);
    const placed = place(maze);
    if (!placed) continue;
    Object.assign(maze, placed);
    const decor = streamFor(seed, 'decor', tierIndex);
    maze.motes = [];
    for (let cell = 0; cell < maze.cols * maze.rows; cell += 1) {
      maze.motes.push(decor.next());
    }
    return maze;
  }
  throw new Error(`no guardable maze for seed ${seed} tier ${tierIndex}`);
}

/** Stable text form of a maze, for byte-identical determinism checks. */
export function serializeMaze(maze) {
  const bits = (walls) => walls.map((wall) => (wall ? '1' : '0')).join('');
  return [
    `${maze.cols}x${maze.rows}`,
    bits(maze.right),
    bits(maze.down),
    `s${maze.spawn}`,
    `e${maze.exit}`,
    `g${maze.gate}`,
    `k${maze.key}`,
    `o${maze.optimal}`,
  ].join('|');
}
