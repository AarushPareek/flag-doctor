// lib.mjs: shared helpers for the Flag Doctor scripts. Plain Node, no installs.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const isWin = process.platform === 'win32';

// Target repo = current directory (or --repo <path>).
const repoArg = process.argv.indexOf('--repo');
export const REPO = resolve(repoArg > -1 ? process.argv[repoArg + 1] : process.cwd());
export const OUT = join(REPO, '.flag-doctor');

export function fail(msg, hint) {
  console.error(`flag-doctor ERROR: ${msg}${hint ? `\nfix: ${hint}` : ''}`);
  process.exit(1);
}

export const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
};
export const args = (name) => process.argv.flatMap((a, i, all) => (a === name ? [all[i + 1]] : []));

// Descriptions and other free text go through cmd.exe on Windows (the CLI is a
// .cmd shim), so keep them to safe printable ASCII and quote anything non-trivial.
export const safeText = (s) => String(s ?? '').replace(/[^\x20-\x7E]/g, '-').replace(/["%^`]/g, "'");
const quote = (a) => (/^[\w.=@/:\\,+-]+$/.test(a) ? a : `"${safeText(a)}"`);

// Run the Flagsmith CLI non-interactively. --yes confirms writes; without it the
// CLI refuses (or silently skips) updates when there is no terminal.
export function cli(argv, { json = true, allowFail = false } = {}) {
  const full = [...argv, '--no-input', '--yes', ...(json ? ['--json'] : [])];
  const r = isWin
    ? spawnSync(['flagsmith', ...full.map(quote)].join(' '), { cwd: REPO, encoding: 'utf8', shell: true, maxBuffer: 64e6 })
    : spawnSync('flagsmith', full, { cwd: REPO, encoding: 'utf8', maxBuffer: 64e6 });
  if (r.error) fail(`cannot run the Flagsmith CLI (${r.error.message})`, 'install it: npm install -g @flagsmith/cli');
  if (r.status !== 0) {
    if (allowFail) return null;
    const err = (r.stderr || r.stdout || '').trim().split('\n').slice(0, 4).join(' | ');
    const hint = /401|not logged in|login|credential|token/i.test(err) ? 'run: flagsmith login' : undefined;
    fail(`flagsmith ${argv.join(' ')} -> ${err}`, hint);
  }
  if (!json) return r.stdout;
  try {
    return JSON.parse(r.stdout.replace(/^﻿/, ''));
  } catch {
    fail(`flagsmith ${argv.join(' ')} returned non-JSON output`);
  }
}

export function git(argv, { allowFail = false } = {}) {
  const r = spawnSync('git', argv, { cwd: REPO, encoding: 'utf8', maxBuffer: 64e6 });
  if (r.error) fail(`cannot run git (${r.error.message})`);
  if (r.status !== 0) {
    if (allowFail) return null;
    fail(`git ${argv.join(' ')} -> ${(r.stderr || r.stdout).trim()}`);
  }
  return r.stdout.trim();
}

export const readJson = (p) => JSON.parse(readFileSync(p, 'utf8').replace(/^﻿/, ''));

export function loadConfig() {
  const p = join(REPO, 'flag-doctor.config.json');
  const defaults = { environment: 'Production', fallbacks: 'flag-fallbacks.js', snapshot: 'flagsmith.offline.json', sourceDirs: ['.'], personas: [] };
  return existsSync(p) ? { ...defaults, ...readJson(p) } : defaults;
}

export function envKey(name) {
  const env = cli(['environment', 'list']).find((e) => e.name === name);
  if (!env) fail(`no Flagsmith environment named "${name}"`, 'set "environment" in flag-doctor.config.json');
  return env.api_key;
}

export function save(name, data) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, name), JSON.stringify(data, null, 2) + '\n');
}
export function load(name, hint) {
  const p = join(OUT, name);
  if (!existsSync(p)) fail(`missing .flag-doctor/${name}`, hint);
  return readJson(p);
}

export const sha6 = (text) => createHash('sha256').update(text).digest('hex').slice(0, 6);

// ---------------------------------------------------------------- fallbacks file
// Entries look like:  name: { enabled: true, value: 'x' }, // comment
export const ENTRY_RE = /^(\s*)['"]?([A-Za-z_][\w-]*)['"]?\s*:\s*\{([^}]*)\}\s*,?\s*(\/\/.*)?$/;

export function parseFallbacks(file) {
  const p = join(REPO, file);
  if (!existsSync(p)) return null;
  const out = {};
  readFileSync(p, 'utf8').split(/\r?\n/).forEach((line, i) => {
    const m = line.match(ENTRY_RE);
    if (!m) return;
    const body = m[3];
    const en = body.match(/enabled\s*:\s*(true|false)/);
    const val = body.match(/value\s*:\s*(?:'([^']*)'|"([^"]*)"|(-?\d+(?:\.\d+)?)|(null))/);
    out[m[2]] = {
      enabled: en ? en[1] === 'true' : false,
      value: val ? (val[1] ?? val[2] ?? (val[3] !== undefined ? Number(val[3]) : null)) : null,
      line: i + 1,
    };
  });
  return out;
}

export const onOff = (b) => (b ? 'ON' : 'OFF');
export const show = (s) => (s ? `${onOff(s.enabled)}${s.value != null ? `/${s.value}` : ''}` : 'none');
