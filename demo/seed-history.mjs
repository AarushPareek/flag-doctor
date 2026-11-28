#!/usr/bin/env node
// seed-history.mjs — builds ../../shop-live (next to the flag-doctor folder) as a
// fresh git repo whose history adds the shop's flags one by one, by different
// FICTIONAL demo authors. The history is synthetic, for the demo only.
//
//   node flag-doctor\demo\seed-history.mjs           create shop-live
//   node flag-doctor\demo\seed-history.mjs --force   delete and rebuild it (keeps .env)
//
// shop-template files contain "// #flag:<name>" ... "// #end" marker lines. Each
// commit renders the files with only the flags introduced so far (and not yet
// removed), then strips the markers. The final commit equals the full template.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const TEMPLATE = join(here, 'shop-template');
const ROOT = resolve(here, '..', '..'); // the FlagDoctor folder
const LIVE = join(ROOT, 'shop-live');
const FORCE = process.argv.includes('--force');
const isWin = process.platform === 'win32';

const fail = (m) => { console.error('\n✗ ' + m); process.exit(1); };
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8').replace(/^﻿/, ''));

// ------------------------------------------------------------------ history plan
const A = {
  emma: 'Emma (demo) <emma@demo.invalid>',
  priya: 'Priya (demo) <priya@demo.invalid>',
  tom: 'Tom (demo) <tom@demo.invalid>',
  sam: 'Sam (demo) <sam@demo.invalid>',
};
const BASE = ['package.json', '.gitignore', '.env.example', 'users.js', 'flags.js', 'ui.js', 'flag-fallbacks.js', 'server.js', 'flagsmith.json'];
const COMMITS = [
  { date: '2026-01-08T10:12:00+00:00', who: A.emma, add: [], files: BASE, msg: 'Initial shop: home page, users and Flagsmith wrapper' },
  { date: '2026-02-02T16:40:00+00:00', who: A.emma, add: ['old_banner'], msg: 'Winter sale banner behind old_banner flag' },
  { date: '2026-03-12T11:05:00+00:00', who: A.priya, add: ['admin_panel'], msg: 'Add admin panel behind admin_panel flag (admins segment)' },
  { date: '2026-04-03T09:30:00+00:00', who: A.tom, add: ['disable_payments'], msg: 'Add disable_payments kill switch for payment incidents' },
  { date: '2026-05-20T14:18:00+00:00', who: A.emma, add: ['new_checkout'], msg: 'New checkout flow behind new_checkout flag; legacy v1 kept as fallback' },
  { date: '2026-06-15T12:00:00+00:00', who: A.priya, add: ['pro_export'], msg: 'Club-only order export behind pro_export flag (pro_users segment)' },
  { date: '2026-07-22T17:45:00+00:00', who: A.sam, add: ['pricing_test'], msg: 'Club pricing experiment pricing_test: control vs half price' },
  { date: '2026-08-30T10:50:00+00:00', who: A.emma, remove: ['old_banner'], msg: 'Remove winter sale banner code (sale is over)' },
  { date: '2026-09-18T15:25:00+00:00', who: A.sam, add: ['dark_mode'], msg: 'Dark mode behind dark_mode flag (not launched yet)' },
  { date: '2026-10-05T11:35:00+00:00', who: A.tom, add: ['search_v2'], msg: 'Start search v2 behind search_v2 flag' },
  { date: '2026-10-21T13:10:00+00:00', who: A.emma, files: ['flag-doctor.config.json'], msg: 'Add flag-doctor.config.json for outage audit' },
];

// ------------------------------------------------------------------ helpers
function render(text, active) {
  const out = [];
  const stack = [];
  for (const line of text.split(/\r?\n/)) {
    const open = line.match(/^\s*\/\/ #flag:(\w+)\s*$/);
    if (open) { stack.push(active.has(open[1])); continue; }
    if (/^\s*\/\/ #end\s*$/.test(line)) { stack.pop(); continue; }
    if (stack.every(Boolean)) out.push(line);
  }
  return out.join('\n');
}

function git(args, env = {}) {
  const r = spawnSync('git', args, { cwd: LIVE, encoding: 'utf8', env: { ...process.env, ...env } });
  if (r.error) fail(`Could not run git: ${r.error.message}`);
  if (r.status !== 0) fail(`git ${args.join(' ')} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout.trim();
}

// flagsmith.json for shop-live: same project, but Production as the default
// environment, so every CLI call the skill makes targets Production.
function liveFlagsmithJson() {
  const rootCfg = join(ROOT, 'flagsmith.json');
  if (!existsSync(rootCfg)) fail(`Missing ${rootCfg}. Run "flagsmith init" in the FlagDoctor folder first (Phase B).`);
  const cfg = readJson(rootCfg);
  const r = spawnSync(isWin ? 'flagsmith environment list --json --no-input' : 'flagsmith',
    isWin ? [] : ['environment', 'list', '--json', '--no-input'],
    { cwd: ROOT, encoding: 'utf8', shell: isWin });
  if (r.status !== 0) fail(`flagsmith environment list failed (logged in? try "flagsmith login"):\n${r.stderr}`);
  const prod = JSON.parse(r.stdout).find((e) => e.name === 'Production');
  if (!prod) fail('No "Production" environment found.');
  return JSON.stringify({ ...cfg, environment: prod.api_key }, null, 2) + '\n';
}

// ------------------------------------------------------------------ build
console.log(`Seeding demo history -> ${LIVE}\n`);
if (!existsSync(TEMPLATE)) fail(`Template not found: ${TEMPLATE}`);

// --force empties shop-live but keeps the folder itself, .env and node_modules.
// (Windows refuses to delete a folder that another window has open.)
const KEEP = new Set(['.env', 'node_modules']);
let keptEnv = null;
if (existsSync(LIVE)) {
  if (!FORCE) fail('shop-live already exists. Use --force to rebuild it (your .env and node_modules are kept).');
  if (existsSync(join(LIVE, '.env'))) keptEnv = readFileSync(join(LIVE, '.env'), 'utf8');
  for (const name of readdirSync(LIVE)) {
    if (KEEP.has(name)) continue;
    try {
      rmSync(join(LIVE, name), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (e) {
      fail(`cannot delete shop-live\\${name} (${e.code}). Close anything using shop-live (a running shop, Claude Code, an editor), then retry.`);
    }
  }
}
mkdirSync(LIVE, { recursive: true });

const fsJson = liveFlagsmithJson();
const templateFiles = readdirSync(TEMPLATE).filter((f) => !f.startsWith('node_modules'));

git(['init', '-q', '-b', 'main']);
git(['config', 'core.autocrlf', 'false']);
git(['config', 'user.name', 'Flag Doctor demo seed']);
git(['config', 'user.email', 'seed@demo.invalid']);

const active = new Set();
const tracked = new Set();
for (const c of COMMITS) {
  (c.add || []).forEach((f) => active.add(f));
  (c.remove || []).forEach((f) => active.delete(f));
  (c.files || []).forEach((f) => tracked.add(f));
  for (const name of tracked) {
    const content = name === 'flagsmith.json'
      ? fsJson
      : render(readFileSync(join(TEMPLATE, name), 'utf8'), active);
    writeFileSync(join(LIVE, name), content);
  }
  git(['add', '-A']);
  const [, authorName, authorEmail] = c.who.match(/^(.*) <(.*)>$/);
  git(['commit', '-q', '--author', c.who, '-m', c.msg], {
    GIT_AUTHOR_DATE: c.date, GIT_COMMITTER_DATE: c.date,
    GIT_COMMITTER_NAME: authorName, GIT_COMMITTER_EMAIL: authorEmail,
  });
  console.log(`  ✓ ${c.date.slice(0, 10)}  ${authorName.padEnd(13)} ${c.msg}`);
}

const missing = templateFiles.filter((f) => !tracked.has(f) && f !== 'flagsmith.json');
if (missing.length) console.log(`\n  note: template files not committed: ${missing.join(', ')}`);

// .env: keep the old one, else build it from ../server-key.json, else leave the example
if (keptEnv) {
  writeFileSync(join(LIVE, '.env'), keptEnv);
  console.log('\n  .env kept from the previous shop-live');
} else if (existsSync(join(ROOT, 'server-key.json'))) {
  const { key } = readJson(join(ROOT, 'server-key.json'));
  if (!key?.startsWith('ser.')) fail('server-key.json has no "key" starting with ser.');
  writeFileSync(join(LIVE, '.env'), `FLAGSMITH_SERVER_KEY=${key}\n`);
  console.log('\n  .env created from ../server-key.json (git-ignored)');
} else {
  console.log('\n  No server-key.json found: copy .env.example to .env and paste your ser. key');
}

console.log(`\nDone: ${git(['rev-list', '--count', 'HEAD'])} commits on main. Next:\n  cd shop-live\n  npm install\n`);
