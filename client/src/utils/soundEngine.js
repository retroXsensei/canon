// Canon's console soundscape (SPEC §5.1): every effect is synthesised with the Web Audio API, no audio files.
// Components only emit `canon:sfx` through sfx(); the engine is the one listener. An unknown type is silent.
const STORAGE_KEY = 'canon_sfx_enabled';
const MASTER_GAIN = 0.6;
const DEFAULT_GAP_MS = 35; // also swallows StrictMode's double effects
const GAP_MS = { hover: 55, starPluck: 45, error: 400 }; // one outage fails several requests at once

/** A pitched voice. `to` glides the pitch, `cut` sweeps a low-pass filter, `echo` feeds the shared delay. */
const tone = (from, at, dur, peak, extra) => ({ kind: 'tone', wave: 'sine', from, at, dur, peak, attack: 0.004, sustain: 0.35, ...extra });
/** A filtered white-noise burst: clicks when short, swooshes when long. */
const hiss = (from, at, dur, peak, extra) => ({ kind: 'noise', filter: 'bandpass', q: 1.1, from, at, dur, peak, attack: 0.002, sustain: 0.3, ...extra });

const PILLS = {
  games: () => [tone(210, 0, 0.12, 0.34, { to: 330, glide: 0.04, wave: 'triangle' }), tone(660, 0.012, 0.06, 0.05)],
  movies: () => [tone(330, 0, 0.12, 0.28, { to: 494, glide: 0.04, wave: 'triangle' }), tone(988, 0.012, 0.08, 0.06)],
  tv: () => [tone(520, 0, 0.1, 0.22, { to: 784, glide: 0.035 }), hiss(6200, 0, 0.04, 0.05)],
  all: () => [tone(270, 0, 0.1, 0.28, { to: 392, glide: 0.035 })],
};

const PALETTE = {
  hover: () => [tone(1750, 0, 0.026, 0.05, { to: 1250, wave: 'triangle', attack: 0.002 }), hiss(4600, 0, 0.012, 0.045)],
  click: () => [hiss(3200, 0, 0.018, 0.22), hiss(1500, 0.011, 0.024, 0.16), tone(190, 0, 0.1, 0.42, { to: 72 })],
  pill: ({ medium }) => (PILLS[medium] ?? PILLS.all)(),
  paletteOpen: () => [hiss(320, 0, 0.26, 0.2, { to: 3600, q: 1.6, attack: 0.09 }), tone(110, 0, 0.26, 0.11, { to: 330, wave: 'sawtooth', cut: [400, 2400], attack: 0.05 }), tone(440, 0.05, 0.22, 0.07, { to: 880, attack: 0.04 })],
  paletteClose: () => [hiss(3200, 0, 0.2, 0.17, { to: 280, q: 1.6, attack: 0.02 }), tone(330, 0, 0.2, 0.1, { to: 110, wave: 'sawtooth', cut: [2200, 350], attack: 0.01 }), tone(780, 0, 0.16, 0.06, { to: 390 })],
  aiStart: () => [
    tone(110, 0, 0.6, 0.12, { to: 220, wave: 'sawtooth', cut: [260, 2200], attack: 0.12 }),
    tone(111.3, 0, 0.6, 0.12, { to: 222.6, wave: 'sawtooth', cut: [260, 2200], attack: 0.12 }),
    ...[220, 330, 440].map((hz, i) => tone(hz, i * 0.12, 0.16, 0.14, { echo: true })),
  ],
  aiComplete: () => [
    // C major 9: C5 E5 G5 B5 D6
    ...[523.25, 659.25, 783.99, 987.77, 1174.66].map((hz, i) => tone(hz, i * 0.055, 0.95 - i * 0.06, 0.12, { echo: true })),
    tone(261.63, 0, 0.8, 0.1, { wave: 'triangle', attack: 0.02 }),
    hiss(5200, 0.1, 0.5, 0.02, { to: 7400, attack: 0.15 }),
  ],
  logSaved: () => [
    // Trophy: G4 C5 E5 G5, the last note held over its chord.
    ...[392, 523.25, 659.25].flatMap((hz, i) => [tone(hz, i * 0.09, 0.16, 0.09, { wave: 'square', cut: [2600, 1200] }), tone(hz, i * 0.09, 0.18, 0.15)]),
    tone(783.99, 0.27, 0.75, 0.1, { wave: 'square', cut: [3200, 900], echo: true }),
    ...[523.25, 659.25, 783.99, 1567.98].map((hz, i) => tone(hz, 0.27, 0.8, i === 3 ? 0.05 : 0.1, { echo: true })),
    tone(130.81, 0.27, 0.5, 0.2, { wave: 'triangle' }),
  ],
  arcadeLaunch: () => [
    tone(987.77, 0, 0.08, 0.11, { wave: 'square', cut: [4200, 3000] }),
    tone(1318.51, 0.08, 0.34, 0.11, { wave: 'square', cut: [4200, 1200], echo: true }),
    tone(110, 0.08, 0.42, 0.14, { to: 660, wave: 'sawtooth', cut: [400, 2600], attack: 0.03 }),
    tone(150, 0, 0.14, 0.34, { to: 60 }),
  ],
  starPluck: ({ pitch, source }) => {
    const hz = Math.min(2000, Math.max(80, Number(pitch) || 440));
    const loud = source === 'hover' ? 0.09 : 0.17;
    return [tone(hz, 0, 0.6, loud, { attack: 0.003, sustain: 0.25, echo: true }), tone(hz * 2, 0, 0.3, loud * 0.4, { echo: true }), tone(hz * 2.76, 0, 0.12, loud * 0.2)];
  },
  pipPop: ({ open = true }) => [
    ...(open ? [880, 1318.51] : [1318.51, 880]).flatMap((hz, i) => [tone(hz, i * 0.07, 0.42, 0.13, { echo: true }), tone(hz * 2.4, i * 0.07, 0.12, 0.025)]),
    hiss(open ? 1800 : 4200, 0, 0.16, 0.06, { to: open ? 4200 : 1800, attack: 0.04 }),
  ],
  error: () => [0, 0.14].flatMap((at) => [tone(120, at, 0.13, 0.42, { to: 68 }), tone(180, at, 0.08, 0.1, { to: 110, wave: 'triangle', cut: [500, 200] })]),
};

export const SFX_TYPES = Object.keys(PALETTE);

/** The voices of one effect as plain data, or null for an unknown type. */
export const voicesFor = (type, detail = {}) => (Object.hasOwn(PALETTE, type) ? PALETTE[type](detail) : null);

const INTERACTIVE = 'button, nav a, a.btn, a[href^="/play/"], a:has([data-poster]), [role="tab"], [role="radio"], [role="option"], [data-sfx]';

/** The control under a pointer event that should make a sound. `data-sfx="none"` opts out. */
export function sfxTarget(node) {
  const el = node?.closest?.(INTERACTIVE);
  return !el || el.disabled || el.dataset.sfx === 'none' ? null : el;
}

const mediumOf = (value = '') => (/game|playable/i.test(value) ? 'games' : /movie/i.test(value) ? 'movies' : /tv/i.test(value) ? 'tv' : 'all');

/** What a click on that control plays. `data-sfx` names it outright; "self" means the component emits its own sound. */
export function clickSound(el) {
  if (el.dataset.sfx) return { type: el.dataset.sfx };
  if (el.getAttribute('href')?.startsWith('/play/')) return { type: 'arcadeLaunch' };
  if (['tab', 'radio'].includes(el.getAttribute('role'))) return { type: 'pill', medium: mediumOf(el.dataset.value) };
  return { type: 'click' };
}

/** attack → peak, decay → sustain, release → silence. */
function envelope(gain, v, t) {
  const start = t + v.at;
  gain.setValueAtTime(0.0001, start);
  gain.exponentialRampToValueAtTime(v.peak, start + v.attack);
  gain.exponentialRampToValueAtTime(v.peak * v.sustain, start + v.attack + (v.dur - v.attack) * 0.4);
  gain.exponentialRampToValueAtTime(0.0001, start + v.dur);
}

function sweep(param, from, to, start, seconds) {
  param.setValueAtTime(from, start);
  if (to && to !== from) param.exponentialRampToValueAtTime(to, start + seconds);
}

let noise = null;
function noiseBuffer(ctx) {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** Master gain and limiter plus one quiet echo. Works on any BaseAudioContext, so it can be rendered offline too. */
export function createBus(ctx) {
  const dry = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  dry.gain.value = MASTER_GAIN;
  limiter.threshold.value = -10;
  dry.connect(limiter).connect(ctx.destination);
  const echo = ctx.createDelay(0.5);
  const damp = ctx.createBiquadFilter();
  const feedback = ctx.createGain();
  echo.delayTime.value = 0.15;
  damp.type = 'lowpass';
  damp.frequency.value = 2600;
  feedback.gain.value = 0.26;
  echo.connect(damp).connect(feedback).connect(echo);
  feedback.connect(dry);
  return { dry, echo };
}

/** Schedules one voice at time `t`. Nodes free themselves once the source stops. */
export function renderVoice(ctx, bus, v, t) {
  const start = t + v.at;
  const gain = ctx.createGain();
  const source = v.kind === 'noise' ? ctx.createBufferSource() : ctx.createOscillator();
  let tail = source;
  if (v.kind === 'noise') source.buffer = noiseBuffer(ctx);
  else {
    source.type = v.wave;
    sweep(source.frequency, v.from, v.to, start, v.glide ?? v.dur);
  }
  if (v.kind === 'noise' || v.cut) {
    const filter = ctx.createBiquadFilter();
    filter.type = v.filter ?? 'lowpass';
    if (v.q) filter.Q.value = v.q;
    const [from, to] = v.cut ?? [v.from, v.to];
    sweep(filter.frequency, from, to, start, v.dur);
    tail = tail.connect(filter);
  }
  envelope(gain.gain, v, t);
  tail.connect(gain).connect(bus.dry);
  if (v.echo) gain.connect(bus.echo);
  source.start(start);
  source.stop(start + v.dur + 0.02);
}

let ctx = null;
let bus = null;
let enabled = null; // read from storage on first use
const lastPlayed = new Map();
const settingListeners = new Set();
const playListeners = new Set();

export function isSfxEnabled() {
  if (enabled === null) {
    try {
      enabled = window.localStorage.getItem(STORAGE_KEY) !== 'false';
    } catch {
      enabled = true; // storage blocked: the default, for this visit only
    }
  }
  return enabled;
}

/** Creates the context only once the browser has seen a gesture, so Chrome never logs its autoplay warning. */
function wake() {
  if (!isSfxEnabled() || window.navigator.userActivation?.hasBeenActive === false) return false;
  if (!ctx) {
    ctx = new window.AudioContext({ latencyHint: 'interactive' });
    bus = createBus(ctx);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return true;
}

export function playSfx(type, detail = {}) {
  if (!ctx || !isSfxEnabled()) return false;
  const now = window.performance.now();
  if (now - (lastPlayed.get(type) ?? -Infinity) < (GAP_MS[type] ?? DEFAULT_GAP_MS)) return false;
  const voices = voicesFor(type, detail);
  if (!voices) return false;
  lastPlayed.set(type, now);
  if (ctx.state === 'suspended') ctx.resume();
  for (const v of voices) renderVoice(ctx, bus, v, ctx.currentTime + 0.003);
  playListeners.forEach((fn) => fn(type));
  return true;
}

export function setSfxEnabled(on) {
  enabled = on;
  try {
    window.localStorage.setItem(STORAGE_KEY, String(on));
  } catch {
    enabled = on; // storage blocked: the choice still holds for this visit
  }
  if (!on) ctx?.suspend(); // cuts any ringing tail at once
  else if (wake()) playSfx('click');
  settingListeners.forEach((fn) => fn());
}

const subscribe = (set) => (fn) => {
  set.add(fn);
  return () => set.delete(fn);
};
export const onSfxSetting = subscribe(settingListeners);
export const onSfxPlayed = subscribe(playListeners);

/** Emits a sound event from anywhere in the app. */
export const sfx = (type, detail) => window.dispatchEvent(new window.CustomEvent('canon:sfx', { detail: { type, ...detail } }));

/** Hover, click and pill sounds for every control in `doc`, from two listeners. Each pop-out window binds its own document. */
export function bindControls(doc, signal) {
  const onOver = (e) => {
    const el = e.pointerType === 'mouse' ? sfxTarget(e.target) : null;
    if (el && !el.contains(e.relatedTarget)) playSfx('hover');
  };
  // Capture: heard before a handler removes or disables the control.
  const onClick = (e) => {
    const el = sfxTarget(e.target);
    if (!el) return;
    const { type, ...detail } = clickSound(el);
    playSfx(type, detail);
  };
  doc.addEventListener('pointerover', onOver, { signal });
  doc.addEventListener('click', onClick, { capture: true, signal });
}

const GESTURES = ['pointerdown', 'pointerup', 'keydown', 'click']; // a touch only counts as a gesture on release

/** Listens for `canon:sfx`, the page's controls and the first gesture. Returns the cleanup. */
export function startSoundEngine() {
  const stop = new AbortController();
  const gesture = new AbortController();
  window.addEventListener('canon:sfx', (e) => playSfx(e.detail?.type, e.detail), { signal: stop.signal });
  bindControls(document, stop.signal);
  for (const name of GESTURES) window.addEventListener(name, () => wake() && gesture.abort(), { capture: true, signal: gesture.signal });
  return () => {
    stop.abort();
    gesture.abort();
  };
}
