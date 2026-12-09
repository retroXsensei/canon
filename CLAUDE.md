# Canon (`web-project`): project rules

This is a unified game, movie and TV tracker built for a university Web Technologies end-semester project. It inherits the workspace rules in `D:\Workspace\CLAUDE.md`.

## Source of truth (read before coding)

- `docs/SPEC.md`: flows, routes, REST contract, algorithms. **Change the spec first, then the code.**
- `docs/SCHEMA.md`: collections, refs, indexes.
- `docs/CONSTRAINTS.md`: the quality bar. **Read it before writing code, and never weaken it to make a change pass.**
- Load only the section you need (tokenleak). Don't paste whole docs into context.

## Stack (fixed)

- **Client:** React + Vite, React Router 7, Tailwind 4, `motion`, Recharts.
- **Server:** Node ≥ 20.6, Express 5, Mongoose 8, `express-session` + `connect-mongo`, Cheerio.
- **Language:** plain JS (ESM) + JSDoc, aligned with the Web Technologies MERN syllabus. npm workspaces: `client/`, `server/`, and a plain `shared/` folder.
- **Target:** local demo only (V1). Local MongoDB, `NODE_ENV=development`. The session cookie is `secure` only when `NODE_ENV === 'production'`.
- **Data:** 8 collections. The 7 core ones + `ApiCache` (24 h TTL).

## Phases (one at a time; each ends with the gate below)

1. **Scaffold + `identity`:**
   - workspaces, lint/test/floor-guard, `.env.example`, config validation
   - auth + sessions
   - models + `syncIndexes`
   - offline seed
2. **`media-catalog` → `logging`:**
   - TMDB/RAWG services with normalisers
   - `mediaResolver` cache policy, `ApiCache`, search
   - `PUT/DELETE /api/logs`, media page + LogModal
3. **`social` + `franchise-hubs`:**
   - profiles + Recharts stats
   - reviews + likes, lists
   - hubs + completion bar
4. **`ranking` + `taste-match` + `signals`:**
   - leaderboards
   - compatibility page
   - RSS review crawler (IGN / Eurogamer / GamesRadar+, `xmlMode: true`) + Wikipedia secondary fallback + offline JSON. Obey CONSTRAINTS R8
5. **Polish & QA:**
   - motion (respect `prefers-reduced-motion`)
   - 375 px pass, axe, offline demo run
   - `docs/qa/` evidence

**Phase gate:**
- `npm run check` is green.
- The CONSTRAINTS "phase end" rows pass.
- The relevant SPEC flows F1–F12 are walked through in the browser.
- Then stop and report to the user before starting the next phase.

## Working rules

- **API.** Follow the SPEC §7 contract exactly: error shape, status codes, camelCase, `mediaKey` (never media ObjectIds), pagination shape. New endpoints or shape changes → ask first, update the SPEC, then code.
- **Validation.** Validate at boundaries only (route handlers, forms, upstream responses). Rules live once in `shared/validation.js`.
- **Images.** Media images render only through `<Poster>`, user images only through `<Avatar>`. No raw `<img>`.
- **External calls.** TMDB, RAWG, the review feeds and Wikipedia are called **only** from `server/services/*`. Never from the browser, never inside tests (use fixtures), never inside a request handler for scraping. Never fetch a robots-disallowed URL or try to get past a bot challenge. `www.ign.com` stays feed-only.
- **Attribution.** `<SiteFooter>` with the TMDB notice + logo and a RAWG link sits on every route (CONSTRAINTS R7). Don't remove or hide it.
- **Algorithms.** `rankingEngine.js` and `compatibility.js` stay pure. Their constants change only with approval, plus a SPEC §8 update.
- **Keep it simple.** No new dependencies beyond the CONSTRAINTS approved list without asking. No abstraction before its third use.
- **Testing.** TDD for algorithms, validators and normalisers. A Supertest happy path + error path for every endpoint.
- **Commands.** Keep command output bounded: `vitest run --reporter=dot`, tail logs, no full-suite reruns to read output.
- **Git.** Commit only when asked. Atomic commits per task. Never commit `.env`.

## Commands

```bash
npm run dev | npm run demo | npm run seed | npm run check | npm test | npm run lint | npm run check:a11y | npm run scrape
```

`npm run demo` runs the API without `--watch`. Use it for live demos and browser QA: on Windows, `node --watch` can restart on file-access-time updates and drop a request in flight. Keep `npm run dev` for coding.

## Herdr split

- **`claude`:** specs, API contract, code review, DevTools QA, git.
- **`agy`:** bulk component/page building.
- Never edit the same files in both panes at once. Hand off with a note in the form: file list, SPEC section, acceptance criteria.
