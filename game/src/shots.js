// Deterministic screenshot scenes behind ?shot=start|play|climax|end.
//
// Each scene plays the real rules forward from a fresh run: an autopilot
// walks the solver's key-then-exit route, taking a few honest dead-end
// detours on the way, at a fixed seconds-per-step pace. The same seed always
// stages the same frame, and every counter in the frame (time, moves, map %,
// splits, score) is the run's own arithmetic, not set dressing.

import { DIRS, coordsOf, neighbours, shortestPath } from './maze.js';

const PACE = [0.78, 0.7, 0.64]; // seconds per step, by tier

function stepTo(world, target) {
  const from = coordsOf(world.maze, world.player);
  const to = coordsOf(world.maze, target);
  const dir = DIRS.find((d) => d.dx === to.x - from.x && d.dy === to.y - from.y);
  if (!dir) return 'idle';
  world.elapsed += PACE[world.tier];
  world.tierElapsed += PACE[world.tier];
  return world.move(dir);
}

/** Walk a cell path, optionally ducking into side passages and back. */
function walk(world, path, detours) {
  if (!path) return;
  const onPath = new Set(path);
  let taken = 0;
  for (let i = 1; i < path.length; i += 1) {
    stepTo(world, path[i]);
    if (world.phase !== 'play') return;
    if (taken < detours && i > 2 && i % 7 === 3) {
      const side = neighbours(world.maze, world.player, new Set([world.maze.gate]))
        .find((cell) => !onPath.has(cell) && cell !== world.maze.key);
      if (side !== undefined) {
        const back = world.player;
        stepTo(world, side);
        stepTo(world, back);
        taken += 1;
      }
    }
  }
}

function routeToKey(world) {
  return shortestPath(world.maze, world.player, world.maze.key, new Set([world.maze.gate]));
}

function routeToExit(world) {
  return shortestPath(world.maze, world.player, world.maze.exit, null);
}

/** Clear the current maze completely, then settle into the next one. */
function clearTier(world, detours) {
  walk(world, routeToKey(world), detours);
  walk(world, routeToExit(world), detours);
  if (world.phase === 'banner') {
    world.loadTier(world.tier + 1);
    world.phase = 'play';
    world.popups = [];
    world.particles = [];
    world.flash = 0;
  }
}

/**
 * Stage the named scene on a freshly reset world and return a manifest line
 * describing it (seed, tier, moves, time, map %) for evidence checks.
 */
export function stageShot(name, world) {
  if (name === 'play') {
    clearTier(world, 2);
    const toKey = routeToKey(world);
    walk(world, toKey, 2);
    const toGate = shortestPath(world.maze, world.player, world.maze.gate, null);
    if (toGate) walk(world, toGate.slice(0, Math.max(2, Math.floor(toGate.length * 0.55))), 1);
    world.message = 'KEY in hand. The GATE is ahead, past the fog.';
  } else if (name === 'climax') {
    clearTier(world, 2);
    clearTier(world, 3);
    walk(world, routeToKey(world), 2);
    const toExit = routeToExit(world);
    if (toExit) walk(world, toExit.slice(0, Math.max(2, toExit.length - 3)), 1);
    world.popups = [];
    world.burst(world.maze.exit, '#ffb02e', 30);
    world.popup(world.player, 'EXIT AHEAD!');
    world.flash = 0.45;
    world.message = 'Gate open, beacon in sight — three steps from out.';
  } else if (name === 'end') {
    clearTier(world, 2);
    clearTier(world, 3);
    walk(world, routeToKey(world), 3);
    walk(world, routeToExit(world), 2);
    world.animT = 1;
  } else {
    walk(world, routeToKey(world), 1);
    const onward = routeToExit(world);
    if (onward) walk(world, onward.slice(0, Math.max(3, Math.floor(onward.length * 0.30))), 0);
    world.message = 'KEY in hand — GATE, then the EXIT beacon.';
  }
  if (name !== 'climax') {
    // Staged frames show the run state, not a fading pickup popup.
    world.popups = [];
    world.particles = [];
    world.flash = 0;
  }
  world.animT = 1;
  return {
    shot: name,
    seed: world.seed,
    tier: world.tier,
    moves: world.moves,
    seconds: Math.round(world.elapsed * 10) / 10,
    mapPercent: world.mapPercent,
    explored: world.explored.size,
    totalCells: world.totalCells,
    phase: world.phase,
  };
}
