// SPEC §7.11: Canon starts the STACKBREAKER C++ server itself, on demand, so nobody has to launch it by hand.
// Only the process tree Canon spawned is ever stopped; a server someone else started is reused, with a warning.
import { execFile, spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { delimiter, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { pingStackbreaker } from '../routes/stackbreaker.js';

const SERVER_DIR = fileURLToPath(new URL('..', import.meta.url));
/** Where scripts/sync-stackbreaker.mjs compiles Canon's own build (git-ignored). */
export const RUNTIME_DIR = join(SERVER_DIR, '.runtime', 'stackbreaker');
/** A name only Canon's build carries, so a process with it is provably Canon's. */
export const RUNTIME_EXE_NAME = process.platform === 'win32' ? 'canon-stackbreaker.exe' : 'canon-stackbreaker';
export const STAMP_FILE = join(RUNTIME_DIR, '.sync-stamp.json');
const DSA_PORT = 8080; // hardcoded in dsa-project/backend/server/main.cpp; Canon's build reads STACKBREAKER_PORT instead
const MISSING_DLL = 0xc0000135; // STATUS_DLL_NOT_FOUND
const say = (msg) => process.stderr.write(`[stackbreaker] ${msg}\n`);
const tail = (text) => (text.trim() ? `\n--- backend stderr ---\n${text.trim()}` : '');

/** The STACKBREAKER project: STACKBREAKER_DIR, else the sibling ../dsa-project (D:\Workspace\dsa-project). */
export const stackbreakerDir = (env = process.env) => resolve(env.STACKBREAKER_DIR || join(SERVER_DIR, '..', '..', 'dsa-project'));

/** @returns {{ compilerBin?: string }} the sync script's record; empty when it never ran */
export function readStamp() {
  try {
    return JSON.parse(readFileSync(STAMP_FILE, 'utf8'));
  } catch {
    return {}; // no sync yet
  }
}

/**
 * What to run for `port`: Canon's synced build, else the DSA project's own binary (fixed to 8080, DLL-linked).
 * @returns {{ exe: string, args?: string[], cwd: string, env: NodeJS.ProcessEnv } | { error: string }}
 */
export function resolveLaunch(port, env = process.env, synced = join(RUNTIME_DIR, RUNTIME_EXE_NAME)) {
  const childEnv = { ...env, STACKBREAKER_PORT: String(port) };
  if (existsSync(synced)) return { exe: synced, cwd: RUNTIME_DIR, env: childEnv };
  const dsa = stackbreakerDir(env);
  const fallback = join(dsa, 'backend', 'stackbreaker_server.exe');
  if (!existsSync(fallback)) return { error: `no backend binary (looked for ${synced} and ${fallback}). Run npm run sync:stackbreaker.` };
  if (port !== DSA_PORT) return { error: `${fallback} always listens on ${DSA_PORT}, not STACKBREAKER_PORT=${port}. Run npm run sync:stackbreaker.` };
  // That binary links the MinGW runtime DLLs dynamically: put the compiler's bin dir first so it never dies with 0xC0000135.
  const bin = readStamp().compilerBin;
  const pathKey = Object.keys(childEnv).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  if (bin) childEnv[pathKey] = `${bin}${delimiter}${childEnv[pathKey] ?? ''}`;
  return { exe: fallback, cwd: dsa, env: childEnv };
}

/** Kills `pid` and its children (taskkill /T on Windows), falling back to a plain kill. Never throws. */
export function killTree(pid) {
  if (process.platform === 'win32') {
    const r = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    if (r.status === 0) return;
  }
  try {
    process.kill(pid);
  } catch {
    // already gone
  }
}

const run = (cmd, args) => new Promise((done) => execFile(cmd, args, { windowsHide: true, timeout: 3000 }, (err, out) => done(err ? '' : out)));

/** Best effort (Windows): which process listens on `port`. */
export async function listenerOf(port) {
  if (process.platform !== 'win32') return null;
  const row = (await run('netstat', ['-ano', '-p', 'TCP'])).split(/\r?\n/).find((l) => new RegExp(`^\\s*TCP\\s+\\S+:${port}\\s+\\S+\\s+LISTENING\\s+\\d+\\s*$`).test(l));
  const pid = Number(row?.trim().split(/\s+/).at(-1));
  if (!pid) return null;
  const name = (await run('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'])).split(',')[0]?.replaceAll('"', '').trim();
  return { pid, name: name || 'unknown' };
}

/** True if anything accepts TCP connections on 127.0.0.1:`port`. */
function portOpen(port) {
  return new Promise((done) => {
    const socket = net.connect({ host: '127.0.0.1', port, timeout: 500 }, () => (socket.destroy(), done(true)));
    socket.on('timeout', () => (socket.destroy(), done(false)));
    socket.on('error', () => done(false));
  });
}

/**
 * Starts and stops one STACKBREAKER backend on 127.0.0.1:`port`.
 * @param {{ port: number, ready?: Promise<unknown>, launch?: () => ReturnType<typeof resolveLaunch>, timeoutMs?: number, log?: (msg: string) => void }} options
 *   `ready` resolves once the background sync is done (it never rejects), so a stale binary is not started mid-rebuild.
 */
export function createStackbreakerProcess({ port, ready = Promise.resolve(), launch = () => resolveLaunch(port), timeoutMs = 5000, log = say }) {
  let child = null;
  let adoptedPid = null; // Canon's own build, left running by an earlier Canon run (e.g. a node --watch restart)
  let inflight = null;
  let noted = false;

  async function noteExisting() {
    if (child || noted) return;
    noted = true;
    const who = await listenerOf(port);
    if (who?.name.toLowerCase() === RUNTIME_EXE_NAME) {
      adoptedPid = who.pid;
      log(`reusing Canon's backend from an earlier run on 127.0.0.1:${port} (PID ${who.pid}).`);
    } else {
      log(`WARNING: a STACKBREAKER server Canon did not start already answers on 127.0.0.1:${port}${who ? ` (PID ${who.pid}, ${who.name})` : ''}. Canon uses it, but it can hide fresh builds: close that window to let Canon run the synced backend.`);
    }
  }

  function spawnAndWait({ exe, args = [], cwd, env }) {
    log(`starting ${exe} on 127.0.0.1:${port}`);
    const proc = spawn(exe, args, { cwd, env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    child = proc;
    let stderr = '';
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (c) => (stderr = (stderr + c).slice(-4000)));
    return new Promise((done) => {
      let settled = false;
      const finish = (ok, msg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        log(msg);
        done(ok);
      };
      const timer = setTimeout(() => {
        child = null;
        killTree(proc.pid);
        finish(false, `no answer on 127.0.0.1:${port} within ${timeoutMs} ms, so it was stopped.${tail(stderr)}`);
      }, timeoutMs);
      proc.on('error', (err) => {
        if (child === proc) child = null;
        finish(false, `could not start ${exe}: ${err.message}`);
      });
      proc.on('exit', (code, signal) => {
        const current = child === proc;
        if (current) child = null;
        const why = code === MISSING_DLL ? 'exit code 0xC0000135: a runtime DLL is missing; rebuild with npm run sync:stackbreaker' : (signal ?? `exit code ${code}`);
        if (!settled) finish(false, `${exe} exited early (${why}).${tail(stderr)}`);
        else if (current) log(`the backend stopped (${why}); Canon restarts it on the next request.${tail(stderr)}`);
      });
      (async () => {
        while (!settled && child === proc) {
          if (await pingStackbreaker(port, 500)) return finish(true, `ready on 127.0.0.1:${port} (PID ${proc.pid}).`);
          await sleep(150);
        }
      })();
    });
  }

  async function start() {
    await ready;
    if (await pingStackbreaker(port)) {
      await noteExisting();
      return true;
    }
    if (await portOpen(port)) {
      log(`127.0.0.1:${port} is taken by something that is not STACKBREAKER; set STACKBREAKER_PORT to a free port.`);
      return false;
    }
    const target = launch();
    if ('error' in target) {
      log(target.error);
      return false;
    }
    return spawnAndWait(target);
  }

  return {
    /** Resolves true once the backend answers; concurrent callers share one attempt, so it never spawns twice. */
    ensureRunning: () => (inflight ??= start().finally(() => (inflight = null))),
    /** Stops only what Canon started (or adopted from an earlier Canon run). Synchronous, so it works in an 'exit' handler. */
    stop: () => {
      const pids = [child?.pid, adoptedPid].filter(Boolean);
      child = null;
      adoptedPid = null;
      pids.forEach(killTree);
    },
  };
}
