import mongoose from 'mongoose';
import { loadConfig } from '../../config.js';
import * as models from '../../models/index.js';

export const TEST_URI = process.env.MONGO_URI_TEST ?? 'mongodb://127.0.0.1:27017/canon_test';

export async function connectTestDb() {
  if (process.env.MONGO_URI && process.env.MONGO_URI === TEST_URI) throw new Error('MONGO_URI_TEST must differ from MONGO_URI');
  if (mongoose.connection.readyState !== 1) await mongoose.connect(TEST_URI);
  await clearDb(); // not dropDatabase: that would abort connect-mongo's sessions index build that starts on connect
  await Promise.all(Object.values(models).filter((m) => m.syncIndexes && !m.baseModelName).map((m) => m.syncIndexes()));
}

export async function clearDb() {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

export const disconnectTestDb = () => mongoose.disconnect();

export function testConfig(env = {}) {
  return loadConfig({ MONGO_URI: TEST_URI, SESSION_SECRET: 's'.repeat(40), TMDB_API_KEY: 'tmdb-test', RAWG_API_KEY: 'rawg-test', NODE_ENV: 'test', ...env });
}

const now = new Date();
let nextId = 1000;
/** Inserts a fresh (non-stale) media item directly. */
export function addMedia(type, title, extra = {}) {
  const id = nextId++;
  const Model = { GAME: models.Game, MOVIE: models.Movie, TV: models.Tv }[type];
  return Model.create({
    mediaKey: `${type.toLowerCase()}-${id}`,
    source: type === 'GAME' ? 'RAWG' : 'TMDB',
    externalId: id,
    title,
    releaseDate: new Date('2020-01-01'),
    year: 2020,
    syncedAt: now,
    ...extra,
  });
}
