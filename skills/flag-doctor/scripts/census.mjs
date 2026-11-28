// census.mjs: who added each flag, when and why (first commit that introduced the name).
import { git, load, save } from './lib.mjs';

const facts = load('facts.json', 'run inventory.mjs first');
const names = [...new Set([...Object.keys(facts.flagsmith), ...Object.keys(facts.code)])].sort();

const census = {};
for (const name of names) {
  const log = git(['log', `-S${name}`, '--reverse', '--format=%h|%an|%ad|%s', '--date=short'], { allowFail: true });
  const first = log ? log.split('\n')[0] : '';
  if (!first) { census[name] = null; continue; }
  const [commit, owner, added, ...msg] = first.split('|');
  census[name] = { owner, added, commit, message: msg.join('|') };
}

save('census.json', census);
const known = Object.values(census).filter(Boolean).length;
console.log(`census: ${known}/${names.length} flags traced to their first commit -> .flag-doctor/census.json`);
