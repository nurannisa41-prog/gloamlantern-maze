// Run state and rules: three seeded mazes in sequence, a key and locked
// gate in each, fog that lifts around the lantern, a timer and a move
// counter. This module is pure logic (no DOM), so the test suite drives the
// exact code the browser plays.

import { SCORE, TIERS } from './config.js';
import { DIRS, buildMaze, coordsOf, indexOf, shortestPath, wallBetween } from './maze.js';
import { streamFor } from './random.js';

export class World {
  constructor(seed) {
    this.reset(seed);
  }

  /** Start a fresh run. Same seed, same three mazes, every time. */
  reset(seed) {
    this.seed = seed;
    this.tier = 0;
    this.moves = 0;
    this.elapsed = 0;
    this.started = false;
    this.paused = false;
    this.phase = 'play'; // play | banner | done
    this.bannerT = 0;
    this.splits = []; // {tier, seconds, moves, optimal, mapPercent}
    this.particles = [];
    this.popups = [];
    this.flash = 0;
    this.message = 'Find the KEY, open the GATE, reach the EXIT.';
    this.pathQueue = [];
    this.stepCooldown = 0;
    this.optimals = TIERS.map((unused, tier) => buildMaze(seed, tier).optimal);
    this.loadTier(0);
  }

  loadTier(tier) {
    this.tier = tier;
    this.maze = buildMaze(this.seed, tier);
    this.player = this.maze.spawn;
    this.previous = this.player;
    this.animT = 1;
    this.hasKey = false;
    this.gateOpen = false;
    this.tierMoves = 0;
    this.tierElapsed = 0;
    this.explored = new Set();
    this.visited = new Set([this.player]);
    this.trail = [this.player];
    this.reveal();
  }

  get totalCells() {
    return this.maze.cols * this.maze.rows;
  }

  /** Explored share of the current maze, 0..100, as the HUD prints it. */
  get mapPercent() {
    return Math.round((100 * this.explored.size) / this.totalCells);
  }

  /** Optimal moves for the whole run (key detour included, all tiers). */
  get optimalTotal() {
    return this.optimals.reduce((sum, value) => sum + value, 0);
  }

  /**
   * Lantern reveal: light spreads through openings, never through walls.
   * An orthogonal neighbour is seen only if the way is open; a diagonal
   * only around an open corner; at radius >= 2 the light also sights two
   * cells down a straight open corridor. (The old radius disc leaked
   * through walls, so maze 1's map saturated at ~83% by clear.)
   */
  reveal() {
    const { x, y } = coordsOf(this.maze, this.player);
    const radius = TIERS[this.tier].lantern;
    const open = (cx, cy, dir) => !wallBetween(this.maze, cx, cy, dir);
    const add = (cx, cy) => {
      if (cx < 0 || cy < 0 || cx >= this.maze.cols || cy >= this.maze.rows) return;
      this.explored.add(indexOf(this.maze, cx, cy));
    };
    add(x, y);
    for (const dir of DIRS) {
      if (!open(x, y, dir)) continue;
      add(x + dir.dx, y + dir.dy);
      if (radius >= 2 && open(x + dir.dx, y + dir.dy, dir)) {
        add(x + 2 * dir.dx, y + 2 * dir.dy);
      }
      if (radius >= Math.SQRT2) {
        for (const perp of DIRS) {
          if (perp.dx * dir.dx + perp.dy * dir.dy !== 0) continue;
          if (open(x + dir.dx, y + dir.dy, perp)) {
            add(x + dir.dx + perp.dx, y + dir.dy + perp.dy);
          }
        }
      }
    }
  }

  /**
   * Attempt one step. Returns an event name for sound/feedback:
   * step | bump | locked | key | gate | exit | win | idle.
   */
  move(dir) {
    if (this.phase !== 'play' || this.paused) return 'idle';
    const { x, y } = coordsOf(this.maze, this.player);
    if (wallBetween(this.maze, x, y, dir)) {
      this.message = 'A wall. The lantern finds no gap there.';
      return 'bump';
    }
    const target = indexOf(this.maze, x + dir.dx, y + dir.dy);
    if (target === this.maze.gate && !this.gateOpen) {
      if (!this.hasKey) {
        this.message = 'The GATE is locked. The KEY is somewhere in the dark.';
        return 'locked';
      }
      this.gateOpen = true;
      this.burst(target, '#ff7a59', 18);
      this.popup(target, 'GATE OPEN');
      this.message = 'Key turns. The gate swings wide — EXIT is beyond.';
      this.enter(target);
      return 'gate';
    }
    this.enter(target);
    if (target === this.maze.key && !this.hasKey) {
      this.hasKey = true;
      this.burst(target, '#ffe45e', 22);
      this.popup(target, 'KEY +1');
      this.message = 'KEY in hand. Now the GATE, then the EXIT beacon.';
      return 'key';
    }
    if (target === this.maze.exit) return this.finishTier();
    return 'step';
  }

  enter(target) {
    this.previous = this.player;
    this.player = target;
    this.animT = 0;
    this.started = true;
    this.moves += 1;
    this.tierMoves += 1;
    this.visited.add(target);
    this.trail.push(target);
    this.reveal();
  }

  finishTier() {
    this.splits.push({
      tier: this.tier,
      seconds: this.tierElapsed,
      moves: this.tierMoves,
      optimal: this.maze.optimal,
      mapPercent: this.mapPercent,
    });
    this.burst(this.maze.exit, '#ffb02e', 42);
    this.flash = 1;
    if (this.tier >= TIERS.length - 1) {
      this.phase = 'done';
      this.popup(this.maze.exit, 'ESCAPED!');
      this.message = 'Out of the deep. The lantern gutters, then holds.';
      return 'win';
    }
    this.phase = 'banner';
    this.bannerT = 1.6;
    this.popup(this.maze.exit, `MAZE ${this.tier + 1} CLEAR`);
    this.message = `Maze ${this.tier + 1} clear in ${formatTime(this.tierElapsed)}. Deeper…`;
    return 'exit';
  }

  /** Queue a click-to-walk path; the gate counts as shut without the key. */
  walkTo(target) {
    if (this.phase !== 'play' || this.paused) return false;
    const blocked = this.gateOpen ? null : new Set([this.maze.gate]);
    const path = shortestPath(this.maze, this.player, target, blocked);
    if (!path || path.length < 2) return false;
    this.pathQueue = path.slice(1);
    return true;
  }

  /** Advance timers, animation, particles and any queued walk. */
  tick(dt) {
    this.animT = Math.min(1, this.animT + dt / 0.12);
    this.flash = Math.max(0, this.flash - dt * 1.8);
    for (const particle of this.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 0.6 * dt;
    }
    this.particles = this.particles.filter((particle) => particle.life > 0);
    for (const popup of this.popups) {
      popup.life -= dt;
      popup.y -= dt * 0.55;
    }
    this.popups = this.popups.filter((popup) => popup.life > 0);
    if (this.paused) return [];
    const events = [];
    if (this.phase === 'banner') {
      this.bannerT -= dt;
      if (this.bannerT <= 0) {
        this.loadTier(this.tier + 1);
        this.phase = 'play';
        this.message = `${TIERS[this.tier].name}: bigger, darker. KEY → GATE → EXIT.`;
      }
      return events;
    }
    if (this.phase !== 'play') return events;
    if (this.started) {
      this.elapsed += dt;
      this.tierElapsed += dt;
    }
    this.stepCooldown -= dt;
    if (this.pathQueue.length > 0 && this.stepCooldown <= 0) {
      const next = this.pathQueue.shift();
      const from = coordsOf(this.maze, this.player);
      const to = coordsOf(this.maze, next);
      const dir = { dx: to.x - from.x, dy: to.y - from.y };
      events.push(this.move(dir));
      this.stepCooldown = 0.085;
      if (this.phase !== 'play') this.pathQueue = [];
    }
    return events;
  }

  burst(cell, color, count) {
    const { x, y } = coordsOf(this.maze, cell);
    const rng = streamFor(this.seed, 'fx', this.tier * 1000 + this.moves);
    for (let i = 0; i < count; i += 1) {
      const angle = rng.next() * Math.PI * 2;
      const speed = 0.6 + rng.next() * 2.4;
      this.particles.push({
        x: x + 0.5,
        y: y + 0.5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.8,
        life: 0.45 + rng.next() * 0.6,
        color,
      });
    }
  }

  popup(cell, text) {
    const { x, y } = coordsOf(this.maze, cell);
    this.popups.push({ x: x + 0.5, y: y + 0.1, text, life: 1.25 });
  }

  /** Mean explored share across finished mazes (current one while playing). */
  get averageMapPercent() {
    const parts = this.splits.map((split) => split.mapPercent);
    if (this.phase !== 'done') parts.push(this.mapPercent);
    if (parts.length === 0) return this.mapPercent;
    return Math.round(parts.reduce((sum, value) => sum + value, 0) / parts.length);
  }

  /**
   * Final score with every term exposed, so the results frame can print the
   * arithmetic and a reader can recompute it from the same numbers.
   */
  scoreBreakdown() {
    const seconds = Math.floor(this.elapsed);
    const extraMoves = Math.max(0, this.moves - this.optimalTotal);
    const timePenalty = SCORE.perSecond * seconds;
    const movePenalty = SCORE.perExtraMove * extraMoves;
    const mapBonus = SCORE.perMapPercent * this.averageMapPercent;
    const total = Math.max(0, SCORE.base - timePenalty - movePenalty + mapBonus);
    return {
      base: SCORE.base,
      seconds,
      extraMoves,
      timePenalty,
      movePenalty,
      mapBonus,
      averageMapPercent: this.averageMapPercent,
      total,
      efficiency: this.moves > 0
        ? Math.min(100, Math.round((100 * this.optimalTotal) / this.moves))
        : 100,
    };
  }
}

/** Seconds as m:ss.t, the one format every timer in the game uses. */
export function formatTime(seconds) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  const whole = Math.floor(rest);
  const tenth = Math.floor((rest - whole) * 10);
  return `${minutes}:${String(whole).padStart(2, '0')}.${tenth}`;
}
