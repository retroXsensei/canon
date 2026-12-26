# Constraints: Canon

Last reviewed: 2026-12-16 · Status: **approved (Phase 0 locked 2026-12-09)**

> **How these defaults were set.** The constraint-driven-development interview was answered from your brief, plus the skill's defaults where the brief was silent:
> - Floor + listed dimensions **block**.
> - The project is greenfield, so the numbers are set up front instead of being measured from existing code.
> - The task-end check budget is ≤ 90 s.
>
> Override any of these in review.
>
> **Rule for agents:** read this file before writing code, and never weaken it to make a change pass. Tightening a rule is fine silently. Loosening one needs the user's explicit approval in a separate commit.

---

## Floor (always enforced, from Phase 1)

- No new suppressions: `eslint-disable`, `@ts-ignore`, `istanbul ignore`, `c8 ignore`
- No unimplemented stubs: `throw new Error('Not implemented')`, empty `catch {}`, or a `TODO` where an implementation belongs
- No skipped or deleted tests (`.skip`, `.only`, removed `it(`) unless the commit message gives a reason
- No secrets in source: API keys, `SESSION_SECRET` and Mongo URLs with credentials live only in `server/.env` (git-ignored)
- No `console.log` in committed server/client code (use `console.error` in `errorHandler` only)
- This file isn't weakened in the same commit as a feature

Checked by `server/scripts/floor-guard.js`, a grep over the files changed in `git diff` (all source files while the project has no git repo yet), adapted from the constraint-driven-development `floor-guard` reference, run inside `npm run check`.

**Vendored games (approved by the user 2026-12-10; the 10-game roster of 2026-12-12).** `client/public/arcade/**` holds third-party open-source games, the self-hosted EmulatorJS 4.2.3 runtime (GPL-3.0, 4 cores) with Freedoom: Phase 1 (BSD-3-Clause), plus the compiled build of our own STACKBREAKER (`../dsa-project`), unmodified except for the edits listed in each `SOURCE.txt` (Canon Arcade). Every game folder keeps its licence file and makes **zero third-party requests**: CDN scripts and web fonts are vendored locally. A game is only vendored if its licence allows redistribution (BounceBack was rejected on 2026-12-12 for an all-rights-reserved LICENSE). **No commercial ROM, disc image or BIOS is ever downloaded, bundled or committed:** those slots load the user's own files from the git-ignored `server/arcade-roms/` or a browser drop-in, and nothing there is copied into `client/dist/`. Static asset URLs avoid `.ogg`/`.bin`/`.zip`/`.7z`/`.iso`/`.cso` (IDM intercepts them on localhost); rename to `.dat` and note it in `SOURCE.txt`. They are excluded from ESLint and from floor-guard's code-style rules (suppressions, stubs, `console.log`), but the **secret scan still runs on them**. Canon's own code gets no such exemption.

---

## Non-negotiable engineering rules

### R1. HTML5 + custom form validation (every form)

1. Inputs carry real HTML5 constraints: `type="email"`, `required`, `minLength`/`maxLength`, `pattern`, `min`/`max`/`step`, `autocomplete`.
2. The `<form noValidate>` is driven by a `useFormValidation` hook. It reads the **Constraint Validation API** (`input.validity`), then runs the custom rules from `shared/validation.js` (e.g. "username taken" from the server, `finishedOn ≥ startedOn`, episode ≤ season length).
3. **Error display:**
   - Each field shows its error text in an element linked by `aria-describedby`, with `aria-invalid="true"`.
   - Errors appear on blur and on submit, not on every keystroke.
   - On a failed submit, focus moves to the first invalid field.
4. **Server-side.** The server re-validates everything. A `422` `details.fields` maps straight back onto the same form fields.
5. **Single source.** Messages and limits are defined once in `shared/validation.js`. Client and server import the same module, and nothing is duplicated.

### R2. Responsive down to 375 px

1. Mobile-first Tailwind. Verified at **375, 768 and 1280 px** on every route.
2. At 375 × 812 there's no horizontal scrolling: `document.documentElement.scrollWidth <= 375` on every route.
3. Tap targets are ≥ 44 × 44 px. Text is never below 14 px, and inputs are ≥ 16 px (prevents iOS zoom).
4. Every interaction (list reordering, modals, rating input, charts) works with touch and keyboard. Nothing is hover-only.

### R3. Zero broken posters

1. **Only `<Poster>` renders media images, and only `<Avatar>` renders user images.** ESLint `react/forbid-elements` bans a raw `<img>` everywhere else.
2. `<Poster>` has these guarantees:
   - a fixed aspect ratio (2:3, `object-cover`, which also crops RAWG landscape art) so there's no layout shift
   - `loading="lazy"` + explicit width/height
   - `onError` **and** `src == null` both render a local fallback: an inline SVG with the title initials and a type-coloured background, so no network is needed
   - meaningful `alt` (`"{title} poster"`)
3. Upstream normalisers convert empty or non-`https` image URLs to `null`, never `""`.
4. The demo walkthrough at the end of each phase includes a pass with the network throttled to offline. Every poster slot must show either the image or the fallback.

### R4. Offline-safe seed

1. `npm run seed` reads only committed JSON under `server/data/`.
2. It replaces `globalThis.fetch` with a function that throws at startup, so any network call fails the seed loudly.
3. It is idempotent: running it twice gives the same counts.
4. With `OFFLINE_MODE=true`, or with the API keys missing, the server never calls TMDB, RAWG or Wikipedia. Features degrade to cached data with a visible notice, and never to a blank screen or an unhandled error.
5. Only `npm run seed:snapshot` touches the network to build seed data. It's dev-only, and its output is committed.
6. The offline catalog merges `seed/media.json`, `catalog-expanded.json`, and `seed/arcade.json` into 355 unique titles (`115` Movies, `115` TV shows, `115` catalog Games + `10` playable Arcade games). On-demand TMDB/RAWG hydration (`catalogHydrate.js`) checks MongoDB and `ApiCache` first and fails closed (`null`) offline, without keys, or under `NODE_ENV=test`.

### R5. No over-engineering

- **Banned:**
  - global state libraries (Redux, Zustand, etc.): use `AuthContext` + a `useApi` hook
  - React Query / SWR, GraphQL, TypeScript, CSS-in-JS, Docker, microservices
  - a repository layer or generic CRUD factories
- **No abstraction before its third use.** Copy twice, extract on the third.
- **Size guideline: files ≤ 300 lines, functions ≤ 50 lines.** A longer file or function needs a one-line reason in the PR/commit.
- **No new dependency without asking.** The approved list is below.
- **Algorithms stay as pure functions.** `rankingEngine.js` and `compatibility.js` contain no DB calls, so they can be unit-tested with plain arrays.

### R6. Security baseline

- `helmet()` with a CSP: `img-src 'self' https://image.tmdb.org https://media.rawg.io data:`, `script-src 'self'`. Scraped signals carry no images.
- **Local demo cookie:** `httpOnly: true`, `sameSite: 'lax'`, `secure: process.env.NODE_ENV === 'production'`. The demo runs with `NODE_ENV=development` over `http://localhost`, so `secure` is `false`. `session.regenerate()` on login.
- Mutating routes require `Content-Type: application/json` (`415` otherwise).
- Rate limits: auth 10 per 15 min per IP, external search 30 per min, AI discovery 20 per min.
- User-generated text is rendered as text, and `dangerouslySetInnerHTML` is banned via ESLint `react/no-danger`.
- Errors never expose stack traces or Mongo messages to the client. `errorHandler` maps everything to the SPEC §7.1 shape.
- **STACKBREAKER proxy (SPEC §7.11).** `/stackbreaker-api/*` only ever reaches `127.0.0.1:${STACKBREAKER_PORT}` (constant host, no SSRF), only `GET`/`POST` to `/api/[a-z0-9/-]*`, bodies ≤ 100 kB, no Canon cookies forwarded, upstream CORS headers dropped, and a dead upstream is a `502` JSON error, never a hang (10 s timeout; the health check gives up after 1 s). Built on Node `http`, no new dependency.
- **Local ROM routes (SPEC §7.12).** `/api/arcade/rom/:slug` and `/api/arcade/bios/:name` serve only files named in a constant allowlist (params are lookup keys, never path parts); anything else is a JSON 404. Responses stream (`res.sendFile`), never buffer.
- **Local AI (SPEC §7.13).** Ollama is called only from `server/services/ollamaClient.js` and `server/services/ollamaStream.js`, never from the browser. `OLLAMA_URL` is pinned to `127.0.0.1`, `localhost` or `[::1]` (config validation rejects any other host, credentials or scheme). Model output is untrusted: picks are filtered against the MongoDB candidate set, text is trimmed and rendered as text. Ollama down, slow or malformed is a `200` deterministic fallback, never a `5xx`. Tests never need a live daemon: Ollama is off under `NODE_ENV=test` unless a test points `OLLAMA_URL` at its own Node stub. Tools offered to the model are read-only, and their arguments are coerced and bounded before they reach a query. Reasoning is shown as text and never parsed into cards. A streamed answer always ends with a `result` or `verdict` event, including after a failure.
- **SSE live stream & system status (SPEC §7.14).** `GET /api/events/stream` caps concurrent open streams at `50` (`503 STREAM_LIMIT`) and emits allowlisted public fields only (never emails, notes, password hashes, or session IDs). `GET /api/system/status` is strictly read-only, bounded by short timeouts, never starts external processes, and never exposes config secrets.
- **Data export & Taste Card (SPEC §7.6 / F7).** `GET /api/logs/export?format=json|csv` requires authentication (`401` logged out), exports only the signed-in user's own logs with `Cache-Control: no-store` and `Content-Disposition: attachment`, enforces strict RFC-4180 CSV quoting, and neutralizes spreadsheet formula injection (leading `'` before `=`, `+`, `-`, `@`, `\t`, `\r`). The client HTML5 Canvas generator (`client/src/utils/tasteCardCanvas.js`) draws only same-origin `/assets/...` cover images and renders procedural typographic tiles for external URLs so `canvas.toBlob()` never taints or makes third-party browser requests offline.
- **Cross-origin isolation.** Express and Vite both send COOP `same-origin`, COEP `credentialless`, CORP `same-origin` (tested). Do not switch COEP to `require-corp` (it would block TMDB/RAWG posters) or drop it (the threaded PSP core needs `SharedArrayBuffer`).
- **Native Web Platform APIs (SPEC §5.1–5.3, §7.13.4, §7.15).** No package stands in for any of these.
  - *Web Audio:* all sound is synthesised, no audio files. The `AudioContext` starts only after a user gesture (zero autoplay warnings), and one navbar click mutes everything.
  - *View Transitions:* `view-transition-name: canon-poster-morph` is on at most one element at a time. Always feature-detected, and off under `prefers-reduced-motion`.
  - *Document Picture-in-Picture:* feature-detected (no API, no button). Pop-outs render through React portals, so `<Poster>`/`<Avatar>` stay the only image components there too (R3).
  - *Canvas and SVG:* the Constellation (`/galaxy`) is one HTML5 canvas with a keyboard-reachable search beside it. The Taste DNA radar is inline SVG with a screen-reader table.
  - *Co-Op Matcher and Taste DNA:* the same local-AI rules as above, with a deterministic fallback.
- Third-party responses (TMDB, RAWG, the RSS feeds, article pages, Wikipedia) are treated as untrusted, then normalised and validated before storage. Scraped text is stored as plain text and rendered as text.

### R7. Attribution (TMDB + RAWG free-tier terms)

1. **`<SiteFooter>`** is rendered by the root layout on **every** route, including auth pages and 404. It's small (12–13 px, muted colour), but it must pass contrast.
2. **TMDB:**
   - the exact notice text: *"This product uses the TMDB API but is not endorsed or certified by TMDB."*
   - the official TMDB logo from TMDB's brand assets, saved locally at `client/public/attribution/tmdb.svg` (no hotlinking) and displayed **less prominently than the Canon logo**
   - the logo links to `https://www.themoviedb.org` with `rel="noopener noreferrer"`
3. **RAWG:**
   - the text *"Game data from RAWG"*
   - an **active hyperlink** to `https://rawg.io`
4. **Markup.** The footer marks the two credits with `data-attribution="tmdb"` and `data-attribution="rawg"`, so the phase-end check below can find them.
5. **Signals:** every critic snippet shows *"Excerpt from {IGN \| Eurogamer \| GamesRadar+ \| Wikipedia}"* plus a "Read the full review ↗" link to the original. Wikipedia excerpts also say *"CC BY-SA 4.0"*.

### R8. Scraper politeness (non-negotiable)

1. **CLI only** (`npm run scrape`). Never run from a request handler, a timer or server startup.
2. **robots.txt first:**
   - It's checked for every domain before any other request to it, and cached for the run.
   - Any of these means the domain is **disallowed**: unreadable (non-200), not `text/plain`, or an HTML/bot challenge.
   - Disallowed URLs are never fetched.
3. **No evasion:**
   - one honest, fixed User-Agent (`CanonStudentBot/1.0 (non-commercial university project)`)
   - no browser spoofing, no headless browsers, no cookie or challenge solving, no proxy rotation
4. **Rate and volume:**
   - sequential requests, ≥ 2 s per domain (or `Crawl-delay` if it's larger), 10 s timeout, no retries within a run
   - per-run caps: 3 feeds, 30 article pages, 20 Wikipedia pages
5. **IGN is feed-only.** `www.ign.com` article pages are not fetched, because its robots.txt returns a bot challenge (verified 2026-12-09). Re-check before ever changing this.
6. **Minimal storage:** headline, a snippet of at most 300 chars, an optional score, the author and the URL. Never full article bodies, images or comments.
7. **Offline:** with `OFFLINE_MODE=true` the scraper makes zero network calls and loads `signals.fallback.json` instead.

---

## Enforced with numbers

| Dimension | Rule | Checked by | Runs at |
|---|---|---|---|
| Lint | 0 errors (incl. `react/forbid-elements` img, `react/no-danger`, `no-console`) | `npm run lint` | every edit (changed files), task end |
| Floor | 0 violations in the diff | `node server/scripts/floor-guard.js` | task end, before commit |
| Tests | 100% pass | `npm test` (`vitest run --reporter=dot`) | task end |
| Algorithm coverage | ≥ 90% lines **and** branches for `rankingEngine.js`, `compatibility.js`, `shared/validation.js`, `scraper/robots.js`, `scraper/matcher.js`, `scraper/parse.js` | `vitest run --coverage` with per-file thresholds in `vitest.config.js` | task end |
| Scraper politeness | robots tests cover: disallowed path skipped, HTML-challenge robots → domain disallowed, `Crawl-delay` honoured, run caps hit → stop | `npm test` (`server/tests/scraper.*.test.js`, fixture-based, no network) | task end (Phase 4+) |
| Changed-line coverage (server) | ≥ 80% on `server/**` | same run, lcov ∩ `git diff` | phase end |
| API contract | every SPEC §7 endpoint has ≥ 1 happy + ≥ 1 error Supertest | `npm test` (`server/tests/*.api.test.js`) | phase end |
| Offline seed | completes with fetch disabled, counts printed | `npm run seed` | phase end |
| Dependencies *(external)* | nothing at high or critical | `npm audit --audit-level=high` | phase end |
| Accessibility *(external)* | 0 critical or serious violations on `/`, `/media/game-3328`, `/franchises/the-witcher`, `/profile/demo`, `/login` | `npm run check:a11y` (`@axe-core/cli` vs `vite preview`, gated by `scripts/quality-gate.mjs`) | phase end, Phase 5 |
| 375 px overflow | `scrollWidth <= 375` on every route in SPEC §5 | Chrome DevTools at 375 × 812, evaluating the expression above. Results go in `docs/qa/responsive.md` | phase end |
| Attribution footer | `document.querySelectorAll('footer [data-attribution]').length === 2` and the RAWG element is an `<a href="https://rawg.io">`, on every route in SPEC §5 | Chrome DevTools, the same pass as the 375 px check | phase end |

`npm run check` = lint + floor-guard + test. It must stay **≤ 90 s**.

**Why these numbers**
- **90% on the algorithm modules:** they're pure functions that are graded on correctness, so high coverage is cheap there.
- **80% on changed server lines:** forces a test for every endpoint without chasing config lines.
- **Axe "critical/serious":** moderate and minor findings are often debatable.
- **`npm audit high`:** lower severities are mostly noise in dev dependencies.

## Measured, not yet enforced

These get recorded at the end of Phase 1 and must not regress by more than 0.5%.

| Metric | Today | Direction | Target hint |
|---|---|---|---|
| Client main bundle (gzip) | — | must not grow without reason | Recharts route is lazy-loaded |
| Lighthouse performance (`vite preview`, mobile) | — | must not fall | ≥ 85 |
| LCP / CLS on `/` | — | must not worsen | ≤ 2500 ms / ≤ 0.1 |

## Approved dependencies

| Where | Packages |
|---|---|
| client | `react`, `react-dom`, `react-router`, `motion`, `recharts`, `tailwindcss`, `@tailwindcss/vite`, `@vitejs/plugin-react` |
| server | `express`, `mongoose`, `express-session`, `connect-mongo`, `bcryptjs`, `cheerio`, `helmet`, `express-rate-limit`, `cors` (added 2026-12-09: the client on :5173 calls the API on :5000) |
| dev | `vite`, `vitest`, `@vitest/coverage-v8`, `supertest`, `eslint` (+ `@eslint/js`, `eslint-plugin-react`, `eslint-plugin-react-hooks`), `prettier`, `concurrently`, `@axe-core/cli` |

Anything else: **ask first**.

## Exceptions

| ID | Rule | Path | Reason | Owner | Expires |
|---|---|---|---|---|---|
| — | none | | | | |

Exceptions need an owner and an expiry date (≤ 90 days, and before the submission deadline).

## Guarding the bar (review checklist)

At every phase end, compare against the branch point and look for:

- Thresholds lowered or rows removed in this file
- `.skip` / `.only` added, or test files deleted
- Assertions removed from tests that remain
- New suppressions, empty catches or stubs
- New exception rows nobody discussed
