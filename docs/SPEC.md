# Spec: Canon — V1 (MVP)

Status: **approved (Phase 0 locked 2026-12-09)** · Last updated: 2026-12-16 (355-title offline-first catalog + on-demand hydration, Ask Canon local Ollama discovery, native SSE + Ctrl+K + /status, Canvas Taste Card & JSON/CSV export)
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

Headline totals: hours played, minutes watched, episodes watched. Up to 4 pinned favorites per type. Header actions bar offers **Download Taste Card (PNG)** (any profile with ≥ 1 log; renders a 1200×630 offscreen HTML5 `<canvas>` card with brand header, identity, total titles, total hours tracked, proportional Movies/TV/Games split bar, top 3 genres, and up to 4 pinned/top-rated showcase tiles — drawing only same-origin `/assets/...` images and procedural typographic tiles for remote URLs so `canvas.toBlob()` never taints or hits third-party origins offline) and owner-only **Export JSON** / **Export CSV** buttons backed by `GET /api/logs/export`.

**F8. Custom lists.** Create a list mixing media types, add items from search or a media page, reorder them (up/down buttons, which work on touch), set it public or private, edit, delete. Private lists return `404` to everyone except the owner.

**F9. Franchise hub.** `/franchises` lists the hubs. `/franchises/:slug` shows the items in release order, grouped or filterable by type, each with the viewer's status. One **unified completion bar** shows `completed / total`, with a per-type breakdown underneath. Logged-out viewers see the hub without progress and get a "Log in to track" prompt.

**F10. Taste compatibility.** On another user's profile, the Compare Taste panel (requires login) shows the overall %, per-type %, the number of shared rated items, shared favorites (poster grid) and the biggest disagreements. With fewer than 3 shared ratings it says "Not enough overlap yet" instead of showing a number.

**F11. Leaderboards.** The home page leaderboard has a **Trending / Ranked** toggle and a type filter (All, Games, Movies, TV). Each row shows rank, poster, score and a "why" tooltip with the component breakdown. The algorithm is explained on the page itself.

**F13. Play in Canon.** `/arcade` (navbar link, plus a strip on `/` showing the first 5) lists the 10 self-hosted games: our original **STACKBREAKER** (C++17 DSA engine + React/WebGL client, badged "Original · C++ DSA" and featured first), 5 open-source HTML5/WebGL games, and 4 classic slots on Canon's self-hosted EmulatorJS player (§7.12): **DOOM** (plays the bundled Freedoom: Phase 1 out of the box) and three bring-your-own-ROM slots, **Metal Slug**, **Street Fighter III: 3rd Strike** and **Tekken 5: Dark Resurrection**, each with a status pill: "Ready" when its file is in `server/arcade-roms/`, otherwise "BYO ROM" (drag-and-drop in the player). Games whose `playable.healthUrl` is set (STACKBREAKER) are health-checked before the theater loads; `/play/:slug` asks with `?ensure=1`, so Canon starts the backend itself ("Starting STACKBREAKER engine…" while it boots); only if that fails does it show a "STACKBREAKER backend is offline" card with "Try again" instead of a broken game. A game's media page shows a primary "Play in Canon" button → `/play/:slug` runs it in a sandboxed iframe with a session timer that counts only while the tab is visible. "Finish & Log Session" opens the LogModal with the played time added to the viewer's hours (rounded to 0.1 h); guests are sent to `/login?next=/play/:slug` instead. Saving is the usual `PUT /api/logs/:mediaKey` upsert.

**F12. Offline demo.** With `OFFLINE_MODE=true`, or with no network: seed → run → flows F1–F11 work on seeded data. External search returns local results only and shows the notice "External search unavailable offline".

---

## 5. Frontend routes

| Path | Page | Auth |
|---|---|---|
| `/` | Home: editorial hero, live cross-media search (type pills), Ranked / Trending leaderboard with per-row score breakdown | public |
| `/media/:mediaKey` | Media detail + log modal (log + review) + reviews with likes + critic signals | public (logging needs auth) |
| `/franchises` | Hub index | public |
| `/franchises/:slug` | Hub detail + live completion bar | public (progress needs auth) |
| `/profile/:username` | Profile: Recharts stats, shelf (filter/sort), lists, Compare Taste panel, AI Taste DNA radar (§7.13.4), Canvas Taste Card PNG + owner JSON/CSV export | public (compare & export need auth) |
| `/login`, `/register` | Auth forms (redirect away if already logged in) | guest |
| `/arcade` | Canon Arcade: every playable game (`GET /media/playable`), badged games first and full-width; BYO-ROM slots show Ready / BYO ROM from `GET /api/arcade/roms/status` | public |
| `/play/:slug` | Theater: sandboxed same-origin `<iframe src="/arcade/<slug>/index.html">` (an emulator slot's `index.html` hands off to `/arcade/emulatorjs/player.html?slot=<slug>`), session timer, controls, fullscreen, restart, "Finish & Log Session" (opens LogModal with the played time added to hours), license + upstream credit | public (logging needs auth) |
| `/coop` | Co-Op Matcher (§7.13.4): two shelves, medium pills, optional mood, compromise picks and the 1v1 Quick Bracket. `?partner=<username>` preselects player 2 | public |
| `/explore` | Ask Canon: `<AiDiscoverBar>` (natural-language vibe search, type pills + Playable Arcade, "Match my taste" when logged in, 4 starter chips, status badge) and a grounded results grid. `?ask=<query>` (+ optional `medium`, `playable=1`, `taste=1`) runs the query on load, so `/` submits its compact entry bar straight here | public (taste mode needs auth) |
| `/galaxy` | Canon Constellation: the whole catalog as an interactive HTML5 Canvas star map (§7.15). Search, filter pills, zoom controls and a glass inspector card | public ("My Stars" needs auth) |
| `/status` | System status (SPEC §7.14): live tiles for MongoDB counts, ApiCache hit rate, Ollama, STACKBREAKER, SSE clients and browser runtime; Refresh button; linked from the footer | public |
| `*` | 404 page | — |

**Command palette** (every route, mounted in the root layout): `Ctrl+K` / `Cmd+K` or the navbar "Search [Ctrl K]" pill button (icon only below 640 px; the "Franchises" text link hides below 700 px so the 375 px navbar never overflows) opens a `dialog` with a `combobox` + `listbox` (focus stays in the input, `ArrowUp`/`ArrowDown` move the active option, `Enter` opens, `Escape` closes and returns focus). The shortcut is ignored while focus is inside a game `<iframe>` or another modal (e.g. LogModal) is open. Typing 2+ characters runs a debounced local `GET /api/media/search?source=local`; titles show a medium pill, and arcade titles (cross-referenced with `GET /api/media/playable`) a "Play" badge and open `/play/:slug`. From 3 characters an **"Ask Canon AI: '<query>'"** row routes to `/explore?ask=<query>`, which runs Ask Canon on load. Quick actions: Home, Explore, Co-Op Matcher, Canon Constellation (Galaxy), Canon Arcade, Franchises, System Status. The navbar "Galaxy" link shows from 768 px up; below that the palette is the way in.

**Arcade games** (exactly 10: stackbreaker, doom, metal-slug, sf3-3rd-strike, tekken-5-dr, hexgl, underrun, astray, hextris, radius-raid). The native ones are vendored static builds under `client/public/arcade/<slug>/`; each emulator slot's folder holds only an `index.html` hand-off plus `SOURCE.txt`/`LICENSE.txt` notices, and all 4 share `client/public/arcade/emulatorjs/` (EmulatorJS 4.2.3 runtime + 4 cores, §7.12) and DOOM's content lives in `client/public/arcade/freedoom/`. Every folder keeps its upstream `LICENSE` and a `SOURCE.txt` (author, repo, version or commit, local changes). No commercial ROM, disc image or BIOS is ever downloaded or bundled. They make no third-party requests (analytics, ads and CDN tags are stripped; CDN libraries and web fonts are vendored locally). `stackbreaker/` is a production Vite build (`--base=/arcade/stackbreaker/`) of `../dsa-project/frontend` whose API base is the same-origin `/stackbreaker-api` (§7.11). The theater stage (`.arcade-stage`) fills the viewport below the toolbar, so every game fits on one screen without page scrolling; Fullscreen puts that stage (not the page) on pure black. While a game is focused, scroll keys (arrows, Space, PageUp/PageDown) never scroll the page: the theater adds a capture-phase `keydown` guard inside the game document that only calls `preventDefault` (the game still gets every key; editable fields and Ctrl/Alt/Meta shortcuts are left alone), plus a guard on Canon's own window that is off while the Controls panel or LogModal is open. Fixed-ratio games are fitted on black: Underrun 16:9 and Hextris 4:3 by sizing the frame, Radius Raid's 820×620 playfield by scaling it, and HexGL's race canvases are letterboxed (`client/src/lib/arcadeFrame.js`). The iframe uses `sandbox="allow-scripts allow-same-origin allow-pointer-lock"` + `allow="fullscreen; autoplay"` (pointer lock comes from the sandbox token; Chrome rejects `pointer-lock` as an `allow` feature): no top navigation, popups or forms (STACKBREAKER alone also gets `allow-forms`: its title screen starts a run from a `<form>` whose handler calls `preventDefault`, and a sandbox without it stops Chrome from ever firing `submit`), while `allow-same-origin` keeps the games' `localStorage` high scores working (safe only because the code is vendored and reviewed, never user-supplied). It is same-origin with the client (Vite on :5173). The API's Helmet headers (`X-Frame-Options: SAMEORIGIN`, CSP `frame-ancestors 'self'`) apply to `/api` only and do not affect the game pages. Both servers send `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless` and `Cross-Origin-Resource-Policy: same-origin` (Express via Helmet; Vite via `server.headers`/`preview.headers`), so every page and game iframe is cross-origin isolated (§7.12).

### 5.1 Console soundscape (Web Audio API, added 2026-12-27)

`client/src/utils/soundEngine.js` synthesises every effect (oscillators, gain envelopes, biquad filters, filtered noise); there are no audio files. The `AudioContext` is created on the first `pointerdown`/`keydown`, so Chrome never logs an autoplay warning. One delegated listener, started by the root layout, plays `hover` (mouse only, at most every 55 ms), `click` and `pill` for buttons, tabs, filter pills and poster links; `/play/*` links play `arcadeLaunch`. `data-sfx="<type>"` picks a sound, `"self"` means the component emits its own click sound, `"none"` opts out. Everything else is a `canon:sfx` window event (`{ type, ...detail }`):

| Type | When |
|---|---|
| `paletteOpen` / `paletteClose` | the command palette opens / closes |
| `aiStart` / `aiComplete` | Ask Canon, Head-to-Head, Franchise Guide, Co-Op Match and Taste DNA start / answer |
| `logSaved` | a log is saved, a Quick Bracket is won, or "Finish & Log" is pressed |
| `starPluck` (`pitch`, `source`) | hover, select and warp in `/galaxy` |
| `pipPop` (`open`) | a floating window opens / docks |
| `error` | failed validation, a network error or a failed AI request |

The navbar speaker (every width) mutes with one click and saves the choice in `localStorage.canon_sfx_enabled` (default on). Its equalizer bars bounce with each sound, except under reduced motion.

### 5.2 Shared-element poster morph (View Transitions API, added 2026-12-27)

`<PosterLink>` / `useTransitionNavigate()` (`client/src/utils/viewTransition.js`) morph a clicked poster into the media page's hero, and the hero's "Back" button morphs it back into its card and restores the scroll position. `canon-poster-morph` is on at most one element at any moment (a duplicate aborts the transition): the clicked poster until the old state is captured, then only the hero. The update callback waits for the destination poster, capped at 700 ms. Unsupported browsers, reduced motion and modified clicks get plain navigation.

### 5.3 Floating windows (Document Picture-in-Picture API, added 2026-12-27)

`client/src/hooks/useDocumentPiP.js` opens one always-on-top window, copies Canon's CSS into it and exposes a root for `createPortal`, so state, SSE and `<Poster>` keep working there. Without the API the buttons are not rendered. A window closes with the component that opened it.

- **Session timer** (`/play/:slug`, 320×210): title, running clock, recording dot, and "Finish & Log", which focuses Canon's tab and opens LogModal with the played time added. While popped out, the timer also counts when Canon's tab is hidden; docked, it still pauses.
- **Live feed** (Home's Live Activity, 360×300): the same SSE items and status as the strip.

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
  license: "MIT", author: "Thibaut Despoulain (BKcore)", repoUrl: "https://github.com/BKcore/HexGL",
  badge: "Original · C++ DSA" | null,                    // set = featured first on /arcade
  healthUrl: "/api/arcade/stackbreaker/health" | null,  // set = /play checks it before loading (always /api/arcade/<slug>/health)
  byoRom: false }                                         // true = emulator slot waiting for a local ROM/disc (§7.12)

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
| `GET /media/playable` | — | `200 { data: PlayableGame[] }` (badged games first, then by title; not paginated: the arcade is a small fixed set) | only items with `playable`. Declared before `/:mediaKey` |
| `GET /media/playable/:slug` | — | `200 PlayableGame` | 404 for an unknown or malformed slug. `/play/:slug` uses it to find the `mediaKey` |

**Search rules**
- `local`: MongoDB `$text` over `MediaItem`, sorted by `{ score: { $meta: "textScore" } }`. Franchises come from `FranchiseHub` `$text` (max 5, page 1 only).
- `external`: TMDB (`/search/movie`, `/search/tv`) and/or RAWG (`/games?search=`), normalised to `MediaSummary`. Cached in `ApiCache` for 24 h, pageSize fixed at 20, max page 5. Rate limit 30/min per session.
- `auto` (default): run local. If `page = 1` and `totalItems < 5`, append external results deduped by `mediaKey` (`meta.externalCount`). `pagination` always describes the local results.
- In offline mode the external step is skipped and the response carries `meta.externalSkipped: true`.

**Media resolution & catalog hydration (cache policy)**
- **Offline-first catalog:** `npm run seed` merges `server/data/seed/media.json` (56 core), `server/data/catalog-expanded.json` (289 expanded), and `server/data/seed/arcade.json` (10 playable Canon Arcade) into **355 unique `MediaItem` documents** (`115` Movies, `115` TV shows, `115` catalog Games + `10` playable Arcade games = `125` Games total), all searchable offline via `$text` and Ask Canon.
- **On-demand hydration** (`server/services/catalogHydrate.js`): checks MongoDB first, then optionally queries TMDB/RAWG (cached in `ApiCache` for 24 h) and upserts the normalized `MediaItem`. Fails closed (`null`) offline, when keys are missing, or under `NODE_ENV=test`.
- Cached and `syncedAt` < 7 days → serve it.
- Stale or missing → fetch upstream (8 s timeout) → validate the shape → upsert → serve.
- Upstream fails with a cached copy → serve it with `isStale: true`.
- Upstream fails with no copy → `503`.
- Arcade items (`source: 'CANON'`, have `playable`) have no upstream record: they are always served from MongoDB and never refreshed.

### 7.6 Logs: `/api/logs` (all auth)

| Method & path | Body / Query | Success | Notes |
|---|---|---|---|
| `GET /export` | `format=json\|csv` (default `json`) | `200` attachment (`application/json; charset=utf-8` or `text/csv; charset=utf-8`), `Content-Disposition: attachment; filename="canon-logs.<ext>"`, `Cache-Control: no-store` | Authenticated user's own logs only (`401` logged out, `400` bad format). CSV enforces strict RFC-4180 quoting and neutralizes spreadsheet formula injection (leading `'` before `=`, `+`, `-`, `@`, `\t`, `\r`) |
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
| `GET /:slug` | `200 { slug, name, description, heroImageUrl, typeCounts, items: [{ order, media: MediaSummary, viewerStatus: Status \| null, ratingAvg: number \| null, ratingCount: number }], progress: Progress \| null }` |

`Progress = { completed, total, percent, byType: { GAME: { completed, total }, MOVIE: {…}, TV: {…} } }`. An item counts as completed when the viewer's log status is `COMPLETED`. `percent = round(100 · completed / total)`.

### 7.10 Leaderboards & health

| Method & path | Query | Success |
|---|---|---|
| `GET /leaderboards` | `mode=trending\|ranked`, `type=ALL\|GAME\|MOVIE\|TV`, `limit` (≤ 100, default 50) | `200 { mode, type, generatedAt, params: { m, priors: { GAME, MOVIE, TV }, halfLifeDays, windowDays, weights }, data: [{ rank, media: MediaSummary, score, components: { bayesian, engagement, recency } }] }` |
| `GET /health` | — | `200 { status: "ok", db: "up"\|"down", offlineMode: boolean }` |

### 7.11 STACKBREAKER bridge (added 2026-12-12)

STACKBREAKER's rules run in a separate C++17 server. Canon builds its own copy from `../dsa-project` (`npm run sync:stackbreaker` → `server/.runtime/stackbreaker/canon-stackbreaker.exe`, statically linked, listening on `127.0.0.1:${STACKBREAKER_PORT}`) and starts it itself; nobody launches it by hand. Canon fronts it so the game page stays same-origin and works under the API's CORS policy. (Updated 2026-12-13: sync + automatic lifecycle.)

| Method & path | Success | Errors |
|---|---|---|
| `GET\|POST /stackbreaker-api/api/*` (not under `/api`) | the C++ server's status, `Content-Type` and body, unchanged (its own `{ ok, state, events, telemetry }` shape) | `404 NOT_FOUND` path outside `/api/[a-z0-9/-]*` (+ simple query) · `405 METHOD_NOT_ALLOWED` · `413 PAYLOAD_TOO_LARGE` (> 100 kB) · `502 UPSTREAM_UNAVAILABLE` (server down or 10 s timeout) |
| `GET /api/arcade/stackbreaker/health` | `200 { ok: true \| false }`: `true` only if the C++ `/api/health` answers `{ ok: true }` within 1 s. Side-effect free: never starts anything. Never errors | — |
| `GET /api/arcade/stackbreaker/health?ensure=1` (used by `/play/stackbreaker`) | `200 { ok: true \| false }`: with auto-start on, starts the backend first if it is down (shared single attempt, ≤ 5 s once the startup sync is done); with auto-start off, the same as the bare check. Never errors | — |

- **Reverse proxy** (`server/routes/stackbreaker.js`, Node `http` only, no new dependency): strips `/stackbreaker-api` and forwards to `http://127.0.0.1:${STACKBREAKER_PORT}`. The host is a constant, never read from the request (no SSRF); dots, `//` and encoded slashes are refused. It is mounted before `requireJson`, the JSON parser and the session, so bodyless game POSTs pass and Canon cookies are never forwarded. Only `Content-Type`/`Accept` go up; only `Content-Type`/`Content-Length`/`Cache-Control` come back (the C++ server's `Access-Control-Allow-Origin: *` is dropped). STACKBREAKER uses plain HTTP JSON, no WebSocket, so there is no `upgrade` handling.
- **Auto-start** (`server/services/stackbreakerProcess.js`, on unless `NODE_ENV=test` or `STACKBREAKER_AUTOSTART=0`): at startup the API runs the sync in the background, then warm-starts the backend; a proxied request that finds no listener (`ECONNREFUSED`) starts it and is replayed once. One in-flight start is shared, so concurrent requests never spawn twice. A server Canon did not start is reused with a warning (it can hide fresh builds); a port held by anything else is reported, never fought over. On `SIGINT`/`SIGTERM`/`SIGHUP`/exit Canon kills only the process tree it spawned (`taskkill /PID … /T /F`).
- **Sync** (`scripts/sync-stackbreaker.mjs`, run by `npm run demo` and at API startup; `--force` rebuilds): fingerprints the DSA frontend and backend sources (path + size + mtime) against `server/.runtime/stackbreaker/.sync-stamp.json`. A changed frontend is built from a scratch copy (API base → `/stackbreaker-api`, Google Fonts → self-hosted `scripts/stackbreaker-fonts/`; the build fails loudly if an expected pattern is gone) with `--base=/arcade/stackbreaker/`, and replaces `client/public/arcade/stackbreaker/` except `LICENSE.txt` (`SOURCE.txt` is regenerated). A changed backend is recompiled with `-static` from a scratch copy whose fixed `PORT` reads `STACKBREAKER_PORT`; compiler errors are printed in full and the stamp is left unchanged. `../dsa-project` is only read. A missing `STACKBREAKER_DIR` is a one-line notice, not an error.
- **Caching:** Vite (dev and preview) sends `Cache-Control: no-store` for `/arcade/stackbreaker/` and its `index.html`, so a sync is never hidden by a cached entry page; the hashed chunks stay cacheable. (Express serves no client files.)
- **Dev:** Vite (`server.proxy` and `preview.proxy`) forwards `/stackbreaker-api` to the API on :5000.
- The game's own client maps a proxy `502` to its `OFFLINE` state (offline banner + health polling).
- Tests use a Node stub upstream on an ephemeral port (`server/tests/api.stackbreaker.test.js`); the real C++ server is never needed.

### 7.12 Emulator slots, local ROMs and cross-origin isolation (added 2026-12-12)

DOOM, Metal Slug, 3rd Strike and Tekken 5: DR run in one self-hosted EmulatorJS page, `/arcade/emulatorjs/player.html?slot=<slug>`; each slot's `/arcade/<slug>/index.html` (its `entryUrl`, like every arcade game) just `location.replace`s to it. Two runtimes: `prboom`, `fbneo`, `pcsx_rearmed` (non-threaded) stay on EmulatorJS 4.2.3 (`EJS_pathtodata = '/arcade/emulatorjs/data/'`); `psp` alone loads an isolated 4.3.0-pre runtime with the newer **threaded** WebGL2 `ppsspp` core (`/arcade/emulatorjs-psp/data/`, both `EJS_pathtodata` and `loader.js`). `EJS_threads` is `true` only for `psp`, which also gets `EJS_defaultOptions` (hardware rendering, native 480x272, software skinning, fast memory, hardware transform, no texture scaling).

| Slot | Core | Files in `server/arcade-roms/`, first match wins | With no file |
|---|---|---|---|
| `doom` | prboom | `DOOM.WAD`, `DOOM1.WAD` | bundled Freedoom: Phase 1 (BSD-3-Clause) |
| `metal-slug` | fbneo (`arcade`) | `mslug.zip` + BIOS `neogeo.zip` | BYO ROM drop-in |
| `sf3-3rd-strike` | fbneo | `sfiii3nr1.zip` (Japan 990512, NO CD), then `ssf2t.zip` (pill "Running Super SF II Turbo fallback") | BYO ROM drop-in |
| `tekken-5-dr` | ppsspp (`psp`), threaded | `tekken5dr.cso`, `tekken5dr.iso`; then `tekken3.chd`/`.pbp`/`.iso` on pcsx_rearmed (pill "Running Tekken 3 (PS1) fallback") | BYO ROM drop-in |

| Method & path | Success | Errors |
|---|---|---|
| `GET /api/arcade/roms/status` | `200 { slots: { [slug]: { variant, file, size } \| null }, bios: { neogeo: boolean } }`, always 200, so a slot with no file never logs a 404 | — |
| `GET\|HEAD /api/arcade/rom/:slug` | the slot's first present file, `application/octet-stream`, `Content-Length`, `Accept-Ranges`/`Range` (206) | `404 NOT_FOUND` unknown slot or no file |
| `GET\|HEAD /api/arcade/bios/:name` | `neogeo` → `neogeo.zip`, same headers | `404 NOT_FOUND` any other name or no file |

- **Allowlist only** (`server/routes/arcadeRoms.js`): `:slug`/`:name` are lookup keys into constant tables (`Object.hasOwn`), never path parts, so traversal (`..%2F`, `secret.txt`, `constructor`) is a JSON 404. Files stream through `res.sendFile` (`fs` streams, Range/HEAD/ETag); nothing buffers, and no body limit or timeout applies to a response, so 700 MB–1.6 GB PSP images stream whole.
- **Extensionless URLs** because IDM grabs `.zip`/`.7z`/`.iso`/`.cso`/`.bin`/`.ogg` URLs on localhost. The player passes the URL straight to EmulatorJS (no JS copy of the file) and supplies the filename the core needs (`mslug.zip`, `tekken5dr.iso`, …), which EmulatorJS otherwise takes from the URL: on 4.2.3 by overriding `getBaseFileName(true)`, on the 4.3.0-pre PSP runtime by streaming the ROM URL into one preallocated buffer under that name (4.3's own downloader builds a Blob of the whole body, which Chrome cannot read back at 1.75 GB). `neogeo.zip` is written next to the game as `/neogeo.zip` via `EJS_externalFiles`. `ppsspp-assets.zip` ships as `.dat` (`EJS_paths` maps it back).
- **Drop-in:** with no local file the player shows a loader card (file picker + drag-and-drop, several files at once so `neogeo.zip` can come with `mslug.zip`); dropped files stay in browser memory. Keyboard and the HTML5 Gamepad API work through EmulatorJS; its bar holds controls and save states.
- **Cache:** 2 GB IndexedDB ceiling so a PSP image can cache: `EJS_CacheLimit = 2147483648` on 4.2.3, `EJS_cacheConfig.cacheMaxSizeMB = 2048` on 4.3.0-pre (`EJS_CacheLimit` is deprecated there; it caches the PSP core and assets, while the ROM streams from Canon on each boot). A one-time migration (`localStorage` flag `canon_psp_runtime_v`) drops 4.2.3's saved Tekken 5 settings and its cached PPSSPP core and ROM before the first 4.3 boot.
- **Cross-origin isolation:** the threaded PSP core needs `SharedArrayBuffer`, so Express (Helmet) and Vite send COOP `same-origin`, COEP `credentialless`, CORP `same-origin`. `credentialless` (not `require-corp`) lets TMDB/RAWG posters keep loading without CORP headers; the `canon.sid` cookie is same-site and unaffected. On `tekken-5-dr`, if `crossOriginIsolated` or WebGL2 is missing the player explains that PSP needs Chrome/Edge on localhost and offers the Tekken 3 PS1 drop-in instead. The pages carry no CSP of their own; Helmet's CSP covers `/api` responses only, so EmulatorJS's blob workers and WASM are not blocked.
- **Why these titles:** Tekken 5: DR on PSP instead of Tekken 4 (no smooth browser PS2 / System 246 WASM core) or Tekken Tag Tournament arcade (MAME 2003-Plus runs it single-threaded and imperfectly). PSP is 1 player vs. CPU; 3rd Strike, Metal Slug and the Tekken 3 fallback support local 2-player.
- **EmulatorJS edits** (listed in its `SOURCE.txt`): its localhost update check and "fetch the core from cdn.emulatorjs.org" failsafe are disabled, so the player makes zero third-party requests.
- Tests use real files in a temp folder (`server/tests/api.arcadeRoms.test.js`).

### 7.13 Ask Canon: local AI discovery (added 2026-12-16)

Natural-language discovery grounded in Canon's own catalog. The LLM is a **local Ollama** daemon called only from `server/services/ollamaClient.js`; the browser never talks to it.

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /api/ai/status` | — | `200 { available, provider: "ollama"\|"fallback", model, canThink, profile: "full"\|"eco", profileReason }`. Never errors (1.5 s probe of `/api/tags`; `available` only if the configured model is installed) | — |
| `POST /api/ai/discover` | `{ query: 3–240 chars, medium?: "ALL"\|"GAME"\|"MOVIE"\|"TV", playableOnly?: boolean, matchTaste?: boolean, limit?: 1–12 (default 6) }` | `200 { source: "ollama"\|"fallback", model, cached, summary, results: AiPick[] }` | `400 BAD_REQUEST` (`details.fields`) · `415` · `429 RATE_LIMITED` (20/min) |

`AiPick` = `MediaSummary` + `{ playSlug: string\|null, reason: string ≤ 200, matchTag: string ≤ 32 }`. Cards link to `/media/:mediaKey` and, when `playSlug` is set, `/play/:playSlug`. `matchTaste` is ignored when logged out.

- **Intent first (`aiIntent.js`, added 2026-12-27).** Before retrieval the request is split into: *exclusions* ("not X", "no X", "without X", "except X", "excluding X", "anything but X", "make sure it is not X", "don't include X"), *references* ("like X", "similar to X", "vibe of X") and the rest. Names are recognised against the catalog's titles and franchise hubs. An excluded title, a whole franchise when the hub is named, a genre, a medium or a theme word is a hard rule at every stage: retrieval, tools, prompt, model picks, online bonus and fallback. Filler and medium words around a name are not part of it ("an actual halo game", "the Halo series"), and a short form finds its titles ("gta"). When `medium` is `ALL`, the medium the viewer *asks for* applies ("games similar to…"); one that only describes the reference or the exclusion ("the Halo **series**", "not a Halo **game**") does not.
- **References (`aiSimilar.js`).** "Like X" looks X up and reads what it is about (themes found in the synopses, plus genres; RAWG has no Horror genre). Candidates are the titles sharing those themes, rarest themes first; X itself is never returned, and its series comes last. Its name is never used as search words.
- **Stage 1, retrieval (MongoDB only).** The rest of the query is tokenised and expanded through a local mood map (cozy, mind-bending, plot twist, dark, short, fast, sci-fi, horror, retro, co-op, …) into search terms and catalog genres. Candidates (≤ 30) are merged in order from the `media_text` `$text` search, a genre match, then a top-rated slice, so a vague query still gets a sensible pool. `medium` and `playableOnly` filter every step.
- **Taste mode** (`matchTaste` + session): the viewer's logs rated ≥ 8 (4★) become up to 5 anchors (title + genres), and items they marked `COMPLETED` are excluded unless the query asks to rewatch/replay.
- **Stage 2, rerank (Ollama).** Compact candidates (`slug` = mediaKey, title, medium, year, ≤ 3 genres, playable, one-sentence synopsis ≤ 160 chars) and the anchors go to `/api/chat` with `stream: false`, `think: false` (retried once without it if Ollama answers 400 about `think`), `format` = a JSON Schema whose `slug` is an enum of the candidate keys, `keep_alive: "10m"`, `temperature: 0.3`, `num_ctx: 4096`, `OLLAMA_TIMEOUT_MS` (default 25 s).
- **Grounding.** Model output is untrusted: picks are kept only if their slug is in the candidate map, deduplicated, hydrated from MongoDB, and `reason`/`matchTag` are trimmed to plain text. A model answer is never padded: it may hold fewer picks than `limit`. With fewer than two valid picks (when at least two candidates exist) it counts as failed and the fallback answers.
- **Online bonus.** Only when Stage 1 found < 3 text matches and the server is not offline (TMDB/RAWG keys set): the model may name ≤ 3 real titles, resolved through `catalogHydrate.hydrateByTitle` (never in tests).
- **Fallback.** Ollama down, slow, disabled or returning invalid JSON → the Stage 1 pool is scored locally (term, mood, genre, taste and rating overlap) with a one-line reason each, and the response is still `200` with `source: "fallback"`.
- **Cache.** Ollama answers are stored in `ApiCache` under `ai:v3:discover:<sha1>` of (normalised query, medium, playableOnly, taste hash or `anon`) and served for 15 min (`cached: true`). Fallback answers are cheap and never cached.
- **SSRF pinning.** `OLLAMA_URL` must be `http(s)://` on `127.0.0.1`, `localhost` or `[::1]` with no credentials; anything else fails config validation at startup. Only the URL origin is used. Under `NODE_ENV=test` Ollama is off unless a test sets `OLLAMA_URL` to its local stub.

#### 7.13.1 Streamed answers, Deep Think and Head-to-Head (added 2026-12-26)

The Ask Canon page uses these two endpoints. `/api/ai/discover` keeps its contract for other callers.

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `POST /api/ai/ask` | the `/discover` body + `{ mode?: "fast"\|"deep" (default "fast"), previous?: { query, keys: mediaKey[] } }` | `200 text/event-stream`: `meta`, `step`*, `thinking`*, `pick`*, `notice`?, `result` | `400` · `415` · `429` as JSON, before the stream opens |
| `POST /api/ai/compare` | `{ keys: 2–3 different mediaKeys, occasion?: ≤ 240 chars, mode? }` | `200 text/event-stream`: `meta`, `facts`, `thinking`*, `verdict` | `400` · `404 NOT_FOUND` · `415` · `429` as JSON |

- **Events.** `meta { source, model, profile, profileReason, mode, canThink }` · `step { tool, label, count, by: "canon"\|"model" }` · `thinking { text }` (a delta) · `pick: AiPick` (as soon as that array item is complete in the streamed JSON) · `result { source, model, cached, mode, summary, results: AiPick[], followUps: string[3] }` · `facts { titles }` (length, rating, review counts and shared genres, from MongoDB only) · `verdict { source, model, winner: mediaKey, headline, verdicts: { slug, bestFor, watchOut }[] }`. `result` is the authority: the client replaces its streamed picks with it.
- **Deep Think.** (1) The model reasons with `think: true` inside a token budget and may call two read-only tools on the catalog, `search_catalog(words, genres, medium, max_hours)` and `similar_to(title)`. Tool arguments are untrusted: they are coerced, bounded and can only narrow the user's own filters. The effective medium and the exclusions apply to every tool result even when the model leaves them out; rows that match nothing it asked for are not returned, and for "like X" only titles that share X's themes or genres are. If the budget ends before a tool call, one short `think: false` turn asks for the call alone. (2) The answer is a separate `think: false` call with a JSON Schema `format`, so reasoning can never leak into the cards.
- **Grounding** is the same as `/discover`, plus: a reason that rejects its own title, names another candidate repeats another title's plot, or claims a fact from the request that only other candidates have, is replaced by the deterministic reason. Comparing a pick to the reference title ("Like Resident Evil, …") is allowed; presenting it as that title is not. "Like X" never returns X.
- **Follow-ups.** `previous` carries the earlier question and the keys already shown, so "darker than that" keeps the mood and does not repeat titles. A medium named in the follow-up ("but a game") wins.
- **Power profiles.** `full` uses `OLLAMA_MODEL`; `eco` uses `OLLAMA_ECO_MODEL` with a smaller pool and thinking budget. With `OLLAMA_PROFILE=auto`, `eco` is chosen on battery, when free GPU memory cannot hold the main model, or for 5 minutes after the main model answered below 9 tokens/s.
- **Timeouts.** `OLLAMA_TIMEOUT_MS` bounds the wait for the first token, then 15 s of silence ends the call. Any failure sends `notice` and a Smart Match `result`; the stream still ends normally. Closing the page aborts generation.
- **Models.** `npm run ai:setup` builds `canon-qwen3:8b` from the installed `huihui_ai/qwen3-abliterated:8b` (same weights, with Qwen3's prompt renderer and parser declared; without them Ollama reports `completion` only and rejects `think` and `tools`). A model without `thinking` answers in fast mode.
- **Daemon.** On start Canon launches `ollama serve` if nothing answers on `OLLAMA_URL`, and stops only the process it started. `OLLAMA_AUTOSTART=0` turns this off.

#### 7.13.2 Franchise guide: "Where should I start?" (added 2026-12-27)

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `POST /api/ai/franchise-guide/:slug` | `{ focus?: "all"\|"game"\|"movie"\|"tv" (default "all") }` | `200 { slug, name, focus, source: "ollama"\|"fallback", model, cached, tagline, steps: GuideStep[], comingNext: MediaSummary\|null }` | `400` · `404 NOT_FOUND` · `415` · `429` (shares the 20/min AI limit) |

`GuideStep = { stage: "Start Here"|"Next Essential"|"Deep Cut", mediaKey, why, tip, media: MediaSummary }`. There are three steps, or fewer when the hub has fewer released titles for that focus (`[]` when none).

- **Roster.** Only the hub's released titles can be steps, best entry points first and 24 at most. Upcoming ones appear only as `comingNext`, which comes from MongoDB, never from the model.
- **Grounding.** The JSON Schema limits `mediaKey` to the roster. An unknown, repeated or missing key rejects the whole answer. A `why` or `tip` is replaced by the deterministic text when it is empty, copies the synopsis, quotes a year other than the title's own, calls a later title "the first game", or (`why`) describes another title of the hub.
- **Fallback.** Ollama off, slow or ungrounded → `200` with `source: "fallback"`: best community rating first (earliest release breaks ties), the next best, then the best title in a medium not used yet. Never cached.
- **Cache.** Model answers live in `ApiCache` for 24 h under `ai:v2:guide:<sha1>` of (slug, focus, model, roster), so a new or newly released title makes a new guide.

#### 7.13.3 Voice input (added 2026-12-27)

The Ask Canon box offers a microphone when the browser has `SpeechRecognition`. The words stream into the box; a finished sentence is submitted, pressing stop leaves it for editing. Recognition is done by the browser (Chrome and Edge send the audio to their own speech service), so Canon never receives audio, and nothing is recorded until the button is pressed. Without support the button is not rendered.

#### 7.13.4 Co-Op Matcher & Profile Taste DNA (added 2026-12-26)

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /api/users/directory` | — | `200 { data: [{ username, displayName, avatarUrl, logCount }] }` (public fields only, sorted by `logCount` desc) | — |
| `POST /api/ai/coop-match` | `{ userA, userB, medium?: "all"\|"game"\|"movie"\|"tv"\|"playable", mood?: ≤ 200 chars }` | `200 { userA, userB, medium, mood, source: "ollama"\|"fallback", model, cached, sharedGenres, compatibilityNote, picks: [{ mediaKey, matchScore, whyBoth, forUserA, forUserB, playSlug, media }] }` | `400` · `404 NOT_FOUND` · `415` · `429` |
| `POST /api/ai/taste-dna/:username` | — | `200 { username, displayName, source: "ollama"\|"fallback", model, cached, radar: [{ key, label, score } × 6], stats, archetype, subtitle, signatureTraits: string[3], hiddenPattern, backlogRoast }` | `404 NOT_FOUND` · `429` |

- **Co-Op Matcher (`/coop`):** Hard-excludes every title marked `COMPLETED` by either user, pulls 24–30 medium-matched candidates scored by dual genre overlap + mood, reranks via `ollamaClient.chatStructured()` with strict candidate `mediaKey` grounding, caches under `ai:coop:v1:` (15 min), and falls back deterministically (`200`, `source: "fallback"`) when Ollama is offline. Includes a 1v1 Quick Bracket tiebreaker on `/coop`.
- **Taste DNA (Profile):** Computes a deterministic 6-axis `0–100` radar chart from real user logs, generates a grounded critic persona via `ollamaClient.chatStructured()`, caches under `ai:dna:v1:` keyed by `(username, logCount, latestUpdatedAt, model)`, falls back deterministically offline, and feeds the decoded `archetype` badge into `tasteCardCanvas.js`.

### 7.15 Galaxy graph feed (added 2026-12-26)

| Method & path | Success |
|---|---|
| `GET /api/galaxy` | `200 { franchises: [{ slug, name, description, entryCount, mediaKeys }], items: [{ mediaKey, title, type, year, genres, rating, posterUrl, playSlug, upcoming }], userLoggedKeys: string[] }` (public catalog fields + authenticated viewer's logged `mediaKey`s; zero internal `_id`s or secrets) |

**The `/galaxy` page** (native 2D canvas, no graph library):

- **Layout** (`client/src/utils/galaxyLayout.js`, pure): franchise suns on a golden-angle spiral around the Canon Arcade core, their titles in orbit, standalone titles in outer genre nebulae. Clusters are packed once at load, so they never overlap. Each title also gets up to 6 "shared vibe" neighbours from other franchises (rarity-weighted genre overlap, then medium and year).
- **Physics** (`client/src/utils/galaxyEngine.js`): springs to each orbit slot plus grid-based collision, so a frame is O(n). Dragging a star tugs its sun and its neighbours, and everything springs back on release.
- **Labels:** franchise names always show; title names fade in on hover, on selection or when zoomed in.
- **Keyboard and screen readers:** the search box is a `combobox` over every star. With an empty query it lists the whole filtered catalog, so nothing needs the canvas.
- **Reduced motion:** a slow, small drift only. No pulsing, parallax, pan inertia or camera flight (the camera cuts).
- **Sound hook:** `window` receives `CustomEvent('canon:sfx', { detail: { type: 'starPluck', pitch, source } })`. `pitch` is in Hz (A minor pentatonic, 110–1760: suns low, arcade titles in the middle, other stars high) and `source` is `'hover' | 'click' | 'warp'`.

### 7.14 Live events and system status (added 2026-12-16)

| Method & path | Success | Errors |
|---|---|---|
| `GET /api/events/stream` | `200 text/event-stream` (`Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, `X-Accel-Buffering: no`). First frame `event: connected` `{ clients }`, then the public events below; a `: ping` comment every 25 s | `503 STREAM_LIMIT` when 50 streams are already open |
| `GET /api/events/recent` | `200 { data: ActivityItem[] }`: the newest saved logs (`?limit=` 1–10, default 5), each in the `log:saved` payload shape below. Read-only, public, not paginated | `400 BAD_REQUEST` for a non-integer or out-of-range `limit` |
| `GET /api/system/status` | `200 { uptimeSeconds, nodeVersion, database: { connected, counts: { mediaTotal, movies, tv, games, playableArcade, logs, franchises, users, cacheEntries } \| null }, cache: { hits, misses, hitRate: number \| null }, ai: { available, provider: "ollama"\|"fallback", model }, stackbreaker: { online }, realtime: { sseClients } }`. Never errors, answers within ~2 s | — |

**Events** (`server/services/eventBus.js`, in-memory, one process). Payloads are built from an allowlist: never an email, password hash, session ID, note or ObjectId other than the ones listed.

| Event | When | Payload |
|---|---|---|
| `log:saved` | every successful `PUT /api/logs/:mediaKey` (including the arcade "Finish & Log Session") | `ActivityItem = { id, username, displayName, mediaSlug /* mediaKey */, mediaTitle, medium: MediaType, posterUrl: string \| null, status, rating, updatedAt }` |
| `log:liked` | a `PUT`/`DELETE /api/reviews/:id/like` that changed the like set (idempotent repeats publish nothing) | `{ logId /* the review author's log of that item, or null */, reviewId, likesCount }` |

- The browser opens `new EventSource('/api/events/stream')` same-origin; Vite (dev and preview) proxies `/api/events` to :5000 unbuffered. `useLiveEvents` closes it on unmount and degrades silently (a "Live" dot only while connected; retries every 30 s once the browser gives up).
- Home shows a **Live activity** strip: it starts with `GET /api/events/recent` (added 2026-12-16 so the strip never opens empty), then incoming `log:saved` items are prepended (deduplicated by log `id` + `updatedAt`, newest 8 kept) and `log:liked` updates like counts in place; the media page updates review like counts in place.
- Heartbeat timer is `unref()`d. `closeAll()` ends every stream on server shutdown and in test teardown.
- **Status probes** run in parallel: collection counts (skipped, `counts: null`, when MongoDB is not connected; each count bounded by `maxTimeMS`), `checkOllamaHealth()` (1.5 s), and the side-effect-free STACKBREAKER ping (1 s; never `ensureRunning`). `cache` counts `ApiCache` lookups (hit = fresh entry found) since the process started; `hitRate` is `null` before the first lookup.
- `/status` page: tiles for MongoDB, ApiCache, Local Ollama AI, STACKBREAKER C++ proxy, SSE live stream and the browser runtime (`crossOriginIsolated`, WebGL2, `navigator.onLine`), plus Refresh. Linked from the footer.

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
npm run demo                      # live demo / QA: sync STACKBREAKER from ../dsa-project, then server :5000 (plain node, no watcher; warm-starts the STACKBREAKER backend) + client :5173. Restart by hand after server edits
npm run sync:stackbreaker [-- --force]  # rebuild Canon's STACKBREAKER frontend/backend copies if ../dsa-project changed (§7.11)
npm run seed                      # OFFLINE: wipes + loads server/data/seed/{media,franchises}.json, demo users + seeded-PRNG activity, fallback signals
npm run seed:snapshot             # ONLINE, dev-only: refreshes seed JSON from TMDB/RAWG (commit the result)
npm run catalog:expand            # ONLINE, dev-only: expands server/data/catalog-expanded.json from TMDB/RAWG (commit the result)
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
| `STACKBREAKER_PORT` | optional, default `8080`. Where Canon's synced backend listens and the §7.11 proxy and health check look (the unsynced `../dsa-project` binary only serves 8080). 1–65535, validated at startup |
| `STACKBREAKER_DIR` | optional. The STACKBREAKER project, default `../dsa-project` (`D:\Workspace\dsa-project`). Missing → the sync is skipped with a notice |
| `STACKBREAKER_AUTOSTART` | optional. `0` turns off the API's background sync and backend auto-start (`/play/stackbreaker` then shows its offline card unless a server is already running). Always off when `NODE_ENV=test` |
| `OLLAMA_URL` | optional, default `http://127.0.0.1:11434` (off in `NODE_ENV=test`). Pinned to loopback (`127.0.0.1`, `localhost`, `[::1]`) with no credentials (SSRF guard) |
| `OLLAMA_MODEL` | optional, default `qwen3:8b`. Local Ollama model used by Ask Canon (§7.13) |
| `OLLAMA_ECO_MODEL` | optional, default `qwen3:1.7b`. Small model for the `eco` profile (§7.13.1) |
| `OLLAMA_PROFILE` | optional, `auto` (default), `full` or `eco` (§7.13.1) |
| `OLLAMA_AUTOSTART` | optional. `0` stops Canon from launching `ollama serve` |
| `OLLAMA_TIMEOUT_MS` | optional, default `25000` (100–120000 ms). Ask Canon timeout before falling back deterministically |

---

## 10. Project structure

```
web-project/
├─ CLAUDE.md · package.json (workspaces + root scripts) · .gitignore · .env.example
├─ docs/            SPEC.md · CONSTRAINTS.md · SCHEMA.md · qa/ (375px screenshots, a11y reports)
├─ scripts/         sync-stackbreaker.mjs (§7.11 sync) · stackbreaker-fonts/ (self-hosted OFL fonts for that build)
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
   ├─ routes/           auth.js · users.js · media.js · logs.js · reviews.js · lists.js · franchises.js · leaderboards.js · stackbreaker.js (§7.11 proxy + health ping) · arcadeRoms.js (§7.12 ROM status + streams)
   ├─ services/         upstream.js (TMDB + RAWG fetch/normalise) · mediaResolver.js · rankingEngine.js · compatibility.js · queries.js (DB aggregations) · stackbreakerProcess.js (§7.11 backend lifecycle)
   │  └─ scraper/       robots.js · parse.js (feed/article/Wikipedia parsers) · matcher.js · crawler.js (polite fetch + run)
   ├─ models/           User · MediaItem · LogEntry · Review · CustomList · FranchiseHub · ScrapedSignal · ApiCache
   ├─ middleware/       requireAuth · errorHandler (incl. requireJson)
   ├─ scripts/          seed.js · snapshot.js · scrape.js · floor-guard.js
   ├─ .runtime/         git-ignored: stackbreaker/ (canon-stackbreaker.exe + .sync-stamp.json)
   ├─ arcade-roms/      git-ignored local ROMs/discs for the emulator slots (README.txt lists the filenames)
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
