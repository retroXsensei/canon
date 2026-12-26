// Canon viva deck. Run: node build.cjs <output.pptx>
const pptxgen = require('C:/Users/zairk/AppData/Roaming/npm/node_modules/pptxgenjs');

const OUT = process.argv[2];
const C = {
  bg: '0E1014', surface: '161A21', raised: '1D222B', line: '2A303B', lineStrong: '3B4351',
  ink: 'EEF0F3', ink2: 'B9BFC8', muted: '8D94A0',
  game: '83AB30', movie: 'C84B2A', tv: '2A93C4', star: 'E9B949',
};
const FONT = 'Calibri';
const W = 13.333;
const M = 0.6; // outer margin

const pptx = new pptxgen();
pptx.layout = 'LAYOUT_WIDE';
pptx.title = 'Canon: Unified Cross-Media Tracking Platform';
pptx.subject = 'Web Technologies end-semester viva';
pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };

pptx.defineSlideMaster({
  title: 'CANON',
  background: { color: C.bg },
  objects: [
    { text: { text: 'Canon · Web Technologies viva', options: { x: M, y: 7.0, w: 6, h: 0.3, fontFace: FONT, fontSize: 12, color: C.muted } } },
  ],
  slideNumber: { x: W - M - 0.6, y: 7.0, w: 0.6, h: 0.3, fontFace: FONT, fontSize: 12, color: C.muted, align: 'right' },
});

const title = (s, text) => s.addText(text, { x: M, y: 0.35, w: W - 2 * M, h: 1.0, fontFace: FONT, fontSize: 28, bold: true, color: C.ink, valign: 'top', margin: 0 });
const card = (s, x, y, w, h, opts = {}) => s.addShape(pptx.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: opts.fill ?? C.surface }, line: { color: opts.line ?? C.line, width: opts.lineW ?? 1 } });
const stripe = (s, x, y, h, color) => s.addShape(pptx.shapes.RECTANGLE, { x, y, w: 0.08, h, fill: { color }, line: { color, width: 0 } });
const text = (s, t, o) => s.addText(t, { fontFace: FONT, color: C.ink2, fontSize: 18, margin: 0, valign: 'top', ...o });
const arrow = (s, x1, y1, x2, y2, color = C.lineStrong) =>
  s.addShape(pptx.shapes.LINE, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1) || 0.001, h: Math.abs(y2 - y1) || 0.001, flipH: x2 < x1, flipV: y2 < y1, line: { color, width: 2, endArrowType: 'triangle' } });
const source = (s, t) => text(s, t, { x: M, y: 6.55, w: W - 2 * M, h: 0.35, fontSize: 12, color: C.muted });

// 1. Title
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  const types = [['Games', C.game], ['Movies', C.movie], ['TV', C.tv]];
  types.forEach(([, color], i) => s.addShape(pptx.shapes.RECTANGLE, { x: M + i * 0.62, y: 1.55, w: 0.5, h: 0.12, fill: { color }, line: { color, width: 0 } }));
  text(s, 'Canon', { x: M, y: 1.85, w: 10, h: 1.4, fontSize: 72, bold: true, color: C.ink });
  text(s, 'A unified cross-media tracking platform for games, movies and TV', { x: M, y: 3.25, w: 11, h: 0.7, fontSize: 26, color: C.ink2 });
  text(s, [
    { text: 'Games', options: { color: C.game, bold: true } }, { text: '  ·  ', options: { color: C.muted } },
    { text: 'Movies', options: { color: C.movie, bold: true } }, { text: '  ·  ', options: { color: C.muted } },
    { text: 'TV', options: { color: C.tv, bold: true } },
  ], { x: M, y: 4.0, w: 8, h: 0.5, fontSize: 20 });
  s.addShape(pptx.shapes.LINE, { x: M, y: 4.95, w: 5.5, h: 0, line: { color: C.line, width: 1 } });
  text(s, '[Team member names · roll numbers]', { x: M, y: 5.15, w: 9, h: 0.45, fontSize: 20, color: C.ink });
  text(s, '[Course code] Web Technologies · End-semester project viva', { x: M, y: 5.6, w: 9, h: 0.45, fontSize: 18 });
  text(s, '[Instructor name] · [Department, University] · [Date]', { x: M, y: 6.0, w: 9, h: 0.45, fontSize: 18, color: C.muted });
}

// 2. Problem
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  title(s, 'Tracking is split across three single-medium apps; Canon puts every medium on one shelf');
  const apps = [['Backloggd', 'games only', C.game], ['Letterboxd', 'films only', C.movie], ['Serializd', 'TV only', C.tv]];
  apps.forEach(([name, scope, color], i) => {
    const y = 1.85 + i * 1.3;
    card(s, M, y, 4.2, 1.05);
    stripe(s, M, y, 1.05, color);
    text(s, name, { x: M + 0.35, y: y + 0.17, w: 3.6, h: 0.45, fontSize: 22, bold: true, color: C.ink });
    text(s, scope, { x: M + 0.35, y: y + 0.6, w: 3.6, h: 0.35, fontSize: 16, color: C.muted });
  });
  arrow(s, 5.15, 3.25, 6.35, 3.25, C.ink2);
  card(s, 6.6, 1.85, 6.13, 3.65, { line: C.lineStrong });
  text(s, 'Canon', { x: 6.95, y: 2.1, w: 5.5, h: 0.6, fontSize: 28, bold: true, color: C.ink });
  text(s, [
    { text: 'One shelf and one profile for all three media', options: { bullet: true, breakLine: true } },
    { text: 'Franchise hubs: The Witcher’s games, series and anime film together', options: { bullet: true, breakLine: true } },
    { text: 'One taste match across games, films and TV', options: { bullet: true } },
  ], { x: 6.95, y: 2.85, w: 5.5, h: 2.4, fontSize: 20, paraSpaceAfter: 10 });
  text(s, 'Cost of the split today: three accounts, three rating scales, and no view of a franchise that spans media.', { x: M, y: 5.85, w: W - 2 * M, h: 0.6, fontSize: 18, color: C.ink2, italic: true });
}

// 3. Syllabus mapping
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  title(s, 'Every Web Technologies unit maps to a feature examiners can click in the live demo');
  const head = ['Syllabus unit', 'What Canon does', 'Where it lives'].map((t) => ({ text: t, options: { bold: true, color: C.ink, fill: { color: C.raised } } }));
  const rows = [
    ['HTML5 + CSS: validation, animation', 'Constraint Validation API first, then shared custom rules; Tailwind 4 + motion springs, reduced-motion respected', 'useFormValidation.js · shared/validation.js'],
    ['AJAX + JSON', '300 ms debounced live search; JSON REST contract with one error shape', 'SearchBar.jsx · SPEC §7'],
    ['React + React Router', 'Lazy-loaded SPA, Ctrl+K command palette, native SSE live stream & Canvas Taste Card', 'main.jsx · CommandPalette.jsx · tasteCardCanvas.js'],
    ['MongoDB (NoSQL)', '8 collections, 355-title offline catalog, discriminators, text indexes, 24 h TTL cache', 'server/models/index.js · catalogHydrate.js'],
    ['Server-side sessions', 'express-session + connect-mongo; HttpOnly cookie; session variables at /api/auth/me', 'server/app.js · routes/auth.js'],
    ['Scraping, indexing, ranking', 'robots-aware Cheerio crawler, $text search, Bayesian leaderboard', 'services/scraper · rankingEngine.js'],
  ].map((r, i) => r.map((t, j) => ({ text: t, options: { color: j === 0 ? C.ink : j === 2 ? C.muted : C.ink2, bold: j === 0, fill: { color: i % 2 ? C.bg : C.surface } } })));
  s.addTable([head, ...rows], {
    x: M, y: 1.55, w: W - 2 * M, colW: [3.0, 5.7, 3.43], fontFace: FONT, fontSize: 15, valign: 'middle',
    border: { type: 'solid', color: C.line, pt: 0.75 }, rowH: [0.45, 0.78, 0.68, 0.68, 0.68, 0.78, 0.68], margin: [4, 8, 4, 8],
  });
}

// 4. Architecture
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  title(s, 'A server-side proxy keeps API keys and sessions on the server; the browser only sees JSON');
  const box = (x, y, w, h, head, sub, color) => {
    card(s, x, y, w, h);
    stripe(s, x, y, h, color);
    text(s, head, { x: x + 0.25, y: y + 0.12, w: w - 0.35, h: 0.4, fontSize: 18, bold: true, color: C.ink });
    text(s, sub, { x: x + 0.25, y: y + 0.52, w: w - 0.35, h: h - 0.6, fontSize: 14, color: C.ink2 });
  };
  box(M, 1.7, 3.0, 1.1, 'React SPA (Vite)', 'Router 7 · Ctrl+K · SSE · Canvas PNG', C.tv);
  box(4.35, 1.7, 3.3, 1.1, 'Express 5 REST + SSE', ':5000 · sessions · proxy · /api/logs/export', C.game);
  box(4.35, 3.45, 3.3, 1.1, 'MongoDB (Mongoose 8)', '8 collections · 355 seeded titles + sessions', C.star);
  box(M, 3.45, 3.0, 1.1, 'Cheerio crawler (CLI)', 'robots.txt-aware · never in a request', C.movie);
  box(M, 5.2, 3.0, 1.05, 'Local Ollama (127.0.0.1)', 'Ask Canon rerank · deterministic fallback', C.tv);
  box(4.35, 5.2, 3.3, 1.05, 'TMDB + RAWG', 'on-demand hydration via server/services/*', C.lineStrong);
  arrow(s, 3.6, 2.25, 4.35, 2.25, C.ink2);
  arrow(s, 6.0, 2.8, 6.0, 3.45, C.ink2);
  arrow(s, 3.6, 4.0, 4.35, 4.0, C.ink2);
  arrow(s, 3.6, 5.73, 4.35, 2.55, C.tv);
  s.addShape(pptx.shapes.LINE, { x: 7.65, y: 2.25, w: 0.35, h: 0, line: { color: C.ink2, width: 2 } });
  s.addShape(pptx.shapes.LINE, { x: 8.0, y: 2.25, w: 0, h: 3.48, line: { color: C.ink2, width: 2 } });
  arrow(s, 8.0, 5.73, 7.65, 5.73, C.ink2);
  text(s, 'search miss / hydrate', { x: 8.1, y: 4.4, w: 1.4, h: 0.7, fontSize: 12, color: C.muted });
  text(s, [
    { text: 'Session cookie', options: { bold: true, color: C.ink, breakLine: true } },
    { text: 'HttpOnly · SameSite=Lax · 7-day TTL; regenerate() on login', options: { breakLine: true } },
    { text: 'SSRF & keys pinned', options: { bold: true, color: C.ink, breakLine: true } },
    { text: 'Ollama + STACKBREAKER pinned to loopback; TMDB/RAWG server-only', options: { breakLine: true } },
    { text: 'CSRF & CSV defence', options: { bold: true, color: C.ink, breakLine: true } },
    { text: 'Non-JSON mutations get 415; CSV neutralizes formula cells', options: {} },
  ], { x: 9.75, y: 1.7, w: 3.0, h: 4.5, fontSize: 15, paraSpaceAfter: 6 });
  source(s, 'Interactive version with request flows and the ERD: docs/architecture.html');
}

// 5. NoSQL
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  title(s, 'MongoDB fits because each medium needs different fields, and indexes enforce the rules');
  const types = [
    ['Game log', 'platform · hoursPlayed (0–10000)', C.game],
    ['Movie log', 'rewatchCount (0–999) · lastWatchedOn', C.movie],
    ['TV log', 'currentSeason / Episode, bounded by real seasons', C.tv],
  ];
  text(s, 'One LogEntry collection, three discriminators', { x: M, y: 1.6, w: 5.6, h: 0.4, fontSize: 18, bold: true, color: C.ink });
  types.forEach(([h, sub, color], i) => {
    const y = 2.15 + i * 1.12;
    card(s, M, y, 5.6, 0.95);
    stripe(s, M, y, 0.95, color);
    text(s, h, { x: M + 0.3, y: y + 0.1, w: 5.1, h: 0.4, fontSize: 18, bold: true, color: C.ink });
    text(s, sub, { x: M + 0.3, y: y + 0.5, w: 5.1, h: 0.4, fontSize: 15 });
  });
  text(s, 'Shared base: userId, mediaId, status, rating 1–10', { x: M, y: 5.6, w: 5.6, h: 0.4, fontSize: 15, color: C.muted });
  const rules = [
    ['355-title catalog', '115 movies · 115 TV · 115 games + 10 arcade (offline-first)'],
    ['On-demand hydrate', 'catalogHydrate.js checks MongoDB → ApiCache (24 h TTL) → TMDB/RAWG'],
    ['Text indexes', 'title 10 · originalTitle 5 · genres 2 · overview 1'],
    ['One log per item', '{ userId, mediaId } unique → PUT upsert'],
    ['Atomic like', 'updateOne({ likedBy: { $ne: uid } }, { $push, $inc })'],
    ['Short keys', 'mediaKey game-3328 · tv-1399; ObjectIds stay private'],
  ];
  rules.forEach(([h, d], i) => {
    const y = 1.6 + i * 0.75;
    text(s, h, { x: 6.75, y, w: 2.2, h: 0.65, fontSize: 17, bold: true, color: C.ink });
    text(s, d, { x: 8.95, y, w: 3.8, h: 0.65, fontSize: 15, fontFace: 'Consolas', color: C.ink2 });
  });
  source(s, 'Source: docs/SCHEMA.md; server/models/index.js');
}

// 6. Signature feature 1
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  title(s, 'Franchise hubs and taste matching turn three separate logs into one cross-media profile');
  card(s, M, 1.6, 5.75, 4.75);
  text(s, 'Franchise hub: The Witcher', { x: M + 0.3, y: 1.8, w: 5.2, h: 0.45, fontSize: 20, bold: true, color: C.ink });
  text(s, '3 games · 2 series · 1 anime film, one completion bar per user', { x: M + 0.3, y: 2.3, w: 5.2, h: 0.7, fontSize: 16 });
  const bar = (y, pct, label) => {
    s.addShape(pptx.shapes.RECTANGLE, { x: M + 0.3, y, w: 5.1, h: 0.32, fill: { color: C.raised }, line: { color: C.line, width: 0.5 } });
    s.addShape(pptx.shapes.RECTANGLE, { x: M + 0.3, y, w: 5.1 * pct, h: 0.32, fill: { color: C.game }, line: { color: C.game, width: 0 } });
    text(s, label, { x: M + 0.3, y: y + 0.38, w: 5.1, h: 0.35, fontSize: 15, color: C.ink2 });
  };
  bar(3.15, 0.5, 'Before: 3 of 6 logged (50%)');
  bar(4.05, 4 / 6, 'After logging Nightmare of the Wolf: 4 of 6 (67%)');
  text(s, 'Live update, no page reload', { x: M + 0.3, y: 5.3, w: 5.1, h: 0.4, fontSize: 15, color: C.muted });

  card(s, 6.75, 1.6, 5.98, 4.75);
  text(s, 'Taste compatibility', { x: 7.05, y: 1.8, w: 5.4, h: 0.45, fontSize: 20, bold: true, color: C.ink });
  text(s, [
    { text: 'agreement = mean(1 − |rA − rB| / 9)', options: { breakLine: true } },
    { text: 'confidence = min(1, n / 10)', options: { breakLine: true } },
    { text: 'compat = round(100·(0.85·adjusted', options: { breakLine: true } },
    { text: '         + 0.15·min(1, 5·overlap)))', options: {} },
  ], { x: 7.05, y: 2.35, w: 5.5, h: 1.45, fontSize: 14, fontFace: 'Consolas', color: C.ink, paraSpaceAfter: 4 });
  text(s, [
    { text: '< 3 shared ratings → “Not enough overlap yet”', options: { bullet: true, breakLine: true } },
    { text: 'Per-medium scores, shared favourites, biggest disagreements (≥ 4 points)', options: { bullet: true } },
  ], { x: 7.05, y: 3.9, w: 5.5, h: 1.2, fontSize: 16, paraSpaceAfter: 6 });
  text(s, [
    { text: 'demo vs mira: ', options: { color: C.ink2 } },
    { text: '88%', options: { bold: true, color: C.game, fontSize: 24 } },
    { text: '  over 22 shared ratings (Games 91 · Movies 78 · TV 68)', options: { color: C.ink2 } },
  ], { x: 7.05, y: 5.15, w: 5.5, h: 0.8, fontSize: 15 });
  source(s, 'Values from the seeded demo data via GET /api/users/:username/compare and /api/franchises/the-witcher');
}

// 7. Signature feature 2
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  title(s, 'Ethical crawling supplies critic snippets; a Bayesian prior stops a few perfect scores topping the board');
  text(s, 'Crawler (npm run scrape, never in a request)', { x: M, y: 1.55, w: 5.9, h: 0.4, fontSize: 18, bold: true, color: C.ink });
  const steps = [
    ['robots.txt', 'anything but plain-text 200 → domain disallowed'],
    ['RSS feed', 'cheerio.load(xml, { xmlMode: true })'],
    ['Match', 'EXACT or TEXT title match; feeds never create items'],
    ['Upsert', 'ScrapedSignal by url; snippet ≤ 300 chars'],
  ];
  steps.forEach(([h, d], i) => {
    const y = 2.05 + i * 0.78;
    card(s, M, y, 5.9, 0.66);
    text(s, `${i + 1}  ${h}`, { x: M + 0.2, y: y + 0.14, w: 1.9, h: 0.4, fontSize: 16, bold: true, color: C.ink });
    text(s, d, { x: M + 2.1, y: y + 0.15, w: 3.7, h: 0.4, fontSize: 14 });
  });
  text(s, [
    { text: 'Eurogamer, GamesRadar+ ', options: { color: C.ink } }, { text: 'fetched', options: { color: C.game, bold: true, breakLine: true } },
    { text: 'IGN ', options: { color: C.ink } }, { text: 'skipped cleanly', options: { color: C.movie, bold: true } }, { text: ' (robots.txt unreadable)', options: { breakLine: true } },
    { text: 'Wikipedia “Reception”: secondary fallback; offline: signals.fallback.json', options: {} },
  ], { x: M, y: 5.25, w: 5.9, h: 1.2, fontSize: 15, paraSpaceAfter: 3 });

  card(s, 6.9, 1.55, 5.83, 4.9);
  text(s, 'Weighted rating (SPEC §8.1)', { x: 7.2, y: 1.75, w: 5.3, h: 0.4, fontSize: 18, bold: true, color: C.ink });
  text(s, 'WR = v/(v+m)·R + m/(v+m)·C_t', { x: 7.2, y: 2.25, w: 5.3, h: 0.55, fontSize: 24, fontFace: 'Consolas', color: C.ink });
  text(s, 'v ratings · R mean · m = 5 prior votes · C_t mean of type t', { x: 7.2, y: 2.85, w: 5.3, h: 0.4, fontSize: 14, color: C.muted });
  const head = ['Example, C_GAME = 7.0', 'v', 'R', 'WR'].map((t) => ({ text: t, options: { bold: true, color: C.ink, fill: { color: C.raised } } }));
  const a = ['Game A', '2', '9.5', '7.71'].map((t) => ({ text: t, options: { color: C.ink2, fill: { color: C.surface } } }));
  const b = ['Game B: ranks higher', '40', '8.6', '8.42'].map((t, i) => ({ text: t, options: { color: i === 0 || i === 3 ? C.game : C.ink2, bold: i === 0 || i === 3, fill: { color: C.surface } } }));
  s.addTable([head, a, b], { x: 7.2, y: 3.4, w: 5.3, colW: [2.9, 0.7, 0.7, 1.0], fontFace: FONT, fontSize: 15, border: { type: 'solid', color: C.line, pt: 0.75 }, rowH: 0.42, margin: [3, 6, 3, 6] });
  text(s, [
    { text: 'Ranked mode needs v ≥ 3.', options: { breakLine: true } },
    { text: 'Trending = 100·(0.5·WR/10 + 0.3·E + 0.2·D)', options: { breakLine: true, fontFace: 'Consolas', color: C.ink } },
    { text: 'E: log-damped 30-day engagement · D: 14-day half-life', options: {} },
  ], { x: 7.2, y: 4.85, w: 5.3, h: 1.4, fontSize: 15, paraSpaceAfter: 4 });
  source(s, 'Source: docs/SPEC.md §8.1, §8.3; server/services/rankingEngine.js; server/services/scraper/crawler.js');
}

// 8. Canon Arcade
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  title(s, 'Canon Arcade: 10 playable games, led by our own C++ DSA roguelite, and play time logs itself');
  card(s, M, 1.6, 6.2, 4.75, { line: C.game, lineW: 1.5 });
  text(s, 'Original · C++ DSA', { x: M + 0.3, y: 1.78, w: 2.4, h: 0.36, fontSize: 13, bold: true, color: C.game });
  text(s, 'STACKBREAKER', { x: M + 0.3, y: 2.1, w: 5.6, h: 0.5, fontSize: 24, bold: true, color: C.ink });
  text(s, 'Poker-hand roguelite: React 19 + WebGL client, every rule in a C++17 engine on 14 hand-written data structures', { x: M + 0.3, y: 2.6, w: 5.6, h: 0.65, fontSize: 14 });
  const bridge = [
    ['React/WebGL build', '/arcade/stackbreaker/ in a sandboxed iframe'],
    ['Same-origin calls', '/stackbreaker-api/api/* (no CORS needed)'],
    ['Express reverse proxy', 'Node http · host pinned to 127.0.0.1 · 502 if down'],
    ['C++17 server :8080', 'GET /api/arcade/stackbreaker/health in 1 s → offline card'],
  ];
  bridge.forEach(([h, d], i) => {
    const y = 3.35 + i * 0.68;
    text(s, String(i + 1), { x: M + 0.3, y, w: 0.35, h: 0.36, fontSize: 16, bold: true, color: C.game, fontFace: 'Consolas' });
    text(s, h, { x: M + 0.7, y, w: 2.3, h: 0.36, fontSize: 15, bold: true, color: C.ink });
    text(s, d, { x: M + 3.0, y: y + 0.02, w: 2.95, h: 0.62, fontSize: 12, color: C.ink2, valign: 'top' });
  });

  card(s, 7.05, 1.6, 5.68, 4.75);
  text(s, 'Self-hosted EmulatorJS (WASM) + 5 open-source', { x: 7.35, y: 1.8, w: 5.2, h: 0.45, fontSize: 17, bold: true, color: C.ink });
  const slots = [
    ['DOOM', 'PrBoom core · Freedoom bundled (BSD-3)'],
    ['Metal Slug', 'FinalBurn Neo · bring your own ROM'],
    ['SF III: 3rd Strike', 'FinalBurn Neo · SSF2T fallback · BYO'],
    ['Tekken 5: DR', 'PPSSPP, threaded WebGL2 · COOP + COEP'],
  ];
  slots.forEach(([name, d], i) => {
    const y = 2.35 + i * 0.4;
    s.addShape(pptx.shapes.OVAL, { x: 7.35, y: y + 0.12, w: 0.13, h: 0.13, fill: { color: C.game }, line: { color: C.game, width: 0 } });
    text(s, name, { x: 7.6, y, w: 1.95, h: 0.38, fontSize: 14, bold: true, color: C.ink });
    text(s, d, { x: 9.55, y: y + 0.02, w: 3.05, h: 0.38, fontSize: 11, color: C.ink2 });
  });
  text(s, 'HexGL · Underrun · Radius Raid (MIT) · Hextris (GPL-3.0) · Astray (Unlicense)', { x: 7.35, y: 3.98, w: 5.2, h: 0.5, fontSize: 13, color: C.ink });
  text(s, 'Each keeps LICENSE + SOURCE.txt; no ROMs shipped (git-ignored server/arcade-roms/, extensionless streams)', { x: 7.35, y: 4.5, w: 5.2, h: 0.55, fontSize: 12, color: C.muted });
  text(s, 'Timer counts only while visible → Finish & log session → PUT /api/logs/:mediaKey', { x: 7.35, y: 5.08, w: 5.1, h: 0.55, fontSize: 13, color: C.ink2 });
  text(s, [
    { text: 'Chrome, 1440 / 390 / 375 px: ', options: { color: C.ink2 } },
    { text: '0 console errors · 0 failed requests · 0 third-party', options: { color: C.game, bold: true } },
  ], { x: 7.35, y: 5.65, w: 5.2, h: 0.55, fontSize: 13 });
  source(s, 'Source: docs/SPEC.md §5, F13, §7.11, §7.12; server/routes/stackbreaker.js, arcadeRoms.js; client/public/arcade/*/SOURCE.txt');
}

// 9. Local AI Discovery, Real-Time SSE, Command Palette & Portability
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  title(s, 'Local Ollama discovery, native SSE, Ctrl+K navigation, and zero-taint exports complete the stack');

  card(s, M, 1.6, 5.95, 4.75, { line: C.tv, lineW: 1.25 });
  text(s, 'Ask Canon · Two-Stage Local AI (/explore)', { x: M + 0.3, y: 1.8, w: 5.4, h: 0.45, fontSize: 19, bold: true, color: C.ink });
  const stages = [
    ['Stage 1', 'MongoDB $text + mood/genre expansion → ≤ 30 grounded candidates (optional taste anchors from 4★+ logs)'],
    ['Stage 2', 'Local Ollama /api/chat with strict JSON Schema enum of candidate keys (15 min ApiCache)'],
    ['Safety', 'OLLAMA_URL pinned to loopback (127.0.0.1 / localhost / ::1); untrusted output filtered against DB'],
    ['Offline', 'Ollama down or slow → 200 deterministic scorer with per-card reasons (never 5xx)'],
  ];
  stages.forEach(([h, d], i) => {
    const y = 2.38 + i * 0.94;
    text(s, h, { x: M + 0.3, y, w: 1.15, h: 0.4, fontSize: 14, bold: true, color: C.tv, fontFace: 'Consolas' });
    text(s, d, { x: M + 1.48, y, w: 4.2, h: 0.86, fontSize: 13.5, color: C.ink2 });
  });

  card(s, 6.8, 1.6, 5.93, 2.28);
  text(s, 'Real-Time SSE, Ctrl+K & /status Telemetry', { x: 7.1, y: 1.78, w: 5.4, h: 0.42, fontSize: 18, bold: true, color: C.ink });
  text(s, [
    { text: 'GET /api/events/stream: native EventSource (50-client cap, 25 s heartbeat, allowlisted public log/like events)', options: { bullet: true, breakLine: true } },
    { text: 'Ctrl+K palette: instant local search + “Ask Canon AI” hand-off on every route', options: { bullet: true, breakLine: true } },
    { text: '/status: live MongoDB counts, ApiCache hit rate, Ollama, STACKBREAKER, SSE & crossOriginIsolated', options: { bullet: true } },
  ], { x: 7.1, y: 2.25, w: 5.4, h: 1.5, fontSize: 13.5, paraSpaceAfter: 4 });

  card(s, 6.8, 4.06, 5.93, 2.29);
  text(s, 'Canvas Taste Card (PNG) & Log Portability', { x: 7.1, y: 4.24, w: 5.4, h: 0.42, fontSize: 18, bold: true, color: C.ink });
  text(s, [
    { text: '1200×630 offscreen HTML5 <canvas> card: KPIs, media split bar, top 3 genres, 4 pinned/top-rated tiles', options: { bullet: true, breakLine: true } },
    { text: 'Zero-taint offline guarantee: only /assets/* images touch canvas; remote covers render as typographic tiles', options: { bullet: true, breakLine: true } },
    { text: 'GET /api/logs/export?format=json|csv: owner-only, RFC-4180 quoting & formula-injection neutralization', options: { bullet: true } },
  ], { x: 7.1, y: 4.72, w: 5.4, h: 1.5, fontSize: 13.5, paraSpaceAfter: 4 });

  source(s, 'Source: docs/SPEC.md §5, §7.6, §7.13, §7.14; server/routes/ai.js, events.js, system.js, logs.js; client/src/utils/tasteCardCanvas.js');
}

// 10. Metrics
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  title(s, 'Quality is measured, not asserted: every number here was re-run for this viva');
  const tiles = [
    ['285 / 285', 'backend tests pass (26 files, Vitest + Supertest: AI, SSE, status, export CSV/JSON, proxy & ROMs)', C.game],
    ['97.72%', 'line coverage (95.66% statements · 86.45% branches · 96.30% functions)', C.game],
    ['355 titles', 'offline-first catalog (115 movies · 115 TV · 115 games · 10 playable arcade · 6 users · 197 logs)', C.movie],
    ['0 px', 'horizontal overflow at 375, 390 and 1440 px on every route; 0 console & network errors', C.tv],
    ['<Poster> only', 'raw <img> is an ESLint error; crossOriginIsolated = true verified on /status & /play/*', C.star],
    ['100 a11y', 'Lighthouse accessibility + WCAG keyboard focus on Ctrl+K, forms, charts & export actions', C.tv],
  ];
  tiles.forEach(([big, small, color], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = M + col * 4.1, y = 1.6 + row * 2.4, w = 3.93, h = 2.15;
    card(s, x, y, w, h);
    s.addShape(pptx.shapes.RECTANGLE, { x, y, w, h: 0.08, fill: { color }, line: { color, width: 0 } });
    text(s, big, { x: x + 0.3, y: y + 0.35, w: w - 0.5, h: 0.8, fontSize: 36, bold: true, color: C.ink });
    text(s, small, { x: x + 0.3, y: y + 1.2, w: w - 0.5, h: 0.85, fontSize: 14.5 });
  });
  source(s, 'Sources: npm run check, npm run build, npm run seed; live Chrome CDP verification across /, /explore, /arcade, /play/*, /status & /profile/*');
}

// 11. Demo plan
{
  const s = pptx.addSlide({ masterName: 'CANON' });
  title(s, 'A five-minute demo walks one user through every graded concept, in this order');
  const steps = [
    ['0:00', 'Log in: demo / canon-demo-2026', 'Hard refresh: session survives; /api/auth/me shows session vars; Live SSE dot active', C.tv],
    ['0:45', 'Ctrl+K & Ask Canon (/explore)', 'Instant local search across 355 titles → natural-language vibe query via local Ollama', C.tv],
    ['1:45', 'Log a title & The Witcher hub', 'HTML5 + custom validation; idempotent PUT upsert; hub completion jumps 50% → 67%', C.game],
    ['2:45', 'Profile: Taste Card & Export', 'Compare taste with mira (88%), download 1200×630 Taste Card PNG & CSV/JSON export', C.movie],
    ['3:30', 'Canon Arcade (/arcade → /play)', 'Launch STACKBREAKER (C++ proxy :8080) & DOOM (EmulatorJS WASM) → Finish & Log Session', C.game],
    ['4:20', 'Leaderboard & /status telemetry', 'Expand Bayesian score breakdown; inspect live DB, cache, Ollama, SSE & crossOriginIsolated', C.star],
  ];
  steps.forEach(([t, h, d, color], i) => {
    const y = 1.55 + i * 0.82;
    text(s, t, { x: M, y: y + 0.12, w: 0.9, h: 0.5, fontSize: 18, bold: true, color: C.muted, fontFace: 'Consolas' });
    card(s, M + 1.05, y, W - 2 * M - 1.05, 0.7);
    stripe(s, M + 1.05, y, 0.7, color);
    text(s, h, { x: M + 1.35, y: y + 0.15, w: 4.3, h: 0.45, fontSize: 18, bold: true, color: C.ink });
    text(s, d, { x: M + 5.8, y: y + 0.17, w: 6.25, h: 0.45, fontSize: 14.5 });
  });
  text(s, 'Run with npm run demo (offline-safe, no file watcher). Backup architecture & ERD diagram: docs/architecture.html', { x: M, y: 6.5, w: W - 2 * M, h: 0.4, fontSize: 15, color: C.muted });
}

pptx.writeFile({ fileName: OUT }).then((f) => process.stdout.write(`wrote ${f}\n`));
