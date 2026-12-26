<div align="center">

# Canon

**A unified tracker for games, movies, and TV shows with cross-media franchise hubs, taste compatibility, Bayesian leaderboards, and a polite critic-feed crawler.**

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522-339933?style=flat-square&logo=nodedotjs&logoColor=white)](server/package.json)
[![Express 5](https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white)](server/app.js)
[![React 19](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)](client/package.json)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=flat-square&logo=mongodb&logoColor=white)](docs/SCHEMA.md)
[![Coverage](https://img.shields.io/badge/Server_Line_Coverage-98.4%25-16a34a?style=flat-square)](server/tests/)

[Features](#features) · [Architecture](#architecture) · [Algorithms](#algorithms) · [Critic feed crawler](#critic-feed-crawler) · [API overview](#api-overview) · [Getting started](#getting-started)

</div>

Canon tracks games, movies, and TV shows in one library. It uses plain ESM JavaScript with two npm workspaces (`client/` and `server/`) plus a shared `shared/` validation folder, session-backed authentication, server-side TMDB and RAWG caching in MongoDB, and an offline demo mode seeded with 56 titles and 4 cross-media universes.

## Features

- Type-aware logging adapts fields and statuses to each medium. Games track platform and hours played (`Backlog`, `Playing`, `Beaten`, `Shelved`, `Abandoned`); movies track watch dates and rewatches (`Watchlist`, `Watched`, `Walked out`); TV shows bound season and episode progress against real season counts (`Plan to watch`, `Watching`, `Completed`, `On hold`, `Dropped`). Ratings use a 1 to 10 half-star scale and are blocked on planned items.
- Curated franchise hubs (*The Last of Us*, *The Witcher*, *Resident Evil*, *Cyberpunk*) group games, films, and TV series in release order with a single completion bar and per-type breakdown for the signed-in viewer.
- Taste compatibility compares your ratings with any other user, showing an overall percentage, per-type breakdown, shared favorites, and biggest disagreements once both accounts share at least 3 rated items.
- Ranked and trending leaderboards filter by `All`, `Games`, `Movies`, or `TV`, with per-row tooltips showing Bayesian, engagement, and recency components alongside the formula constants echoed by the API.
- Profiles include one editable spoiler-aware review per item, atomic review likes, public or private mixed-media lists, and Recharts visualizations for status counts, rating distribution, and 12-month activity.
- Offline mode (`OFFLINE_MODE=true` or blank API keys) runs every flow from seeded MongoDB data and captured fallback critic excerpts, showing an offline notice when external search is skipped.

## Architecture

```mermaid
flowchart TB
    Browser["React 19 + Vite 8 + Tailwind 4 + Recharts"]
    Shared["shared/validation.js (Shared Rules & Limits)"]
    API["Express 5 REST API (server/app.js)"]
    Mongo[("MongoDB (8 Collections + sessions)")]
    Upstream["TMDB v3 & RAWG APIs (Server-Side Proxy)"]
    Scraper["CLI RSS Crawler (npm run scrape)"]

    Browser <-->|"JSON + canon.sid cookie"| API
    Shared -.-> Browser
    Shared -.-> API
    API <--> Mongo
    API -->|"Cache miss / stale > 7d"| Upstream
    Scraper -->|"RFC 9309 robots.txt + Cheerio"| Mongo
```

### Data model

All 8 collections use `{ timestamps: true, strict: 'throw' }` so unknown fields fail instead of being silently dropped. Internal MongoDB ObjectIds for media never leave the server; public endpoints identify items by `mediaKey` (such as `game-3328`, `movie-603`, `tv-1399`).

| Collection | Design highlights |
|---|---|
| `users` | Unique `username` and `email`, `bcryptjs` password hashes (`select: false`), up to 4 pinned favorites per media type |
| `mediaitems` | Single collection using Mongoose discriminators (`Game`, `Movie`, `Tv`), weighted `$text` index for search, and 7-day `syncedAt` freshness checks |
| `logentries` | Discriminated (`GameLog`, `MovieLog`, `TvLog`) with unique `(userId, mediaId)` index for idempotent `PUT` upserts and ESR indexes for profile tabs |
| `reviews` | Unique `(mediaId, userId)` index; `likedBy` and `likeCount` update atomically in a single `updateOne` call |
| `customlists` | Up to 100 ordered mixed-media items; private lists return `404` to non-owners |
| `franchisehubs` | Curated ordered references across games, movies, and TV with per-viewer completion calculated at read time |
| `scrapedsignals` | Attributed critic snippets (max 300 chars), optional normalized scores, and unique review URL index for idempotent crawls |
| `apicaches` | 24-hour TTL index (`expireAfterSeconds: 86400`) caching upstream TMDB/RAWG search queries |

Sessions are persisted in MongoDB via `connect-mongo` (7-day TTL) using an `httpOnly`, `SameSite=Lax` cookie (`canon.sid`). Login regenerates the session ID to prevent session fixation, tracks `recentSearches` and `lastViewed` in session state (inspectable at `GET /api/auth/me`), and mutating routes reject non-`application/json` requests with `415`.

## Algorithms

Both algorithms live as pure, unit-tested modules with 100% line and branch coverage.

### Weighted ranking and trending ([`rankingEngine.js`](server/services/rankingEngine.js))

For item $i$ of media type $t$:

```text
WR_i = (v / (v + m)) * R + (m / (v + m)) * C_t
```

- `v` is the item's rating count, `R` is its mean rating (1 to 10), `m = 5` is the prior weight, and `C_t` is the mean rating across all rated items of type `t` (defaulting to `6.0` if unrated). Separate priors prevent baseline differences across games, films, and TV from skewing cross-media lists.
- Ranked mode orders items with `v >= 3` by `WR_i`.
- Trending mode orders items with activity in the last 30 days by:

```text
engagement:  e_i = logs30 + 2 * reviews30 + likes30
             E_i = ln(1 + e_i) / ln(1 + max_j e_j)
recency:     D_i = 2^(-ageDays_i / 14)
trending:    100 * (0.5 * (WR_i / 10) + 0.3 * E_i + 0.2 * D_i)
```

### Taste compatibility ([`compatibility.js`](server/services/compatibility.js))

For two users $A$ and $B$ with $n$ shared rated items ($S$) and logged sets $L_A, L_B$:

```text
agreement  = mean over S of (1 - |rA - rB| / 9)
confidence = min(1, n / 10)
adjusted   = confidence * agreement + (1 - confidence) * 0.5
overlap    = |LA ∩ LB| / |LA ∪ LB|
score      = round(100 * (0.85 * adjusted + 0.15 * min(1, 5 * overlap)))
```

When $n < 3$, `isConclusive` is `false`, so the UI hides the percentage and shows an insufficient-overlap notice.

## Ask Canon (local AI)

Ask Canon runs on a local [Ollama](https://ollama.com) model. No question or rating leaves the machine, and every card, rating and playtime comes from MongoDB.

- **Fast** answers directly. **Deep Think** shows the model's reasoning live, lets it search the catalog with two read-only tools, then answers.
- **Head-to-Head** compares two or three picks and names a winner.
- On battery, or when the GPU is busy, Canon switches to a smaller model by itself. The badge shows "Saver mode".
- Without Ollama, Smart Match ranks the same catalog and the page still works.

```bash
ollama pull huihui_ai/qwen3-abliterated:8b
ollama pull qwen3:1.7b
npm run ai:setup
```

## Critic feed crawler

[`server/services/scraper/`](server/services/scraper/) is a standalone CLI crawler (`npm run scrape`) that attaches short, attributed critic excerpts from official RSS feeds (IGN, Eurogamer, GamesRadar+) and an optional Wikipedia Reception fallback to existing catalog items. It never runs inside an HTTP request handler.

[`robots.js`](server/services/scraper/robots.js) implements an RFC 9309 `robots.txt` parser and fetches rules once per host per run. Any non-200 response, non-`text/plain` body, or HTML bot-challenge page marks the entire domain disallowed (`www.ign.com` stays feed-only). Requests execute sequentially with at least a 2-second per-host delay (or longer if `Crawl-delay` asks for it), a 10-second timeout, zero retries, and per-run caps of 3 feeds, 30 article pages, and 20 Wikipedia pages under the User-Agent `CanonStudentBot/1.0 (non-commercial university project)`.

The crawler stores only headlines, author names, normalized scores, review URLs, and snippets up to 300 characters. When `OFFLINE_MODE=true`, `server/data/signals.fallback.json` loads captured excerpts for all 56 seeded items without making network calls.

```bash
# Preview feed matches without writing to MongoDB
npm run scrape -- --dry-run

# Limit sources or skip Wikipedia fallback
npm run scrape -- --sources EUROGAMER,GAMESRADAR --no-wikipedia
```

## API overview

All endpoints live under `/api`, use camelCase JSON, and return structured errors: `{ "error": { "code", "message", "details" } }`.

<details>
<summary>View REST API routes</summary>

| Domain | Endpoints |
|---|---|
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Users & stats | `GET /api/users/:username`, `PATCH /api/users/me`, `GET /api/users/:username/{logs,reviews,lists,stats,compare}` |
| Media & search | `GET /api/media/search`, `GET /api/media/:mediaKey`, `GET /api/media/:mediaKey/{reviews,signals}`, `POST /api/media/:mediaKey/reviews` |
| Logs | `PUT /api/logs/:mediaKey`, `DELETE /api/logs/:mediaKey` |
| Reviews | `PATCH /api/reviews/:id`, `DELETE /api/reviews/:id`, `PUT /api/reviews/:id/like`, `DELETE /api/reviews/:id/like` |
| Lists | `GET /api/lists`, `GET /api/lists/:id`, `POST /api/lists`, `PATCH /api/lists/:id`, `DELETE /api/lists/:id` |
| Franchises | `GET /api/franchises`, `GET /api/franchises/:slug` |
| Leaderboards & health | `GET /api/leaderboards`, `GET /api/health` |

See [`docs/SPEC.md`](docs/SPEC.md) for full request schemas, validation rules, and HTTP status codes.

</details>

## Getting started

### Prerequisites

- Node.js 22+ (uses native `fetch` and `--env-file-if-exists`)
- Local MongoDB running on `mongodb://127.0.0.1:27017`

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy [`server/.env.example`](server/.env.example) to `server/.env` and generate a random session secret (at least 32 characters):

```bash
cp server/.env.example server/.env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Paste the generated hex string into `SESSION_SECRET` inside `server/.env`. Leave `TMDB_API_KEY` and `RAWG_API_KEY` blank (or set `OFFLINE_MODE=true`) to run offline.

| Variable | Purpose |
|---|---|
| `MONGO_URI` | Primary MongoDB connection string (default `mongodb://127.0.0.1:27017/canon`) |
| `MONGO_URI_TEST` | Separate database for Vitest suites (default `mongodb://127.0.0.1:27017/canon_test`) |
| `SESSION_SECRET` | Random secret (32+ chars); server refuses to start without it |
| `CLIENT_URL` | Allowed CORS origin (default `http://localhost:5173`) |
| `TMDB_API_KEY` | Optional TMDB v3 API key for live movie/TV search and hydration |
| `RAWG_API_KEY` | Optional RAWG API key for live game search and hydration |
| `OFFLINE_MODE` | Set `true` to disable all external calls (defaults to `true` when keys are blank) |

### 3. Seed the offline dataset

```bash
npm run seed
```

`seed.js` disables `globalThis.fetch` before loading 56 media items, 4 franchise hubs, 56 critic signals, and 6 demo users (`demo`, `mira`, `theo`, `june`, `kai`, `ravi`) with deterministic activity. Default password for seeded accounts is `canon-demo-2026` (overridable via `DEMO_PASSWORD`). Log in as `demo` and open `/profile/mira` to test taste compatibility right away.

### 4. Start the app

```bash
# Recommended for live demos and QA (runs API without node --watch)
npm run demo

# Active development (restarts server on edits)
npm run dev
```

- Web app: `http://localhost:5173`
- REST API: `http://localhost:5000/api/health`

## Scripts and verification

| Command | Description |
|---|---|
| `npm run demo` | Starts Express API (`:5000`) without `--watch` alongside Vite (`:5173`) |
| `npm run dev` | Starts Express API with `node --watch` alongside Vite |
| `npm run seed` | Wipes and reseeds MongoDB offline |
| `npm run ai:setup` | Prepares the local Ollama models for Ask Canon (safe to run again) |
| `npm run scrape` | Runs the polite RSS critic crawler (`--dry-run`, `--sources`, `--no-wikipedia`) |
| `npm test` | Runs Vitest unit and Supertest API suites against `MONGO_URI_TEST` |
| `npm run lint` | Runs ESLint across `client/`, `server/`, and `shared/` |
| `npm run check` | Full quality gate: client lint, server lint, `floor-guard.js`, and Vitest with coverage |
| `npm run build && npm start` | Builds `client/dist` and serves the production bundle from Express on `:5000` |

## Project layout

```text
Canon/
├── client/               # React 19 + Vite 8 + Tailwind 4 frontend (lazy-loaded routes, Recharts, Motion)
├── server/
│   ├── routes/           # Thin Express 5 routers (auth, users, media, logs, reviews, lists, franchises, leaderboards)
│   ├── services/         # rankingEngine, compatibility, mediaResolver, upstream, queries, and scraper/
│   ├── models/           # 8 Mongoose schemas with discriminators and strict validation
│   ├── lib/              # ApiError, DTO mappers, pagination helpers
│   ├── scripts/          # seed.js, snapshot.js, scrape.js, floor-guard.js
│   ├── data/             # Committed offline seed JSON and fallback critic signals
│   └── tests/            # 17 Vitest + Supertest suites (98.4% line coverage)
├── shared/
│   └── validation.js     # Single source of truth for media statuses, limits, regexes, and error messages
└── docs/
    ├── SPEC.md           # Full functional spec, flows, REST contract, and algorithm formulas
    ├── SCHEMA.md         # MongoDB collections, indexes, and validation rules
    └── CONSTRAINTS.md    # Enforced engineering quality bar
```

## Attribution

Movie and TV metadata and artwork are provided by [TMDB](https://www.themoviedb.org/) (this product uses the TMDB API but is not endorsed or certified by TMDB). Game metadata and artwork are provided by [RAWG](https://rawg.io/). Critic excerpts link directly to their source publications, and Wikipedia fallback summaries are attributed under CC BY-SA 4.0.
