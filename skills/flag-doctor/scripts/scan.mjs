// scan.mjs: inventory + census + diagnose in ONE command (one agent round trip).
// Prints the inventory and census summary lines, then the risk table.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pass = process.argv.slice(2); // e.g. --set flag=type, --repo <path>
for (const s of ['inventory', 'census', 'diagnose']) {
  const r = spawnSync(process.execPath, [join(here, `${s}.mjs`), ...(s === 'diagnose' ? pass : pass.filter((a, i, all) => a === '--repo' || all[i - 1] === '--repo'))], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
