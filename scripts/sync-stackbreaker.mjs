#!/usr/bin/env node
// npm run sync:stackbreaker [-- --force]: rebuilds Canon's copies of STACKBREAKER when ../dsa-project changed (SPEC §7.11).
// Also run by `npm run demo` and in the background at API startup, so it is a fast no-op when nothing changed.
// ../dsa-project is only ever read: both builds run from scratch copies; the frontend borrows its node_modules via a junction.
// Exit: 0 synced, up to date or no DSA project here; 1 a build failed (printed in full; its stamp is kept so the next run retries).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ENV_FILE = join(ROOT, 'server', '.env');
// Only STACKBREAKER_DIR, the one the API sees (real env vars win): loading all of .env would leak NODE_ENV=development into the build.
const fromFile = existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, 'utf8')).STACKBREAKER_DIR : undefined;
if (!process.env.STACKBREAKER_DIR && fromFile) process.env.STACKBREAKER_DIR = fromFile;
const { RUNTIME_DIR, RUNTIME_EXE_NAME, STAMP_FILE, readStamp, stackbreakerDir } = await import('../server/services/stackbreakerProcess.js');

const FORCE = process.argv.includes('--force');
const DSA = stackbreakerDir();
const SELF = fileURLToPath(import.meta.url);
const FONTS_DIR = join(ROOT, 'scripts', 'stackbreaker-fonts');
const PUBLIC_DIR = join(ROOT, 'client', 'public', 'arcade', 'stackbreaker');
const EXE = join(RUNTIME_DIR, RUNTIME_EXE_NAME);
const SCRATCH = join(tmpdir(), 'canon-stackbreaker-build');
const KEEP = new Set(['LICENSE.txt', 'SOURCE.txt']);
const IDM_UNSAFE = /\.(ogg|bin|zip|7z|iso|cso)$/i; // IDM intercepts these on localhost (CONSTRAINTS, vendored games)
const say = (msg) => process.stdout.write(`[sync:stackbreaker] ${msg}\n`);
class SyncError extends Error {}

/** Every file under `dir`, skipping directories named in `skip`. */
function listFiles(dir, skip = new Set()) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return skip.has(e.name) ? [] : listFiles(p, skip);
    return e.isFile() ? [p] : [];
  });
}

/** Hash of path + size + mtime: changes when any watched file is edited, added or removed. */
function fingerprint(files) {
  const hash = createHash('sha1');
  for (const f of [...files].sort()) {
    const s = statSync(f);
    hash.update(`${relative(ROOT, f)}:${s.size}:${s.mtimeMs}\n`);
  }
  return hash.digest('hex');
}

/** Removes the scratch folder. A node_modules junction is unlinked first, so nothing in ../dsa-project is ever deleted. */
function clearScratch() {
  const link = join(SCRATCH, 'frontend', 'node_modules');
  const stat = lstatSync(link, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink()) unlinkSync(link);
  else if (stat) throw new SyncError(`${link} is not a junction; refusing to delete it. Remove ${SCRATCH} by hand.`);
  rmSync(SCRATCH, { recursive: true, force: true });
}

/** Replaces the one expected match of `pattern` (global) in `file`, or fails loudly naming what changed upstream. */
function rewriteOnce(file, pattern, replacement, what) {
  const text = readFileSync(file, 'utf8');
  const hits = text.match(pattern)?.length ?? 0;
  if (hits !== 1) throw new SyncError(`${what}: expected exactly 1 match of ${pattern} in ${relative(SCRATCH, file)}, found ${hits}. The DSA source changed; update scripts/sync-stackbreaker.mjs.`);
  writeFileSync(file, text.replace(pattern, replacement));
}

/** The scratch-copy edits listed in SOURCE.txt. Any endpoint still pointing at a fixed host:port fails the build. */
function rewriteFrontend(work) {
  const client = join(work, 'src', 'api', 'client.js');
  if (!existsSync(client)) throw new SyncError(`API client moved: ${relative(work, client)} is missing; update scripts/sync-stackbreaker.mjs.`);
  // resolveApiBase() picks http://127.0.0.1:8080 or http://<LAN host>:8080; Canon's copy always uses the same-origin proxy.
  rewriteOnce(client, /export function resolveApiBase\(\) \{\r?\n[\s\S]*?\r?\n\}/g, "export function resolveApiBase() {\n  return '/stackbreaker-api'; // Canon: same-origin proxy (SPEC §7.11)\n}", 'API base resolver');
  rewriteOnce(client, /\n([ \t]*)let data = null;/g, "\n$1// Canon: the same-origin proxy answers 502 when the C++ server is down.\n$1if (response.status === 502) throw new ApiError('OFFLINE', 'The STACKBREAKER backend is offline.', 0);\n$1let data = null;", '502 → OFFLINE mapping');
  const html = join(work, 'index.html');
  writeFileSync(html, readFileSync(html, 'utf8').replace(/\s*<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>/g, ''));
  const main = join(work, 'src', 'main.jsx');
  if (!existsSync(main)) throw new SyncError('src/main.jsx is missing; update scripts/sync-stackbreaker.mjs (it imports the self-hosted fonts).');
  cpSync(FONTS_DIR, join(work, 'src', 'canon-fonts'), { recursive: true });
  writeFileSync(main, `import './canon-fonts/fonts.css';\n${readFileSync(main, 'utf8')}`);
  const fixedHost = /\b(?:https?|wss?):\/\/(?:127\.0\.0\.1|localhost|\$\{)(?::\d+)?|fonts\.(?:googleapis|gstatic)\.com/;
  const leftovers = [html, ...listFiles(join(work, 'src'))].filter((f) => /\.(m?jsx?|tsx?|css|html)$/.test(f)).flatMap((f) =>
    readFileSync(f, 'utf8').split('\n').flatMap((line, i) => (fixedHost.test(line) ? [`${relative(work, f)}:${i + 1}: ${line.trim()}`] : [])));
  if (leftovers.length) throw new SyncError(`these endpoints would bypass /stackbreaker-api or load third-party fonts:\n  ${leftovers.join('\n  ')}`);
}

/** The built bundle must be IDM-safe, same-origin and actually based at /arcade/stackbreaker/. */
function checkBuild(dist) {
  const files = listFiles(dist);
  const unsafe = files.filter((f) => IDM_UNSAFE.test(f));
  if (unsafe.length) throw new SyncError(`IDM-unsafe asset names (rename to .dat): ${unsafe.map((f) => relative(dist, f)).join(', ')}`);
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  if (!html.includes('/arcade/stackbreaker/assets/')) throw new SyncError('dist/index.html does not use --base=/arcade/stackbreaker/');
  const remote = files.filter((f) => /\.(html|css)$/.test(f) && /(?:src|href)=["']https?:|url\(["']?https?:|@import\s+["']https?:/.test(readFileSync(f, 'utf8')));
  if (remote.length) throw new SyncError(`third-party requests in ${remote.map((f) => relative(dist, f)).join(', ')}`);
  const dev = files.filter((f) => f.endsWith('.js') && readFileSync(f, 'utf8').includes('jsxDEV('));
  if (dev.length) throw new SyncError(`development React bundle (jsxDEV) in ${dev.map((f) => relative(dist, f)).join(', ')}: NODE_ENV must be production`);
}

function sourceTxt() {
  const git = spawnSync('git', ['-C', DSA, 'rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true }); // read-only
  const commit = git.status === 0 ? git.stdout.trim() : 'unknown';
  return `STACKBREAKER: a C++17 data-structures roguelite (original work)
Author:  retroXsensei
Repo:    https://github.com/retroXsensei/stackbreaker
Commit:  ${commit}, plus the uncommitted working tree of ../dsa-project as of ${new Date().toISOString()}
Licence: Proprietary. Original work by the Canon author, all rights reserved (see LICENSE.txt)

What this folder is
  Generated by scripts/sync-stackbreaker.mjs (npm run sync:stackbreaker): do not edit by hand.
  A production Vite build of ../dsa-project/frontend (React + react-three-fiber WebGL),
  built from a scratch copy with: vite build --base=/arcade/stackbreaker/
  The game logic runs in Canon's own build of the C++ backend (server/.runtime/stackbreaker/,
  127.0.0.1:STACKBREAKER_PORT), which the Canon API starts itself and reverse-proxies
  same-origin at /stackbreaker-api/* (SPEC §7.11). ../dsa-project itself is never modified.

Local changes (scratch copy only)
  1. src/api/client.js: resolveApiBase() (http://127.0.0.1:8080 or http://<LAN host>:8080) -> '/stackbreaker-api' (same-origin).
     request(): an HTTP 502 from that proxy (C++ server down) is raised as the game's own
     'OFFLINE' error, so its offline banner and health polling still work behind the proxy.
  2. index.html: removed the Google Fonts <link>s; Chakra Petch, JetBrains Mono and Space Grotesk
     (SIL Open Font License 1.1, latin subset) are self-hosted from scripts/stackbreaker-fonts/
     (imported in src/main.jsx) instead, so the game makes zero third-party requests.
`;
}

function syncFrontend() {
  const src = join(DSA, 'frontend');
  const vite = join(src, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(vite)) throw new SyncError(`${vite} is missing: run npm install in ${src} first.`);
  const work = join(SCRATCH, 'frontend');
  cpSync(src, work, { recursive: true, filter: (p) => !/[\\/](node_modules|dist)$/.test(p) });
  symlinkSync(join(src, 'node_modules'), join(work, 'node_modules'), 'junction');
  rewriteFrontend(work);
  // --configLoader native: Vite would otherwise bundle its config into node_modules/.vite-temp, i.e. inside ../dsa-project.
  const args = [vite, 'build', '--base=/arcade/stackbreaker/', '--configLoader', 'native', '--emptyOutDir', '--logLevel', 'warn'];
  const env = { ...process.env, NODE_ENV: 'production' }; // the API spawns us with NODE_ENV=development, which makes a dev React bundle
  const out = spawnSync(process.execPath, args, { cwd: work, env, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 });
  if (out.status !== 0) throw new SyncError(`vite build failed (${out.error?.message ?? `exit ${out.status}`}):\n${out.stdout}${out.stderr}`);
  const dist = join(work, 'dist');
  checkBuild(dist);
  mkdirSync(PUBLIC_DIR, { recursive: true });
  for (const name of readdirSync(PUBLIC_DIR)) if (!KEEP.has(name)) rmSync(join(PUBLIC_DIR, name), { recursive: true, force: true });
  cpSync(dist, PUBLIC_DIR, { recursive: true });
  writeFileSync(join(PUBLIC_DIR, 'SOURCE.txt'), sourceTxt());
}

// The DSA server's port is a constant; Canon's build reads STACKBREAKER_PORT (default 8080) instead.
const PORT_FROM_ENV = `#include <cstdlib>
static int canonPort() {
    const char* raw = std::getenv("STACKBREAKER_PORT");
    const int port = raw ? std::atoi(raw) : 0;
    return port > 0 && port < 65536 ? port : 8080;
}
static const int PORT = canonPort();`;

async function syncBackend(stamp) {
  const gxx = (process.env.PATH ?? '').split(delimiter).map((d) => join(d, process.platform === 'win32' ? 'g++.exe' : 'g++')).find(existsSync);
  if (!gxx) throw new SyncError('g++ is not on PATH. Install MSYS2 UCRT64 g++ (pacman -S mingw-w64-ucrt-x86_64-gcc) and add its bin folder to PATH.');
  stamp.compilerBin = dirname(gxx); // lets the API run the DLL-linked DSA binary as a fallback
  const work = join(SCRATCH, 'backend');
  cpSync(join(DSA, 'backend'), work, { recursive: true, filter: (p) => !/\.(exe|o|obj)$/i.test(p) && !/[\\/]tests$/.test(p) });
  rewriteOnce(join(work, 'server', 'main.cpp'), /static const int PORT = \d+;/g, PORT_FROM_ENV, 'server port');
  // Same translation units as the DSA project's own backend/check.sh: server/main.cpp + every game/*.cpp.
  const units = readdirSync(join(work, 'game')).filter((f) => f.endsWith('.cpp')).sort().map((f) => join(work, 'game', f));
  if (!units.length) throw new SyncError('backend/game/*.cpp is empty; update scripts/sync-stackbreaker.mjs.');
  const fresh = join(RUNTIME_DIR, `next-${RUNTIME_EXE_NAME}`);
  // -static: libstdc++, libgcc and winpthread are linked in, so the exe never needs MinGW DLLs (no 0xC0000135).
  const args = ['-std=c++17', '-Wall', '-Wextra', '-O2', `-I${work}`, join(work, 'server', 'main.cpp'), ...units, '-lws2_32', '-static', '-o', fresh];
  const env = { ...process.env, PATH: `${dirname(gxx)}${delimiter}${process.env.PATH}` };
  const out = spawnSync(gxx, args, { encoding: 'utf8', windowsHide: true, env, maxBuffer: 64 << 20 });
  if (out.status !== 0) throw new SyncError(`g++ failed (${out.error?.message ?? `exit ${out.status}`}); the previous binary was NOT updated:\n${out.stderr}${out.stdout}`);
  if (out.stderr.trim()) say(`g++ warnings:\n${out.stderr.trim()}`);
  // A running copy locks the exe on Windows. Only Canon's build has this name, so this stops nothing else; the API restarts it lazily.
  if (process.platform === 'win32' && spawnSync('taskkill', ['/IM', RUNTIME_EXE_NAME, '/T', '/F'], { stdio: 'ignore', windowsHide: true }).status === 0) {
    say(`stopped the running ${RUNTIME_EXE_NAME} so it can be replaced (the API restarts it on the next request).`);
  }
  for (let attempt = 1; ; attempt++) {
    try {
      renameSync(fresh, EXE);
      return;
    } catch (err) {
      if (attempt >= 20) throw new SyncError(`could not replace ${EXE}: ${err.message}`);
      await sleep(250); // the killed process can hold the image for a moment
    }
  }
}

async function main() {
  if (!existsSync(DSA)) {
    say(`${DSA} not found (set STACKBREAKER_DIR to sync another copy); skipping.`);
    return 0;
  }
  const stamp = readStamp();
  const parts = [
    { name: 'frontend', run: syncFrontend, hash: fingerprint([SELF, ...listFiles(join(DSA, 'frontend'), new Set(['node_modules', 'dist'])), ...listFiles(FONTS_DIR)]), output: join(PUBLIC_DIR, 'index.html') },
    { name: 'backend', run: syncBackend, hash: fingerprint([SELF, ...listFiles(join(DSA, 'backend'), new Set(['tests'])).filter((f) => /\.(cpp|h|hpp)$/.test(f))]), output: EXE },
  ];
  const stale = parts.filter((p) => FORCE || stamp[p.name]?.hash !== p.hash || !existsSync(p.output));
  if (!stale.length) {
    say('up to date (frontend + backend); nothing to rebuild.');
    return 0;
  }
  mkdirSync(RUNTIME_DIR, { recursive: true });
  let failed = false;
  try {
    clearScratch();
    for (const part of stale) {
      const started = Date.now();
      say(`${part.name}: ${FORCE ? '--force' : 'sources changed'}, rebuilding…`);
      try {
        await part.run(stamp);
        stamp[part.name] = { hash: part.hash, builtAt: new Date().toISOString() };
        say(`${part.name}: synced in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
      } catch (err) {
        if (!(err instanceof SyncError)) throw err;
        failed = true;
        process.stderr.write(`\n${'='.repeat(72)}\n[sync:stackbreaker] ${part.name.toUpperCase()} SYNC FAILED\n${err.message}\n${'='.repeat(72)}\n\n`);
      }
      writeFileSync(STAMP_FILE, `${JSON.stringify(stamp, null, 2)}\n`);
    }
  } finally {
    clearScratch();
  }
  for (const p of parts) if (!stale.includes(p)) say(`${p.name}: up to date.`);
  return failed ? 1 : 0;
}

process.exitCode = await main();
