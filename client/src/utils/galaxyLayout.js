// Galaxy graph model (SPEC §7.15): turns GET /api/galaxy into positioned nodes, clusters and edges. Pure, no DOM.

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const KIN_MAX = 6;
const CLUSTER_GAP = 46; // leaves room for the franchise names

/** Outer nebulae for titles without a franchise. The first group holding the title's lead genre wins; the last one takes the rest. */
const NEBULAE = [
  { name: 'Action', genres: ['Action', 'Shooter', 'Fighting', 'Run and gun', 'Action & Adventure'] },
  { name: 'Adventure', genres: ['Adventure', 'Platformer', 'Family', 'Western'] },
  { name: 'Animation', genres: ['Animation', 'Kids'] },
  { name: 'Drama', genres: ['Drama', 'Romance', 'Soap', 'History', 'War', 'War & Politics', 'Music'] },
  { name: 'Comedy & Talk', genres: ['Comedy', 'Talk', 'News', 'Reality', 'Documentary'] },
  { name: 'Crime & Mystery', genres: ['Crime', 'Mystery', 'Thriller'] },
  { name: 'Sci-Fi & Fantasy', genres: ['Science Fiction', 'Sci-Fi & Fantasy', 'Fantasy'] },
  { name: 'Horror', genres: ['Horror'] },
  { name: 'RPG & Strategy', genres: ['RPG', 'Strategy', 'Simulation', 'Massively Multiplayer', 'Card', 'Board Games'] },
  { name: 'Indie & Puzzle', genres: [] },
];

/** TMDB's TV genres are pairs; splitting them lets a show share a vibe with games and films. */
const GENRE_TOKENS = {
  'Sci-Fi & Fantasy': ['Science Fiction', 'Fantasy'],
  'Action & Adventure': ['Action', 'Adventure'],
  'War & Politics': ['War'],
};

/** Stable 0–1 number per string, so the sky looks the same on every visit. */
export function hash01(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

export const normalize = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const starRadius = (item) => (item.playSlug ? 9 : item.rating == null ? 3.8 : 4 + Math.max(0, item.rating - 5) * 0.75);

function makeNode(fields) {
  return { x: 0, y: 0, vx: 0, vy: 0, ox: 0, oy: 0, lit: 1, litTarget: 1, labelAlpha: 0, hubs: [], members: [], kin: [], search: normalize(fields.label), phase: hash01(fields.id) * Math.PI * 2, ...fields };
}

/** Sunflower packing: even spacing at any count, with a hashed wobble so it reads as sky, not as a grid. */
function placeMembers(cluster, core, spacing) {
  cluster.members.forEach((node, i) => {
    const wobble = 0.95 + hash01(`${node.id}r`) * 0.12;
    const r = Math.sqrt(core * core + spacing * spacing * (i + 0.5)) * wobble;
    const angle = i * GOLDEN_ANGLE + cluster.phase;
    node.ox = Math.cos(angle) * r;
    node.oy = Math.sin(angle) * r;
    node.cluster = cluster;
  });
  cluster.radius = Math.sqrt(core * core + spacing * spacing * cluster.members.length) * 1.07 + 8;
}

/** Pushes overlapping clusters apart. A fixed cluster never moves. */
function separate(clusters) {
  for (let i = 0; i < clusters.length; i++) {
    for (let j = i + 1; j < clusters.length; j++) {
      const a = clusters[i];
      const b = clusters[j];
      const dx = b.x - a.x || 0.01;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const overlap = a.radius + b.radius + CLUSTER_GAP - dist;
      if (overlap <= 0) continue;
      const shareA = a.fixed ? 0 : b.fixed ? 1 : 0.5;
      a.x -= (dx / dist) * overlap * shareA;
      a.y -= (dy / dist) * overlap * shareA;
      b.x += (dx / dist) * overlap * (1 - shareA);
      b.y += (dy / dist) * overlap * (1 - shareA);
    }
  }
}

/** Suns on a golden-angle spiral, nebulae on the rim, then a one-off relaxation shaped to the screen. */
function placeClusters(clusters, aspect) {
  const suns = clusters.filter((c) => c.kind === 'hub');
  const clouds = clusters.filter((c) => c.kind === 'genre');
  suns.forEach((c, i) => {
    const r = 190 * Math.sqrt(i + 1);
    c.x = Math.cos(i * GOLDEN_ANGLE) * r * Math.sqrt(aspect);
    c.y = (Math.sin(i * GOLDEN_ANGLE) * r) / Math.sqrt(aspect);
  });
  clouds.forEach((c, i) => {
    const angle = (i / clouds.length) * Math.PI * 2 + 0.4;
    c.x = Math.cos(angle) * 1500 * Math.sqrt(aspect);
    c.y = (Math.sin(angle) * 1500) / Math.sqrt(aspect);
  });
  for (let pass = 0; pass < 420; pass++) {
    const pull = pass < 340 ? 0.03 : 0; // the last passes only separate, so nothing ends up overlapping
    for (const c of clusters) {
      if (c.fixed) continue;
      const k = c.kind === 'hub' ? pull : pull * 0.45;
      c.x -= (c.x * k) / aspect;
      c.y -= c.y * k * aspect;
    }
    separate(clusters);
  }
}

/** Up to KIN_MAX neighbours per title from other franchises: shared genres weighted by rarity, then medium and year. */
function linkKin(items) {
  const tokens = items.map((n) => new Set(n.data.genres.flatMap((g) => GENRE_TOKENS[g] ?? [g])));
  const counts = new Map();
  for (const set of tokens) for (const g of set) counts.set(g, (counts.get(g) ?? 0) + 1);
  const weight = new Map([...counts].map(([g, n]) => [g, Math.log(1 + items.length / n)]));
  items.forEach((a, i) => {
    const scored = [];
    items.forEach((b, j) => {
      if (i === j || a.hubs.some((h) => b.hubs.includes(h))) return;
      let shared = 0;
      for (const g of tokens[i]) if (tokens[j].has(g)) shared += weight.get(g);
      if (!shared) return;
      const years = a.data.year && b.data.year ? Math.exp(-Math.abs(a.data.year - b.data.year) / 6) : 0;
      const score = shared / Math.sqrt(tokens[i].size * tokens[j].size) + (a.type === b.type ? 0 : 0.35) + years * 0.5 + hash01(a.id < b.id ? a.id + b.id : b.id + a.id) * 0.4;
      scored.push({ node: b, score });
    });
    a.kin = scored.sort((x, y) => y.score - x.score).slice(0, KIN_MAX).map((s) => s.node);
  });
}

const dominantType = (members) => ['GAME', 'MOVIE', 'TV'].map((t) => [t, members.filter((n) => n.type === t).length]).sort((a, b) => b[1] - a[1])[0][0];
const byYear = (a, b) => (a.data.year ?? 9999) - (b.data.year ?? 9999) || (a.id < b.id ? -1 : 1);

/**
 * @param {{ franchises: any[], items: any[], userLoggedKeys: string[] }} graph GET /api/galaxy
 * @param {number} [aspect] viewport width / height, so the sky fills the screen it is drawn on
 */
export function buildGalaxy({ franchises, items, userLoggedKeys }, aspect = 1.6) {
  const logged = new Set(userLoggedKeys);
  const stars = items.map((item) => makeNode({ id: item.mediaKey, kind: 'item', type: item.type, label: item.title, r: starRadius(item), playable: Boolean(item.playSlug), logged: logged.has(item.mediaKey), data: item }));
  const byKey = new Map(stars.map((n) => [n.id, n]));
  const clusters = [];
  const cluster = (kind, name, members, core, spacing, extra = {}) => {
    if (!members.length && kind !== 'hub') return null;
    const c = { kind, name, members: [...members].sort(byYear), x: 0, y: 0, radius: 0, fixed: false, phase: hash01(name) * Math.PI * 2, hub: null, tint: kind === 'arcade' ? 'GOLD' : dominantType(members), ...extra };
    placeMembers(c, core, spacing);
    clusters.push(c);
    return c;
  };

  const homeless = new Set(stars);
  const suns = franchises.map((f) => {
    const members = f.mediaKeys.map((key) => byKey.get(key)).filter(Boolean);
    const hub = makeNode({ id: `hub:${f.slug}`, kind: 'hub', type: null, label: f.name, r: 10 + Math.sqrt(members.length) * 1.7, playable: false, logged: false, data: f, members });
    hub.counts = { GAME: 0, MOVIE: 0, TV: 0 };
    members.forEach((n) => {
      hub.counts[n.type]++;
      n.hubs.push(hub);
    });
    return hub;
  });
  [...suns]
    .sort((a, b) => b.members.length - a.members.length || (a.id < b.id ? -1 : 1))
    .forEach((hub) => {
      const own = hub.members.filter((n) => homeless.delete(n)); // a title in two franchises orbits the bigger one
      hub.cluster = cluster('hub', hub.label, own, 46, 22, { hub });
    });

  const arcade = [...homeless].filter((n) => n.playable);
  arcade.forEach((n) => homeless.delete(n));
  cluster('arcade', 'Canon Arcade', arcade, 0, 62, { fixed: true });
  const clouds = NEBULAE.map((n) => ({ ...n, members: [] }));
  for (const star of homeless) (clouds.find((c) => c.genres.includes(star.data.genres[0])) ?? clouds.at(-1)).members.push(star);
  clouds.forEach((c) => cluster('genre', c.name, c.members, 0, 21));

  placeClusters(clusters, aspect);
  linkKin(stars);

  const nodes = [...suns, ...stars];
  for (const n of nodes) {
    n.x = n.cluster.x + n.ox;
    n.y = n.cluster.y + n.oy;
  }
  const bridges = stars.filter((n) => n.kin[0] && (n.kin[0].kin[0] !== n || n.id < n.kin[0].id)).map((n) => [n, n.kin[0]]);
  const extent = (axis) => Math.max(1, ...clusters.map((c) => Math.abs(c[axis]) + c.radius));
  return { nodes, suns, stars, clusters, bridges, byId: new Map(nodes.map((n) => [n.id, n])), halfWidth: extent('x'), halfHeight: extent('y') };
}

const PASSES = {
  ALL: () => true,
  GAME: (n) => n.type === 'GAME',
  MOVIE: (n) => n.type === 'MOVIE',
  TV: (n) => n.type === 'TV',
  ARCADE: (n) => n.playable,
  MINE: (n) => n.logged,
};

/**
 * Every node that passes the filter pill and the search text. A franchise passes a pill when any of its titles does,
 * and a title matches a search for its franchise, so "resident evil" lights the whole constellation.
 * @param {{ nodes: any[] }} galaxy @param {{ filter: string, query: string }} view
 */
export function matchNodes(galaxy, { filter, query }) {
  const pass = PASSES[filter];
  const q = normalize(query);
  return new Set(
    galaxy.nodes.filter((n) => {
      if (n.kind === 'hub' ? filter !== 'ALL' && !n.members.some(pass) : !pass(n)) return false;
      return !q || n.search.includes(q) || n.hubs.some((h) => h.search.includes(q));
    }),
  );
}

/** Matches in reading order: best title match first; franchises win ties; A–Z when there is no search text. */
export function rankMatches(matches, query) {
  const q = normalize(query);
  const score = (n) => (!q ? 0 : n.search === q ? 0 : n.search.startsWith(q) ? 1 : ` ${n.search}`.includes(` ${q}`) ? 2 : n.search.includes(q) ? 3 : 4);
  return [...matches]
    .map((node) => ({ node, score: score(node) }))
    .sort((a, b) => a.score - b.score || (a.node.kind === b.node.kind ? 0 : a.node.kind === 'hub' ? -1 : 1) || a.node.label.localeCompare(b.node.label))
    .map((m) => m.node);
}
