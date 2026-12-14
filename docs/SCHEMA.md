# Schema: Canon — MongoDB / Mongoose

Last updated: 2026-12-09 · Contract consumers: [SPEC.md §7](SPEC.md#7-rest-api-contract)

## Design principles

1. **Reference across aggregates, embed inside them.**
   - Users, media, logs, reviews and lists are separate collections linked by `ObjectId` refs.
   - Bounded child arrays are embedded: TV seasons, list items, hub items, signal snippets.
   - Every embedded array has a hard cap, so documents can't grow without bound.
2. **One `MediaItem` collection for all three media.** It uses a Mongoose **discriminator** (`discriminatorKey: 'type'`) so each type gets its own validated fields while sharing indexes, text search and refs. `LogEntry` follows the same pattern for type-specific progress.
3. **No denormalised counters, with one exception.** Ratings, log counts and review counts are computed with aggregation pipelines at read time (dataset in the low thousands), so nothing can drift. The exception is `Review.likeCount`, which is updated in the **same atomic update** as `likedBy` (see Review).
4. **`type` is copied onto `LogEntry`** from its `MediaItem`. It's immutable, and it lets per-type profile queries use an index without `$lookup`.
5. **Media ObjectIds never leave the server.** The public key is `mediaKey` (`game-3328`). The `toJSON` transform maps `_id → id`, drops `__v`, and never emits `passwordHash`.
6. **All schemas use `{ timestamps: true, strict: 'throw' }`.** That gives `createdAt`/`updatedAt`, and unknown fields are an error rather than silently dropped.

## Relationship map

```
User 1───* LogEntry *───1 MediaItem ◄──── embedded refs ──── FranchiseHub.items[]
User 1───* Review   *───1 MediaItem                         CustomList.items[]
User 1───* CustomList                                       User.favorites[]
Review.likedBy[] ──► User                                   ScrapedSignal *───1 MediaItem (one per review URL)
ApiCache (standalone, TTL)          sessions (connect-mongo, TTL)
```

---

## 1. `users`: `User`

| Field | Type | Rules |
|---|---|---|
| `username` | String | required, unique, lowercase, `^[a-z0-9_]{3,20}$`, immutable |
| `email` | String | required, unique, lowercase, trimmed, email format, ≤ 254 |
| `passwordHash` | String | required, `select: false`, bcryptjs cost 12 (4 under `NODE_ENV=test`). The plain password must be 8–72 chars (bcrypt's byte limit) |
| `displayName` | String | 1–40 chars. Defaults to `username` |
| `bio` | String | ≤ 280 |
| `avatarUrl` | String \| null | `https://` URL ≤ 500. Rendered through `<Avatar>` with an initials fallback |
| `favorites` | `[{ mediaId: ObjectId→MediaItem, type: 'GAME'\|'MOVIE'\|'TV', position: 0–3 }]` | ≤ 12, ≤ 4 per type. `type` must match the media |

| Index | Purpose |
|---|---|
| `{ username: 1 }` unique | profile lookup, login, duplicate check |
| `{ email: 1 }` unique | login by email, duplicate check |

---

## 2. `mediaitems`: `MediaItem` (discriminated by `type`)

**Base fields (all types)**

| Field | Type | Rules |
|---|---|---|
| `mediaKey` | String | required, unique, `^(game\|movie\|tv)-\d+$` |
| `type` | `'GAME'\|'MOVIE'\|'TV'` | discriminator key |
| `source` | `'RAWG'\|'TMDB'\|'CANON'` | GAME→RAWG, MOVIE/TV→TMDB. `CANON` = a self-hosted arcade game with no upstream record (see `playable`) |
| `externalId` | Number | required |
| `title` | String | required, ≤ 300 |
| `originalTitle` | String \| null | ≤ 300 |
| `releaseDate` | Date \| null | |
| `year` | Number \| null | derived from `releaseDate` in `pre('validate')` |
| `overview` | String | ≤ 2000 (truncated on ingest) |
| `posterUrl` | String \| null | absolute `https://` URL or `null`. Never an empty string. Arcade entries may use a self-hosted cover: `^/assets/arcade/[a-z0-9-]+\.(webp\|png\|jpg)$` |
| `backdropUrl` | String \| null | same |
| `genres` | [String] | ≤ 10 |
| `syncedAt` | Date | last successful upstream fetch. Used for the 7-day staleness check |
| `playable` | subdoc \| absent | Canon Arcade only. `{ slug: ^[a-z0-9-]{2,40}$, entryUrl: "/arcade/<slug>/index.html" (must match slug), controls: [String] (1–8, each ≤ 80), license: String ≤ 40 (SPDX id, or `Proprietary` for our own STACKBREAKER), author: String ≤ 120, repoUrl: https:// URL }`, all required, plus optional `badge: String ≤ 40 \| null` (featured first on `/arcade`) and `healthUrl: null \| "/api/arcade/<slug>/health"` (must match the slug; games with a local backend) and `byoRom: Boolean` (default `false`; `true` = emulator slot waiting for a local ROM, shown as Ready / BYO ROM). An item with `playable` is never refreshed from upstream |

> ⚠️ **No field may be named `language`.** MongoDB text indexes treat it as a per-document language override, and invalid values make inserts fail. Store TMDB's value as `originalLanguage`.

**Discriminators**

| Type | Extra fields |
|---|---|
| `Game` | `platforms: [String]` (≤ 30), `developers: [String]` (≤ 10), `avgPlaytimeHours: Number \| null` (RAWG `playtime`) |
| `Movie` | `runtimeMinutes: Number \| null` (0–1000), `directors: [String]` (≤ 10), `originalLanguage: String \| null` |
| `Tv` | `seasonCount: Number`, `episodeCount: Number`, `seasons: [{ number ≥ 1, episodeCount ≥ 0, airDate: Date \| null }]` (≤ 100, specials/season 0 excluded), `originalLanguage` |

| Index | Purpose |
|---|---|
| `{ mediaKey: 1 }` unique | every API lookup + idempotent upsert target |
| `{ type: 1, releaseDate: -1 }` | browse/filter by type, newest first |
| `{ 'playable.slug': 1 }` unique, partial (`playable.slug` exists) | `GET /api/media/playable` and `/play/:slug` lookups |
| **Text** `{ title: 'text', originalTitle: 'text', genres: 'text', overview: 'text' }`, weights `{ title: 10, originalTitle: 5, genres: 2, overview: 1 }`, `default_language: 'english'`, name `media_text` | cross-media search (one text index per collection: this is it) |

**Upstream validation.** TMDB and RAWG responses are untrusted. `services/tmdb.js` and `services/rawg.js` normalise them into the shape above: wrong types become `null`, posters that aren't `https` become `null`, strings are trimmed and truncated. The model's validators then run on upsert (`runValidators: true`).

---

## 3. `logentries`: `LogEntry` (discriminated by `type`)

**Base fields**

| Field | Type | Rules |
|---|---|---|
| `userId` | ObjectId→User | required |
| `mediaId` | ObjectId→MediaItem | required |
| `type` | `'GAME'\|'MOVIE'\|'TV'` | discriminator key. Copied from media, immutable |
| `status` | `'PLANNED'\|'IN_PROGRESS'\|'COMPLETED'\|'PAUSED'\|'DROPPED'` | allowed set per type, see SPEC §7.2 |
| `rating` | Number \| null | integer 1–10. Must be `null` when `status = PLANNED` |
| `startedOn` | Date \| null | not in the future |
| `finishedOn` | Date \| null | ≥ `startedOn`, not in the future |
| `notes` | String \| null | ≤ 500 |

**Discriminators**

| Type | Extra fields |
|---|---|
| `GameLog` | `platform: String \| null` (in media.platforms when that list is non-empty), `hoursPlayed: Number` (0–10000, rounded to 1 dp, default 0) |
| `MovieLog` | `rewatchCount: Number` (int 0–999, default 0), `lastWatchedOn: Date \| null` |
| `TvLog` | `currentSeason: Number` (≥ 1), `currentEpisode: Number` (≥ 0), `episodesWatched: Number`, server-computed from media.seasons: the sum of earlier seasons' episodes + `currentEpisode` |

Cross-document rules (platform list, season/episode bounds) are checked in the service layer with the `MediaItem` loaded. Single-document rules live in schema validators.

| Index | Purpose |
|---|---|
| `{ userId: 1, mediaId: 1 }` unique | one log per user per item. Target of the idempotent `PUT` upsert. Also used by compatibility's per-user scans |
| `{ userId: 1, type: 1, status: 1, updatedAt: -1 }` | profile tabs: "Alice's beaten games, newest first" (ESR order) |
| `{ mediaId: 1, rating: 1 }` | per-item community rating aggregate + Bayesian `v`, `R` |
| `{ updatedAt: -1 }` | trending window (last 30 days) + activity-by-month stats |

---

## 4. `reviews`: `Review`

| Field | Type | Rules |
|---|---|---|
| `userId` | ObjectId→User | required |
| `mediaId` | ObjectId→MediaItem | required |
| `body` | String | required, 3–5000 chars, trimmed. Rendered as plain text (never `dangerouslySetInnerHTML`) |
| `containsSpoilers` | Boolean | default `false` |
| `likedBy` | [ObjectId→User] | unique values. Capped by design (one per user) |
| `likeCount` | Number | ≥ 0. **Only** changed together with `likedBy` |

**Atomic, idempotent like.** One update does it, and the filter makes a repeat a no-op:

```js
Review.updateOne({ _id, likedBy: { $ne: uid }, userId: { $ne: uid } },
                 { $push: { likedBy: uid }, $inc: { likeCount: 1 } });
// unlike: filter { _id, likedBy: uid } → { $pull: { likedBy: uid }, $inc: { likeCount: -1 } }
```

| Index | Purpose |
|---|---|
| `{ mediaId: 1, userId: 1 }` unique | one review per user per item (409 on duplicate) |
| `{ mediaId: 1, likeCount: -1 }` | media page, `sort=popular` |
| `{ mediaId: 1, createdAt: -1 }` | media page, `sort=recent` |
| `{ userId: 1, createdAt: -1 }` | profile reviews tab |
| `{ createdAt: -1 }` | trending engagement window + home "recent reviews" |

---

## 5. `customlists`: `CustomList`

| Field | Type | Rules |
|---|---|---|
| `userId` | ObjectId→User | required |
| `title` | String | required, 1–80 |
| `description` | String | ≤ 500 |
| `isPublic` | Boolean | default `true` |
| `items` | `[{ mediaId: ObjectId→MediaItem, note: String ≤ 200 }]` | ≤ 100. Array order = list order. No duplicate `mediaId` (checked in `pre('validate')`) |

| Index | Purpose |
|---|---|
| `{ userId: 1, updatedAt: -1 }` | profile lists tab |
| `{ isPublic: 1, updatedAt: -1 }` | `GET /api/lists` (recent public lists) |

---

## 6. `franchisehubs`: `FranchiseHub`

| Field | Type | Rules |
|---|---|---|
| `slug` | String | required, unique, `^[a-z0-9-]{2,60}$` |
| `name` | String | required, ≤ 80 |
| `description` | String | ≤ 1000 |
| `heroImageUrl` | String \| null | `https://` or `null` |
| `items` | `[{ mediaId: ObjectId→MediaItem, order: Number }]` | 2–60. Unique `mediaId`. `order` = canonical release order |

**Completion bar query.** For a viewer, one `$lookup`-free query is enough:

```js
LogEntry.find({ userId, mediaId: { $in: hub.items.map(i => i.mediaId) } }, 'mediaId type status')
```

The query uses `{ userId, mediaId }`. Progress is then computed in JS.

| Index | Purpose |
|---|---|
| `{ slug: 1 }` unique | hub page lookup |
| `{ 'items.mediaId': 1 }` (multikey) | media page: "which franchises is this in?" |
| **Text** `{ name: 'text', description: 'text' }`, weights `{ name: 10, description: 1 }`, name `franchise_text` | franchise tab in search |

**Seeded hubs:** `the-last-of-us`, `the-witcher`, `resident-evil`, `cyberpunk`. Each has at least one game, and movie and/or TV entries.

---

## 7. `scrapedsignals`: `ScrapedSignal`

| Field | Type | Rules |
|---|---|---|
One document per **editorial review URL**, matched to a catalog item. See SPEC §8.3 for the crawler.

| Field | Type | Rules |
|---|---|---|
| `mediaId` | ObjectId→MediaItem | required |
| `source` | `'IGN'\|'EUROGAMER'\|'GAMESRADAR'\|'WIKIPEDIA'` | enum. New sources need "ask first" |
| `kind` | `'CRITIC'\|'COMMUNITY'` | V1 always writes `CRITIC` |
| `url` | String | required, unique, `https://`. The review article URL (or the Wikipedia page) |
| `headline` | String | required, ≤ 200, plain text |
| `snippet` | String | required, 1–300 chars, plain text (Cheerio `.text()`, whitespace collapsed). **Never full article text** |
| `score` | `{ value: Number, best: Number, label: String ≤ 30 } \| null` | from JSON-LD `reviewRating` (feeds) or the first "Aggregate scores" row, Metacritic preferred (Wikipedia) |
| `author` | String \| null | ≤ 80 |
| `publishedAt` | Date \| null | feed `pubDate`. `null` for Wikipedia |
| `matchMethod` | `'EXACT'\|'TEXT'\|'CURATED'` | how the headline was linked to the media. `CURATED` = fallback JSON |
| `status` | `'FRESH'\|'FALLBACK'` | `FALLBACK` = loaded from `signals.fallback.json` |
| `fetchedAt` | Date | last write |

| Index | Purpose |
|---|---|
| `{ url: 1 }` unique | idempotent upsert target, so re-crawling a feed never duplicates |
| `{ mediaId: 1, publishedAt: -1 }` | `GET /api/media/:mediaKey/signals` (newest first, limit 5) |
| `{ source: 1, fetchedAt: -1 }` | run report + the Wikipedia fallback's "already has a feed signal?" check |

There's no TTL here on purpose: stale signals are still better than nothing offline.

**Robots cache:** robots.txt results are held **in memory for one run only**. There's no collection for them, because the cache is reset by design on every run.

---

## 8. `apicaches`: `ApiCache` *(8th collection, confirmed 2026-12-09)*

This protects the TMDB/RAWG free-tier quotas, and it's the project's demonstration of a MongoDB **TTL index**.

| Field | Type | Rules |
|---|---|---|
| `key` | String | required, e.g. `tmdb:search:movie:witcher:1`. Normalised (lowercased, trimmed query) |
| `payload` | Mixed | the **normalised** `MediaSummary[]` + upstream total, never raw upstream JSON |
| `createdAt` | Date | default now |

| Index | Purpose |
|---|---|
| `{ key: 1 }` unique | cache hit lookup. Writes use `findOneAndUpdate(..., { upsert: true })` so concurrent misses can't duplicate |
| `{ createdAt: 1 }`, `expireAfterSeconds: 86400` | **TTL index**: Mongo deletes entries after 24 h |

---

## 9. `sessions` (managed by `connect-mongo`)

The library creates and owns this collection: `{ _id: sid, expires: Date, session: JSON string }` plus a TTL index on `expires`. Session TTL is 7 days. App code never queries it directly. The variables it holds are listed in SPEC §6.

---

## 10. Key aggregations

| Feature | Pipeline outline | Index used |
|---|---|---|
| Community rating (media page) | `LogEntry: $match {mediaId, rating:{$ne:null}} → $group {avg, count}` | `{mediaId, rating}` |
| Bayesian priors `C_t` | `LogEntry: $match {rating:{$ne:null}} → $group by type {avg}` | collection scan (small). Computed once per leaderboard request |
| Leaderboard `v`, `R` | `LogEntry: $match rated → $group by mediaId {count, avg, type}` | `{mediaId, rating}` |
| Engagement window | `LogEntry` + `Review` `$match {updatedAt\|createdAt ≥ now−30d} → $group by mediaId` | `{updatedAt:-1}`, `{createdAt:-1}` |
| Profile stats | `LogEntry.find({userId})` (lean) + runtimes of completed movies, folded in JS (a user has hundreds of logs at most) | `{userId, type, status, updatedAt}` |
| Compatibility | Two `find({userId}, 'mediaId type rating')` calls → set maths in JS (`services/compatibility.js`, pure and unit-tested) | `{userId, mediaId}` |

The results of `explain('executionStats')` for search, profile tabs and the leaderboard go in `docs/qa/indexes.md` (SPEC success criterion 6).

## 11. Seed data (`server/data/seed/`)

| File | Contents |
|---|---|
| `media.json` | ~60 normalised `MediaItem` docs (all hub items + popular titles across 3 types), captured by `seed:snapshot` |
| `franchises.json` | 4 hubs referencing `mediaKey`s, resolved to ObjectIds at seed time |
| `arcade.json` | Hand-written `Game` docs for the Canon Arcade (`source: 'CANON'`, `playable` set, covers under `/assets/arcade/`). Exactly 10 games (`game-9000000001`–`…014`; STACKBREAKER is `…006`; the emulator slots DOOM, Metal Slug, 3rd Strike and Tekken 5: DR are `…011`–`…014`; the ids of removed games are not reused), in a reserved range far above any RAWG id. Inserted after the generated activity, so the PRNG output for `media.json` is unchanged and no demo user has logged them yet |
| `users.json` | 8 demo users (incl. `demo`). Passwords come from `DEMO_PASSWORD` and are hashed at seed time |
| _(generated)_ | Logs, reviews, likes and lists are generated in `seed.js` by a seeded PRNG (deterministic). Dates are **offsets from now**, so trending stays alive on any demo date |
| `../signals.fallback.json` | Fallback `ScrapedSignal` docs keyed by `mediaKey`: at least 1 per seeded item, using real captured editorial excerpts (≤ 300 chars) with source, URL and score. `matchMethod: 'CURATED'`, `status: 'FALLBACK'` |

`npm run seed` drops the app collections, calls `syncIndexes()` on every model, inserts in dependency order (media → users → hubs → logs → reviews → lists → signals) and prints counts plus demo credentials. It replaces `globalThis.fetch` with a function that throws, so any accidental network call fails the seed (see CONSTRAINTS).
