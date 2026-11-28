#!/usr/bin/env node
// setup-flagsmith.mjs — creates the 7 Flag Doctor demo features + 2 segments
// and the Production segment overrides. Safe to run twice (skips what exists).
//
// Run from the FlagDoctor folder:   node flag-doctor\demo\setup-flagsmith.mjs
//
// Windows-safe: JSON (rules, variants) is passed via @file, never inline, and
// every other argument is a plain token, so shell quoting cannot break it.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const isWin = process.platform === 'win32';

// ---- find the folder that holds flagsmith.json (cwd, or two levels above this script)
function findRoot() {
  const candidates = [process.cwd(), resolve(here, '..', '..'), resolve(here, '..', '..', '..')];
  for (const c of candidates) if (existsSync(join(c, 'flagsmith.json'))) return c;
  fail('Could not find flagsmith.json. Run this from your FlagDoctor folder (where you ran "flagsmith init").');
}
const ROOT = findRoot();
const TMP = join(ROOT, '.flag-doctor-tmp');

function fail(msg) {
  console.error('\n✗ ' + msg);
  process.exit(1);
}

function quote(a) {
  return isWin && /[\s&|<>^"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a;
}

// ---- run one flagsmith command; returns stdout text. Stops on error.
function fs(args, { json = false, allowFail = false } = {}) {
  // --no-input: never hang on a prompt. --yes: confirm writes (without it the CLI
  // refuses or silently skips updates when there is no interactive terminal).
  const full = [...args, '--no-input', '--yes'];
  if (json) full.push('--json');
  // npm installs flagsmith as a .cmd shim on Windows, which needs a shell.
  // Pass one pre-quoted command string (avoids Node's DEP0190 warning).
  const r = isWin
    ? spawnSync(['flagsmith', ...full.map(quote)].join(' '), { cwd: ROOT, encoding: 'utf8', shell: true })
    : spawnSync('flagsmith', full, { cwd: ROOT, encoding: 'utf8' });
  if (r.error) fail(`Could not start "flagsmith": ${r.error.message}\nIs the CLI installed and on PATH?`);
  if (r.status !== 0) {
    if (allowFail) return null;
    fail(`Command failed: flagsmith ${full.join(' ')}\n--- stdout ---\n${r.stdout}\n--- stderr ---\n${r.stderr}`);
  }
  if (!json) return r.stdout;
  try {
    return JSON.parse(r.stdout);
  } catch {
    fail(`Expected JSON from: flagsmith ${full.join(' ')}\nGot:\n${r.stdout}`);
  }
}

function tmpFile(name, obj) {
  mkdirSync(TMP, { recursive: true });
  writeFileSync(join(TMP, name), JSON.stringify(obj, null, 2));
  return '@' + join('.flag-doctor-tmp', name); // relative to ROOT (cwd), no spaces
}

const nameOf = (x) => x?.name ?? x?.feature?.name;

// ---------------------------------------------------------------- desired state
const FEATURES = [
  { name: 'new_checkout', enabled: true },
  { name: 'admin_panel', enabled: false },
  { name: 'pro_export', enabled: false },
  { name: 'disable_payments', enabled: false },
  { name: 'dark_mode', enabled: false },
  { name: 'old_banner', enabled: true },
  {
    name: 'pricing_test',
    enabled: true,
    value: 'control',
    variants: [{ value: 'discount', weight: 50 }],
  },
  // search_v2 is deliberately NOT created: it is the "missing" flag.
];

const rule = (property, value) => ({
  type: 'ALL',
  rules: [
    {
      type: 'ANY',
      rules: [],
      conditions: [{ property, operator: 'EQUAL', value }],
    },
  ],
  conditions: [],
});

const SEGMENTS = [
  { name: 'admins', rules: rule('role', 'admin') },
  { name: 'pro_users', rules: rule('plan', 'pro') },
];

const OVERRIDES = [
  { feature: 'admin_panel', segment: 'admins' },
  { feature: 'pro_export', segment: 'pro_users' },
];

// ---------------------------------------------------------------- run
console.log(`Flag Doctor demo setup  (project folder: ${ROOT})\n`);

// 1. Production key
const envs = fs(['environment', 'list'], { json: true });
const prod = envs.find((e) => e.name === 'Production');
if (!prod) fail('No environment named exactly "Production". Create it: flagsmith environment create Production');
const PROD = prod.api_key;
console.log(`Production key: ${PROD}\n`);

// 2. Features
const existingFeatures = new Set(fs(['feature', 'list'], { json: true }).map(nameOf));
console.log('Features:');
for (const f of FEATURES) {
  if (existingFeatures.has(f.name)) {
    console.log(`  - ${f.name.padEnd(17)} exists, skipped`);
    continue;
  }
  const args = ['feature', 'create', f.name];
  if (f.enabled) args.push('--enabled');
  if (f.value !== undefined) args.push('--value', f.value);
  if (f.variants) args.push('--variants', tmpFile(`variants-${f.name}.json`, f.variants));
  fs(args);
  console.log(`  ✓ ${f.name.padEnd(17)} created (${f.enabled ? 'ON' : 'OFF'}${f.value ? ', value ' + f.value : ''}${f.variants ? ', variant discount 50%' : ''})`);
}

// 3. Segments
const existingSegments = new Set(fs(['segment', 'list'], { json: true }).map(nameOf));
console.log('\nSegments:');
for (const s of SEGMENTS) {
  if (existingSegments.has(s.name)) {
    console.log(`  - ${s.name.padEnd(17)} exists, skipped`);
    continue;
  }
  fs(['segment', 'create', s.name, '--rules', tmpFile(`rules-${s.name}.json`, s.rules)]);
  console.log(`  ✓ ${s.name.padEnd(17)} created`);
}

// 4. Segment overrides in Production only (re-running just re-enables: harmless)
console.log('\nProduction segment overrides:');
for (const o of OVERRIDES) {
  fs(['flag', 'update', o.feature, '--enable', '--segment', o.segment, '-e', PROD]);
  console.log(`  ✓ ${o.feature.padEnd(17)} ON for segment ${o.segment}`);
}

rmSync(TMP, { recursive: true, force: true });

// 5. Verify against the environment document (the real truth the SDK uses).
//    `flag list` reports segment_overrides: 0 even when overrides exist, so don't trust it.
// The document is served from a cache and can lag a few seconds behind writes,
// so re-check a few times before reporting a failure.
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function verify(doc, print) {
let bad = 0;
const log = (line) => print && console.log(line);
for (const f of FEATURES) {
  const st = doc.feature_states.find((s) => s.feature?.name === f.name);
  const ok = st && st.enabled === f.enabled;
  if (!ok) bad++;
  log(`  ${ok ? '✓' : '✗'} ${f.name.padEnd(17)} default ${st ? (st.enabled ? 'ON' : 'OFF') : 'MISSING'}`);
}
for (const o of OVERRIDES) {
  const seg = doc.project?.segments?.find((s) => s.name === o.segment);
  const st = seg?.feature_states?.find((s) => s.feature?.name === o.feature);
  const ok = st && st.enabled === true;
  if (!ok) bad++;
  log(`  ${ok ? '✓' : '✗'} ${o.feature.padEnd(17)} override for ${o.segment}: ${st ? (st.enabled ? 'ON' : 'OFF') : 'MISSING'}`);
}
const pt = doc.feature_states.find((s) => s.feature?.name === 'pricing_test');
const disc = pt?.multivariate_feature_state_values?.find((m) => m.multivariate_feature_option?.value === 'discount');
const ptOk = pt?.feature_state_value === 'control' && disc?.percentage_allocation === 50;
if (!ptOk) bad++;
log(`  ${ptOk ? '✓' : '✗'} pricing_test      control + discount ${disc ? disc.percentage_allocation + '%' : 'MISSING'}`);
if (doc.feature_states.some((s) => s.feature?.name === 'search_v2')) {
  bad++;
  log('  ✗ search_v2         should NOT exist in Flagsmith');
}
return bad;
}

console.log('\nVerifying against the Production environment document:');
let bad = 0;
for (let attempt = 1; attempt <= 6; attempt++) {
  const doc = fs(['environment', 'document', 'Production'], { json: true });
  bad = verify(doc, false);
  if (!bad || attempt === 6) { verify(doc, true); break; }
  console.log(`  ...document not updated yet, re-checking in 5s (${attempt}/5)`);
  sleep(5000);
}
if (bad) fail(`${bad} check(s) failed. Paste this output to Claude.`);

console.log(`\nAll checks passed. Check Production any time with:\n  flagsmith flag list -e ${PROD}\n`);
