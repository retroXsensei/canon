import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import { ApiError } from '../lib/errors.js';

/**
 * Local ROM/disc files for the EmulatorJS slots, in preference order (SPEC §7.12).
 * Filenames come only from this table: request params are used as lookup keys, never as paths.
 */
export const ROM_SLOTS = {
  doom: [
    { variant: 'doom', file: 'DOOM.WAD' },
    { variant: 'doom1', file: 'DOOM1.WAD' },
  ],
  'metal-slug': [{ variant: 'mslug', file: 'mslug.zip' }],
  'sf3-3rd-strike': [
    { variant: 'sfiii3nr1', file: 'sfiii3nr1.zip' },
    { variant: 'ssf2t', file: 'ssf2t.zip' },
  ],
  'tekken-5-dr': [
    { variant: 'cso', file: 'tekken5dr.cso' },
    { variant: 'iso', file: 'tekken5dr.iso' },
    { variant: 'tekken3-chd', file: 'tekken3.chd' },
    { variant: 'tekken3-pbp', file: 'tekken3.pbp' },
    { variant: 'tekken3-iso', file: 'tekken3.iso' },
  ],
};
export const BIOS_FILES = { neogeo: 'neogeo.zip' };

const sizeOf = (file) =>
  fs.stat(file).then(
    (s) => (s.isFile() ? s.size : null),
    () => null,
  );

/** First variant of a slot that exists on disk, or null. */
async function findRom(dir, slug) {
  for (const entry of ROM_SLOTS[slug]) {
    const size = await sizeOf(path.join(dir, entry.file));
    if (size !== null) return { ...entry, size };
  }
  return null;
}

const missing = (what) => new ApiError(404, 'NOT_FOUND', `${what} is not in server/arcade-roms/`);

/** Streams a file as application/octet-stream; sendFile adds Content-Length, Range, HEAD and ETag. */
function stream(res, next, file) {
  res.type('application/octet-stream');
  res.sendFile(file, (err) => {
    if (err && !res.headersSent) {
      res.removeHeader('Content-Type'); // so the error handler's JSON is labelled as JSON
      next(err.status === 404 ? missing('That file') : err);
    }
  });
}

/**
 * GET /status, /rom/:slug and /bios/:name for the BYO-ROM emulator slots.
 * URLs are extensionless on purpose: download managers (IDM) grab .zip/.iso/.cso URLs on localhost.
 * @param {string} dir absolute path of the local ROM folder
 */
export function arcadeRomsRouter(dir) {
  const router = express.Router();

  router.get('/roms/status', async (_req, res) => {
    const slugs = Object.keys(ROM_SLOTS);
    const roms = await Promise.all(slugs.map((slug) => findRom(dir, slug)));
    const bios = await Promise.all(Object.values(BIOS_FILES).map((file) => sizeOf(path.join(dir, file))));
    res.json({
      slots: Object.fromEntries(slugs.map((slug, i) => [slug, roms[i] && { variant: roms[i].variant, file: roms[i].file, size: roms[i].size }])),
      bios: Object.fromEntries(Object.keys(BIOS_FILES).map((name, i) => [name, bios[i] !== null])),
    });
  });

  router.get('/rom/:slug', async (req, res, next) => {
    if (!Object.hasOwn(ROM_SLOTS, req.params.slug)) return next(new ApiError(404, 'NOT_FOUND', 'Unknown arcade slot'));
    const rom = await findRom(dir, req.params.slug);
    if (!rom) return next(missing(`No file for ${req.params.slug}`));
    stream(res, next, path.join(dir, rom.file));
  });

  router.get('/bios/:name', (req, res, next) => {
    if (!Object.hasOwn(BIOS_FILES, req.params.name)) return next(new ApiError(404, 'NOT_FOUND', 'Unknown BIOS'));
    stream(res, next, path.join(dir, BIOS_FILES[req.params.name]));
  });

  return router;
}
