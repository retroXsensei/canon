// Galaxy renderer (SPEC §7.15): paints one frame of the star map. Glows are pre-rendered sprites, because canvas shadows are too slow for 500+ stars.
import { hash01 } from './galaxyLayout.js';

// The luminous tokens from index.css (canvas cannot read Tailwind classes) plus the arcade magenta.
const TINT = { GAME: '#b5e04f', MOVIE: '#ff8a5c', TV: '#4cc8f4' };
const GOLD = '#f2c45a';
const MAGENTA = '#ff5fc8';
const INK = '#eef0f3';
const SUN = '#ffe9cf';
// Nebula hues sit deeper than the stars; the star tints themselves turn to mud when clouds overlap.
const NEBULA = { GAME: '#1f8f6b', MOVIE: '#b8325e', TV: '#2458d6', GOLD: '#a8369c' };
const FONT = '"Host Grotesk", ui-sans-serif, system-ui, sans-serif';
const TAU = Math.PI * 2;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const fadeIn = (v, from, to) => clamp01((v - from) / (to - from));

/** On-screen radius in CSS px: grows slower than the zoom, so stars stay visible far out and don't balloon close in. */
export const screenRadius = (n, zoom) => n.r * zoom ** 0.6 * (n.kind === 'hub' ? 1.05 : 1.2);

/** Radial sprite from [stop, alpha, color?] entries. */
function glowSprite(color, stops, size = 128) {
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const g = sprite.getContext('2d');
  const fill = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([at, alpha, tone = color]) => fill.addColorStop(at, tone + Math.round(alpha * 255).toString(16).padStart(2, '0')));
  g.fillStyle = fill;
  g.fillRect(0, 0, size, size);
  return sprite;
}

const STAR_GLOW = [[0, 0.95], [0.12, 0.6], [0.3, 0.2], [0.6, 0.05], [1, 0]];
const CORE = [[0, 1, '#ffffff'], [0.34, 1, '#ffffff'], [0.62, 1], [0.86, 0.95], [1, 0]]; // white-hot centre melting into the colour, soft rim
const CLOUD = [[0, 0.5], [0.35, 0.28], [0.7, 0.08], [1, 0]];

/** Control point of a bridge's gentle arc. */
function bend(a, b) {
  return { x: (a.x + b.x) / 2 - (b.y - a.y) * 0.14, y: (a.y + b.y) / 2 + (b.x - a.x) * 0.14 };
}

/** @param {HTMLCanvasElement} canvas @returns {(galaxy: any, view: any) => void} */
export function createRenderer(canvas) {
  const g = canvas.getContext('2d');
  const glow = Object.fromEntries(Object.entries({ ...TINT, GOLD, MAGENTA, SUN }).map(([k, c]) => [k, glowSprite(c, STAR_GLOW)]));
  const core = Object.fromEntries(Object.entries({ ...TINT, SUN }).map(([k, c]) => [k, glowSprite(c, CORE)]));
  const cloud = Object.fromEntries(Object.entries(NEBULA).map(([k, c]) => [k, glowSprite(c, CLOUD, 256)]));
  const dust = Array.from({ length: 620 }, (_, i) => ({ u: hash01(`${i}u`), v: hash01(`${i}v`), depth: 0.08 + (i % 3) * 0.12, size: 0.7 + hash01(`${i}s`) * 1.1, phase: hash01(`${i}p`) * TAU }));
  const widths = new Map();
  document.fonts?.ready.then(() => widths.clear()); // measured again once Host Grotesk is in

  let view;
  let zoom = 1;
  const sx = (n) => (n.x - view.cam.x) * zoom + view.w / 2;
  const sy = (n) => (n.y - view.cam.y) * zoom + view.h / 2;
  const seen = (x, y, pad) => x > -pad && y > -pad && x < view.w + pad && y < view.h + pad;
  const sprite = (image, x, y, r, alpha) => {
    g.globalAlpha = clamp01(alpha);
    g.drawImage(image, x - r, y - r, r * 2, r * 2);
  };
  const disc = (x, y, r, color, alpha) => {
    g.globalAlpha = clamp01(alpha);
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  };
  const ring = (x, y, r, color, width, alpha, from = 0, to = TAU) => {
    g.globalAlpha = clamp01(alpha);
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(x, y, r, from, to);
    g.stroke();
  };

  function drawDust() {
    const { w, h, cam, time, calm } = view;
    g.fillStyle = '#cfd8ea';
    for (const d of dust) {
      const shift = calm ? 0 : d.depth;
      const x = (((d.u * w - cam.x * shift - time * shift * 9) % w) + w) % w;
      const y = (((d.v * h - cam.y * shift) % h) + h) % h;
      g.globalAlpha = (0.24 + d.depth * 1.3) * (calm ? 0.8 : 0.7 + 0.3 * Math.sin(time * 0.9 + d.phase));
      g.fillRect(x, y, d.size, d.size);
    }
  }

  function drawClouds(clusters) {
    for (const c of clusters) {
      const x = sx(c.hub ?? c);
      const y = sy(c.hub ?? c);
      const r = (c.radius * 2.3 + 60) * zoom;
      if (!seen(x, y, r)) continue;
      const lit = c.members.reduce((sum, n) => sum + n.lit, 0) / (c.members.length || 1);
      sprite(cloud[c.tint], x, y, r, (c.kind === 'hub' ? 0.34 : 0.46) * (0.3 + 0.7 * lit) * Math.min(1, 1 / zoom));
    }
  }

  /** Faint cross-cluster haze: one path, one stroke, however many bridges there are. */
  function drawHaze(bridges) {
    g.globalAlpha = 0.036 * view.haze;
    g.strokeStyle = '#9fb4d8';
    g.lineWidth = 0.8;
    g.beginPath();
    for (const [a, b] of bridges) {
      const c = bend(a, b);
      g.moveTo(sx(a), sy(a));
      g.quadraticCurveTo(sx(c), sy(c), sx(b), sy(b));
    }
    g.stroke();
  }

  function drawFilaments(suns) {
    g.lineWidth = Math.min(1.4, 0.7 + zoom * 0.25);
    for (const hub of suns) {
      const x = sx(hub);
      const y = sy(hub);
      for (const n of hub.members) {
        g.globalAlpha = clamp01(0.42 * n.lit * (0.4 + 0.6 * hub.lit));
        g.strokeStyle = TINT[n.type];
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(sx(n), sy(n));
        g.stroke();
      }
    }
  }

  /** The focused star's connections: a soft wide stroke, a bright thin one, and a spark travelling outwards. */
  function drawIgnited(focus) {
    const spark = (view.time * 0.55) % 1;
    const links = focus.kind === 'hub' ? focus.members.map((n) => [n, false]) : [...focus.hubs.map((n) => [n, false]), ...focus.kin.map((n) => [n, true])];
    for (const [n, curved] of links) {
      const c = curved ? bend(focus, n) : { x: (focus.x + n.x) / 2, y: (focus.y + n.y) / 2 };
      const p = [sx(focus), sy(focus), sx(c), sy(c), sx(n), sy(n)];
      g.strokeStyle = TINT[n.type] ?? SUN;
      for (const [width, alpha] of [[5, 0.14], [1.5, 0.85]]) {
        g.globalAlpha = alpha;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.quadraticCurveTo(p[2], p[3], p[4], p[5]);
        g.stroke();
      }
      if (view.calm) continue;
      const t = (spark + n.phase) % 1;
      const u = 1 - t;
      disc(u * u * p[0] + 2 * u * t * p[2] + t * t * p[4], u * u * p[1] + 2 * u * t * p[3] + t * t * p[5], 1.9, '#ffffff', Math.sin(t * Math.PI));
    }
  }

  function drawStar(n, x, y, r) {
    const hot = n === view.hover || n === view.selected;
    sprite(glow[n.type], x, y, r * (hot ? 6 : 4.2), n.lit * 0.85);
    sprite(core[n.type], x, y, r * 1.12, 0.1 + n.lit * 0.9);
    if (n.logged) ring(x, y, r + 3.5, INK, 1.4, n.lit * 0.9);
    if (n === view.selected) ring(x, y, r + 8, INK, 1.2, 0.8);
  }

  /** Playable arcade titles: a gold diamond with four rays inside a gold and a magenta halo. */
  function drawSupernova(n, x, y, r) {
    const pulse = view.calm ? 0.5 : 0.5 + 0.5 * Math.sin(view.time * 2.3 + n.phase);
    const hot = n === view.hover || n === view.selected ? 1.25 : 1;
    sprite(glow.MAGENTA, x, y, r * (5.6 + pulse * 1.6) * hot, n.lit * 0.75);
    sprite(glow.GOLD, x, y, r * (3.6 + pulse) * hot, n.lit);
    ring(x, y, r * 1.75, GOLD, 1.5, n.lit * 0.9);
    ring(x, y, r * (2.3 + pulse * 0.35), MAGENTA, 1.2, n.lit * (0.85 - pulse * 0.4));
    const spike = (long, waist, color, alpha) => {
      g.globalAlpha = clamp01(alpha);
      g.fillStyle = color;
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const reach = i % 2 ? waist : long;
        g.lineTo(x + Math.sin((i * TAU) / 8) * reach, y - Math.cos((i * TAU) / 8) * reach);
      }
      g.fill();
    };
    spike(r * (2.5 + pulse * 0.6) * hot, r * 0.3, '#fff1cc', n.lit * 0.9);
    spike(r * 1.15, r * 0.8, GOLD, 0.12 + n.lit * 0.88);
    disc(x, y, r * 0.42, '#ffffff', n.lit);
    if (n.logged) ring(x, y, r * 2.9, INK, 1.4, n.lit * 0.9);
    if (n === view.selected) ring(x, y, r * 3.3, INK, 1.2, 0.8);
  }

  /** Franchise sun: white-hot core, a halo split by medium (its games : films : TV), and an outer orbit with a moon. */
  function drawSun(n, x, y, r) {
    const hot = n === view.hover || n === view.selected ? 1.2 : 1;
    const spin = view.calm ? n.phase : view.time * 0.12 + n.phase;
    sprite(glow.SUN, x, y, r * 7 * hot, n.lit * 0.45);
    sprite(glow.SUN, x, y, r * 3.2 * hot, n.lit);
    sprite(core.SUN, x, y, r * 1.1, 0.12 + n.lit * 0.88);
    let from = spin;
    for (const type of ['GAME', 'MOVIE', 'TV']) {
      const sweep = (n.counts[type] / (n.members.length || 1)) * TAU;
      if (sweep) ring(x, y, r * 1.6, TINT[type], 2.2, 0.12 + n.lit * 0.85, from + 0.06, from + Math.max(0.1, sweep - 0.06));
      from += sweep;
    }
    ring(x, y, r * 2.15, SUN, 0.8, n.lit * 0.35);
    disc(x + Math.cos(-spin * 1.7) * r * 2.15, y + Math.sin(-spin * 1.7) * r * 2.15, 1.9, SUN, n.lit * 0.9);
    if (n === view.selected) ring(x, y, r * 2.6, INK, 1.3, 0.8);
  }

  function drawNodes(nodes) {
    for (const n of nodes) {
      const x = sx(n);
      const y = sy(n);
      const r = screenRadius(n, zoom);
      if (!seen(x, y, r * 6)) continue;
      if (n.kind === 'hub') drawSun(n, x, y, r);
      else if (n.playable) drawSupernova(n, x, y, r);
      else drawStar(n, x, y, r);
    }
  }

  const widthOf = (text, font) => {
    const key = font + text;
    if (!widths.has(key)) {
      g.font = font;
      widths.set(key, g.measureText(text).width);
    }
    return widths.get(key);
  };
  const write = (text, font, x, y, color, alpha) => {
    g.font = font;
    g.globalAlpha = clamp01(alpha);
    g.strokeStyle = 'rgba(5, 6, 10, 0.6)';
    g.lineWidth = 3;
    g.strokeText(text, x, y);
    g.fillStyle = color;
    g.fillText(text, x, y);
  };

  /** 0–1 wish to be named: suns always; the focus and its connections; then everything as the zoom closes in. */
  function labelWish(n, near) {
    if (n.kind === 'hub') return Math.max(0.38, n.lit);
    if (n === view.hover || n === view.selected) return 1;
    if (near.has(n)) return zoom > 0.7 ? 0.95 : 0;
    return fadeIn(zoom, n.playable ? 0.38 : 1.25, n.playable ? 0.48 : 1.7) * fadeIn(n.lit, 0.25, 0.8);
  }

  /** Names are placed most-important first; a name that would cover another one waits. Franchise names may sit above or below, and only avoid other suns if they can.. */
  function drawLabels(galaxy) {
    const taken = [];
    const suns = galaxy.suns.map((s) => {
      const r = screenRadius(s, zoom) * 1.6;
      return { x: sx(s) - r, y: sy(s) - r, w: r * 2, h: r * 2 };
    });
    const clear = (b, others) => !others.some((t) => b.x < t.x + t.w && t.x < b.x + b.w && b.y < t.y + t.h && t.y < b.y + b.h);
    const free = (b) => clear(b, taken) && clear(b, suns);
    const near = new Set([view.hover, view.selected].flatMap((n) => (n ? (n.kind === 'hub' ? n.members : [...n.kin, ...n.hubs]) : [])));
    const rank = (n) => (n === view.hover ? 0 : n === view.selected ? 1 : n.kind === 'hub' ? 2 : n.playable ? 3 : near.has(n) ? 4 : 5);
    const wanted = [];
    for (const n of galaxy.nodes) {
      const wish = labelWish(n, near);
      if (wish > 0.03 || n.labelAlpha > 0.03) wanted.push({ n, wish, rank: rank(n) });
    }
    wanted.sort((a, b) => a.rank - b.rank || b.n.r - a.n.r);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const { n, wish } of wanted) {
      const hub = n.kind === 'hub';
      const x = sx(n);
      const y = sy(n);
      if (!seen(x, y, 120)) continue;
      const size = hub ? Math.round(Math.min(19, 14 + zoom * 1.6)) : 14;
      const font = `${hub ? 600 : 500} ${size}px ${FONT}`;
      const w = widthOf(n.label, font) + 8;
      const h = size + 6;
      const gap = screenRadius(n, zoom) * (hub ? 2.2 : n.playable ? 2.5 : 1) + 5 + h / 2;
      const spots = [[0, gap], ...(hub ? [[0, -gap]] : [])];
      const boxAt = ([ox, oy]) => ({ x: x + ox - w / 2, y: y + oy - h / 2, w, h });
      const spot = spots.find((s) => free(boxAt(s))) ?? (hub ? spots.find((s) => clear(boxAt(s), taken)) : undefined);
      const shown = spot || n === view.hover || n === view.selected;
      n.labelAlpha += ((shown ? wish : 0) - n.labelAlpha) * 0.16;
      if (n.labelAlpha < 0.03) continue;
      const [ox, oy] = spot ?? spots[0];
      if (shown) taken.push(boxAt([ox, oy]));
      write(n.label, font, x + ox, y + oy, hub ? '#ffffff' : n.playable ? '#ffe3a1' : INK, n.labelAlpha);
    }
    drawRegionNames(galaxy.clusters, free);
  }

  function drawRegionNames(clusters, free) {
    const font = `500 14px ${FONT}`;
    for (const c of clusters) {
      if (c.kind === 'hub') continue;
      const x = sx(c);
      const y = sy(c) - (c.radius + 10) * zoom - 10;
      const w = widthOf(c.name, font) + 8;
      if (!seen(x, y, 80) || !free({ x: x - w / 2, y: y - 10, w, h: 20 })) continue;
      write(c.name, font, x, y, c.kind === 'arcade' ? GOLD : '#b9bfc8', 0.85 * (0.35 + 0.65 * view.haze));
    }
  }

  return (galaxy, nextView) => {
    view = nextView;
    zoom = view.cam.z;
    g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, view.w, view.h);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    drawDust();
    g.globalCompositeOperation = 'lighter';
    drawClouds(galaxy.clusters);
    drawHaze(galaxy.bridges);
    drawFilaments(galaxy.suns);
    for (const n of new Set([view.selected, view.hover])) if (n) drawIgnited(n);
    g.globalCompositeOperation = 'source-over';
    drawNodes(galaxy.stars);
    drawNodes(galaxy.suns);
    drawLabels(galaxy);
  };
}
