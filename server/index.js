import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { createStackbreakerProcess, killTree } from './services/stackbreakerProcess.js';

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
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => (cleanup(), process.exit(0)));
  process.on('exit', cleanup);
  return manager;
}

const config = loadConfig();
await mongoose.connect(config.mongoUri);
const stackbreaker = config.stackbreakerAutostart ? startStackbreaker(config.stackbreakerPort) : null;
createApp(config, { stackbreaker }).listen(config.port, () => {
  process.stdout.write(`Canon API on http://localhost:${config.port} (${config.offlineMode ? 'offline' : 'online'} mode, CORS: ${config.clientUrl})\n`);
  stackbreaker?.ensureRunning(); // warm start, so the first /play/stackbreaker visit is instant
});
