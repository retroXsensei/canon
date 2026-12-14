// Canon Arcade: one EmulatorJS host for every emulator slot (?slot=<slug>). SPEC §7.12.
// PSP (PPSSPP) boots the isolated 4.3.0-pre runtime in ../emulatorjs-psp/; every other core stays on 4.2.3.
'use strict';

const DATA = '/arcade/emulatorjs/data/';
const PSP_DATA = '/arcade/emulatorjs-psp/data/';
const PSP_RUNTIME = '4.3.0-pre';
const CACHE_LIMIT = 2147483648; // 2 GB: lets a full PSP image cache in IndexedDB (EJS default is 1 GB)

// PPSSPP option keys/values as this core build reports them (get_core_options). Hardware path at native res.
const PSP_OPTIONS = {
  ppsspp_software_rendering: 'disabled',
  ppsspp_internal_resolution: '480x272',
  ppsspp_software_skinning: 'enabled',
  ppsspp_fast_memory: 'enabled',
  ppsspp_gpu_hardware_transform: 'enabled',
  ppsspp_texture_scaling_level: 'disabled',
};

/** Deletes keys from a 4.2.3 EmulatorJS IndexedDB store (and its ?EJS_KEYS! index); never creates the DB. */
function dropIdbKeys(db, store, keys) {
  return new Promise((resolve) => {
    if (!window.indexedDB) return resolve();
    const req = indexedDB.open(db, 1);
    req.onupgradeneeded = () => req.transaction.abort(); // DB absent: nothing stale, leave no empty DB behind
    req.onerror = () => resolve();
    req.onsuccess = () => {
      const conn = req.result;
      if (!conn.objectStoreNames.contains(store)) return conn.close(), resolve();
      const tx = conn.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      for (const k of keys) os.delete(k);
      const index = os.get('?EJS_KEYS!');
      index.onsuccess = () => Array.isArray(index.result) && os.put(index.result.filter((k) => !keys.includes(k)), '?EJS_KEYS!');
      tx.oncomplete = tx.onerror = tx.onabort = () => (conn.close(), resolve());
    };
  });
}

/**
 * Streams a same-origin file into a buffer sized from Content-Length (Canon's sendFile always sets it).
 * @param {string} url
 * @param {((state: string, pct: number, loaded: number, total: number) => void) | null} [progress] EJS loading text
 */
async function fetchRom(url, progress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get('Content-Length'));
  if (!total) return new Uint8Array(await res.arrayBuffer());
  const bytes = new Uint8Array(total);
  const reader = res.body.getReader();
  let at = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    bytes.set(chunk.value, at);
    at += chunk.value.length;
    progress?.('downloading', Math.floor((at / total) * 100), at, total);
  }
  if (at !== total) throw new Error(`ROM stream ended at ${at} of ${total} bytes`);
  return bytes;
}

/**
 * One-time move to the 4.3.0-pre PSP runtime: 4.2.3's saved Tekken 5 settings (they override EJS_defaultOptions)
 * and its cached PPSSPP core + 1.75 GB ROM copy (4.3 uses its own EmulatorJS-Cache DB) are dropped once.
 */
async function migratePspRuntime() {
  const FLAG = 'canon_psp_runtime_v';
  try {
    if (localStorage.getItem(FLAG) === PSP_RUNTIME) return;
    for (const k of Object.keys(localStorage)) if (/^\d+-(psp|ppsspp)-tekken5dr$/.test(k)) localStorage.removeItem(k);
    await Promise.all([
      dropIdbKeys('EmulatorJS-core', 'core', ['ppsspp-thread-wasm.data']),
      dropIdbKeys('EmulatorJS-roms', 'rom', ['tekken-5-dr']),
    ]);
    localStorage.setItem(FLAG, PSP_RUNTIME);
  } catch {
    // storage blocked: nothing persisted to migrate
  }
}

// What a ROM status variant boots: EmulatorJS core, in-memory filename the core expects, and a subtitle.
const RUNS = {
  freedoom: { core: 'prboom', name: 'freedoom1.wad', pill: 'Freedoom: Phase 1 (bundled)' },
  doom: { core: 'prboom', name: 'DOOM.WAD', pill: 'Your DOOM.WAD' },
  doom1: { core: 'prboom', name: 'DOOM1.WAD', pill: 'Your DOOM1.WAD (shareware)' },
  mslug: { core: 'arcade', name: 'mslug.zip', pill: 'FinalBurn Neo · mslug' },
  sfiii3nr1: { core: 'arcade', name: 'sfiii3nr1.zip', pill: 'FinalBurn Neo · sfiii3nr1' },
  ssf2t: { core: 'arcade', name: 'ssf2t.zip', pill: 'Running Super SF II Turbo fallback' },
  cso: { core: 'psp', name: 'tekken5dr.cso', pill: 'PPSSPP · threaded WebGL2' },
  iso: { core: 'psp', name: 'tekken5dr.iso', pill: 'PPSSPP · threaded WebGL2' },
  'tekken3-chd': { core: 'psx', name: 'tekken3.chd', pill: 'Running Tekken 3 (PS1) fallback' },
  'tekken3-pbp': { core: 'psx', name: 'tekken3.pbp', pill: 'Running Tekken 3 (PS1) fallback' },
  'tekken3-iso': { core: 'psx', name: 'tekken3.iso', pill: 'Running Tekken 3 (PS1) fallback' },
};

const SLOTS = {
  doom: {
    title: 'DOOM',
    expects: [['DOOM.WAD or DOOM1.WAD', 'optional: Freedoom plays without it']],
    accept: '.wad',
    lede: 'Freedoom: Phase 1 is bundled, so this slot always plays.',
  },
  'metal-slug': {
    title: 'Metal Slug',
    expects: [['mslug.zip', 'game romset'], ['neogeo.zip', 'Neo Geo BIOS']],
    accept: '.zip',
    lede: 'Metal Slug runs on FinalBurn Neo and needs both the romset and the Neo Geo BIOS. Select them together.',
  },
  'sf3-3rd-strike': {
    title: 'Street Fighter III: 3rd Strike',
    expects: [['sfiii3nr1.zip', 'Japan 990512, NO CD (FBNeo set)'], ['ssf2t.zip', 'fallback: Super SF II Turbo']],
    accept: '.zip',
    lede: 'Load the FBNeo sfiii3nr1 set. With only ssf2t.zip, Super Street Fighter II Turbo runs instead.',
  },
  'tekken-5-dr': {
    title: 'Tekken 5: Dark Resurrection',
    expects: [['tekken5dr.cso or tekken5dr.iso', 'PSP disc image'], ['tekken3.chd, .pbp or .iso', 'fallback: Tekken 3 (PS1)']],
    accept: '.cso,.iso,.chd,.pbp',
    lede: 'The PSP version runs on the threaded PPSSPP core. A Tekken 3 PS1 disc works as a fallback.',
  },
};

const $ = (id) => document.getElementById(id);
const slug = new URLSearchParams(location.search).get('slot');
const slot = Object.hasOwn(SLOTS, slug) ? SLOTS[slug] : null;
const pspReady = () => window.crossOriginIsolated === true && !!document.createElement('canvas').getContext('webgl2');

function setPill(text) {
  $('pill').textContent = text;
  $('pill').hidden = !text;
}

/**
 * Starts EmulatorJS. `src` is a same-origin URL (streamed by Canon, never duplicated in JS) or a dropped File.
 * @param {{ core: string, name: string, pill: string }} run
 * @param {string | File} src
 * @param {string} [bios] URL of neogeo.zip, written next to the game as /neogeo.zip
 */
async function boot(run, src, bios) {
  $('card').hidden = true;
  setPill(run.pill);
  const psp = run.core === 'psp';
  const data = psp ? PSP_DATA : DATA;
  if (psp) await migratePspRuntime();
  Object.assign(window, {
    EJS_player: '#game',
    EJS_core: run.core,
    EJS_gameUrl: src,
    EJS_gameName: run.name.replace(/\.[^.]+$/, ''),
    EJS_pathtodata: data,
    EJS_threads: psp, // only PPSSPP is built threaded here
    // 4.3 replaced EJS_CacheLimit (now deprecated, warns) with EJS_cacheConfig.cacheMaxSizeMB.
    EJS_CacheLimit: psp ? undefined : CACHE_LIMIT,
    EJS_cacheConfig: psp ? { enabled: true, cacheMaxSizeMB: CACHE_LIMIT / 1048576 } : undefined,
    EJS_defaultOptions: psp ? PSP_OPTIONS : undefined,
    EJS_paths: { 'ppsspp-assets.zip': `${data}cores/ppsspp-assets.dat` }, // .dat: IDM grabs .zip URLs on localhost
    EJS_disableAutoLang: false, // en-US built in; skips a localization fetch
    EJS_color: '#83ab30',
    EJS_backgroundColor: '#0e1014',
    EJS_externalFiles: bios ? { '/neogeo.zip': bios } : undefined,
  });
  // Canon's ROM URLs are extensionless (IDM), so hand the core the filename it expects (mslug.zip, tekken5dr.iso, ...).
  window.EJS_ready = () => {
    const emu = window.EJS_emulator;
    if (typeof src !== 'string') return; // dropped File: EmulatorJS already uses its real name
    if (psp) {
      // 4.3's downloader gathers the body into one Blob and reads it back; Chrome throws NotReadableError on
      // that for a 1.75 GB ISO. It would also name the file after the URL ("tekken-5-dr"). So the ROM alone is
      // streamed into one preallocated buffer under the name the core needs. It is not kept in IndexedDB.
      const fetchFile = emu.downloader.downloadFile.bind(emu.downloader);
      emu.downloader.downloadFile = async (url, ...rest) => {
        if (url !== src) return fetchFile(url, ...rest);
        return { files: [{ filename: run.name, bytes: await fetchRom(src, rest[4]) }] };
      };
      return;
    }
    // 4.2.3 names the in-memory file via getBaseFileName(true).
    const base = emu.getBaseFileName.bind(emu);
    emu.getBaseFileName = (force) => (force && emu.config.gameUrl === src ? run.name : base(force));
  };
  const script = document.createElement('script');
  script.src = `${data}loader.js`;
  document.body.append(script);
}

function showCard({ eyebrow, title, lede, files, accept, sub }) {
  $('card-eyebrow').textContent = eyebrow;
  $('card-title').textContent = title;
  $('card-lede').textContent = lede;
  $('drop-sub').textContent = sub;
  $('picker').accept = accept;
  $('card-files').replaceChildren(
    ...files.map(([name, note, present]) => {
      const li = document.createElement('li');
      const code = document.createElement('code');
      code.textContent = name;
      const state = document.createElement('span');
      state.className = present ? 'state ok' : 'state';
      state.textContent = present ? 'found in server/arcade-roms' : note;
      li.append(code, state);
      return li;
    }),
  );
  $('card-error').textContent = '';
  $('card').hidden = false;
}

const lower = (f) => f.name.toLowerCase();
const ext = (f) => lower(f).split('.').pop();

/** Picks what to boot from dropped files, or returns an error message. */
function fromFiles(files, status, pspOk) {
  const named = (n) => files.find((f) => lower(f) === n);
  if (slug === 'doom') {
    const wad = files.find((f) => ext(f) === 'wad');
    return wad ? { run: { core: 'prboom', name: wad.name, pill: `Your ${wad.name}` }, src: wad } : 'Choose a .wad file.';
  }
  if (slug === 'metal-slug') {
    const game = named('mslug.zip');
    const bios = named('neogeo.zip');
    if (!game) return 'Choose mslug.zip (the filename must match the romset).';
    if (!bios && !status.bios.neogeo) return 'Metal Slug also needs neogeo.zip. Select both files together.';
    return { run: RUNS.mslug, src: game, bios: bios ? URL.createObjectURL(bios) : '/api/arcade/bios/neogeo' };
  }
  if (slug === 'sf3-3rd-strike') {
    const f = named('sfiii3nr1.zip') || named('ssf2t.zip');
    if (!f) return 'Choose sfiii3nr1.zip or ssf2t.zip (FBNeo matches romsets by filename).';
    return { run: lower(f) === 'ssf2t.zip' ? RUNS.ssf2t : RUNS.sfiii3nr1, src: f };
  }
  const ps1 = files.find((f) => ['chd', 'pbp'].includes(ext(f)) || lower(f).startsWith('tekken3'));
  const psp = files.find((f) => ['cso', 'iso'].includes(ext(f)) && f !== ps1);
  if (psp && pspOk) return { run: { core: 'psp', name: psp.name, pill: RUNS.cso.pill }, src: psp };
  if (ps1) return { run: { core: 'psx', name: ps1.name, pill: RUNS['tekken3-chd'].pill }, src: ps1 };
  return psp ? 'This browser cannot run the PSP core here. Drop a Tekken 3 PS1 disc instead.' : 'Choose a .cso, .iso, .chd or .pbp file.';
}

function wireDrop(status, pspOk) {
  const drop = $('drop');
  const take = (list) => {
    const pick = fromFiles([...list], status, pspOk);
    if (typeof pick === 'string') $('card-error').textContent = pick;
    else boot(pick.run, pick.src, pick.bios);
  };
  $('picker').addEventListener('change', (e) => take(e.target.files));
  drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    drop.classList.add('over');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    take(e.dataTransfer.files);
  });
}

async function main() {
  if (!slot) {
    showCard({ eyebrow: 'Canon Arcade', title: 'Unknown arcade slot', lede: 'Open a game from the arcade page.', files: [], accept: '', sub: '' });
    $('drop').hidden = true;
    return;
  }
  $('title').textContent = slot.title;
  document.title = `${slot.title} · Canon Arcade`;

  let status = { slots: {}, bios: { neogeo: false } };
  try {
    const res = await fetch('/api/arcade/roms/status', { headers: { Accept: 'application/json' } });
    if (res.ok) status = await res.json();
  } catch {
    $('card-error').textContent = 'Could not reach Canon to look for local files; you can still drop them in.';
  }
  const found = status.slots[slug];
  const pspOk = slug !== 'tekken-5-dr' || pspReady();
  wireDrop(status, pspOk);

  if (slug === 'doom') return boot(found ? RUNS[found.variant] : RUNS.freedoom, found ? `/api/arcade/rom/${slug}` : '/arcade/freedoom/freedoom1.wad');

  const isPsp = found && RUNS[found.variant].core === 'psp';
  const biosOk = slug !== 'metal-slug' || status.bios.neogeo;
  if (found && biosOk && (!isPsp || pspOk)) {
    return boot(RUNS[found.variant], `/api/arcade/rom/${slug}`, slug === 'metal-slug' ? '/api/arcade/bios/neogeo' : undefined);
  }

  const present = new Set([found?.file, status.bios.neogeo && 'neogeo.zip'].filter(Boolean));
  if (!pspOk) {
    setPill('PSP unavailable here');
    return showCard({
      eyebrow: 'PSP needs cross-origin isolation + WebGL2',
      title: 'Tekken 5: DR cannot start in this browser',
      lede: 'The PSP core is threaded: it needs Chrome or Edge on localhost with cross-origin isolation (SharedArrayBuffer) and WebGL2. Drop a Tekken 3 PS1 disc to play the non-threaded fallback instead.',
      files: [['tekken3.chd, .pbp or .iso', 'Tekken 3 (PS1)', false]],
      accept: '.chd,.pbp,.iso',
      sub: 'Tekken 3: .chd, .pbp or .iso',
    });
  }
  setPill('BYO ROM');
  showCard({
    eyebrow: 'Bring your own ROM',
    title: `Load ${slot.title}`,
    lede: `${slot.lede} Or place the files in server/arcade-roms/ and reload: Canon then loads them automatically.`,
    files: slot.expects.map(([name, note]) => [name, note, [...present].some((p) => name.includes(p))]),
    accept: slot.accept,
    sub: slot.accept.replaceAll(',', '  '),
  });
}

main();
