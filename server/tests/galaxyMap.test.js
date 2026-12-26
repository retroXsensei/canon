// The /galaxy star map's pure parts (SPEC §7.15). They live in the client but run here, with the project's only test runner.
import { describe, it, expect } from 'vitest';
import { buildGalaxy, matchNodes, normalize, rankMatches } from '../../client/src/utils/galaxyLayout.js';
import { pitchOf, stepPhysics } from '../../client/src/utils/galaxyEngine.js';

const GENRES = [['Action', 'Shooter'], ['Drama'], ['Sci-Fi & Fantasy'], ['Horror', 'Thriller'], ['Comedy']];
const TYPES = ['GAME', 'MOVIE', 'TV'];
const item = (i, extra = {}) => ({ mediaKey: `k-${i}`, title: `Title ${i}`, type: TYPES[i % 3], year: 1990 + (i % 30), genres: GENRES[i % 5], rating: i % 4 ? null : 8, posterUrl: null, playSlug: null, upcoming: false, ...extra });

/** Same scale as the real catalog: 24 franchises and 540 titles. */
function graph() {
  const items = Array.from({ length: 540 }, (_, i) => item(i));
  items[0].title = 'Resident Evil: Welcome to Raccoon City';
  items[1].title = 'Zombie Night';
  items[2].title = 'Pokémon Stadium';
  items[539] = item(539, { title: 'DOOM', type: 'GAME', playSlug: 'doom', genres: ['Shooter'] });
  const franchises = Array.from({ length: 24 }, (_, f) => ({ slug: `f-${f}`, name: f ? `Saga ${f}` : 'Resident Evil', description: '', entryCount: 10, mediaKeys: items.slice(f * 10, f * 10 + 10).map((i) => i.mediaKey) }));
  return { franchises, items, userLoggedKeys: ['k-3'] };
}
const ids = (set) => [...set].map((n) => n.id);

describe('buildGalaxy', () => {
  const galaxy = buildGalaxy(graph(), 1.7);

  it('places every title once and links franchise titles to their sun', () => {
    expect(galaxy.nodes).toHaveLength(564);
    expect(galaxy.clusters.reduce((n, c) => n + c.members.length, 0)).toBe(540);
    expect(galaxy.byId.get('k-0').hubs[0].id).toBe('hub:f-0');
    expect(galaxy.byId.get('hub:f-0').counts).toEqual({ GAME: 4, MOVIE: 3, TV: 3 });
    expect(galaxy.byId.get('k-539').cluster).toMatchObject({ kind: 'arcade', x: 0, y: 0 });
    expect(galaxy.byId.get('k-3').logged).toBe(true);
  });

  it.each([0.6, 1, 1.7])('never overlaps clusters on a %s aspect screen', (aspect) => {
    const { clusters } = buildGalaxy(graph(), aspect);
    clusters.forEach((a, i) => clusters.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.radius + b.radius)));
  });

  it('picks shared-vibe neighbours from outside the title’s own franchise', () => {
    for (const star of galaxy.stars) {
      expect(star.kin.length).toBeLessThanOrEqual(6);
      expect(star.kin.some((k) => k === star || k.hubs.some((h) => star.hubs.includes(h)))).toBe(false);
    }
    expect(galaxy.byId.get('k-0').kin).toHaveLength(6);
  });

  it('survives an empty catalog and a title in two franchises', () => {
    expect(buildGalaxy({ franchises: [], items: [], userLoggedKeys: [] }).nodes).toEqual([]);
    const two = graph();
    two.franchises[1].mediaKeys.push('k-0');
    const shared = buildGalaxy(two).byId.get('k-0');
    expect(shared.hubs).toHaveLength(2);
    expect(shared.cluster.name).toBe('Saga 1');
  });
});

describe('search and filters', () => {
  const galaxy = buildGalaxy(graph());

  it('lights a whole franchise by name and ranks its sun first', () => {
    const found = matchNodes(galaxy, { filter: 'ALL', query: '  resident EVIL ' });
    expect(found.size).toBe(11);
    expect(rankMatches(found, 'resident evil').slice(0, 2).map((n) => n.id)).toEqual(['hub:f-0', 'k-0']);
    expect(normalize('Pokémon: Stadium!')).toBe('pokemon stadium');
    expect(ids(matchNodes(galaxy, { filter: 'ALL', query: 'pokemon' }))).toEqual(['k-2']);
  });

  it('filters by medium, playable and logged, keeping suns that own a match', () => {
    const tv = [...matchNodes(galaxy, { filter: 'TV', query: '' })];
    expect(tv.every((n) => n.kind === 'hub' || n.type === 'TV')).toBe(true);
    expect(ids(matchNodes(galaxy, { filter: 'ARCADE', query: '' }))).toEqual(['k-539']);
    expect(ids(matchNodes(galaxy, { filter: 'MINE', query: '' }))).toEqual(['hub:f-0', 'k-3']);
    expect(matchNodes(galaxy, { filter: 'ARCADE', query: 'resident' }).size).toBe(0);
  });
});

describe('physics', () => {
  const run = (galaxy, seconds, forces) => {
    for (let t = 0; t < seconds; t += 1 / 60) stepPhysics(galaxy, 1 / 60, { time: 0, ...forces });
  };

  it('flexes the sun towards a dragged star, then springs everything back', () => {
    const galaxy = buildGalaxy(graph());
    run(galaxy, 2);
    const star = galaxy.byId.get('k-0');
    const sun = star.hubs[0];
    const home = { star: star.x, sun: sun.x };
    run(galaxy, 2, { drag: { node: star, x: star.x + 200, y: star.y } });
    expect(star.x - home.star).toBeCloseTo(200, 0);
    expect(sun.x - home.sun).toBeGreaterThan(20);
    run(galaxy, 5);
    expect(Math.abs(star.x - home.star)).toBeLessThan(3);
    expect(Math.abs(sun.x - home.sun)).toBeLessThan(3);
  });

  it('gives every star an audible pentatonic pitch', () => {
    const pitches = buildGalaxy(graph()).nodes.map(pitchOf);
    expect(Math.min(...pitches)).toBeGreaterThanOrEqual(110);
    expect(Math.max(...pitches)).toBeLessThanOrEqual(1760);
  });
});
