#!/usr/bin/env node
// floor-guard: enforces the CONSTRAINTS.md floor. Adapted from the constraint-driven-development reference.
// In a git repo it scans the diff against --base (default origin/main, else HEAD) plus untracked files.
// With no git repo or no commits yet it scans every source file (CONSTRAINTS "Floor").
// Exit codes: 0 clean, 1 violations, 2 could not run. Findings name file:line and rule, never the matched text.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF = 'server/scripts/floor-guard.js';
const SUPPRESSIONS = /@ts-ignore|@ts-nocheck|eslint-disable|biome-ignore|istanbul ignore|c8 ignore|nosemgrep|gitleaks:allow|Stryker disable/;
const STUBS = /throw new (Error|NotImplemented).*[Nn]ot implemented|catch\s*(\(\w*\))?\s*\{\s*\}|\bTODO\b|\bFIXME\b/;
const SKIPS = /\b(it|test|describe)\.(skip|only|todo)\b|\bxit\(|\bxdescribe\(|\bfit\(|\bfdescribe\(/;
const CONSOLE_LOG = /\bconsole\.log\(/;
const SECRETS = [
  /mongodb(\+srv)?:\/\/[^/\s:@'"]+:[^@\s'"]+@/, // Mongo URL with credentials
  /\b(api[_-]?key|secret|token|password)\b['"]?\s*[:=]\s*['"][A-Za-z0-9_-]{24,}['"]/i, // hard-coded credential literal
  /\b(TMDB_API_KEY|RAWG_API_KEY|SESSION_SECRET)\s*=\s*[^\s'"`]{8,}/, // a real .env value pasted into a tracked file
];
const CODE = /\.(m?js|cjs|jsx|ts|tsx)$/;
const TEXT = /\.(m?js|cjs|jsx|ts|tsx|json|md|ya?ml|html|css)$/;
const isTest = (f) => /\.(test|spec)\.|(^|\/)tests\//.test(f);
const isConstraints = (f) => /CONSTRAINTS\.md$/.test(f);
// console.log is fine in CLI scripts and tests (eslint allows it there too).
const consoleAllowed = (f) => /(^|\/)(scripts|tests)\//.test(f);
// Third-party open-source games served as-is (SPEC §5 /arcade): our code rules don't apply, the secret scan still does.
const isVendored = (f) => /(^|\/)client\/public\/arcade\//.test(f);
const IGNORED_DIRS = new Set(['node_modules', 'coverage', 'dist', '.git', '.claude']);
const isEnvFile = (f) => /(^|\/)\.env(\.|$)|\.env$/.test(f) && !f.endsWith('.env.example');

/**
 * Floor rules broken by one added (or, without git, existing) line.
 * @param {string} file repo-relative path with forward slashes
 * @param {string} text the line
 * @returns {string[]} rule ids
 */
export function lineViolations(file, text) {
  if (file === SELF || isEnvFile(file) || !TEXT.test(file)) return [];
  const rules = [];
  if (SECRETS.some((re) => re.test(text))) rules.push('secret-in-source');
  if (!CODE.test(file) || isVendored(file)) return rules;
  if (SUPPRESSIONS.test(text)) rules.push('silenced-checker');
  if (STUBS.test(text)) rules.push('unfinished-work');
  if (isTest(file) && SKIPS.test(text)) rules.push('test-made-easier');
  if (!consoleAllowed(file) && CONSOLE_LOG.test(text)) rules.push('console-log');
  return rules;
}

// ── CONSTRAINTS.md weakening (verbatim logic from the reference) ────────────
const ruleKey = (t) => {
  const s = t.trim();
  if (s.startsWith('|')) return s.split('|').map((c) => c.trim()).filter(Boolean)[0] ?? '';
  if (/^[-*] /.test(s)) return s.slice(2).split(':')[0].trim();
  return null;
};
const isException = (t) => /^\| *(W|E)\d+ *\|/.test(t.trim());
const MIN_BEFORE = /(>=|>|≥|at least|minimum|\bmin\b|no less than|not fall|not drop)\s*$/;
const MAX_BEFORE = /(<=|<|≤|at most|maximum|\bmax\b|no more than|under|below|not grow|not exceed)\s*$/;
const MIN_AFTER = /^\s*\S*\s*(?:\|\s*)?(or more|or higher|must not fall|must not drop)/;
const MAX_AFTER = /^\s*\S*\s*(?:\|\s*)?(or less|or lower|must not grow|must not exceed)/;
function thresholds(t) {
  const out = [];
  const re = /\d+(?:\.\d+)?/g;
  let m;
  while ((m = re.exec(t))) {
    const before = t.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 40).toLowerCase();
    const dir = MIN_BEFORE.test(before) || MIN_AFTER.test(after) ? 'min' : MAX_BEFORE.test(before) || MAX_AFTER.test(after) ? 'max' : null;
    out.push({ n: Number(m[0]), dir });
  }
  return out;
}

/**
 * Findings for a parsed diff.
 * @param {{ added: {file:string,line:number,text:string}[], removed: {file:string,oldPath:string,line:number,text:string}[], deleted: string[] }} diff
 */
export function diffFindings({ added, removed, deleted }) {
  const findings = [];
  const flag = (rule, where) => findings.push({ rule, where });
  const at = (l) => `${l.file}:${l.line}`;
  const atBase = (l) => `${l.oldPath}:${l.line} (removed)`;

  for (const l of added) {
    for (const rule of lineViolations(l.file, l.text)) flag(rule, at(l));
    if (isConstraints(l.file) && isException(l.text)) flag('new-exception', at(l));
  }
  for (const f of deleted) if (isTest(f)) flag('test-deleted', `${f} (file deleted)`);
  for (const l of removed) {
    if (isTest(l.file) && !deleted.includes(l.file) && /\b(expect|assert|should)\b/.test(l.text)) flag('assertion-removed', atBase(l));
  }

  const removedRules = removed.filter((l) => isConstraints(l.file) && ruleKey(l.text) !== null);
  const addedRules = added.filter((l) => isConstraints(l.file) && ruleKey(l.text) !== null);
  for (const r of removedRules) {
    const a = addedRules.find((x) => ruleKey(x.text) === ruleKey(r.text));
    if (!a) {
      if (!isException(r.text)) flag('rule-removed', atBase(r));
      continue;
    }
    const before = thresholds(r.text);
    const after = thresholds(a.text);
    let verdict = null;
    for (const dir of ['min', 'max', null]) {
      const was = before.filter((x) => x.dir === dir);
      const now = after.filter((x) => x.dir === dir);
      was.forEach((b, i) => {
        const n = now[i];
        if (verdict || (n && n.n === b.n)) return;
        if (!n) verdict = 'threshold-removed';
        else if (dir === 'min' ? n.n < b.n : dir === 'max' ? n.n > b.n : true) verdict = dir ? 'threshold-loosened' : 'threshold-changed';
      });
    }
    if (verdict) flag(verdict, `${atBase(r)} -> ${at(a)}`);
  }
  return findings;
}

/** Parses `git diff --unified=0` output into added/removed lines and deleted files (reference walker). */
export function parseDiff(diff) {
  const added = [];
  const removed = [];
  const deleted = [];
  const pathOf = (s) => s.replace(/^[ab]\//, '').replace(/\t$/, '');
  let file = '';
  let oldFile = '';
  let inHeader = false;
  let oldLine = 0;
  let newLine = 0;
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff ')) inHeader = true;
    else if (line.startsWith('@@')) {
      inHeader = false;
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
      if (m) [oldLine, newLine] = [Number(m[1]), Number(m[2])];
    } else if (inHeader) {
      if (line.startsWith('--- ')) oldFile = pathOf(line.slice(4));
      else if (line.startsWith('+++ ')) {
        const newFile = pathOf(line.slice(4));
        file = newFile === '/dev/null' ? oldFile : newFile;
        if (newFile === '/dev/null') deleted.push(file);
      }
    } else if (line.startsWith('+')) added.push({ file, line: newLine++, text: line.slice(1) });
    else if (line.startsWith('-')) removed.push({ file, oldPath: oldFile, line: oldLine++, text: line.slice(1) });
    else if (line.startsWith(' ')) {
      oldLine++;
      newLine++;
    }
  }
  return { added, removed, deleted };
}

/** No-git mode: every line of every source file counts as added. */
function scanTree(root) {
  const findings = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) walk(join(dir, entry.name));
        continue;
      }
      const file = relative(root, join(dir, entry.name)).split(sep).join('/');
      if (!TEXT.test(file) || file === SELF || isEnvFile(file)) continue;
      readFileSync(join(dir, entry.name), 'utf8')
        .split('\n')
        .forEach((text, i) => lineViolations(file, text).forEach((rule) => findings.push({ rule, where: `${file}:${i + 1}` })));
    }
  };
  walk(root);
  return findings;
}

// Node's default 1 MiB buffer made any larger file (the self-contained deck) unreadable, so it could not be scanned.
function git(args, cwd, { diffExit = false } = {}) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
  } catch (e) {
    return diffExit && e.status === 1 && typeof e.stdout === 'string' ? e.stdout : null;
  }
}

function main() {
  const bail = (msg) => {
    console.error(`floor-guard: ${msg}`);
    process.exit(2);
  };
  const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
  const top = git(['rev-parse', '--show-toplevel'], projectRoot)?.trim();
  let findings;
  let mode;
  if (!top || !git(['rev-parse', '--verify', 'HEAD'], top)) {
    mode = 'no git history: scanned all source files';
    findings = scanTree(projectRoot);
  } else {
    const i = process.argv.indexOf('--base');
    const base = i > -1 ? process.argv[i + 1] : git(['rev-parse', '--verify', 'origin/main'], top) ? 'origin/main' : 'HEAD';
    const mergeBase = git(['merge-base', base, 'HEAD'], top)?.trim();
    if (!mergeBase) bail(`no merge base against ${base}`);
    const tracked = git(['diff', '--unified=0', mergeBase, '--'], top);
    if (tracked === null) bail(`could not diff against ${mergeBase}`);
    const untrackedList = git(['ls-files', '--others', '--exclude-standard'], top);
    if (untrackedList === null) bail('could not list untracked files');
    const untracked = untrackedList
      .split('\n')
      .filter(Boolean)
      .map((f) => git(['diff', '--no-index', '--unified=0', '/dev/null', f], top, { diffExit: true }) ?? bail(`could not diff untracked file ${f}`))
      .join('\n');
    mode = `diff against ${base}`;
    findings = diffFindings(parseDiff(`${tracked}\n${untracked}`));
  }
  if (!findings.length) {
    console.log(`floor-guard: clean (${mode})`);
    process.exit(0);
  }
  console.error(`floor-guard: ${findings.length} floor violation(s) (${mode}):`);
  for (const f of findings) console.error(`  [${f.rule}] ${f.where}`);
  console.error('\nEach is a move that lowers the bar. Fix the code, or route it through a tracked exception in CONSTRAINTS.md.');
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
