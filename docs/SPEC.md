# Spec: Canon — V1 (MVP)

Status: **approved (Phase 0 locked 2026-12-09)** · Last updated: 2026-12-09
Companion docs: [SCHEMA.md](SCHEMA.md) (data model) · [CONSTRAINTS.md](CONSTRAINTS.md) (quality bar)

> **Name: Canon** (locked). Short and ownable, and it doubles as the franchise-hub idea ("what's canon to you").

---

## 0. Decisions (locked 2026-12-09)

1. **Plain JavaScript (ESM) with JSDoc**, not TypeScript, to stay aligned with the Web Technologies MERN syllabus.
2. **Framer Motion means the `motion` package** (`import { motion } from "motion/react"`), which is its current name.
3. **Tailwind v4** via `@tailwindcss/vite`, and **React Router v7** in library mode (`createBrowserRouter`).
4. **Node ≥ 20.6.** That gives native `fetch` and `--env-file`, so there's no `dotenv`/`axios`, and `--watch` replaces `nodemon` while coding. On Windows, `--watch` also reacts to file-access-time updates, so it can restart the API mid-request the first time a lazily loaded module is read. Live demos therefore use `npm run demo`, which runs the API with plain `node` (no watcher). No `nodemon`.
5. **Local demo only for V1.** The API runs on `:5000` and the client on `:5173`. CORS allows exactly `CLIENT_URL` with `credentials: true`. Both are `localhost`, so they count as the same *site* and the `SameSite=Lax` cookie is still sent. Hosted deployment is deferred.
6. **Local MongoDB.** The demo has to work **without internet** after `npm run seed`.
7. **Scraper:** a polite, robots.txt-aware Cheerio crawler over official editorial review RSS feeds: **IGN, Eurogamer and GamesRadar+**. Wikipedia "Reception" sections are an optional *secondary* fallback for older catalog titles only. There's a full offline JSON fallback in the seed data. Details in §8.3.
8. **8 collections.** The seven requested plus **`ApiCache`**, which has a 24 h TTL index (`expireAfterSeconds: 86400`). It caches TMDB/RAWG *search* responses to protect quotas. Item details are cached in `MediaItem` itself.
9. **Franchise hubs are curated through seed data only.** Users can't create them in V1.
10. **Attribution:** a small footer credits TMDB and RAWG on every page, per their free-tier terms. See CONSTRAINTS R7.

---

## 1. Objective

Canon is one place to log, rate and review **games, movies and TV shows**. It's built for people who currently split their tracking across Backloggd, Letterboxd and Serializd. Three features make it more than three trackers bolted together:

- **Franchise hubs.** A universe (The Last of Us, The Witcher, Resident Evil, Cyberpunk) shows every game, film and series in it, with one completion bar per user.
- **Taste compatibility.** Compare yourself with any user and get a percentage across all three media, plus your shared favorites.
- **Ranked and trending leaderboards.** A documented weighted algorithm (Bayesian rating + recency decay + review engagement). Critic snippets from a controlled scraper are shown alongside.

**Audience:** university Web Technologies examiners (they grade sessions, JSON APIs, validation, DB design and scraping) and the demo users who click through it.
**Success:** a live demo runs every user flow in §4 offline from seeded data, and every API in §7 behaves as written.

---

## 2. Capability map

| Module id | Responsibility | Depends on |
|---|---|---|
| `identity` | Register, login, logout, sessions, profile edit | — |
| `media-catalog` | TMDB/RAWG proxy, Mongo caching, media detail, cross-media search | — |
| `logging` | Per-user log entries (status, rating, type-specific progress) | identity, media-catalog |
| `social` | Profiles + stats charts, reviews + likes, custom lists | logging |
| `franchise-hubs` | Curated universes + per-user completion | media-catalog, logging |
| `taste-match` | Compatibility % between two users | logging |
| `ranking` | Ranked / Trending leaderboards | logging, social |
| `signals` | RSS review crawler (IGN / Eurogamer / GamesRadar+) → critic snippets + scores. Wikipedia secondary fallback, offline JSON fallback | media-catalog, ranking |

**Build order (= Phases):**
1. `identity` + scaffold + offline seed
2. `media-catalog` → `logging`
3. `social`, `franchise-hubs`
4. `ranking`, `taste-match`, `signals`
5. Motion, responsive/a11y QA, demo hardening

---

## 3. Tech stack

| Layer | Choice |
|---|---|
| Client | React 19 + Vite, React Router 7, Tailwind CSS 4, `motion` (Framer Motion), Recharts |
| Server | Node ≥ 20.6, Express 5, Mongoose 8 |
| Auth | `express-session` + `connect-mongo`, `bcryptjs` (pure JS, no native build on Windows) |
| Security | `helmet`, `express-rate-limit` |
| Scraping | `cheerio` + native `fetch` |
| Tooling | npm workspaces, `concurrently`, ESLint, Vitest, Supertest |

The approved dependency list is in CONSTRAINTS.md. Anything else needs asking first.

---

## 4. MVP user flows

Each flow is an acceptance test for the demo.

**F1. Register, then land logged in.** `/register` → fill username/email/password (validated client- and server-side) → `201` → session cookie is set → redirect to `/profile/:username`. The navbar shows the avatar menu.

**F2. Log in / log out.** `/login` accepts a username *or* an email. A bad password shows a generic "Invalid credentials" message that doesn't reveal which field was wrong. Logout destroys the session, and protected routes then redirect to `/login?next=…`.

**F3. Search across media.** Type in the global search (debounced 300 ms) → `/search?q=` shows **Games / Movies / TV / Franchises** tabs. Local `$text` results come first. When fewer than 5 local hits exist, external TMDB/RAWG results are appended and labelled. The query goes into the `recentSearches` session variable.

**F4. Open a media page.** `/media/:mediaKey` (e.g. `game-3328`, `movie-603`, `tv-1399`) shows poster, metadata, community rating, franchise chips, critic snippets (signals) and reviews. If the item isn't cached yet, the server fetches it from TMDB/RAWG, stores it and returns it. If the upstream is down and a stale copy exists, the page renders with an "offline copy" badge.

**F5. Log an item.** A "Log" button opens a modal whose fields depend on the media type:
- **Game:** status (Backlog / Playing / Beaten / Shelved / Abandoned), platform (from the game's platforms), hours played, rating
- **Movie:** status (Watchlist / Watched / Walked out), watched-on date, rewatch count, rating
- **TV:** status (Plan to watch / Watching / Completed / On hold / Dropped), current season + episode (bounded by real season data), rating

Saving is an idempotent `PUT` and is reflected immediately. Deleting a log asks for confirmation.

**F6. Review and like.** On a media page, write a review (spoiler toggle). One review per user per item, editable and deletable. Other users can like or unlike it (idempotent).

**F7. Profile and stats.** `/profile/:username` has tabs for Games, Movies, TV, Reviews and Lists, filterable by status. Stats panel (Recharts):
- status breakdown per type (stacked bar)
- rating histogram
- activity per month over the last 12 months (line)

Headline totals: hours played, minutes watched, episodes watched. Up to 4 pinned favorites per type.

**F8. Custom lists.** Create a list mixing media types, add items from search or a media page, reorder them (up/down buttons, which work on touch), set it public or private, edit, delete. Private lists return `404` to everyone except the owner.

**F9. Franchise hub.** `/franchises` lists the hubs. `/franchises/:slug` shows the items in release order, grouped or filterable by type, each with the viewer's status. One **unified completion bar** shows `completed / total`, with a per-type breakdown underneath. Logged-out viewers see the hub without progress and get a "Log in to track" prompt.

**F10. Taste compatibility.** On another user's profile, the Compare Taste panel (requires login) shows the overall %, per-type %, the number of shared rated items, shared favorites (poster grid) and the biggest disagreements. With fewer than 3 shared ratings it says "Not enough overlap yet" instead of showing a number.

**F11. Leaderboards.** The home page leaderboard has a **Trending / Ranked** toggle and a type filter (All, Games, Movies, TV). Each row shows rank, poster, score and a "why" tooltip with the component breakdown. The algorithm is explained on the page itself.

**F13. Play in Canon.** `/arcade` (navbar link, plus a strip on `/`) lists the self-hosted open-source games. A game's media page shows a primary "Play in Canon" button → `/play/:slug` runs it in a sandboxed iframe with a session timer that counts only while the tab is visible. "Finish & Log Session" opens the LogModal with the played time added to the viewer's hours (rounded to 0.1 h); guests are sent to `/login?next=/play/:slug` instead. Saving is the usual `PUT /api/logs/:mediaKey` upsert.

**F12. Offline demo.** With `OFFLINE_MODE=true`, or with no network: seed → run → flows F1–F11 work on seeded data. External search returns local results only and shows the notice "External search unavailable offline".

---

## 5. Frontend routes

| Path | Page | Auth |
|---|---|---|
| `/` | Home: editorial hero, live cross-media search (type pills), Ranked / Trending leaderboard with per-row score breakdown | public |
| `/media/:mediaKey` | Media detail + log modal (log + review) + reviews with likes + critic signals | public (logging needs auth) |
| `/franchises` | Hub index | public |
| `/franchises/:slug` | Hub detail + live completion bar | public (progress needs auth) |
| `/profile/:username` | Profile: Recharts stats, shelf (filter/sort), lists, Compare Taste panel | public (compare needs auth) |
| `/login`, `/register` | Auth forms (redirect away if already logged in) | guest |
| `/arcade` | Canon Arcade: every playable open-source game (`GET /media/playable`) | public |
| `/play/:slug` | Theater: sandboxed same-origin `<iframe src="/arcade/<slug>/index.html">`, session timer, controls, fullscreen, restart, "Finish & Log Session" (opens LogModal with the played time added to hours), license + upstream credit | public (logging needs auth) |
| `*` | 404 page | — |

**Arcade games** are vendored static builds under `client/public/arcade/<slug>/`, each with its upstream `LICENSE` and a `SOURCE.txt` (author, repo, commit, local changes). They make no third-party requests (analytics, ads and CDN tags are stripped). The iframe uses `sandbox="allow-scripts allow-same-origin allow-pointer-lock"` + `allow="fullscreen; autoplay"` (pointer lock comes from the sandbox token; Chrome rejects `pointer-lock` as an `allow` feature): no top navigation, popups or forms, while `allow-same-origin` keeps the games' `localStorage` high scores working (safe only because the code is vendored and reviewed, never user-supplied). It is same-origin with the client (Vite on :5173). The API's Helmet headers (`X-Frame-Options: SAMEORIGIN`, CSP `frame-ancestors 'self'`) apply to `/api` only and do not affect the game pages.

Deferred from V1 UI (the API endpoints exist): a separate `/search` page and `/leaderboard` page (both folded into `/`), list detail and list editor pages, `/settings`, and a standalone compare route (now a panel on the profile).

- **Route guards.** A `<RequireAuth>` wrapper reads `AuthContext` (hydrated once from `GET /api/auth/me`) and redirects to `/login?next=<path>`.
- **Code splitting.** Every page is lazy-loaded, so Recharts ships only with `/profile/:username`.
- **Footer.** Every route, including `/login`, `/register` and 404, renders through one root layout with `<SiteFooter>`, which carries the TMDB + RAWG attribution (CONSTRAINTS R7).

---

## 6. Session design (graded concept)

| Setting | Value |
|---|---|
| Store | `connect-mongo` → `sessions` collection, TTL 7 days |
| Cookie | `canon.sid`, `httpOnly: true`, `sameSite: 'lax'`, `secure: process.env.NODE_ENV === 'production'` (so `false` on the localhost demo over http), `maxAge` 7 days |
| `saveUninitialized` | `false` (no session doc until something is stored) |
| Login | `req.session.regenerate()` before setting vars (prevents session fixation) |
| Logout | `req.session.destroy()` + `res.clearCookie('canon.sid')` |
| CSRF | SameSite=Lax cookie **plus** mutating routes reject non-`application/json` bodies with `415`, so plain HTML form posts can't forge requests |

**Session variables:**

| Variable | Type | Set when |
|---|---|---|
| `userId` | string (ObjectId) | login / register |
| `username` | string | login / register |
| `loggedInAt` | ISO string | login / register |
| `recentSearches` | string[] (max 5, most recent first, deduped) | `GET /api/media/search` |
| `lastViewed` | mediaKey[] (max 5) | `GET /api/media/:mediaKey` |

All of them are visible through `GET /api/auth/me`, which makes the "session variables + JSON payloads" requirement easy to demonstrate.

---

## 7. REST API contract

### 7.1 Conventions

- **Base `/api`.** JSON only. Request bodies on `POST/PUT/PATCH` must be `Content-Type: application/json`, otherwise `415`.
- **Casing.** camelCase fields. Enum values UPPER_SNAKE. Dates are ISO 8601 strings.
- **IDs.** Media is addressed by **`mediaKey`** = `{type}-{externalId}` in lowercase (`game-3328`, `movie-603`, `tv-1399`); internal ObjectIds are never exposed for media. Users are addressed by `username`. Reviews and lists use `id` (ObjectId string).
- **Ratings.** Integer **1–10** (half-stars, so `7` = ★★★½). `null` means unrated.
- **Pagination.** `?page=1&pageSize=20` (pageSize max 50). Response shape:
  `{ "data": [...], "pagination": { "page", "pageSize", "totalItems", "totalPages" } }`
- **Errors.** Always this shape:
  `{ "error": { "code": "VALIDATION_ERROR", "message": "Human readable", "details": { "fields": { "username": "Already taken" } } } }`

| Status | `code` | When |
|---|---|---|
| 400 | `BAD_REQUEST` | Malformed JSON, bad query param type |
| 401 | `UNAUTHENTICATED` / `INVALID_CREDENTIALS` | No session / wrong login |
| 403 | `FORBIDDEN` | Authenticated but not the owner |
| 404 | `NOT_FOUND` | Missing resource, or a private list you don't own |
| 409 | `CONFLICT` | Duplicate username/email/review |
| 413 | `PAYLOAD_TOO_LARGE` | JSON body over 100 kB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Non-JSON body on a mutation |
| 422 | `VALIDATION_ERROR` | Field-level validation failed (`details.fields`) |
| 429 | `RATE_LIMITED` | Auth or external-search rate limit hit |
| 503 | `UPSTREAM_UNAVAILABLE` | TMDB/RAWG unreachable and no cached copy |
| 500 | `INTERNAL` | Anything else. Never leaks stack traces |

### 7.2 Shared response types

```js
/** @typedef {'GAME'|'MOVIE'|'TV'} MediaType */
/** @typedef {'PLANNED'|'IN_PROGRESS'|'COMPLETED'|'PAUSED'|'DROPPED'} Status */

/** MediaSummary */
{ mediaKey: "game-3328", type: "GAME", title: "The Witcher 3: Wild Hunt",
  year: 2015, posterUrl: "https://…" | null, genres: ["RPG", "Action"] }   // genres ≤ 3

/** MediaDetail = MediaSummary + */
{ overview: "…", releaseDate: "2015-05-18", backdropUrl: "…" | null,
  isStale: false,                                   // true = served from cache, upstream failed
  details:                                          // shape discriminated by `type`
    | { platforms: ["PC","PS5"], developers: ["CD PROJEKT RED"], avgPlaytimeHours: 46 }   // GAME
    | { runtimeMinutes: 136, directors: ["Lana Wachowski","Lilly Wachowski"] }            // MOVIE
    | { seasonCount: 2, episodeCount: 16, seasons: [{ number: 1, episodeCount: 9 }] },     // TV
  playable: Playable | null,                        // set only for Canon Arcade games
  community: { ratingAvg: 8.4 | null, ratingCount: 31, logCount: 57, reviewCount: 12 },
  franchises: [{ slug: "the-witcher", name: "The Witcher" }],
  viewerLog: LogEntry | null }                      // null when logged out or not logged

/** Playable (Canon Arcade) */
{ slug: "hexgl", entryUrl: "/arcade/hexgl/index.html", controls: ["Arrow keys: steer and throttle", …],
  license: "MIT", author: "Thibaut Despoulain (BKcore)", repoUrl: "https://github.com/BKcore/HexGL" }

/** PlayableGame = MediaSummary + */
{ overview: "…", playable: Playable }

/** LogEntry */
{ id, mediaKey, type, status, rating: 1..10 | null,
  startedOn: "2026-01-02" | null, finishedOn: "…" | null, notes: "…" | null,
  progress:                                          // discriminated by `type`
    | { platform: "PC" | null, hoursPlayed: 112.5 }                          // GAME
    | { rewatchCount: 2, lastWatchedOn: "2026-11-30" | null }                 // MOVIE
    | { currentSeason: 2, currentEpisode: 4, episodesWatched: 13 },           // TV (episodesWatched is server-computed)
  createdAt, updatedAt }

/** PublicUser */
{ username, displayName, bio | null, avatarUrl | null, joinedAt,
  favorites: { GAME: MediaSummary[], MOVIE: MediaSummary[], TV: MediaSummary[] } }   // ≤ 4 each

/** Review */
{ id, mediaKey, author: { username, displayName, avatarUrl },
  body, containsSpoilers, authorRating: 1..10 | null,   // copied from the author's LogEntry at read time
  likeCount, viewerHasLiked: boolean, createdAt, updatedAt }
```

**Status per type** (the server rejects combinations not listed here with `422`):

| Status | GAME label | MOVIE label | TV label |
|---|---|---|---|
| `PLANNED` | Backlog | Watchlist | Plan to watch |
| `IN_PROGRESS` | Playing | — | Watching |
| `COMPLETED` | Beaten | Watched | Completed |
| `PAUSED` | Shelved | — | On hold |
| `DROPPED` | Abandoned | Walked out | Dropped |

A `rating` is only allowed when `status ≠ PLANNED`.

### 7.3 Auth: `/api/auth`

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `POST /register` | `{ username, email, password, displayName? }` | `201 { user: PublicUser }` + cookie | 409 `CONFLICT` (`details.fields.username\|email`), 422, 429 |
| `POST /login` | `{ identifier, password }` (identifier = username or email) | `200 { user }` + cookie | 401 `INVALID_CREDENTIALS`, 422, 429 |
| `POST /logout` | — | `204` | — (idempotent) |
| `GET /me` | — | `200 { user: PublicUser \| null, session: { loggedInAt, recentSearches, lastViewed } }` | — |

Rate limit: 10 requests / 15 min / IP on `register` + `login`.

### 7.4 Users: `/api/users`

| Method & path | Query / body | Success | Notes |
|---|---|---|---|
| `GET /:username` | — | `200 PublicUser + { counts: { GAME: { logged, completed }, MOVIE: {…}, TV: {…} } }` | 404 if unknown |
| `PATCH /me` | `{ displayName?, bio?, avatarUrl?, favorites?: { GAME?: mediaKey[], MOVIE?: …, TV?: … } }` | `200 PublicUser` | auth. Favorites ≤ 4 per type, must match the type |
| `GET /:username/logs` | `type?, status?, sort=updated\|rating\|title, page, pageSize` | `200 Paginated<LogEntry & { media: MediaSummary }>` | |
| `GET /:username/reviews` | `page, pageSize` | `200 Paginated<Review & { media: MediaSummary }>` | |
| `GET /:username/lists` | `page, pageSize` | `200 Paginated<ListSummary>` | private lists only for the owner |
| `GET /:username/stats` | — | `200 Stats` (below) | feeds Recharts |
| `GET /:username/compare` | — | `200 Compatibility` (§8.2) | auth. 422 when comparing with yourself |

```js
/** Stats */
{ totals: { GAME: { logged, completed, hoursPlayed },
            MOVIE: { logged, completed, minutesWatched, rewatches },
            TV: { logged, completed, episodesWatched } },
  statusBreakdown: [{ type: "GAME", status: "COMPLETED", count: 14 }],
  ratingHistogram: [{ rating: 1, count: 0 }, … , { rating: 10, count: 6 }],   // always 10 buckets
  activityByMonth: [{ month: "2026-01", GAME: 3, MOVIE: 5, TV: 1 }] }          // last 12 months, zero-filled
```

### 7.5 Search & media: `/api/media/search`, `/api/media`

| Method & path | Query / body | Success | Notes |
|---|---|---|---|
| `GET /media/search` | `q` (2–100 chars), `type=ALL\|GAME\|MOVIE\|TV`, `source=auto\|local\|external`, `page`, `pageSize` | `200 { data: { media: MediaSummary[], franchises: FranchiseSummary[] }, pagination, meta: { source: "local"\|"local+external"\|"external", externalCount, externalSkipped } }` | See search rules below |
| `GET /media/:mediaKey` | — | `200 MediaDetail` | 404 if upstream says not found; 503 if upstream is down and nothing is cached |
| `GET /media/:mediaKey/reviews` | `sort=popular\|recent`, `page`, `pageSize` | `200 Paginated<Review>` | |
| `POST /media/:mediaKey/reviews` | `{ body, containsSpoilers }` | `201 Review` | auth. 409 with `details.reviewId` if one already exists |
| `GET /media/:mediaKey/signals` | — | `200 { data: Signal[] }` (newest first, max 5. Shape in §8.3) | read-only, never scrapes inline |
| `GET /media/playable` | — | `200 { data: PlayableGame[] }` (sorted by title, not paginated: the arcade is a small fixed set) | only items with `playable`. Declared before `/:mediaKey` |
| `GET /media/playable/:slug` | — | `200 PlayableGame` | 404 for an unknown or malformed slug. `/play/:slug` uses it to find the `mediaKey` |

**Search rules**
- `local`: MongoDB `$text` over `MediaItem`, sorted by `{ score: { $meta: "textScore" } }`. Franchises come from `FranchiseHub` `$text` (max 5, page 1 only).
- `external`: TMDB (`/search/movie`, `/search/tv`) and/or RAWG (`/games?search=`), normalised to `MediaSummary`. Cached in `ApiCache` for 24 h, pageSize fixed at 20, max page 5. Rate limit 30/min per session.
- `auto` (default): run local. If `page = 1` and `totalItems < 5`, append external results deduped by `mediaKey` (`meta.externalCount`). `pagination` always describes the local results.
- In offline mode the external step is skipped and the response carries `meta.externalSkipped: true`.

**Media resolution (cache policy)**
- Cached and `syncedAt` < 7 days → serve it.
- Stale or missing → fetch upstream (8 s timeout) → validate the shape → upsert → serve.
- Upstream fails with a cached copy → serve it with `isStale: true`.
- Upstream fails with no copy → `503`.
- Arcade items (`source: 'CANON'`, have `playable`) have no upstream record: they are always served from MongoDB and never refreshed.

### 7.6 Logs: `/api/logs` (all auth)

| Method & path | Body | Success | Notes |
|---|---|---|---|
| `PUT /:mediaKey` | `{ status, rating?, startedOn?, finishedOn?, notes?, progress?: {…per type} }` | `201 LogEntry` (created) / `200 LogEntry` (updated) | **Idempotent upsert**, one log per user per item. Resolves and caches the media if needed |
| `DELETE /:mediaKey` | — | `204` | Idempotent (204 even if absent) |

Validation (422):
- `hoursPlayed` 0–10000 (1 decimal place).
- `platform` must be in `details.platforms` when that list isn't empty.
- `rewatchCount` 0–999.
- `currentSeason` 1..seasonCount.
- `currentEpisode` 0..that season's `episodeCount`.
- `finishedOn ≥ startedOn`, and no future dates.
- TV `COMPLETED` sets progress to the final episode automatically.

### 7.7 Reviews: `/api/reviews` (auth)

| Method & path | Body | Success | Notes |
|---|---|---|---|
| `PATCH /:id` | `{ body?, containsSpoilers? }` | `200 Review` | owner only (403) |
| `DELETE /:id` | — | `204` | owner only |
| `PUT /:id/like` | — | `204` | idempotent. 403 on your own review |
| `DELETE /:id/like` | — | `204` | idempotent |

### 7.8 Lists: `/api/lists`

| Method & path | Body | Success | Notes |
|---|---|---|---|
| `GET /` | `page, pageSize` | `200 Paginated<ListSummary>` | recent public lists |
| `GET /:id` | — | `200 ListDetail` | private + not owner → 404 |
| `POST /` | `{ title, description?, isPublic, items?: [{ mediaKey, note? }] }` | `201 ListDetail` | auth |
| `PATCH /:id` | any subset. `items`, when sent, **replaces** the array and its order is the array order | `200 ListDetail` | owner |
| `DELETE /:id` | — | `204` | owner |

```js
/** ListSummary */ { id, title, owner: { username }, isPublic, itemCount, previewPosters: string[] /* ≤ 4 */, typeCounts: { GAME, MOVIE, TV }, updatedAt }
/** ListDetail */  ListSummary + { description, items: [{ position, note, media: MediaSummary }] }
```

### 7.9 Franchises: `/api/franchises`

| Method & path | Success |
|---|---|
| `GET /` | `200 Paginated<FranchiseSummary>` where `FranchiseSummary = { slug, name, heroImageUrl, itemCount, typeCounts, viewerProgress: { percent } \| null }` |
| `GET /:slug` | `200 { slug, name, description, heroImageUrl, items: [{ order, media: MediaSummary, viewerStatus: Status \| null }], progress: Progress \| null }` |

`Progress = { completed, total, percent, byType: { GAME: { completed, total }, MOVIE: {…}, TV: {…} } }`. An item counts as completed when the viewer's log status is `COMPLETED`. `percent = round(100 · completed / total)`.

### 7.10 Leaderboards & health

| Method & path | Query | Success |
|---|---|---|
| `GET /leaderboards` | `mode=trending\|ranked`, `type=ALL\|GAME\|MOVIE\|TV`, `limit` (≤ 100, default 50) | `200 { mode, type, generatedAt, params: { m, priors: { GAME, MOVIE, TV }, halfLifeDays, windowDays, weights }, data: [{ rank, media: MediaSummary, score, components: { bayesian, engagement, recency } }] }` |
| `GET /health` | — | `200 { status: "ok", db: "up"\|"down", offlineMode: boolean }` |

---

## 8. Algorithms

The constants live in `server/services/rankingEngine.js` and `compatibility.js`, are exported, and the leaderboard response echoes them back (`params`).

### 8.1 Weighted ranking

**Bayesian rating** (IMDb-style). For item *i* of type *t*:

```
WR_i = (v / (v + m)) · R + (m / (v + m)) · C_t
```

- `v` = number of ratings
- `R` = mean rating (1–10)
- `m = 5` = prior weight (pseudo-votes)
- `C_t` = mean rating across **all** rated items of type *t*. It falls back to 6.0 when the type has no ratings. Priors are per type because game, film and TV ratings sit on different baselines.

**Worked example** (C_GAME = 7.0, m = 5):
- Game A has 2 ratings averaging 9.5 → `2/7·9.5 + 5/7·7.0 = 7.71`.
- Game B has 40 ratings averaging 8.6 → `40/45·8.6 + 5/45·7.0 = 8.42`.

B ranks above A. A handful of perfect scores can't beat broad, sustained acclaim.

**Engagement** over the last `windowDays = 30`:

```
e_i = logs30_i + 2·reviews30_i + likes30_i         // likes on reviews created in the window
E_i = ln(1 + e_i) / ln(1 + max_j e_j)               // 0–1, log-damped so one viral item can't dominate
```

**Recency decay** (half-life `halfLifeDays = 14`):

```
D_i = 2^(−ageDays_i / 14)       // ageDays = days since the item's latest log or review
```

**Modes:**

| Mode | Score | Eligibility |
|---|---|---|
| `ranked` | `WR_i` (2 dp) | `v ≥ 3` |
| `trending` | `100 · (0.5·WR_i/10 + 0.3·E_i + 0.2·D_i)` (1 dp) | at least one log or review in the last 30 days |

- Ties are broken by `v` (descending), then `title` (ascending).
- Computed on request with aggregation pipelines over `LogEntry` and `Review`. There are no denormalised counters to drift. Fine for a dataset in the low thousands.

### 8.2 Taste compatibility

For viewer **A** and user **B**:

```
S            = items both have rated                    n = |S|
agreement    = mean over S of (1 − |rA − rB| / 9)        // 0–1
confidence   = min(1, n / 10)                           // shrinks toward neutral when overlap is small
adjusted     = confidence · agreement + (1 − confidence) · 0.5
overlap      = |LA ∩ LB| / |LA ∪ LB|                     // Jaccard on logged items (any status)
compat       = round(100 · (0.85 · adjusted + 0.15 · min(1, 5 · overlap)))
```

- **Per-type scores:** the same formula restricted to each type, `null` when `n_t = 0`.
- **`isConclusive`:** `n ≥ 3`. When false, the UI hides the number.
- **Shared favorites:** items both rated ≥ 8, or both pinned as favorites. Items pinned by both come first, then by mean rating, max 12.
- **Biggest disagreements:** the top 3 items by `|rA − rB|` (≥ 4 points apart).

```js
/** Compatibility */
{ with: { username, displayName }, compatibility: 78 | null, isConclusive: true, sharedRatedCount: 14,
  byType: { GAME: { score: 81, shared: 6 }, MOVIE: { score: 74, shared: 8 }, TV: { score: null, shared: 0 } },
  sharedFavorites: [{ media: MediaSummary, ratingA: 9, ratingB: 10, isPinnedByBoth: false }],
  disagreements:   [{ media: MediaSummary, ratingA: 9, ratingB: 3 }] }
```

### 8.3 Scraper (`signals`)

A controlled, polite crawler that turns editorial review feeds into short, attributed critic snippets tied to catalog items. It's CLI-only (`npm run scrape`) and never runs inside a request handler.

**Sources** (`SOURCES` in `server/services/scraper/crawler.js`). All three feeds returned valid XML on 2026-12-09. Later the same day, `feeds.feedburner.com/robots.txt` began serving an HTML redirect page (`/lander`) instead of text, so under R8 the IGN source now reports `skippedRobots: 1` and is not fetched. The crawler must not work around this.

| id | Feed URL | Media | Article-page fetch |
|---|---|---|---|
| `IGN` | `https://feeds.feedburner.com/ign/reviews` | GAME, MOVIE, TV | **Off.** `www.ign.com` serves a bot-challenge page even for `/robots.txt` (checked 2026-12-09). Unreadable robots = disallowed, so IGN is feed-only |
| `EUROGAMER` | `https://www.eurogamer.net/feed/reviews` | GAME | On. robots.txt disallows only search/community/preview paths |
| `GAMESRADAR` | `https://www.gamesradar.com/feeds/articletype/review/` | GAME, MOVIE, TV | On. robots.txt disallows only deals/embeds/comments/partials patterns |
| `WIKIPEDIA` | — (per-title `/wiki/<title>` page) | all | Secondary fallback only (step 6) |

**Politeness rules** (all enforced in code, see CONSTRAINTS R8):
- `robots.txt` is fetched **once per domain per run** (feed hosts included) and parsed by our own small RFC 9309 parser (`robots.js`, pure and unit-tested). It matches the `User-agent: *` group plus our token, uses longest-match Allow/Disallow, and supports `*` and `$`.
- Any of these means the **whole domain is disallowed** for the run: a non-200 response, a non-`text/plain` body, or an HTML challenge page.
- Requests are sequential. Each domain gets a minimum 2 s gap, or its `Crawl-delay` if that's longer. Timeout is 10 s. There are no retries within a run.
- Per-run caps: 3 feeds, 30 article pages, 20 Wikipedia pages.
- One fixed, honest User-Agent: `CanonStudentBot/1.0 (non-commercial university project)`. No browser spoofing, no bypassing challenges, no cookies.
- **What gets stored:** a snippet of at most 300 characters, the headline, an optional score, the author and a link. Full article text is never stored or shown.

**Pipeline**
1. **Fetch feeds.** Each source's feed is fetched if robots allows it.
2. **Parse.** `cheerio.load(xml, { xmlMode: true })` → `item` → `title`, `link`, `pubDate`, `description` (CDATA HTML reduced to text via Cheerio), `category`/`dc:creator` when present. Items older than 90 days are dropped.
3. **Normalise the headline and infer the type** (`matcher.js`, pure):
   - Strip review markers (` Review`, `Review:`, ` Recap and Review`, ` – IGN`) and platform suffixes (`(PS5)`, `(Switch 2)`).
   - `Season N` / `Episode N` → TV hint. Eurogamer → GAME.
   - Then lowercase, fold diacritics and collapse punctuation.
4. **Match to a `MediaItem`.** Feeds never create new catalog items.
   - `EXACT`: the normalised headline equals a normalised item `title` (filtered by type hint).
   - `TEXT`: otherwise, the **longest** normalised catalog title (≥ 4 chars, filtered by type hint) found as a whole-word substring inside the normalised headline, unless the next word is a sequel marker (`1`–`99`, `ii`–`x`, `part`), so "Edgerunners 2 review" never attaches to *Edgerunners*. The catalog is loaded once per run, and the matching is an in-memory pure function.
   - Otherwise the item is counted as `unmatched` in the run report and discarded.
5. **Enrich from the article page** (only when the source allows it **and** robots allows the URL path). Cheerio extracts, in this order:
   - `<script type="application/ld+json">` with `@type: "Review"` → `reviewRating.ratingValue` / `bestRating`, `author.name`
   - otherwise `og:description` / `meta[name=description]` as the snippet

   Body text is never parsed.
6. **Wikipedia fallback (secondary).**
   - Applies to catalog items that still have **no feed signal**, released more than 180 days ago, top-trending or hub items first.
   - Fetch `https://en.wikipedia.org/wiki/<title>`. From `#Reception`, take the first paragraph (citation markers stripped, ≤ 300 chars) plus the "Aggregate scores" infobox rows.
   - Shown as "From Wikipedia, CC BY-SA 4.0".
7. **Upsert.** Each signal is upserted into `ScrapedSignal` by `url` (unique), so re-runs are idempotent.
8. **Report.** One line per source: `fetched / matched(EXACT|TEXT) / unmatched / skippedRobots / errors`. The exit code is non-zero only if every source failed.

**Fallback and offline behaviour**
- With `OFFLINE_MODE=true`, the crawler makes no network calls. It loads `server/data/signals.fallback.json` (real captured excerpts for every seeded item, `status: "FALLBACK"`). The seed loads the same file.
- A failing source is logged in the report and skipped. The others continue.
- Signals are read-only to the API. If the scraper never runs, media pages still show the fallback signals.

**Flags:** `npm run scrape -- [--sources IGN,EUROGAMER,GAMESRADAR] [--no-wikipedia] [--dry-run]`. `--dry-run` prints matches without writing.

```js
/** Signal (API shape) */
{ source: "IGN" | "EUROGAMER" | "GAMESRADAR" | "WIKIPEDIA", kind: "CRITIC",
  headline: "The Witcher 3: Wild Hunt Review", snippet: "…" /* ≤ 300 */,
  score: { value: 9.3, best: 10, label: "9.3/10" } | null,
  author: "…" | null, url: "https://…", publishedAt: "2026-11-30T…" | null,
  status: "FRESH" | "FALLBACK", matchMethod: "EXACT" | "TEXT" | "CURATED" }   // CURATED = fallback JSON
```

The UI shows every signal as "Excerpt from {Source} · Read the full review ↗", linking to `url` with `rel="noopener noreferrer"`.

---

## 9. Commands

```bash
npm install                       # root (npm workspaces: client, server)
npm run dev                       # coding: server :5000 (node --watch) + client :5173 (Vite)
npm run demo                      # live demo / QA: server :5000 (plain node, no watcher) + client :5173. Restart by hand after server edits
npm run seed                      # OFFLINE: wipes + loads server/data/seed/{media,franchises}.json, demo users + seeded-PRNG activity, fallback signals
npm run seed:snapshot             # ONLINE, dev-only: refreshes seed JSON from TMDB/RAWG (commit the result)
npm run scrape                    # controlled RSS review crawl (see §8.3 flags; no-op network-wise when OFFLINE_MODE=true)
npm run lint                      # eslint (client + server + shared)
npm test                          # vitest run (unit + supertest API)
npm run check                     # lint + test + floor guard — run before every commit
npm run check:a11y                # axe against `vite preview` (phase ends)
npm run build && npm start        # production: Express serves client/dist on :5000
```

**Environment variables.** `server/.env` is git-ignored. `.env.example` is committed.

| Variable | Notes |
|---|---|
| `MONGO_URI` | required, e.g. `mongodb://127.0.0.1:27017/canon` |
| `MONGO_URI_TEST` | optional. Default `mongodb://127.0.0.1:27017/canon_test`. Must differ from `MONGO_URI`, and the test setup refuses to run otherwise |
| `SESSION_SECRET` | ≥ 32 random chars. The server refuses to start without it |
| `CLIENT_URL` | the only CORS origin allowed. Default `http://localhost:5173` |
| `TMDB_API_KEY` | TMDB v3 **API Key**, sent as the `?api_key=` query param (server-side only) |
| `RAWG_API_KEY` | RAWG API key, sent as the `?key=` query param |
| `OFFLINE_MODE` | `true` \| `false`. Defaults to `true` when the API keys are missing |
| `PORT` | default `5000` |
| `NODE_ENV` | `development` for the demo. `production` only switches on the `secure` cookie, which would break login over http on localhost |
| `DEMO_PASSWORD` | optional. Used by the seed for all demo users. The default is printed to the console |

---

## 10. Project structure

```
web-project/
├─ CLAUDE.md · package.json (workspaces + root scripts) · .gitignore · .env.example
├─ docs/            SPEC.md · CONSTRAINTS.md · SCHEMA.md · qa/ (375px screenshots, a11y reports)
├─ shared/          validation.js (types, statuses, limits, field rules + messages; used by client and server)
├─ client/
│  └─ src/
│     ├─ main.jsx · router.jsx · index.css (Tailwind + tokens)
│     ├─ pages/          one file per route (HomePage.jsx, MediaPage.jsx, …)
│     ├─ components/     ui/ (Button, Field, Modal…) · media/ (Poster, MediaCard, LogModal) · charts/
│     ├─ context/        AuthContext.jsx
│     ├─ hooks/          useApi.js · useDebounce.js · useFormValidation.js
│     └─ lib/            api.js (fetch wrapper → throws ApiError) · format.js
└─ server/
   ├─ index.js (connect + listen) · app.js (createApp, no listen, so tests can import it) · config.js (env validation)
   ├─ lib/              errors.js (ApiError) · http.js (pagination, query parsing) · dto.js (response mappers)
   ├─ routes/           auth.js · users.js · media.js · logs.js · reviews.js · lists.js · franchises.js · leaderboards.js
   ├─ services/         upstream.js (TMDB + RAWG fetch/normalise) · mediaResolver.js · rankingEngine.js · compatibility.js · queries.js (DB aggregations)
   │  └─ scraper/       robots.js · parse.js (feed/article/Wikipedia parsers) · matcher.js · crawler.js (polite fetch + run)
   ├─ models/           User · MediaItem · LogEntry · Review · CustomList · FranchiseHub · ScrapedSignal · ApiCache
   ├─ middleware/       requireAuth · errorHandler (incl. requireJson)
   ├─ scripts/          seed.js · snapshot.js · scrape.js · floor-guard.js
   ├─ data/             seed/catalog.json (snapshot input: titles, years, Wikipedia titles, hubs) · seed/media.json · seed/franchises.json · signals.fallback.json
   └─ tests/            *.test.js (unit + supertest)
```

---

## 11. Code style

```js
// server/routes/logs.js — thin route: validate → service → shape
router.put('/:mediaKey', requireAuth, requireJson, async (req, res) => {
  const media = await resolveMedia(req.params.mediaKey);           // throws ApiError(404|503)
  const input = validateLogInput(req.body, media);                 // throws ApiError(422, { fields })
  const { entry, created } = await upsertLog(req.session.userId, media, input);
  res.status(created ? 201 : 200).json(toLogDto(entry, media));
});
```

- **Language.** ESM everywhere, `async/await`. Express 5 forwards rejected promises to `errorHandler`, so there's no try/catch boilerplate in routes.
- **Naming.** Files: `camelCase.js` for modules, `PascalCase.jsx` for components. DTO mappers are `toXDto()`, and Mongoose docs are never sent raw.
- **Validation lives at the boundaries.** Field rules (lengths, regexes, messages) are defined once in `shared/validation.js` and imported by both the client forms and the server validators.
- **Formatting.** Prettier defaults: 2 spaces, single quotes, semicolons.

## 12. Testing strategy

| Level | Tool | Scope |
|---|---|---|
| Unit | Vitest | `rankingEngine.js`, `compatibility.js`, `shared/validation.js`, DTO mappers, TMDB/RAWG normalisers (fixture JSON), scraper `robots.js` / `parse.js` / `matcher.js` / `crawler.js` (injected fake fetch) (fixture XML/HTML captured once into `server/tests/fixtures/`) |
| API | Vitest + Supertest against `app.js` + a test DB (`MONGO_URI_TEST`) | Every endpoint: one happy path + its main error codes. Session cookie flow end to end |
| Manual / browser | Chrome DevTools | 375 / 768 / 1280 px pass per route, flows F1–F12 at the end of each phase |

Coverage thresholds are in CONSTRAINTS.md. External APIs are never called in tests (fixtures only).

## 13. Boundaries

- **Always:** validate at the API boundary and in forms. Run `npm run check` before commits. Render media images through `<Poster>`. Keep API keys server-side. Update this spec before changing behaviour.
- **Ask first:** any new dependency. Schema changes not in SCHEMA.md. New endpoints or changed response shapes. Changing algorithm constants. Adding a scraping source.
- **Never:** commit `.env` or keys. Call TMDB, RAWG or any scraped site from the browser. Scrape inside a request. Fetch a URL that robots.txt disallows, or bypass a bot challenge. Weaken CONSTRAINTS.md to make something pass. Expose ObjectIds for media or `passwordHash` anywhere.

## 14. Success criteria

1. Flows F1–F12 pass manually on a fresh clone after `npm install && npm run seed && npm run demo`, **with the network disabled** (F3 external search excepted, and it degrades gracefully).
2. Every endpoint in §7 returns the documented status codes and shapes, verified by Supertest.
3. `GET /api/auth/me` shows `recentSearches` and `lastViewed` updating across requests.
4. Leaderboards: the worked example in §8.1 is a passing unit test, and the response echoes `params`.
5. Compatibility: unit tests cover identical users (100), opposite ratings, no overlap (`isConclusive: false`) and a single-type overlap.
6. `explain()` on a search query shows `TEXT` stage use, and on profile log queries an `IXSCAN` (documented in `docs/qa/`).
7. The seed has 4 franchise hubs with games, movies and TV. Every hub shows a correct completion bar for the demo user.
8. All CONSTRAINTS.md enforced checks pass.
9. Every route shows the TMDB + RAWG attribution footer (CONSTRAINTS R7).
10. `npm run scrape -- --dry-run` against the live feeds prints a per-source report, makes no requests to `www.ign.com`, and every seeded item still shows a fallback signal offline.

## 15. Out of scope (deferred to V2)

- Follow/feed and notifications: social graph not needed for grading.
- Comments on reviews: likes cover engagement.
- User-created franchise hubs or admin panel: curation via seed is enough.
- OAuth, password reset email, email verification: needs mail infrastructure.
- Multiple diary entries per item: `rewatchCount` covers rewatches.
- Image uploads (avatars are URLs only).
- TypeScript, Docker, CI pipeline: not required. Revisit if time allows.
- Additional scraper sources (OpenCritic, Letterboxd, Metacritic, Reddit): ToS/robots review needed.
- Auto-creating catalog items from unmatched feed reviews: would spend TMDB/RAWG quota on every crawl.
- Hosted deployment (Render + Atlas): needs `secure` cookies + `trust proxy`.

## 16. Open questions

None. All Phase 0 questions were resolved on 2026-12-09 (see §0).
