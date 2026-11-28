// apply.mjs: the ONLY script that writes. Needs the approval code the human typed.
//   node apply.mjs --approve <code>
// 1. saves current Flagsmith descriptions to .flag-doctor/undo.json
// 2. new git branch flag-doctor/outage-safe; rewrites fallback values; commit
// 3. writes the offline snapshot (environment document); commit
// 4. writes a [flag-doctor] description into every Flagsmith flag
// Never runs `flagsmith flag update`: live states and values are never touched.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ENTRY_RE, OUT, REPO, arg, cli, fail, git, load, loadConfig, onOff, safeText, save, sha6 } from './lib.mjs';

const BRANCH = 'flag-doctor/outage-safe';
const code = arg('--approve');
if (!code) fail('missing --approve <code>', 'show the risk table and ask the human to type the approval code');

const planText = readFileSync(join(OUT, 'plan.json'), 'utf8');
if (sha6(planText) !== code) fail(`approval code ${code} does not match the current plan`, 're-run scan.mjs and ask the human for the new code');
const plan = JSON.parse(planText);
const unknown = plan.flags.filter((f) => f.type === 'unknown');
if (unknown.length) fail(`unknown flags left: ${unknown.map((f) => f.name).join(', ')}`, 'decide them with scan.mjs --set <flag>=<type>');

const cfg = loadConfig();
const facts = load('facts.json', 'run inventory.mjs first');

// ---- preconditions
if (git(['status', '--porcelain', '--untracked-files=no'])) fail('the git working tree has uncommitted changes', 'commit or stash them first');
if (git(['rev-parse', '--verify', '--quiet', BRANCH], { allowFail: true })) fail(`branch ${BRANCH} already exists`, `run undo.mjs, then: git branch -D ${BRANCH}`);
const startBranch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
const ident = git(['config', 'user.email'], { allowFail: true }) ? [] : ['-c', 'user.name=Flag Doctor', '-c', 'user.email=flag-doctor@localhost'];

// ---- 1. undo data (fresh read of descriptions, one call)
const before = cli(['flag', 'list', '-e', facts.envKey]);
save('undo.json', { branch: BRANCH, startBranch, descriptions: Object.fromEntries(before.map((f) => [f.feature, f.description || ''])) });

// ---- 2. fallbacks
git(['checkout', '-q', '-b', BRANCH]);
const fbPath = join(REPO, plan.fallbacksFile);
const lit = (v) => (v == null ? null : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "\\'")}'`);
const entry = (f) => `${f.name}: { enabled: ${f.target.enabled}${f.target.value != null ? `, value: ${lit(f.target.value)}` : ''} }, // flag-doctor: ${f.type}, ${f.why}`;
const todo = plan.flags.filter((f) => f.target);

let lines = existsSync(fbPath)
  ? readFileSync(fbPath, 'utf8').split(/\r?\n/)
  : ['// flag-fallbacks.js: used only when Flagsmith cannot be reached', 'module.exports = {', '};', ''];
const seen = new Set();
lines = lines.map((line) => {
  const m = line.match(ENTRY_RE);
  const f = m && todo.find((t) => t.name === m[2]);
  if (!f) return line;
  seen.add(f.name);
  return f.change ? m[1] + entry(f) : line; // untouched lines stay byte-identical
});
const close = lines.findLastIndex((l) => /^\s*\};?\s*$/.test(l));
if (close < 0) fail(`cannot find the closing "};" in ${plan.fallbacksFile}`);
const missing = todo.filter((f) => !seen.has(f.name)).map((f) => '  ' + entry(f));
lines.splice(close, 0, ...missing);
writeFileSync(fbPath, lines.join('\n'));
const changed = plan.flags.filter((f) => f.change).length;
git(['add', plan.fallbacksFile]);
git([...ident, 'commit', '-q', '-m', `flag-doctor: outage-safe fallbacks (${changed} fixed)`]);

// ---- 3. snapshot
const doc = cli(['environment', 'document', plan.environment]);
writeFileSync(join(REPO, cfg.snapshot), JSON.stringify(doc) + '\n'); // one line: smaller diffs, fewer tokens
git(['add', cfg.snapshot]);
git([...ident, 'commit', '-q', '--allow-empty', '-m', `flag-doctor: offline snapshot of ${plan.environment}`]);

// ---- 4. descriptions (project-level, one call per flag that exists in Flagsmith)
const PREFIX = /^\[flag-doctor\][^|]*(\|\s*)?/;
let described = 0;
for (const f of plan.flags.filter((x) => x.inFlagsmith)) {
  const parts = [`[flag-doctor] ${f.type}`];
  if (f.owner) parts.push(`owner ${f.owner}`);
  parts.push(f.target ? `fallback ${onOff(f.target.enabled)}${f.target.value != null ? ` ${f.target.value}` : ''} (${f.why})` : 'not used in code, consider archiving');
  if (f.added) parts.push(`added ${f.added} ${f.commit}`);
  const old = (before.find((b) => b.feature === f.name)?.description || '').replace(PREFIX, '').trim();
  const text = safeText(parts.join(' - ') + (old ? ` | ${old}` : ''));
  cli(['feature', 'update', f.name, '--description', text], { json: false });
  described++;
}

console.log(`apply: branch ${BRANCH} (2 commits: ${changed} fallbacks fixed, snapshot ${cfg.snapshot}) · ${described} Flagsmith descriptions written · live flag states untouched`);
console.log('next: node prove.mjs');
