// prove.mjs: evidence, not promises. For every persona in flag-doctor.config.json:
//   truth    = live Flagsmith (`flagsmith evaluate --identity ... --trait ...`)
//   snapshot = the app's own wrapper in outage mode WITH flagsmith.offline.json
//              -> every flag must equal live truth
//   worst    = the wrapper in outage mode WITHOUT the snapshot
//              -> every flag must equal the planned fallback, and no
//                 permission/paid flag may be more open than live truth
// Exit code 0 = all pass.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { REPO, cli, fail, load, loadConfig, onOff, save } from './lib.mjs';

const cfg = loadConfig();
const plan = load('plan.json', 'run diagnose.mjs first');
const facts = load('facts.json', 'run inventory.mjs first');
if (!cfg.personas?.length) fail('no personas in flag-doctor.config.json', 'add personas: [{ "id": "olivia", "traits": { "role": "customer" } }]');
if (!cfg.wrapper) fail('no "wrapper" in flag-doctor.config.json', 'prove needs the app wrapper (createFlags/forUser), see references/sdk-patterns.md');

const snapshotPath = join(REPO, cfg.snapshot);
if (!existsSync(snapshotPath)) fail(`no snapshot ${cfg.snapshot}`, 'run apply.mjs first');

const require = createRequire(join(REPO, 'package.json'));
const { createFlags } = require(join(REPO, cfg.wrapper));
if (typeof createFlags !== 'function') fail(`${cfg.wrapper} does not export createFlags()`);

const withSnap = createFlags({ outage: true, snapshotPath });
const worst = createFlags({ outage: true, snapshotPath: null });
const flags = plan.flags.filter((f) => f.type !== 'dead');
const STRICT = new Set(['permission', 'paid']);
const st = (v) => `${onOff(v.enabled)}${v.value != null ? '/' + v.value : ''}`;
const same = (a, b) => a.enabled === b.enabled && (a.value ?? null) === (b.value ?? null);

const rows = [];
let pass = 0;
let total = 0;
for (const p of cfg.personas) {
  const traitArgs = Object.entries(p.traits || {}).flatMap(([k, v]) => ['--trait', `${k}=${v}`]);
  const truth = cli(['evaluate', '-e', facts.envKey, '--identity', p.id, ...traitArgs]).flags || {};
  const user = { id: p.id, ...(p.traits || {}) };
  const a = await withSnap.forUser(user);
  const b = await worst.forUser(user);
  if (a.source !== 'snapshot') fail(`wrapper answered from "${a.source}" in outage mode with a snapshot (expected snapshot)`);
  if (b.source !== 'fallbacks') fail(`wrapper answered from "${b.source}" in outage mode without a snapshot (expected fallbacks)`);

  for (const f of flags) {
    const live = truth[f.name] ? { enabled: truth[f.name].enabled, value: truth[f.name].value ?? null } : f.target;
    const snap = { enabled: a.isFeatureEnabled(f.name), value: a.getFeatureValue(f.name) };
    const fb = { enabled: b.isFeatureEnabled(f.name), value: b.getFeatureValue(f.name) };
    const okSnap = same(snap, live);
    const okWorst = same(fb, f.target) && !(STRICT.has(f.type) && fb.enabled && !live.enabled);
    total += 2;
    pass += okSnap + okWorst;
    rows.push({ persona: p.id, flag: f.name, live: st(live), snapshot: st(snap), worst: st(fb), okSnap, okWorst });
  }
}

save('prove.json', { pass, total, rows });
const fails = rows.filter((r) => !r.okSnap || !r.okWorst);
const personas = cfg.personas.map((p) => p.id);
console.log(`PROVE: ${personas.length} personas × ${flags.length} flags × 2 outage scenarios -> ${pass}/${total} ${fails.length ? 'FAIL' : 'PASS'}`);
console.log(`${'flag'.padEnd(18)} ${personas.map((p) => p.padEnd(9)).join(' ')}   (snapshot/worst-case)`);
for (const f of flags) {
  const cells = personas.map((p) => {
    const r = rows.find((x) => x.persona === p && x.flag === f.name);
    return `${r.okSnap ? '✓' : '✗'}/${r.okWorst ? '✓' : '✗'}`.padEnd(9);
  });
  console.log(`${f.name.padEnd(18)} ${cells.join(' ')}`);
}
for (const r of fails) console.log(`FAIL ${r.persona} ${r.flag}: live=${r.live} snapshot=${r.snapshot} worst=${r.worst}`);
process.exit(fails.length ? 1 : 0);
