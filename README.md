<div align="center">

# Canon

**A full-stack media logging and discovery platform for games, movies, and TV shows—featuring local Ollama AI, an interactive Constellation Universe graph, live SSE activity feeds, and an integrated web arcade.**

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A522-339933?style=flat-square&logo=nodedotjs&logoColor=white)](server/package.json)
[![Express 5](https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white)](server/app.js)
[![React 19](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)](client/package.json)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=flat-square&logo=mongodb&logoColor=white)](docs/SCHEMA.md)
[![Ollama](https://img.shields.io/badge/Local_AI-Ollama-111827?style=flat-square)](server/routes/ai.js)
[![Tests](https://img.shields.io/badge/Vitest-313_passing-16a34a?style=flat-square)](server/tests/)

[Overview](#overview) · [Key Features](#key-features) · [Architecture](#architecture) · [Quick Start](#quick-start) · [Scripts](#scripts-and-verification) · [Project Structure](#project-structure)

</div>

## Overview

Canon unifies games, films, and TV series inside one library built with plain ESM JavaScript across two npm workspaces (`client/` and `server/`) and a shared validation module (`shared/validation.js`). It pairs session-backed MongoDB persistence and server-side TMDB/RAWG caching with a private local Ollama AI assistant, a custom HTML5 Canvas universe graph, native Server-Sent Events live feeds, and a browser-based retro/indie arcade—all runnable completely offline out of the box.

## Key Features

- **Type-Aware Media Logging & 25 Cross-Media Franchise Hubs:** Mongoose discriminators adapt statuses and progress fields to each medium (`Game`, `Movie`, `Tv`), while curated franchise hubs unify games, films, and series in release order with live per-viewer completion bars.
- **Ask Canon — Local Ollama AI Suite (`/explore`, `/coop`, `/profile/:username`):** Runs privately on local [Ollama](https://ollama.com) models with zero cloud leakage and automatic GPU/battery profile switching (`auto | full | eco` between `canon-qwen3:8b` and `qwen3:1.7b`), plus a deterministic Smart Match fallback when Ollama is offline:
  - **Fast & Deep Think Discovery:** Streams live model reasoning and read-only MongoDB catalog tool calls over SSE.
  - **Head-to-Head Comparisons & Franchise Guides:** Compares 2–3 titles or generates tailored entry orders for any universe.
  - **Co-Op Matcher (`/coop`):** Matches two Canon users' libraries to recommend shared picks with an interactive tie-breaker bracket.
  - **AI Taste DNA Radar:** Synthesizes a user's cross-media ratings and genres into a visual radar profile and shareable canvas card.
- **Canon Constellation Canvas (`/galaxy`):** Interactive 2D HTML5 Canvas universe graph (`galaxyEngine.js`, `galaxyLayout.js`, `galaxyRender.js`, `galaxyCamera.js`) rendering franchises, cross-media clusters, ratings, and your logged footprint from `GET /api/galaxy`.
- **Real-Time SSE Activity Stream & Live Telemetry:** Native Express Server-Sent Events (`GET /api/events/stream`) push live log/review activity across connected browsers (with a 50-client cap) alongside a `/status` system health page.
- **Bayesian Leaderboards, Taste Compatibility & Polite Critic Crawler:** Unit-tested Bayesian weighted ranking and recency-decayed trending (`rankingEngine.js`), statistical taste compatibility (`compatibility.js`), and a standalone RFC 9309 `robots.txt`-compliant CLI RSS crawler (`npm run scrape`).
- **Modern Web Platform Polish:** Procedural Web Audio console soundscape (`soundEngine.js` with mute toggle), View Transitions API poster morphing (`viewTransition.js`), Document Picture-in-Picture mini widgets (`useDocumentPiP.js`), Recharts profile analytics, and a `Ctrl+K` Command Palette.
- **Integrated Web Arcade (`/arcade`, `/play/:slug`):** Includes open-source HTML5 games, bundled Freedoom Phase 1, an optional live proxy bridge to the C++ STACKBREAKER server (`/stackbreaker-api`), and BYO-ROM EmulatorJS slots (PrBoom, FBNeo, PPSSPP/PCSX-ReARMed).
  > **Note on ROMs:** No copyrighted game ROMs, BIOS files, or disc images are included in this repository. Users who want to play the EmulatorJS slots must supply their own legally obtained files locally in `server/arcade-roms/` (git-ignored) or load them via in-browser drag-and-drop. See [`server/arcade-roms/README.txt`](server/arcade-roms/README.txt).

## Architecture

```mermaid
flowchart TB
    Browser["React 19 + Vite 8 + Tailwind 4<br/>(Constellation Canvas · Recharts · Web Audio · Doc PiP · Arcade)"]
    Shared["shared/validation.js<br/>(Shared Rules & Limits)"]
    API["Express 5 REST & SSE API<br/>(server/app.js)"]
    Mongo[("MongoDB / Mongoose 9<br/>(8 Collections + connect-mongo sessions)")]
    Ollama["Local Ollama Server<br/>(Fast · Deep Think · Co-Op · Taste DNA)"]
    Upstream["TMDB v3 & RAWG APIs<br/>(Optional Server-Side Proxy)"]
    Scraper["CLI RSS Crawler<br/>(npm run scrape · RFC 9309)"]

    Browser <-->|"JSON + SSE + canon.sid cookie"| API
    Shared -.-> Browser
    Shared -.-> API
    API <--> Mongo
    API <-->|"Loopback SSE / Tool Calls"| Ollama
    API -->|"Cache miss / stale > 7d"| Upstream
    Scraper -->|"2s delay + Cheerio"| Mongo
```

### Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS 4, React Router 8, Motion 15, Recharts 3 |
| Interactive & Browser APIs | HTML5 Canvas (Constellation Graph), Web Audio API, View Transitions API, Document PiP, EmulatorJS |
| Backend | Node.js ≥22 (ESM), Express 5, Helmet (COOP/COEP), `express-session` + `connect-mongo`, `express-rate-limit` |
| Database | MongoDB + Mongoose 9 (8 strict-mode collections with discriminators & TTL/text indexes) |
| Local AI & Crawler | Ollama HTTP streaming API (`qwen3`), Cheerio + RFC 9309 `robots.txt` CLI crawler |
| Quality Gate | ESLint 9/10, Vitest 5 + Supertest (27 suites, 313 tests, ~97.6% line coverage) |

<details>
<summary>REST & SSE API Overview (under <code>/api</code>)</summary>

| Domain | Endpoints |
|---|---|
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Users & Stats | `GET /api/users/:username`, `PATCH /api/users/me`, `GET /api/users/:username/{logs,reviews,lists,stats,compare}` |
| Media & Reviews | `GET /api/media/search`, `GET /api/media/:mediaKey`, `GET /api/media/:mediaKey/{reviews,signals}`, `POST /api/media/:mediaKey/reviews`, `PATCH/DELETE /api/reviews/:id`, `PUT/DELETE /api/reviews/:id/like` |
| Logs & Lists | `PUT/DELETE /api/logs/:mediaKey`, `GET/POST /api/lists`, `GET/PATCH/DELETE /api/lists/:id` |
| Hubs, Galaxy & Ranks | `GET /api/franchises`, `GET /api/franchises/:slug`, `GET /api/galaxy`, `GET /api/leaderboards` |
| Local AI | `GET /api/ai/status`, `POST /api/ai/{discover,ask,compare,coop-match}`, `POST /api/ai/franchise-guide/:slug`, `POST /api/ai/taste-dna/:username` |
| Live Events & Arcade | `GET /api/events/stream`, `GET /api/events/recent`, `GET /api/arcade/roms/status`, `GET /api/arcade/rom/:slug`, `GET /api/arcade/bios/:name`, `GET /api/health`, `GET /api/system/status` |

Full contracts and schemas live in [`docs/SPEC.md`](docs/SPEC.md) and [`docs/SCHEMA.md`](docs/SCHEMA.md).

</details>

## Quick Start

### Prerequisites

- Node.js 22+ (uses native `fetch` and `--env-file-if-exists`)
- Local MongoDB running on `mongodb://127.0.0.1:27017`
- Optional: [Ollama](https://ollama.com) for local AI features, and TMDB/RAWG API keys for live external search

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy [`server/.env.example`](server/.env.example) to `server/.env` and generate a random 32+ character `SESSION_SECRET`:

```bash
cp server/.env.example server/.env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Paste the secret into `SESSION_SECRET` in `server/.env`. Leave `TMDB_API_KEY` and `RAWG_API_KEY` blank (or set `OFFLINE_MODE=true`) to run completely offline.

### 3. Seed the database

```bash
npm run seed
```

Seeds MongoDB offline with the demo catalog, franchise hubs, fallback critic signals, and 6 demo users (`demo`, `mira`, `theo`, `june`, `kai`, `ravi`; default password `canon-demo-2026`, overridable via `DEMO_PASSWORD`).

### 4. Optional: Prepare local Ollama models

```bash
ollama pull huihui_ai/qwen3-abliterated:8b
ollama pull qwen3:1.7b
npm run ai:setup
```

### 5. Run the app

```bash
# Development mode (Express with --watch + Vite dev server)
npm run dev

# Demo / QA mode (Express without --watch + Vite dev server)
npm run demo
```

- Web app: `http://localhost:5173`
- API health check: `http://localhost:5000/api/health`

## Scripts and Verification

| Command | Description |
|---|---|
| `npm run dev` | Runs Express API (`:5000`, watch mode) and Vite (`:5173`) concurrently |
| `npm run demo` | Syncs optional STACKBREAKER bundle and runs Express + Vite without watch restarts |
| `npm run seed` | Resets and seeds MongoDB offline |
| `npm run ai:setup` | Creates/verifies the custom Ollama Modelfile for Ask Canon |
| `npm run scrape` | Runs the polite CLI RSS critic crawler (`--dry-run`, `--sources`, `--no-wikipedia`) |
| `npm test` | Runs Vitest + Supertest suites against `MONGO_URI_TEST` |
| `npm run lint` | Runs ESLint across `client/`, `server/`, and `shared/` |
| `npm run check` | Full quality gate: client lint, server lint, `floor-guard.js`, and Vitest with coverage |
| `npm run build && npm start` | Builds `client/dist` and serves production assets from Express on `:5000` |

## Project Structure

```text
canon/
├── client/               # React 19 + Vite 8 + Tailwind 4 app (Constellation Canvas, Arcade, Recharts, Web Audio)
├── server/
│   ├── routes/           # Express 5 routers (auth, users, media, logs, reviews, lists, franchises, galaxy, ai, events, arcade)
│   ├── services/         # AI services, rankingEngine, compatibility, eventBus, upstream proxy, and scraper/
│   ├── models/           # 8 Mongoose schemas with discriminators & strict validation
│   ├── arcade-roms/      # Git-ignored local folder for user-supplied ROMs/BIOS (contains README.txt only)
│   ├── data/             # Offline seed catalog, franchise definitions, and fallback critic excerpts
│   ├── scripts/          # seed.js, snapshot.js, scrape.js, floor-guard.js
│   ├── tests/            # 27 Vitest + Supertest suites (313 tests)
│   └── .env.example      # Environment variable template
├── shared/
│   └── validation.js     # Shared validation rules, limits, and media status definitions
├── scripts/              # AI Modelfile setup, catalog expansion, and STACKBREAKER sync helpers
└── docs/                 # SPEC.md, SCHEMA.md, CONSTRAINTS.md
```

## Attribution

Movie and TV metadata and artwork are provided by [TMDB](https://www.themoviedb.org/) (this product uses the TMDB API but is not endorsed or certified by TMDB). Game metadata and artwork are provided by [RAWG](https://rawg.io/). Critic excerpts link to their source publications, and Wikipedia fallback summaries are attributed under CC BY-SA 4.0.
