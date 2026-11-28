// undo.mjs: restores the Flagsmith descriptions saved by apply.mjs and tells the
// user how to drop the code changes. Live flag states were never changed.
import { cli, git, load } from './lib.mjs';

const undo = load('undo.json', 'nothing to undo: apply.mjs has not run here');
let n = 0;
for (const [name, description] of Object.entries(undo.descriptions)) {
  cli(['feature', 'update', name, '--description', description], { json: false });
  n++;
}
const onBranch = git(['rev-parse', '--abbrev-ref', 'HEAD']) === undo.branch;
console.log(`undo: ${n} Flagsmith descriptions restored.`);
console.log(`to drop the code changes: ${onBranch ? `git checkout ${undo.startBranch} && ` : ''}git branch -D ${undo.branch}`);
