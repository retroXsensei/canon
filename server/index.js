import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { createStackbreakerProcess, killTree } from './services/stackbreakerProcess.js';
import { closeAll } from './services/eventBus.js';

const SYNC_SCRIPT = fileURLToPath(new URL('../scripts/sync-stackbreaker.mjs', import.meta.url));

/** Syncs ../dsa-project in the background (a fast no-op when unchanged), then manages its backend until Canon exits. */
function startStackbreaker(port) {
  const sync = spawn(process.execPath, [SYNC_SCRIPT], { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
  const ready = new Promise((resolve) => {
    sync.on('error', resolve);
    sync.on('exit', resolve);
  });
  const manager = createStackbreakerProcess({ port, ready });
  const cleanup = () => {
    if (sync.exitCode === null && sync.pid) killTree(sync.pid);
    manager.stop();
  };
  process.on('exit', cleanup); // also runs on the signal exit below
  return manager;
}

/** Ask Canon needs the Ollama daemon: start it when it is installed but not running, and stop only the one we started. */
async function startOllama({ url }) {
  const listening = await fetch(url, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (listening) return;
  const daemon = spawn('ollama', ['serve'], { stdio: 'ignore', windowsHide: true, env: { ...process.env, OLLAMA_HOST: new URL(url).host } });
  daemon.on('error', () => process.stdout.write('Ollama is not installed: Ask Canon uses Smart Match\n'));
  process.on('exit', () => daemon.pid && daemon.exitCode === null && killTree(daemon.pid));
}

const config = loadConfig();
await mongoose.connect(config.mongoUri);
const stackbreaker = config.stackbreakerAutostart ? startStackbreaker(config.stackbreakerPort) : null;
const server = createApp(config, { stackbreaker }).listen(config.port, () => {
  process.stdout.write(`Canon API on http://localhost:${config.port} (${config.offlineMode ? 'offline' : 'online'} mode, CORS: ${config.clientUrl})\n`);
  stackbreaker?.ensureRunning(); // warm start, so the first /play/stackbreaker visit is instant
});
if (config.ollama.url && process.env.OLLAMA_AUTOSTART !== '0') void startOllama(config.ollama);
// End open SSE streams first: server.close() would otherwise wait on them forever.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    closeAll();
    server.close();
    process.exit(0);
  });
}
