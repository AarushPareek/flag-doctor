// inventory.mjs: what exists, where, with what backup. Writes .flag-doctor/facts.json.
// Flagsmith: 3 batched CLI calls (flag list, feature list, environment document).
// Code: one regex scan of source files + parse of the fallbacks file.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { REPO, cli, envKey, fail, git, loadConfig, parseFallbacks, save } from './lib.mjs';

const cfg = loadConfig();
if (git(['rev-parse', '--is-inside-work-tree'], { allowFail: true }) !== 'true') {
  fail('this folder is not a git repository', 'run the skill from the root of the app repo');
}

// ---------------------------------------------------------------- Flagsmith
const key = envKey(cfg.environment);
const flags = cli(['flag', 'list', '-e', key]);
const features = cli(['feature', 'list']);
const doc = cli(['environment', 'document', cfg.environment]);

const flagsmith = {};
for (const f of flags) {
  const feat = features.find((x) => x.name === f.feature) || {};
  flagsmith[f.feature] = {
    enabled: f.enabled,
    value: f.value ?? null,
    type: f.type,
    description: f.description || '',
    control: feat.default_value ?? null,
    variants: (feat.variants || []).map((v) => ({ value: v.value, weight: v.weight })),
  };
}

// Segment overrides live in the environment document (flag list's count is unreliable).
const overrides = {};
for (const seg of doc.project?.segments || []) {
  const props = new Set();
  const walk = (rules) => (rules || []).forEach((r) => {
    (r.conditions || []).forEach((c) => props.add(c.property_ ?? c.property));
    walk(r.rules);
  });
  walk(seg.rules);
  for (const fs of seg.feature_states || []) {
    (overrides[fs.feature.name] ||= []).push({ segment: seg.name, enabled: fs.enabled, properties: [...props] });
  }
}
for (const io of doc.identity_overrides || []) {
  for (const fs of io.identity_features || []) {
    (overrides[fs.feature.name] ||= []).push({ identity: io.identifier, enabled: fs.enabled, properties: [] });
  }
}

// ---------------------------------------------------------------- code
const SKIP = new Set(['node_modules', '.git', '.flag-doctor', '.claude', 'dist', 'build', 'coverage']);
const EXT = /\.(m|c)?(j|t)sx?$/;
const CALL = /\b(isFeatureEnabled|getFeatureValue|getFlag|hasFeature|getValue|getTrait)\(\s*['"`]([\w.-]+)['"`]/g;
const code = {};
function scan(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) scan(p);
    else if (EXT.test(name) && st.size < 2e6) {
      readFileSync(p, 'utf8').split(/\r?\n/).forEach((line, i) => {
        for (const m of line.matchAll(CALL)) {
          if (m[1] === 'getTrait') continue;
          (code[m[2]] ||= []).push(`${relative(REPO, p).replace(/\\/g, '/')}:${i + 1}`);
        }
      });
    }
  }
}
cfg.sourceDirs.forEach((d) => scan(join(REPO, d)));

const fallbacks = parseFallbacks(cfg.fallbacks);

save('facts.json', { environment: cfg.environment, envKey: key, flagsmith, overrides, code, fallbacks, fallbacksFile: cfg.fallbacks });

const inFs = Object.keys(flagsmith).length;
const inCode = Object.keys(code).length;
const nOver = Object.values(overrides).reduce((n, a) => n + a.length, 0);
console.log(
  `inventory: ${inFs} flags in Flagsmith (${cfg.environment}), ${nOver} overrides, ${inCode} flags used in code, ` +
  (fallbacks ? `${Object.keys(fallbacks).length} fallbacks in ${cfg.fallbacks}` : `NO fallbacks file (${cfg.fallbacks})`) +
  ' -> .flag-doctor/facts.json',
);
