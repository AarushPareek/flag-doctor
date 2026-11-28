// diagnose.mjs: the rules engine (no AI). Classifies every flag, picks the correct
// fallback for its type, rates the risk, writes .flag-doctor/plan.json and prints
// the risk table + approval code (first 6 chars of SHA-256 of plan.json).
//
//   node diagnose.mjs                      classify with the rules
//   node diagnose.mjs --set flag=type      decide an "unknown" flag (repeatable)
//   types: permission | paid | kill-switch | experiment | release | dead
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, args, fail, load, onOff, readJson, save, sha6, show } from './lib.mjs';

const facts = load('facts.json', 'run inventory.mjs first');
const census = load('census.json', 'run census.mjs first');

// Human/AI decisions for unknown flags persist across runs.
const TYPES = ['permission', 'paid', 'kill-switch', 'experiment', 'release', 'dead'];
const decidedPath = join(OUT, 'decisions.json');
const decided = existsSync(decidedPath) ? readJson(decidedPath) : {};
for (const s of args('--set')) {
  const [name, type] = (s || '').split('=');
  if (!TYPES.includes(type)) fail(`--set ${s}: type must be one of ${TYPES.join(', ')}`);
  decided[name] = type;
}
save('decisions.json', decided);

const ACCESS_PROPS = /^(role|roles|email|group|groups|staff|admin|is_admin|internal|team|department)$/i;
const PAID_PROPS = /^(plan|tier|subscription|billing|paid|is_paid|license|seat_type)$/i;
const ACCESS_NAME = /^(admin|staff|internal|employee|superuser)_/i;
const PAID_NAME = /^(pro|premium|paid|enterprise|plus)_/i;
const KILL_NAME = /^(disable|kill|block|pause|stop)_|maintenance/i;

const fb = facts.fallbacks || {};
const names = [...new Set([...Object.keys(facts.flagsmith), ...Object.keys(facts.code)])].sort();
const plan = [];

for (const name of names) {
  const fs = facts.flagsmith[name];
  const used = !!facts.code[name];
  const over = facts.overrides[name] || [];
  const props = over.flatMap((o) => o.properties);
  const current = fb[name] ? { enabled: fb[name].enabled, value: fb[name].value } : null; // null = no entry (SDK default: OFF)
  const cur = current || { enabled: false, value: null };

  let type;
  if (decided[name]) type = decided[name];
  else if (fs && !used) type = 'dead';
  else if (!fs && used) type = 'missing';
  else if (props.some((p) => ACCESS_PROPS.test(p)) || ACCESS_NAME.test(name)) type = 'permission';
  else if (props.some((p) => PAID_PROPS.test(p)) || PAID_NAME.test(name)) type = 'paid';
  else if (KILL_NAME.test(name)) type = 'kill-switch';
  else if (fs?.variants?.length) type = 'experiment';
  else if (fs && over.length === 0) type = 'release';
  else type = 'unknown';

  let target = null;
  let why = '';
  if (type === 'dead') { target = null; why = 'in Flagsmith, not in code'; }
  else if (type === 'missing') { target = { enabled: false, value: null }; why = 'used in code, not in Flagsmith'; }
  else if (type === 'permission') { target = { enabled: false, value: null }; why = 'fail closed'; }
  else if (type === 'paid') { target = { enabled: false, value: null }; why = 'fail closed'; }
  else if (type === 'kill-switch') { target = { enabled: false, value: null }; why = 'normal operation'; }
  else if (type === 'experiment') { target = { enabled: true, value: fs.control }; why = 'control arm'; }
  else if (type === 'release') { target = { enabled: fs.enabled, value: fs.value ?? null }; why = 'match production'; }

  // ---- risk
  let risk = 'OK';
  let note = '';
  if (type === 'dead') { risk = 'DEAD'; note = 'not in code'; }
  else if (type === 'unknown') { risk = 'UNKNOWN'; note = `overrides on ${props.join('/') || 'identities'}`; }
  else if (type === 'missing') { risk = 'MEDIUM'; note = 'not in Flagsmith'; }
  else if ((type === 'permission') && cur.enabled) { risk = 'CRITICAL'; note = 'fails open'; }
  else if (type === 'paid' && cur.enabled) { risk = 'HIGH'; note = 'paid leak'; }
  else if (type === 'kill-switch' && cur.enabled) { risk = 'CRITICAL'; note = 'triggers in outage'; }
  else if (type === 'experiment' && (!cur.enabled || cur.value !== fs.control)) { risk = 'HIGH'; note = 'not control'; }
  else if (type === 'release' && cur.enabled !== target.enabled) {
    risk = target.enabled ? 'CRITICAL' : 'HIGH';
    note = target.enabled ? 'dead path' : 'unreleased leak';
  } else if (type === 'release' && target.value != null && cur.value !== target.value) { risk = 'MEDIUM'; note = 'value mismatch'; }
  if (!current && target && !target.enabled && risk === 'OK') note = 'no entry, SDK default OFF';

  const c = census[name];
  plan.push({
    name, type, risk, note,
    current: current ? { enabled: current.enabled, value: current.value } : null,
    target, why,
    change: !!target && (!current || current.enabled !== target.enabled || (target.value ?? null) !== (current.value ?? null)),
    inFlagsmith: !!fs,
    owner: c?.owner ?? null, added: c?.added ?? null, commit: c?.commit ?? null, message: c?.message ?? null,
  });
}

const ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'UNKNOWN', 'OK', 'DEAD'];
plan.sort((a, b) => ORDER.indexOf(a.risk) - ORDER.indexOf(b.risk) || a.name.localeCompare(b.name));

const planDoc = { environment: facts.environment, fallbacksFile: facts.fallbacksFile, flags: plan };
const text = JSON.stringify(planDoc, null, 2) + '\n';
save('plan.json', planDoc);
const code = sha6(text);

// ---- compact report (this is all the AI needs to read)
const count = (r) => plan.filter((p) => p.risk === r).length;
const head = ORDER.filter(count).map((r) => `${count(r)} ${r}`).join(' · ');
console.log(`FLAG DOCTOR (${facts.environment}): ${plan.length} flags · ${head}`);
const TAG = { CRITICAL: 'CRIT', HIGH: 'HIGH', MEDIUM: 'MED ', UNKNOWN: '??? ', OK: 'OK  ', DEAD: 'DEAD' };
for (const p of plan) {
  let what = '';
  if (p.risk === 'DEAD') what = 'not in code (archive later)';
  else if (p.type === 'missing') what = `not in Flagsmith, code=${show(p.current)} -> ${show(p.target)}`;
  else if (p.risk === 'UNKNOWN') what = `${p.note}; census: ${p.message ?? 'no history'}`;
  else if (p.change) what = `code=${show(p.current)} -> ${show(p.target)} (${p.note || p.why})`;
  else what = `code=${show(p.current)} ok`;
  const owner = p.owner ? ` · owner ${p.owner}` : '';
  console.log(`${TAG[p.risk]} ${p.name.padEnd(18)} ${p.type.padEnd(11)} ${what}${owner}`);
}
const unknown = plan.filter((p) => p.type === 'unknown').map((p) => p.name);
console.log(`unknown: ${unknown.length ? unknown.join(', ') + ' (decide with scan.mjs --set <flag>=<type>)' : 'none'} · approval code: ${code}`);
if (!facts.fallbacks) console.log(`note: no fallbacks file ${facts.fallbacksFile}; apply will create it`);
