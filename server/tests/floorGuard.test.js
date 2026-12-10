import { describe, it, expect } from 'vitest';
import { lineViolations, parseDiff, diffFindings } from '../scripts/floor-guard.js';

// Violations are assembled at runtime so this file does not trip the guard itself.
const j = (...parts) => parts.join('');

describe('floor-guard lineViolations', () => {
  it('flags suppressions, stubs, focused/skipped tests, console.log and secrets', () => {
    expect(lineViolations('server/app.js', j('// eslint-', 'disable-next-line'))).toEqual(['silenced-checker']);
    expect(lineViolations('server/app.js', j('/* c8 ', 'ignore next */'))).toEqual(['silenced-checker']);
    expect(lineViolations('server/app.js', j('try { x() } catch ', '{}'))).toEqual(['unfinished-work']);
    expect(lineViolations('server/app.js', j('// TO', 'DO: implement'))).toEqual(['unfinished-work']);
    expect(lineViolations('server/tests/a.test.js', j('it.', 'only("x", () => {})'))).toEqual(['test-made-easier']);
    expect(lineViolations('server/routes/a.js', j('console.', 'log(user)'))).toEqual(['console-log']);
    expect(lineViolations('server/config.js', j('const u = "mongodb://admin:', 'hunter2@db:27017/x"'))).toEqual(['secret-in-source']);
    expect(lineViolations('docs/SPEC.md', j('TMDB_API_KEY=', '8a9c0854282980'))).toEqual(['secret-in-source']);
  });

  it('passes clean code, CLI console output, .env files and placeholder examples', () => {
    expect(lineViolations('server/app.js', 'const x = await fetchThing(); // shortcut: in-memory, move to Redis past one instance')).toEqual([]);
    expect(lineViolations('server/scripts/seed.js', j('console.', 'log("Seeded")'))).toEqual([]);
    expect(lineViolations('server/.env', j('SESSION_SECRET=', 'abcdefabcdefabcdef'))).toEqual([]);
    expect(lineViolations('server/.env.example', 'SESSION_SECRET=')).toEqual([]);
    expect(lineViolations('server/app.js', j('it.', 'skip is only a problem in tests'))).toEqual([]);
    expect(lineViolations('server/tests/a.test.js', j("expect(lineViolations('x', 'SESSION_SECRET=", "')).toEqual([]);"))).toEqual([]);
  });

  it('skips code rules in vendored arcade games but still scans them for secrets', () => {
    expect(lineViolations('client/public/arcade/hexgl/launch.js', j('console.', 'log("x"); // TO', 'DO'))).toEqual([]);
    expect(lineViolations('client/public/arcade/hexgl/launch.js', j('const k = "mongodb://admin:', 'hunter2@db:27017/x"'))).toEqual(['secret-in-source']);
  });
});

describe('floor-guard diffFindings', () => {
  it('flags a loosened CONSTRAINTS threshold and a removed assertion, but not a tightened one', () => {
    const diff = [
      'diff --git a/docs/CONSTRAINTS.md b/docs/CONSTRAINTS.md',
      '--- a/docs/CONSTRAINTS.md',
      '+++ b/docs/CONSTRAINTS.md',
      '@@ -10,2 +10,2 @@',
      '-| Coverage | ≥ 90% on ranking |',
      '-| Check time | ≤ 90 s |',
      '+| Coverage | ≥ 70% on ranking |',
      '+| Check time | ≤ 60 s |',
      'diff --git a/server/tests/a.test.js b/server/tests/a.test.js',
      '--- a/server/tests/a.test.js',
      '+++ b/server/tests/a.test.js',
      '@@ -5,1 +4,0 @@',
      '-    expect(x).toBe(1);',
    ].join('\n');
    const rules = diffFindings(parseDiff(diff)).map((f) => f.rule);
    expect(rules).toEqual(['assertion-removed', 'threshold-loosened']);
  });

  it('flags a deleted test file and a new exception row, and reports locations only', () => {
    const diff = [
      'diff --git a/server/tests/old.test.js b/server/tests/old.test.js',
      '--- a/server/tests/old.test.js',
      '+++ /dev/null',
      '@@ -1,1 +0,0 @@',
      '-it("works", () => {});',
      'diff --git a/docs/CONSTRAINTS.md b/docs/CONSTRAINTS.md',
      '--- a/docs/CONSTRAINTS.md',
      '+++ b/docs/CONSTRAINTS.md',
      '@@ -40,0 +41,1 @@',
      '+| W1 | coverage | server/** | later | me | 2027-01-01 |',
    ].join('\n');
    const findings = diffFindings(parseDiff(diff));
    expect(findings).toEqual([
      { rule: 'new-exception', where: 'docs/CONSTRAINTS.md:41' },
      { rule: 'test-deleted', where: 'server/tests/old.test.js (file deleted)' },
    ]);
  });
});
