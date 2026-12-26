// Picks how hard Ask Canon may lean on this laptop (SPEC §7.13): `full` on mains with a free GPU, `eco` on battery or when
// something else (a game) already owns the GPU. Eco means a smaller model, a shorter prompt and a tighter thinking budget.
import { execFile } from 'node:child_process';
import { checkOllamaHealth } from './ollamaClient.js';

export const PROFILES = {
  full: { name: 'full', pool: 18, synopsis: 120, thinkTokens: 480, toolRounds: 2, keepAlive: '10m', numCtx: 4096 },
  eco: { name: 'eco', pool: 10, synopsis: 80, thinkTokens: 340, toolRounds: 1, keepAlive: '5m', numCtx: 4096 },
};
/** Below this an 8B model is sharing its GPU; the next question goes to the small model. */
const SLOW_TOKENS_PER_SECOND = 9;
const FULL_MODEL_VRAM_MIB = 5400; // the 8B Q4 weights + 4k context measured on the demo laptop
const POWER_TTL_MS = 30000;
const SLOW_TTL_MS = 5 * 60000;

/** Runs a probe binary; resolves null when it is missing, slow or fails (never throws). */
const probe = (file, args) =>
  new Promise((resolve) => {
    execFile(file, args, { timeout: 2500, windowsHide: true }, (err, stdout) => resolve(err ? null : stdout.trim()));
  });

/** shortcut: battery is only detected on Windows (the demo laptop); elsewhere set OLLAMA_PROFILE=eco by hand. */
async function readPower() {
  if (process.platform !== 'win32') return { onBattery: false, freeVramMiB: null };
  const status = await probe('powershell', ['-NoProfile', '-NonInteractive', '-Command', '(Get-CimInstance Win32_Battery).BatteryStatus']);
  if (status === '1') return { onBattery: true, freeVramMiB: null }; // 1 = discharging; don't wake a sleeping dGPU just to ask it
  const vram = await probe('nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits']);
  return { onBattery: false, freeVramMiB: vram && /^\d+/.test(vram) ? Number.parseInt(vram, 10) : null };
}

/** Pure decision, so every branch is testable without a battery. */
export function decideProfile({ setting, onBattery, freeVramMiB, mainLoaded, slowRecently }) {
  if (setting === 'full' || setting === 'eco') return { name: setting, reason: 'set in OLLAMA_PROFILE' };
  if (onBattery) return { name: 'eco', reason: 'on battery' };
  if (slowRecently) return { name: 'eco', reason: 'GPU is busy' };
  if (!mainLoaded && freeVramMiB !== null && freeVramMiB < FULL_MODEL_VRAM_MIB) return { name: 'eco', reason: 'GPU memory in use' };
  return { name: 'full', reason: 'plugged in' };
}

let power = null; // { at, value: Promise }
let slowUntil = 0;
/** Feeds the measured speed of the main model back into the next decision. */
export function reportSpeed(profileName, tokensPerSecond) {
  if (profileName === 'full' && tokensPerSecond !== null && tokensPerSecond < SLOW_TOKENS_PER_SECOND) slowUntil = Date.now() + SLOW_TTL_MS;
}

async function isLoaded(cfg) {
  try {
    const res = await fetch(`${cfg.url}/api/ps`, { signal: AbortSignal.timeout(1000), redirect: 'error' });
    const data = await res.json();
    return Boolean(data?.models?.some((m) => m?.name === cfg.model || m?.name === `${cfg.model}:latest`));
  } catch {
    return false;
  }
}

/**
 * The profile, and the Ollama config (model) to use with it. Eco falls back to the main model when the small one is not
 * installed, and the main model falls back to the small one when only that is installed.
 * @param {import('./ollamaClient.js').OllamaConfig & { ecoModel?: string, profile?: string }} ollama
 */
export async function resolveProfile(ollama) {
  const health = await checkOllamaHealth(ollama);
  const has = (name) => Boolean(name) && health.models.some((n) => n === name || n === `${name}:latest`);
  if (!health.available && !has(ollama.ecoModel)) return { available: false, profile: PROFILES.eco, reason: ollama.url ? 'Ollama or its model is unavailable' : 'local AI is off', ollama };
  if (!power || Date.now() - power.at > POWER_TTL_MS) power = { at: Date.now(), value: ollama.profile === 'auto' ? readPower() : Promise.resolve({ onBattery: false, freeVramMiB: null }) };
  const [reading, mainLoaded] = await Promise.all([power.value, isLoaded(ollama)]);
  const { name, reason } = decideProfile({ setting: ollama.profile, ...reading, mainLoaded, slowRecently: Date.now() < slowUntil });
  const model = (name === 'eco' && has(ollama.ecoModel)) || !health.available ? ollama.ecoModel : ollama.model;
  return { available: true, profile: PROFILES[name], reason, ollama: { ...ollama, model } };
}
