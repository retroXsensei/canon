// The soundscape's pure parts (SPEC §5.1). They live in the client but run here, with the project's only test runner.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SFX_TYPES, clickSound, sfxTarget, voicesFor } from '../../client/src/utils/soundEngine.js';

const { CustomEvent, Event, EventTarget } = globalThis;
const REQUIRED = ['hover', 'click', 'pill', 'paletteOpen', 'paletteClose', 'aiStart', 'aiComplete', 'logSaved', 'arcadeLaunch', 'starPluck', 'pipPop', 'error'];

/** A stand-in for a DOM control: only what the engine reads. */
const control = ({ sfx, href, role, value, disabled = false } = {}) => {
  const el = { disabled, dataset: { ...(sfx && { sfx }), ...(value && { value }) }, getAttribute: (name) => ({ href, role })[name] ?? null };
  return { ...el, closest: () => el };
};

describe('palette', () => {
  it('has every effect in the spec', () => expect(SFX_TYPES.toSorted()).toEqual(REQUIRED.toSorted()));

  it.each(REQUIRED)('%s schedules only values Web Audio accepts', (type) => {
    const voices = voicesFor(type);
    expect(voices.length).toBeGreaterThan(0);
    for (const v of voices) {
      // Exponential ramps throw on zero or negative targets, and a peak above 0.5 would be harsh.
      for (const hz of [v.from, v.to ?? v.from, ...(v.cut ?? [])]) expect(hz).toBeGreaterThan(0);
      expect(v.peak).toBeGreaterThan(0);
      expect(v.peak).toBeLessThanOrEqual(0.5);
      expect(v.dur).toBeGreaterThan(v.attack);
      expect(v.at + v.dur).toBeLessThan(1.6);
    }
  });

  it('is silent for an unknown type, including Object.prototype names', () => {
    expect(voicesFor('self')).toBeNull();
    expect(voicesFor('toString')).toBeNull();
  });

  it('gives each medium its own pill, brighter from games to movies to TV', () => {
    const pitch = (medium) => voicesFor('pill', { medium })[0].from;
    expect(pitch('games')).toBeLessThan(pitch('movies'));
    expect(pitch('movies')).toBeLessThan(pitch('tv'));
    expect(voicesFor('pill', { medium: 'nonsense' })).toEqual(voicesFor('pill', { medium: 'all' }));
  });

  it('plucks stars at the requested pitch and survives a bad one', () => {
    expect(voicesFor('starPluck', { pitch: 330 })[0].from).toBe(330);
    expect(voicesFor('starPluck', { pitch: 'x' })[0].from).toBe(440);
    expect(voicesFor('starPluck', { pitch: 1e9 })[0].from).toBe(2000);
  });
});

describe('controls', () => {
  it('maps a click to its sound', () => {
    expect(clickSound(control())).toEqual({ type: 'click' });
    expect(clickSound(control({ href: '/play/doom' }))).toEqual({ type: 'arcadeLaunch' });
    expect(clickSound(control({ href: '/play/doom', sfx: 'click' }))).toEqual({ type: 'click' });
    const pills = { GAME: 'games', PLAYABLE: 'games', movie: 'movies', TV: 'tv', ALL: 'all', deep: 'all' };
    for (const [value, medium] of Object.entries(pills)) expect(clickSound(control({ role: 'radio', value }))).toEqual({ type: 'pill', medium });
  });

  it('ignores disabled and opted-out controls', () => {
    expect(sfxTarget(control())).not.toBeNull();
    expect(sfxTarget(control({ disabled: true }))).toBeNull();
    expect(sfxTarget(control({ sfx: 'none' }))).toBeNull();
    expect(sfxTarget(null)).toBeNull();
  });
});

describe('playback', () => {
  let now;
  let saved;
  let contexts;
  const param = () => ({ value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), delayTime: param(), threshold: param(), connect: (to) => to, start: () => {}, stop: () => {} });

  class FakeAudioContext {
    constructor() {
      Object.assign(this, { state: 'running', currentTime: 0, sampleRate: 100, destination: node() });
      for (const make of ['createGain', 'createDynamicsCompressor', 'createDelay', 'createBiquadFilter', 'createOscillator', 'createBufferSource']) this[make] = node;
      contexts.push(this);
    }
    createBuffer = (_channels, length) => ({ getChannelData: () => new Float32Array(length) });
    suspend = () => void (this.state = 'suspended');
    resume = () => void (this.state = 'running');
  }

  /** A fresh engine, as after a page load. */
  async function boot({ gesture = true } = {}) {
    vi.resetModules();
    const page = new EventTarget();
    Object.assign(page, {
      AudioContext: FakeAudioContext,
      CustomEvent,
      performance: { now: () => now },
      navigator: { userActivation: { hasBeenActive: gesture } },
      localStorage: { getItem: (k) => saved[k] ?? null, setItem: (k, v) => void (saved[k] = v) },
    });
    vi.stubGlobal('window', page);
    vi.stubGlobal('document', new EventTarget());
    const engine = await import('../../client/src/utils/soundEngine.js');
    const played = [];
    engine.onSfxPlayed((type) => played.push(type));
    engine.startSoundEngine();
    return { ...engine, page, played };
  }

  beforeEach(() => {
    now = 1000;
    saved = {};
    contexts = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  it('creates no AudioContext before a gesture', async () => {
    const e = await boot({ gesture: false });
    e.sfx('click');
    e.page.dispatchEvent(new Event('pointerdown')); // not yet a gesture for the browser (touch)
    expect(contexts).toHaveLength(0);
    e.page.navigator.userActivation.hasBeenActive = true;
    e.page.dispatchEvent(new Event('pointerup'));
    e.sfx('click');
    expect(contexts).toHaveLength(1);
    expect(e.played).toEqual(['click']);
  });

  it('plays hover at most once every 55 ms', async () => {
    const e = await boot();
    e.page.dispatchEvent(new Event('pointerdown'));
    for (now of [1000, 1030, 1054, 1055, 1100, 1111]) e.sfx('hover');
    expect(e.played).toHaveLength(3); // 1000, 1055, 1111
  });

  it('mutes at once, remembers it, and wakes on unmute', async () => {
    const first = await boot();
    first.page.dispatchEvent(new Event('pointerdown'));
    first.setSfxEnabled(false);
    first.sfx('logSaved');
    expect(first.played).toEqual([]);
    expect(contexts[0].state).toBe('suspended');
    expect(saved.canon_sfx_enabled).toBe('false');

    const reloaded = await boot();
    expect(reloaded.isSfxEnabled()).toBe(false);
    reloaded.page.dispatchEvent(new Event('pointerdown'));
    expect(contexts).toHaveLength(1); // muted: no context at all
    reloaded.setSfxEnabled(true);
    expect(reloaded.played).toEqual(['click']);
  });
});
