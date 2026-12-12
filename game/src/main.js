// Entry point: canvas setup, the frame loop, seed handling and best-time
// storage. URL parameters: ?seed=N fixes the run seed, ?shot=start|play|
// climax|end stages a deterministic screenshot scene and freezes it.

import { VIEW } from './config.js';
import { attachInput } from './input.js';
import { draw } from './render.js';
import { stageShot } from './shots.js';
import { World, formatTime } from './world.js';
import { playEvent } from './audio.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const shot = params.get('shot');
const startSeed = Number.isFinite(seedParam) && seedParam > 0
  ? seedParam
  : 1000 + Math.floor(Math.random() * 9000);

const world = new World(startSeed);
const ui = { best: readBest(), help: false };
let shotManifest = null;
if (shot) {
  shotManifest = stageShot(shot, world);
  // Exposed for screenshot tooling and evidence checks; harmless in play.
  window.__gloamShot = shotManifest;
}

function readBest() {
  try {
    const value = Number(localStorage.getItem('gloamlantern-best'));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function storeBest(seconds) {
  try {
    localStorage.setItem('gloamlantern-best', String(seconds));
  } catch {
    // Storage can be unavailable (private mode); the run still counts.
  }
}

function announce() {
  status.textContent = `Maze ${world.tier + 1} of 3. Time ${formatTime(world.elapsed)}, `
    + `${world.moves} moves, map ${world.mapPercent}% explored. ${world.message}`;
}

function handleEvent(event) {
  if (event && event !== 'idle') playEvent(event);
  if (world.phase === 'done' && (!ui.best || world.elapsed < ui.best)) {
    ui.best = world.elapsed;
    storeBest(world.elapsed);
  }
  announce();
}

function onAction(id) {
  if (id === 'new') {
    world.reset(1000 + Math.floor(Math.random() * 9000));
    ui.help = false;
  } else if (id === 'replay') {
    world.reset(world.seed);
    ui.help = false;
  } else if (id === 'pause') {
    if (world.phase === 'play') world.paused = !world.paused;
  } else if (id === 'help') {
    ui.help = !ui.help;
  }
  announce();
}

function resize() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
}

function toStage(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * VIEW.width,
    y: ((clientY - rect.top) / rect.height) * VIEW.height,
  };
}

attachInput(canvas, world, toStage, {
  onMove(dir) {
    world.pathQueue = [];
    handleEvent(world.move(dir));
  },
  onWalk(cell) {
    if (world.walkTo(cell)) announce();
  },
  onAction,
});

window.addEventListener('resize', resize);
resize();
announce();

let last = performance.now();
let lastAnnounce = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) {
    for (const event of world.tick(dt)) handleEvent(event);
  }
  if (!shot && now - lastAnnounce > 1000) {
    lastAnnounce = now;
    announce();
  }
  draw(ctx, world, ui, shot ? 1200 : now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
