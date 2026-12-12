// Synthesised sound: bell partials, paper swishes, low thuds. No files,
// no network — one AudioContext created on the first user gesture.

let ctx = null;
let muted = false;

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

function ac() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, { type = 'sine', gain = 0.12, slide = 0, delay = 0 } = {}) {
  const a = ac(); if (!a || muted) return;
  const t = a.currentTime + delay;
  const osc = a.createOscillator(), g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t); osc.stop(t + dur + 0.05);
}

function noise(dur, { gain = 0.08, freq = 1200, delay = 0 } = {}) {
  const a = ac(); if (!a || muted) return;
  const t = a.currentTime + delay;
  const len = Math.max(1, (dur * a.sampleRate) | 0);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
  const g = a.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

// A struck bell: inharmonic partials with a long decay.
export function bell(base = 392, gain = 0.14) {
  for (const [mult, g] of [[1, 1], [2.02, 0.55], [2.74, 0.4], [3.76, 0.25], [5.4, 0.12]])
    tone(base * mult, 1.6, { gain: gain * g });
}
export const sfx = {
  card()  { noise(0.12, { freq: 2400, gain: 0.05 }); },
  hit()   { noise(0.15, { freq: 500, gain: 0.14 }); tone(110, 0.18, { type: 'triangle', gain: 0.16, slide: -50 }); },
  hurt()  { tone(180, 0.25, { type: 'sawtooth', gain: 0.07, slide: -90 }); },
  block() { tone(660, 0.12, { type: 'triangle', gain: 0.08 }); tone(990, 0.16, { gain: 0.05, delay: 0.04 }); },
  poison(){ noise(0.3, { freq: 800, gain: 0.06 }); },
  gold()  { tone(1320, 0.1, { gain: 0.06 }); tone(1760, 0.18, { gain: 0.06, delay: 0.07 }); },
  heal()  { tone(523, 0.3, { gain: 0.07 }); tone(784, 0.4, { gain: 0.07, delay: 0.12 }); },
  turn()  { bell(294, 0.07); },
  win()   { bell(392); bell(523, 0.12); setTimeout(() => bell(784, 0.1), 260); },
  lose()  { bell(196, 0.16); setTimeout(() => bell(147, 0.14), 400); },
  click() { tone(880, 0.05, { gain: 0.04 }); },
};
