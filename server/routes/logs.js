import { Router } from 'express';
import { isMediaKey, validateLogInput } from '../../shared/validation.js';
import { unwrap } from '../lib/errors.js';
import { enumParam } from '../lib/http.js';
import { toActivity, toLogDto, toMediaSummary } from '../lib/dto.js';
import { LogEntry, MediaItem, LOG_MODELS, User } from '../models/index.js';
import { resolveMedia } from '../services/mediaResolver.js';
import { requireAuth } from '../middleware/errorHandler.js';
import { publish } from '../services/eventBus.js';

const toDate = (day) => (day ? new Date(`${day}T00:00:00Z`) : null);
const FORMULA_START = /^[=+\-@\t\r]/;
const CSV_COLUMNS = [
  'mediaKey', 'type', 'title', 'year', 'genres', 'status', 'rating',
  'startedOn', 'finishedOn', 'platform', 'hoursPlayed', 'rewatchCount',
  'lastWatchedOn', 'currentSeason', 'currentEpisode', 'episodesWatched',
  'notes', 'updatedAt',
];

/** RFC-4180 CSV cell with spreadsheet formula-injection neutralization. */
export function csvCell(value) {
  if (value == null) return '';
  let str = String(value);
  if (FORMULA_START.test(str)) str = `'${str}`;
  if (/[",\r\n]/.test(str)) return `"${str.replaceAll('"', '""')}"`;
  return str;
}

function formatLogsCsv(rows) {
  const lines = [CSV_COLUMNS.join(',')];
  for (const { dto, media } of rows) {
    const p = dto.progress;
    const cells = [
      media.mediaKey,
      dto.type,
      media.title,
      media.year ?? '',
      (media.genres ?? []).join('; '),
      dto.status,
      dto.rating ?? '',
      dto.startedOn ?? '',
      dto.finishedOn ?? '',
      dto.type === 'GAME' ? (p.platform ?? '') : '',
      dto.type === 'GAME' ? p.hoursPlayed : '',
      dto.type === 'MOVIE' ? p.rewatchCount : '',
      dto.type === 'MOVIE' ? (p.lastWatchedOn ?? '') : '',
      dto.type === 'TV' ? (p.currentSeason ?? '') : '',
      dto.type === 'TV' ? (p.currentEpisode ?? '') : '',
      dto.type === 'TV' ? (p.episodesWatched ?? '') : '',
      dto.notes ?? '',
      dto.updatedAt,
    ];
    lines.push(cells.map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function logsRouter() {
  const router = Router();
  router.use(requireAuth);

  /** Data portability export for the authenticated user's own logs (JSON or RFC-4180 CSV). */
  router.get('/export', async (req, res) => {
    const format = enumParam(req.query.format, ['json', 'csv'], 'json', 'format');
    const [user, rawLogs] = await Promise.all([
      User.findById(req.session.userId, 'username').lean(),
      LogEntry.find({ userId: req.session.userId }).populate('mediaId').sort({ updatedAt: -1 }).lean(),
    ]);
    const rows = rawLogs
      .filter((l) => l.mediaId)
      .map((l) => ({ dto: toLogDto(l, l.mediaId.mediaKey), media: toMediaSummary(l.mediaId) }));
    res.set('Cache-Control', 'no-store');
    if (format === 'csv') {
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', 'attachment; filename="canon-logs.csv"');
      res.send(formatLogsCsv(rows));
      return;
    }
    res.set('Content-Type', 'application/json; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="canon-logs.json"');
    res.send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          username: user?.username ?? req.session.username,
          count: rows.length,
          logs: rows.map(({ dto, media }) => ({ ...dto, media })),
        },
        null,
        2,
      ),
    );
  });

  /** Idempotent upsert: exactly one log per user per media item (unique index on { userId, mediaId }). */
  router.put('/:mediaKey', async (req, res) => {
    const { media } = await resolveMedia(req.params.mediaKey, req.app.locals.config);
    const input = unwrap(validateLogInput(req.body, media));
    const progress = { ...input.progress };
    if ('lastWatchedOn' in progress) progress.lastWatchedOn = toDate(progress.lastWatchedOn);
    const fields = { status: input.status, rating: input.rating, startedOn: toDate(input.startedOn), finishedOn: toDate(input.finishedOn), notes: input.notes, ...progress };

    const upsert = () =>
      LOG_MODELS[media.type].findOneAndUpdate(
        { userId: req.session.userId, mediaId: media._id },
        { $set: fields },
        { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true, includeResultMetadata: true },
      );
    let result;
    try {
      result = await upsert();
    } catch (err) {
      if (err.code !== 11000) throw err;
      result = await upsert(); // lost a concurrent insert race: the document exists now, so this is an update
    }
    const log = result.value;
    // Public activity (SPEC §7.14): an allowlist of fields, never notes, email or session data.
    const user = await User.findById(req.session.userId, 'username displayName').lean();
    publish('log:saved', toActivity(log, user, media));
    res.status(result.lastErrorObject?.updatedExisting ? 200 : 201).json(toLogDto(log, media.mediaKey));
  });

  router.delete('/:mediaKey', async (req, res) => {
    const media = isMediaKey(req.params.mediaKey) ? await MediaItem.findOne({ mediaKey: req.params.mediaKey }, '_id').lean() : null;
    if (media) await LogEntry.deleteOne({ userId: req.session.userId, mediaId: media._id });
    res.status(204).end();
  });

  return router;
}
