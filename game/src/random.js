// Seeded randomness for GLOAMLANTERN.
//
// One master seed drives several independent streams: the maze layout, the
// decoration sprinkled over the floors, and the particle bursts. Each stream
// is hashed from (seed, stream name, tier) so drawing decoration can never
// reshuffle a layout, and replaying a seed rebuilds the exact same run.

/** FNV-1a style hash of a string, returned as an unsigned 32-bit integer. */
export function hashText(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * A small fast PRNG (mulberry32 family). Given the same starting state it
 * always produces the same sequence, on every platform, because it only
 * uses 32-bit integer arithmetic.
 */
export function makeRng(startState) {
  let state = (startState >>> 0) || 0x9e3779b9;
  return {
    /** Next float in [0, 1). */
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    /** Next integer in [0, bound). */
    int(bound) {
      return Math.floor(this.next() * bound);
    },
    /** Pick one element of a non-empty array. */
    pick(items) {
      return items[this.int(items.length)];
    },
    /** Shuffle a copy of an array; the input is left untouched. */
    shuffled(items) {
      const copy = items.slice();
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = this.int(i + 1);
        const held = copy[i];
        copy[i] = copy[j];
        copy[j] = held;
      }
      return copy;
    },
  };
}

/**
 * Open one named stream for a run. `seed` is the number the player sees,
 * `stream` names the concern ("layout", "decor", "fx") and `tier` keeps the
 * three mazes of a run from sharing a sequence.
 */
export function streamFor(seed, stream, tier) {
  return makeRng(hashText(`gloamlantern:${seed}:${stream}:${tier}`));
}
