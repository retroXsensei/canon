import { describe, it, expect, afterAll, afterEach } from 'vitest';
import http from 'node:http';
import net from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pingStackbreaker } from '../routes/stackbreaker.js';
import { createStackbreakerProcess, resolveLaunch } from '../services/stackbreakerProcess.js';

// The backend manager (SPEC §7.11), driven with a Node stub instead of the real C++ .exe.
const STUB = fileURLToPath(new URL('./fixtures/stackbreaker-stub.js', import.meta.url));

async function freePort() {
  const s = http.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

/** A manager whose "binary" is the stub, counting launches and collecting log lines. */
function stubManager(port, mode, extra = {}) {
  const logs = [];
  let launches = 0;
  const manager = createStackbreakerProcess({
    port,
    log: (m) => logs.push(m),
    launch: () => {
      launches++;
      return { exe: process.execPath, args: [STUB, ...(mode ? [mode] : [])], cwd: process.cwd(), env: { ...process.env, STACKBREAKER_PORT: String(port) } };
    },
    ...extra,
  });
  return { manager, logs, launches: () => launches };
}

const cleanups = [];
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));

describe('createStackbreakerProcess', () => {
  it('starts the backend once for concurrent callers, then stop() takes it down', async () => {
    const port = await freePort();
    const { manager, logs, launches } = stubManager(port);
    cleanups.push(manager.stop);
    expect(await Promise.all([manager.ensureRunning(), manager.ensureRunning(), manager.ensureRunning()])).toEqual([true, true, true]);
    expect(launches()).toBe(1);
    expect(logs.at(-1)).toMatch(new RegExp(`ready on 127\\.0\\.0\\.1:${port}`));
    expect(await manager.ensureRunning()).toBe(true); // already up: no second launch
    expect(launches()).toBe(1);
    manager.stop();
    await expect.poll(() => pingStackbreaker(port, 300), { timeout: 5000 }).toBe(false);
  });

  it('restarts it lazily after it dies', async () => {
    const port = await freePort();
    const { manager, launches } = stubManager(port);
    cleanups.push(manager.stop);
    expect(await manager.ensureRunning()).toBe(true);
    manager.stop(); // stands in for a crash or a manual kill
    await expect.poll(() => pingStackbreaker(port, 300), { timeout: 5000 }).toBe(false);
    expect(await manager.ensureRunning()).toBe(true);
    expect(launches()).toBe(2);
  });

  it('reports an early exit with the backend stderr instead of hanging', async () => {
    const { manager, logs } = stubManager(await freePort(), 'crash');
    expect(await manager.ensureRunning()).toBe(false);
    expect(logs.at(-1)).toMatch(/exited early \(exit code 3\)[\s\S]*boom: engine data missing/);
  });

  it('gives up (and stops it) when the backend never answers in time', async () => {
    const port = await freePort();
    const { manager, logs } = stubManager(port, 'mute', { timeoutMs: 1500 });
    cleanups.push(manager.stop);
    expect(await manager.ensureRunning()).toBe(false);
    expect(logs.at(-1)).toMatch(/no answer .* within 1500 ms/);
  });

  it('reuses a server it did not start, with a warning, and never launches a second copy', async () => {
    const external = http.createServer((_req, res) => res.end('{"ok":true}'));
    await new Promise((r) => external.listen(0, '127.0.0.1', r));
    cleanups.push(() => external.close());
    const { manager, logs, launches } = stubManager(external.address().port);
    expect(await manager.ensureRunning()).toBe(true);
    expect(launches()).toBe(0);
    expect(logs.join('\n')).toMatch(/WARNING: a STACKBREAKER server Canon did not start already answers/);
    manager.stop(); // not ours: left alone
    expect(await pingStackbreaker(external.address().port)).toBe(true);
  });

  it('does not fight over a port something else holds', async () => {
    // The probes hang up abruptly: the squatter's side then sees ECONNRESET, which is expected here.
    const squatter = net.createServer((socket) => socket.on('error', () => socket.destroy()).end('not http\r\n\r\n'));
    await new Promise((r) => squatter.listen(0, '127.0.0.1', r));
    cleanups.push(() => squatter.close());
    const { manager, logs, launches } = stubManager(squatter.address().port);
    expect(await manager.ensureRunning()).toBe(false);
    expect(launches()).toBe(0);
    expect(logs.at(-1)).toMatch(/taken by something that is not STACKBREAKER/);
  });

  it('degrades to offline (Canon keeps running) when there is no binary', async () => {
    const logs = [];
    const manager = createStackbreakerProcess({ port: await freePort(), log: (m) => logs.push(m), launch: () => ({ error: 'no backend binary' }) });
    expect(await manager.ensureRunning()).toBe(false);
    expect(logs).toEqual(['no backend binary']);
  });

  it('waits for the startup sync before launching', async () => {
    let finishSync;
    const port = await freePort();
    const { manager, launches } = stubManager(port, undefined, { ready: new Promise((r) => (finishSync = r)) });
    cleanups.push(manager.stop);
    const pending = manager.ensureRunning();
    await new Promise((r) => setTimeout(r, 100));
    expect(launches()).toBe(0);
    finishSync();
    expect(await pending).toBe(true);
  });
});

describe('resolveLaunch', () => {
  const dsa = mkdtempSync(join(tmpdir(), 'canon-dsa-'));
  mkdirSync(join(dsa, 'backend'));
  writeFileSync(join(dsa, 'backend', 'stackbreaker_server.exe'), '');
  const noSynced = join(dsa, 'missing.exe');
  afterAll(() => rmSync(dsa, { recursive: true, force: true }));

  it('prefers Canon’s synced build and hands it STACKBREAKER_PORT', () => {
    const synced = join(dsa, 'backend', 'stackbreaker_server.exe'); // any existing file
    expect(resolveLaunch(5050, { STACKBREAKER_DIR: dsa }, synced)).toMatchObject({ exe: synced, env: { STACKBREAKER_PORT: '5050' } });
  });

  it('falls back to the DSA binary only on the port it can serve', () => {
    expect(resolveLaunch(8080, { STACKBREAKER_DIR: dsa }, noSynced)).toMatchObject({ exe: join(dsa, 'backend', 'stackbreaker_server.exe'), cwd: dsa });
    expect(resolveLaunch(5050, { STACKBREAKER_DIR: dsa }, noSynced).error).toMatch(/always listens on 8080/);
  });

  it('explains what to run when nothing is built', () => {
    expect(resolveLaunch(8080, { STACKBREAKER_DIR: join(dsa, 'nope') }, noSynced).error).toMatch(/no backend binary.*npm run sync:stackbreaker/);
  });
});
