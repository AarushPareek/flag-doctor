#!/usr/bin/env node
// reset.mjs: put the demo back in a known state for (re-)recording.
//
//   node flag-doctor\demo\reset.mjs                 fresh "broken" state (Scene 1 / full take)
//   node flag-doctor\demo\reset.mjs --to after-fix  fresh, then apply the fix directly (no AI)
//   node flag-doctor\demo\reset.mjs --check         report whether everything is in the expected state
//
// Fresh = Flagsmith demo flags/overrides as set up in Phase B, every flag
// description empty, shop-live rebuilt with history and traps (your .env and
// node_modules are kept), no snapshot, skill installed in shop-live\.claude\skills.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..', '..');
const LIVE = join(ROOT, 'shop-live');
const SKILL_SRC = resolve(here, '..', 'skills', 'flag-doctor');
const SKILL_DST = join(LIVE, '.claude', 'skills', 'flag-doctor');
const SCRIPTS = join(SKILL_DST, 'scripts');
const FEATURES = ['new_checkout', 'admin_panel', 'pro_export', 'disable_payments', 'dark_mode', 'old_banner', 'pricing_test'];
const isWin = process.platform === 'win32';
const mode = process.argv.includes('--check') ? 'check' : process.argv.includes('after-fix') ? 'after-fix' : 'fresh';

const fail = (m) => { console.error(`\n✗ ${m}`); process.exit(1); };
const step = (m) => console.log(`\n▸ ${m}`);

function node(script, args = [], cwd = ROOT, quiet = false) {
  const r = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8', stdio: quiet ? 'pipe' : 'inherit' });
  if (r.status !== 0) fail(`${script} ${args.join(' ')} failed${quiet ? `:\n${r.stdout}${r.stderr}` : ''}`);
  return r.stdout || '';
}

function fs(args, cwd = ROOT) {
  const full = [...args, '--no-input', '--yes'];
  const q = (a) => (/^[\w.=@/:\\-]+$/.test(a) ? a : `"${a.replace(/"/g, "'")}"`);
  const r = isWin
    ? spawnSync(['flagsmith', ...full.map(q)].join(' '), { cwd, encoding: 'utf8', shell: true })
    : spawnSync('flagsmith', full, { cwd, encoding: 'utf8' });
  if (r.status !== 0) fail(`flagsmith ${args.join(' ')} failed (logged in? run: flagsmith login)\n${r.stderr || r.stdout}`);
  return r.stdout;
}

// ------------------------------------------------------------------ check
if (mode === 'check') {
  let bad = 0;
  const ok = (cond, label, hint = '') => { console.log(`  ${cond ? '✓' : '✗'} ${label}${!cond && hint ? `  (${hint})` : ''}`); if (!cond) bad++; return cond; };
  console.log('Flag Doctor demo check\n');
  const flags = JSON.parse(fs(['flag', 'list', '-e', JSON.parse(fs(['environment', 'list', '--json'])).find((e) => e.name === 'Production').api_key, '--json']));
  const described = flags.filter((f) => (f.description || '').startsWith('[flag-doctor]')).length;
  const empty = flags.filter((f) => !f.description).length;
  const live = existsSync(LIVE);
  const branch = live && spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: LIVE, encoding: 'utf8' }).stdout.trim();
  const state = described === flags.length && branch === 'flag-doctor/outage-safe' ? 'after-fix'
    : empty === flags.length && branch === 'main' ? 'fresh' : 'MIXED';
  console.log(`  state: ${state}\n`);
  ok(flags.length === 7, `7 demo flags in Flagsmith Production (found ${flags.length})`, 'run setup-flagsmith.mjs');
  ok(state !== 'MIXED', `descriptions: ${described} [flag-doctor], ${empty} empty`, 'run reset.mjs');
  ok(live, 'shop-live exists', 'run reset.mjs');
  if (live) {
    ok(existsSync(join(LIVE, '.env')), 'shop-live\\.env present', 'copy .env.example to .env and add the ser. key');
    ok(existsSync(join(LIVE, 'node_modules')), 'node_modules installed', 'cd shop-live; npm install');
    ok(existsSync(join(SKILL_DST, 'SKILL.md')), 'skill installed in shop-live\\.claude\\skills\\flag-doctor', 'run reset.mjs');
    ok(existsSync(join(LIVE, 'flagsmith.offline.json')) === (state === 'after-fix'), `snapshot ${state === 'after-fix' ? 'present' : 'absent'}`);
    const fb = readFileSync(join(LIVE, 'flag-fallbacks.js'), 'utf8');
    const trapped = /admin_panel:\s*\{\s*enabled:\s*true/.test(fb);
    ok(state === 'after-fix' ? !trapped : trapped, `fallbacks ${trapped ? 'have the traps' : 'are fixed'}`);
  }
  const port = spawnSync(isWin ? 'netstat -ano | findstr ":3000 "' : 'true', { shell: true, encoding: 'utf8' }).stdout.trim();
  ok(!/LISTENING/.test(port), 'port 3000 free (no old shop running)', 'stop the old shop with Ctrl+C');
  console.log(bad ? `\n${bad} problem(s).` : '\nReady to record.');
  process.exit(bad ? 1 : 0);
}

// ------------------------------------------------------------------ fresh
console.log(`Flag Doctor demo reset -> ${mode}`);

step('Flagsmith: demo flags, segments and overrides');
node(join(here, 'setup-flagsmith.mjs'), [], ROOT, true);
console.log('  ✓ Production state verified');

step('Flagsmith: clear flag descriptions');
for (const f of FEATURES) fs(['feature', 'update', f, '--description', '']);
console.log(`  ✓ ${FEATURES.length} descriptions empty`);

step('shop-live: rebuild with history and traps');
const nm = join(LIVE, 'node_modules');
const parked = join(ROOT, '.reset-node_modules'); // left behind by an older reset
node(join(here, 'seed-history.mjs'), existsSync(LIVE) ? ['--force'] : [], ROOT, true);
if (existsSync(parked) && !existsSync(nm)) renameSync(parked, nm);
console.log(`  ✓ 11 commits, traps planted${existsSync(nm) ? ', node_modules kept' : ' (run npm install in shop-live)'}`);

step('shop-live: install the skill');
cpSync(SKILL_SRC, SKILL_DST, { recursive: true });
console.log('  ✓ .claude\\skills\\flag-doctor');

if (mode === 'after-fix') {
  step('apply the fix directly (no AI)');
  for (const s of ['inventory', 'census', 'diagnose']) node(join(SCRIPTS, `${s}.mjs`), [], LIVE, true);
  const code = createHash('sha256').update(readFileSync(join(LIVE, '.flag-doctor', 'plan.json'), 'utf8')).digest('hex').slice(0, 6);
  console.log('  ' + node(join(SCRIPTS, 'apply.mjs'), ['--approve', code], LIVE, true).split('\n')[0]);
  console.log('  ' + node(join(SCRIPTS, 'prove.mjs'), [], LIVE, true).split('\n')[0]);
}

console.log(`\nDone (${mode}). Next: node flag-doctor\\demo\\reset.mjs --check`);
