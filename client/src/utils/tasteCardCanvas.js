// Offscreen HTML5 <canvas> generator for the 1200x630 Canon Taste Card PNG.
// Zero-taint / offline guarantee: ONLY same-origin local /assets/... images are drawn onto the canvas.
// Remote URLs (TMDB/RAWG) and failed loads always render a procedural typographic cover tile instead.

const W = 1200;
const H = 630;
const FONT_SANS = "'Host Grotesk', system-ui, -apple-system, sans-serif";
const FONT_MONO = "'JetBrains Mono', ui-monospace, monospace";

const C = {
  canvas: '#0e1014',
  surface: '#161a21',
  raised: '#1d222b',
  line: '#2a303b',
  lineStrong: '#3b4351',
  ink: '#eef0f3',
  ink2: '#b9bfc8',
  muted: '#8d94a0',
  star: '#e9b949',
  GAME: '#83ab30',
  MOVIE: '#c84b2a',
  TV: '#2a93c4',
};

const TYPE_LABELS = { GAME: 'Game', MOVIE: 'Movie', TV: 'TV' };
const TYPE_PLURAL = { GAME: 'Games', MOVIE: 'Movies', TV: 'TV' };
const TILE_TINT = {
  GAME: ['#1b2412', '#131814'],
  MOVIE: ['#281612', '#161418'],
  TV: ['#11212c', '#13171e'],
};

/** Strictly allow only same-origin local /assets/... paths to avoid CORS taint and offline requests. */
export function isSafeLocalAsset(url) {
  return typeof url === 'string' && url.startsWith('/assets/') && !url.includes('..');
}

function loadLocalImage(url) {
  if (!isSafeLocalAsset(url)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new window.Image();
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 3000);
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fillRoundRect(ctx, x, y, w, h, r, fill, stroke) {
  roundRectPath(ctx, x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else if (!line) {
      lines.push(truncate(ctx, word, maxWidth));
    } else {
      lines.push(line);
      line = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  const consumed = lines.join(' ').split(/\s+/).length;
  if (consumed < words.length && lines.length) {
    lines[lines.length - 1] = truncate(ctx, `${lines[lines.length - 1]}…`, maxWidth);
  }
  return lines.slice(0, maxLines);
}

function truncate(ctx, text, maxWidth) {
  let s = String(text ?? '');
  if (ctx.measureText(s).width <= maxWidth) return s;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
}

function selectShowcase(profile, logs) {
  const ratingByKey = new Map();
  for (const log of logs) {
    if (log.media?.mediaKey && log.rating != null) ratingByKey.set(log.media.mediaKey, log.rating);
  }
  const picked = [];
  const seen = new Set();
  // Interleave pinned favourites across GAME, MOVIE, TV first so the card reflects cross-media taste.
  const buckets = ['GAME', 'MOVIE', 'TV'].map((t) => profile.favorites?.[t] ?? []);
  const maxLen = Math.max(0, ...buckets.map((b) => b.length));
  for (let i = 0; i < maxLen && picked.length < 4; i++) {
    for (const bucket of buckets) {
      const m = bucket[i];
      if (!m || seen.has(m.mediaKey) || picked.length >= 4) continue;
      seen.add(m.mediaKey);
      picked.push({ media: m, rating: ratingByKey.get(m.mediaKey) ?? null, pinned: true });
    }
  }
  const sortedLogs = [...logs].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
  for (const log of sortedLogs) {
    if (picked.length >= 4) break;
    const m = log.media;
    if (!m || seen.has(m.mediaKey)) continue;
    seen.add(m.mediaKey);
    picked.push({ media: m, rating: log.rating ?? null, pinned: false });
  }
  return picked;
}

function topGenres(profile, logs) {
  const freq = new Map();
  for (const log of logs) {
    for (const g of log.media?.genres ?? []) freq.set(g, (freq.get(g) ?? 0) + 1);
  }
  if (!freq.size) {
    for (const list of Object.values(profile.favorites ?? {})) {
      for (const m of list ?? []) {
        for (const g of m.genres ?? []) freq.set(g, (freq.get(g) ?? 0) + 1);
      }
    }
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3);
}

function drawCoverTile(ctx, x, y, w, h, item, img) {
  const accent = C[item.media.type] ?? C.ink2;
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 8);
  ctx.clip();

  if (img) {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    const [topCol, botCol] = TILE_TINT[item.media.type] ?? ['#1d222b', '#12151b'];
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, topCol);
    grad.addColorStop(1, botCol);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    // Top medium accent bar
    ctx.fillStyle = accent;
    ctx.fillRect(x, y, w, 5);

    // Subtle geometric accent lines
    ctx.strokeStyle = 'rgba(238, 240, 243, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.65, y);
    ctx.lineTo(x + w, y + h * 0.35);
    ctx.moveTo(x, y + h * 0.72);
    ctx.lineTo(x + w * 0.45, y + h);
    ctx.stroke();

    // Medium tag
    ctx.fillStyle = accent;
    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillText(item.media.type, x + 10, y + 22);

    // Procedural typographic title
    ctx.fillStyle = C.ink;
    ctx.font = `600 13px ${FONT_SANS}`;
    const lines = wrapLines(ctx, item.media.title, w - 20, 4);
    lines.forEach((line, idx) => ctx.fillText(line, x + 10, y + 44 + idx * 17));

    // Bottom year + rating badge
    ctx.fillStyle = C.muted;
    ctx.font = `500 11px ${FONT_MONO}`;
    if (item.media.year) ctx.fillText(String(item.media.year), x + 10, y + h - 12);
    if (item.rating != null) {
      const badge = `${(item.rating / 2).toFixed(item.rating % 2 ? 1 : 0)}★`;
      const bw = ctx.measureText(badge).width + 10;
      fillRoundRect(ctx, x + w - bw - 8, y + h - 25, bw, 18, 4, 'rgba(233, 185, 73, 0.16)', C.star);
      ctx.fillStyle = C.star;
      ctx.font = `600 10px ${FONT_MONO}`;
      ctx.fillText(badge, x + w - bw - 3, y + h - 12);
    }
  }
  ctx.restore();

  roundRectPath(ctx, x, y, w, h, 8);
  ctx.strokeStyle = C.lineStrong;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawShowcaseCard(ctx, x, y, w, h, item, img) {
  fillRoundRect(ctx, x, y, w, h, 12, C.surface, C.line);
  const accent = C[item.media.type] ?? C.ink2;
  drawCoverTile(ctx, x + 14, y + 14, 102, 154, item, img);

  const tx = x + 130;
  const tw = w - 144;
  // Medium pill
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(tx + 4, y + 26, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.ink2;
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillText(TYPE_LABELS[item.media.type].toUpperCase(), tx + 14, y + 30);

  if (item.pinned) {
    ctx.fillStyle = C.muted;
    ctx.font = `500 10px ${FONT_MONO}`;
    ctx.fillText('PINNED', x + w - 50, y + 30);
  }

  // Title
  ctx.fillStyle = C.ink;
  ctx.font = `600 16px ${FONT_SANS}`;
  const lines = wrapLines(ctx, item.media.title, tw, 3);
  lines.forEach((line, i) => ctx.fillText(line, tx, y + 58 + i * 21));

  // Year & genre
  const metaY = y + 58 + lines.length * 21 + 10;
  ctx.fillStyle = C.muted;
  ctx.font = `400 12px ${FONT_SANS}`;
  const meta = [item.media.year, item.media.genres?.[0]].filter(Boolean).join(' · ');
  if (meta) ctx.fillText(truncate(ctx, meta, tw), tx, Math.min(metaY, y + h - 42));

  // Rating pill
  if (item.rating != null) {
    const label = `★ ${(item.rating / 2).toFixed(item.rating % 2 ? 1 : 0)} / 5`;
    fillRoundRect(ctx, tx, y + h - 38, 84, 24, 6, 'rgba(233, 185, 73, 0.14)', 'rgba(233, 185, 73, 0.45)');
    ctx.fillStyle = C.star;
    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.fillText(label, tx + 9, y + h - 22);
  }
}

function drawProportionalBar(ctx, x, y, w, counts) {
  const segments = [
    { key: 'MOVIE', count: counts.MOVIE?.logged ?? 0, color: C.MOVIE },
    { key: 'TV', count: counts.TV?.logged ?? 0, color: C.TV },
    { key: 'GAME', count: counts.GAME?.logged ?? 0, color: C.GAME },
  ];
  const total = segments.reduce((n, s) => n + s.count, 0);

  ctx.fillStyle = C.muted;
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillText('MEDIA SPLIT', x, y);

  const barY = y + 14;
  const barH = 22;
  fillRoundRect(ctx, x, barY, w, barH, 6, C.raised, C.line);

  if (total > 0) {
    ctx.save();
    roundRectPath(ctx, x, barY, w, barH, 6);
    ctx.clip();
    const active = segments.filter((s) => s.count > 0);
    const gap = 3;
    const usable = w - gap * Math.max(0, active.length - 1);
    let cursor = x;
    active.forEach((seg, idx) => {
      const segW = idx === active.length - 1 ? x + w - cursor : Math.max(8, Math.round((seg.count / total) * usable));
      ctx.fillStyle = seg.color;
      ctx.fillRect(cursor, barY, segW, barH);
      cursor += segW + gap;
    });
    ctx.restore();
  }

  // Legend row
  let lx = x;
  const ly = barY + 44;
  for (const seg of segments) {
    const pct = total ? Math.round((seg.count / total) * 100) : 0;
    ctx.fillStyle = seg.color;
    ctx.beginPath();
    ctx.arc(lx + 5, ly - 4, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.ink2;
    ctx.font = `500 13px ${FONT_SANS}`;
    const label = `${TYPE_PLURAL[seg.key]} ${seg.count} (${pct}%)`;
    ctx.fillText(label, lx + 15, ly);
    lx += ctx.measureText(label).width + 32;
  }
}

/**
 * Renders a 1200x630 dark-editorial Canon Taste Card onto an offscreen HTML5 canvas.
 * @param {{ profile: any, stats: any, logs: any[], archetype?: string | null }} input
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function renderTasteCardCanvas({ profile, stats, logs = [], archetype = null }) {
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => null);
  }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Background + subtle top accent strip
  ctx.fillStyle = C.canvas;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.GAME;
  ctx.fillRect(0, 0, W / 3, 4);
  ctx.fillStyle = C.MOVIE;
  ctx.fillRect(W / 3, 0, W / 3, 4);
  ctx.fillStyle = C.TV;
  ctx.fillRect((W / 3) * 2, 0, W / 3, 4);

  // Outer frame
  fillRoundRect(ctx, 20, 20, W - 40, H - 40, 16, null, C.line);

  // Brand header
  const padX = 52;
  [C.GAME, C.MOVIE, C.TV].forEach((col, i) => {
    fillRoundRect(ctx, padX + i * 16, 48, 12, 5, 2, col);
  });
  ctx.fillStyle = C.ink;
  ctx.font = `700 24px ${FONT_SANS}`;
  ctx.fillText('Canon', padX + 58, 59);

  ctx.fillStyle = C.muted;
  ctx.font = `500 12px ${FONT_MONO}`;
  ctx.fillText('·  TASTE CARD', padX + 136, 57);

  const stamp = new Date().toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }).toUpperCase();
  ctx.textAlign = 'right';
  ctx.fillStyle = C.muted;
  ctx.font = `500 12px ${FONT_MONO}`;
  ctx.fillText(`GAMES · MOVIES · TV  ·  ${stamp}`, W - padX, 57);
  ctx.textAlign = 'left';

  // Header divider
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, 84);
  ctx.lineTo(W - padX, 84);
  ctx.stroke();

  // Left column: identity, KPIs, proportional bar, top 3 genres
  const leftW = 496;
  ctx.fillStyle = C.ink;
  ctx.font = `700 38px ${FONT_SANS}`;
  ctx.fillText(truncate(ctx, profile.displayName ?? profile.username, leftW), padX, 138);

  ctx.fillStyle = C.ink2;
  ctx.font = `500 17px ${FONT_MONO}`;
  const handle = `@${profile.username}`;
  ctx.fillText(handle, padX, 168);

  const badgeText = typeof archetype === 'string' ? archetype.trim() : '';
  if (badgeText) {
    const handleW = ctx.measureText(handle).width;
    const badgeX = padX + handleW + 14;
    const maxBadgeW = leftW - handleW - 14;
    if (maxBadgeW >= 110) {
      ctx.font = `600 12px ${FONT_MONO}`;
      const label = truncate(ctx, `✦ ${badgeText.toUpperCase()}`, maxBadgeW - 22);
      const bw = Math.min(maxBadgeW, ctx.measureText(label).width + 22);
      fillRoundRect(ctx, badgeX, 149, bw, 26, 999, 'rgba(76, 200, 244, 0.14)', 'rgba(76, 200, 244, 0.55)');
      ctx.fillStyle = '#4cc8f4';
      ctx.fillText(label, badgeX + 11, 166);
    }
  }

  const counts = profile.counts ?? { GAME: { logged: 0, completed: 0 }, MOVIE: { logged: 0, completed: 0 }, TV: { logged: 0, completed: 0 } };
  const totalLogged = (counts.GAME?.logged ?? 0) + (counts.MOVIE?.logged ?? 0) + (counts.TV?.logged ?? 0);
  const totalCompleted = (counts.GAME?.completed ?? 0) + (counts.MOVIE?.completed ?? 0) + (counts.TV?.completed ?? 0);

  const gameHours = stats?.totals?.GAME?.hoursPlayed ?? 0;
  const movieHours = (stats?.totals?.MOVIE?.minutesWatched ?? 0) / 60;
  const tvEpisodes = stats?.totals?.TV?.episodesWatched ?? 0;
  const totalHours = Math.round(gameHours + movieHours + tvEpisodes * 0.75);

  // KPI cards
  const kpiY = 194;
  const kpiH = 104;
  const kpiW = 240;
  fillRoundRect(ctx, padX, kpiY, kpiW, kpiH, 12, C.surface, C.line);
  ctx.fillStyle = C.muted;
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillText('TITLES LOGGED', padX + 18, kpiY + 26);
  ctx.fillStyle = C.ink;
  ctx.font = `700 34px ${FONT_MONO}`;
  ctx.fillText(totalLogged.toLocaleString(), padX + 18, kpiY + 66);
  ctx.fillStyle = C.ink2;
  ctx.font = `400 13px ${FONT_SANS}`;
  ctx.fillText(`${totalCompleted} finished`, padX + 18, kpiY + 89);

  const kpi2X = padX + kpiW + 16;
  fillRoundRect(ctx, kpi2X, kpiY, kpiW, kpiH, 12, C.surface, C.line);
  ctx.fillStyle = C.muted;
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillText('HOURS TRACKED', kpi2X + 18, kpiY + 26);
  ctx.fillStyle = C.ink;
  ctx.font = `700 34px ${FONT_MONO}`;
  ctx.fillText(`${totalHours.toLocaleString()}h`, kpi2X + 18, kpiY + 66);
  ctx.fillStyle = C.ink2;
  ctx.font = `400 12px ${FONT_SANS}`;
  ctx.fillText(truncate(ctx, `${Math.round(gameHours)}h play · ${Math.round(movieHours)}h film · ${tvEpisodes} ep`, kpiW - 36), kpi2X + 18, kpiY + 89);

  // Proportional Movies / TV / Games bar
  drawProportionalBar(ctx, padX, 336, leftW, counts);

  // Top 3 genres
  const genres = topGenres(profile, logs);
  ctx.fillStyle = C.muted;
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillText('TOP GENRES', padX, 444);

  let gx = padX;
  const gy = 460;
  if (genres.length) {
    for (const [name, count] of genres) {
      const label = `${name} · ${count}`;
      ctx.font = `500 14px ${FONT_SANS}`;
      const pw = Math.min(180, ctx.measureText(label).width + 28);
      if (gx + pw > padX + leftW) break;
      fillRoundRect(ctx, gx, gy, pw, 38, 8, C.raised, C.lineStrong);
      ctx.fillStyle = C.ink;
      ctx.fillText(truncate(ctx, label, pw - 20), gx + 14, gy + 24);
      gx += pw + 10;
    }
  } else {
    ctx.fillStyle = C.muted;
    ctx.font = `400 14px ${FONT_SANS}`;
    ctx.fillText('Log titles to reveal top genres', padX, gy + 24);
  }

  // Right column: 2x2 showcase of pinned favorites or top-rated titles
  const rightX = 584;
  ctx.fillStyle = C.muted;
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillText('PINNED & TOP-RATED', rightX, 118);

  const showcase = selectShowcase(profile, logs);
  const images = await Promise.all(showcase.map((item) => loadLocalImage(item.media.posterUrl)));
  const cardW = 274;
  const cardH = 182;
  const gap = 16;
  showcase.forEach((item, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawShowcaseCard(ctx, rightX + col * (cardW + gap), 134 + row * (cardH + gap), cardW, cardH, item, images[i]);
  });

  // Footer
  ctx.fillStyle = C.muted;
  ctx.font = `400 12px ${FONT_MONO}`;
  ctx.fillText('Generated locally in Canon · Cross-Media Tracker', padX, H - 40);

  return canvas;
}

/**
 * Generates the Taste Card PNG, triggers a browser download, and revokes the object URL.
 * @param {{ profile: any, stats: any, logs: any[] }} input
 * @returns {Promise<{ blob: Blob, filename: string }>}
 */
export async function downloadTasteCard(input) {
  const canvas = await renderTasteCardCanvas(input);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode PNG image'))), 'image/png');
  });
  const slug = String(input.profile?.username ?? 'user').replace(/[^a-z0-9_-]/gi, '') || 'user';
  const filename = `canon-taste-card-${slug}.png`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { blob, filename };
}
