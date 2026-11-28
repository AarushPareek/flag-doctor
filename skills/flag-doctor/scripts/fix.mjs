// fix.mjs: apply + prove in ONE command (one agent round trip).
//   node fix.mjs --approve <code the human typed>
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pass = process.argv.slice(2);
const run = (s, a) => spawnSync(process.execPath, [join(here, `${s}.mjs`), ...a], { encoding: 'utf8' });
const apply = run('apply', pass);
process.stdout.write(apply.stdout.replace(/^next:.*\n?/m, ''));
process.stderr.write(apply.stderr);
if (apply.status !== 0) process.exit(apply.status ?? 1);
const repo = pass.includes('--repo') ? ['--repo', pass[pass.indexOf('--repo') + 1]] : [];
const prove = run('prove', repo);
process.stdout.write(prove.stdout);
process.stderr.write(prove.stderr);
process.exit(prove.status ?? 1);
