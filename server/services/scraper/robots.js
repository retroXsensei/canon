// Minimal RFC 9309 robots.txt support: group selection, `*` and `$` patterns, longest match wins, Allow wins ties.

/**
 * @typedef {{ rules: { allow: boolean, pattern: string, re: RegExp }[], crawlDelay: number|null }} Robots
 */

const toRegex = (pattern) => {
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`);
};

/**
 * @param {string} text robots.txt body
 * @param {string} token our user-agent product token
 * @returns {Robots}
 */
export function parseRobots(text, token) {
  const groups = [];
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const idx = line.indexOf(':');
    if (idx < 1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!current || current.lines.length) groups.push((current = { agents: [], lines: [] }));
      current.agents.push(value.toLowerCase());
    } else if (current) {
      current.lines.push({ key, value });
    }
  }
  const mine = groups.filter((g) => g.agents.includes(token.toLowerCase()));
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  const lines = chosen.flatMap((g) => g.lines);
  const rules = lines
    .filter((l) => (l.key === 'allow' || l.key === 'disallow') && l.value)
    .map((l) => ({ allow: l.key === 'allow', pattern: l.value, re: toRegex(l.value) }));
  const delay = lines.find((l) => l.key === 'crawl-delay');
  return { rules, crawlDelay: delay && Number.isFinite(Number(delay.value)) ? Number(delay.value) : null };
}

/**
 * @param {Robots|null} robots null means the domain is disallowed for this run
 * @param {string} path path + query
 */
export function isAllowed(robots, path) {
  if (!robots) return false;
  let best = null;
  for (const rule of robots.rules) {
    if (!rule.re.test(path)) continue;
    if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow)) best = rule;
  }
  return best ? best.allow : true;
}

/**
 * Stricter than RFC 9309 on purpose (CONSTRAINTS R8): anything but a plain-text 200 disallows the domain.
 * @param {{ status: number, contentType: string|null, body: string }} res
 * @returns {Robots|null}
 */
export function robotsFromResponse({ status, contentType, body }, token) {
  if (status !== 200 || !/^text\/plain/i.test(contentType ?? '') || /^\s*</.test(body)) return null;
  return parseRobots(body, token);
}
