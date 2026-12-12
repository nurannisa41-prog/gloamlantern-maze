// Tiny WebAudio bleeps, generated locally: no files, no network. The
// context is created on the first user gesture and every call is safe when
// audio is unavailable or still locked, so the game never depends on sound.

let context = null;
let muted = false;

export function setMuted(value) {
  muted = value;
}

function ensureContext() {
  if (context) {
    if (context.state === 'suspended') context.resume();
    return context;
  }
  const Factory = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Factory) return null;
  context = new Factory();
  return context;
}

function tone(frequency, seconds, type, gainValue, delay = 0) {
  const ctx = ensureContext();
  if (!ctx || muted) return;
  const start = ctx.currentTime + delay;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(gainValue, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds + 0.02);
}

/** Play the feedback sound for a world event name. */
export function playEvent(event) {
  if (event === 'step') tone(220, 0.05, 'triangle', 0.03);
  else if (event === 'bump' || event === 'locked') tone(110, 0.12, 'square', 0.04);
  else if (event === 'key') {
    tone(880, 0.12, 'sine', 0.08);
    tone(1320, 0.16, 'sine', 0.08, 0.09);
  } else if (event === 'gate') {
    tone(330, 0.18, 'triangle', 0.09);
    tone(495, 0.22, 'triangle', 0.09, 0.1);
  } else if (event === 'exit') {
    tone(660, 0.16, 'sine', 0.09);
    tone(990, 0.24, 'sine', 0.09, 0.12);
  } else if (event === 'win') {
    [523, 659, 784, 1046].forEach((note, i) => tone(note, 0.3, 'sine', 0.09, i * 0.13));
  }
}
