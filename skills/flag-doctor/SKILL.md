---
name: flag-doctor
description: Make every Flagsmith feature flag outage-safe. Use when asked to check or fix flag defaults or fallbacks, prepare for a Flagsmith outage, or audit what flags do and who owns them. Classifies each flag, fixes code fallbacks by flag type (permission flags fail closed), snapshots Flagsmith for offline use, documents each flag in Flagsmith, and proves the result with a simulated outage. Requires the Flagsmith CLI v2 and a git repo.
allowed-tools: Bash(node *)
model: haiku
---

# Flag Doctor

Run every command from the root of the app repo. `SKILL` below means the folder
that contains this file (for Claude Code: `.claude/skills/flag-doctor`).

## Hard rules

1. Never run `flagsmith flag update` (or any command that changes live flag
   states or values). Flag Doctor only changes code, the snapshot file and
   flag descriptions.
2. Never run `apply.mjs` without an approval code the human typed in this
   conversation. Never copy the code from script output into the command
   yourself, and never guess one.
3. Read only the scripts' printed output. Do not open source files, `.flag-doctor/*.json`
   or the scripts unless a step below says so.
4. Run the steps in order and stop at step 3.

## Steps

1. `node SKILL/scripts/scan.mjs` (runs inventory, census and diagnose in one go).
2. Only if the last line lists `unknown` flags: open
   `SKILL/references/fallback-rules.md`, decide each type from its census line,
   then run `node SKILL/scripts/scan.mjs --set <flag>=<type>` (repeat `--set`
   per flag). Types: permission, paid, kill-switch, experiment, release, dead.
3. Reply with only: the risk table exactly as printed (a code block), one
   sentence on the worst risk, and **"Type the approval code to apply these fixes."**
   Then STOP and wait. No other commentary.
4. When the human replies with the code: `node SKILL/scripts/fix.mjs --approve <their code>`
   (runs apply, then prove).
5. Report in at most 4 short lines: flags fixed and branch
   (`flag-doctor/outage-safe`), prove result (n/n PASS), live flag states
   untouched, undo command (`node SKILL/scripts/undo.mjs`).

If the human declines or asks for changes, do not apply. Re-run scan after
any `--set` and ask for the new code (the code changes when the plan changes).
The single-step scripts (`inventory`, `census`, `diagnose`, `apply`, `prove`)
exist for debugging; prefer `scan` and `fix`.

## When a script fails

Each error ends with a `fix:` line. Do what it says, or relay it to the human.

| Error | What to do |
|---|---|
| cannot run the Flagsmith CLI | Ask the human to install it: `npm install -g @flagsmith/cli` |
| `fix: run: flagsmith login` | Ask the human to run `flagsmith login` (opens a browser), then retry the step |
| not a git repository | Ask which folder is the app repo; run from there |
| no Flagsmith environment named ... | Ask which environment is production; set `"environment"` in `flag-doctor.config.json` |
| NO fallbacks file (in inventory output) | Read `SKILL/references/sdk-patterns.md`, offer to create one; apply also creates it |
| uncommitted changes | Ask the human to commit or stash first. Do not do it yourself |
| branch ... already exists | Ask before running undo.mjs or deleting the branch |
| approval code ... does not match | The plan changed. Show the new table and ask again |
| prove FAIL rows (from fix) | Show the FAIL lines. For `pricing_test`-style experiments, read the experiments section of `SKILL/references/fallback-rules.md` |

## Configuration (optional)

`flag-doctor.config.json` in the repo root:

```json
{
  "environment": "Production",
  "fallbacks": "flag-fallbacks.js",
  "snapshot": "flagsmith.offline.json",
  "wrapper": "flags.js",
  "sourceDirs": ["."],
  "personas": [{ "id": "olivia", "traits": { "role": "customer", "plan": "free" } }]
}
```

`wrapper` and `personas` are needed only by `prove.mjs` (see
`SKILL/references/sdk-patterns.md`).

## What each script touches

| Script | Reads | Writes |
|---|---|---|
| scan | runs inventory, census, diagnose | (theirs) |
| fix | runs apply, then prove | (theirs) |
| inventory | `flag list`, `feature list`, `environment document` (1 call each), code | `.flag-doctor/facts.json` |
| census | `git log -S<flag>` | `.flag-doctor/census.json` |
| diagnose | facts, census | `.flag-doctor/plan.json` |
| apply | plan + approval code | git branch (2 commits), snapshot file, flag descriptions, `.flag-doctor/undo.json` |
| prove | `flagsmith evaluate` per persona, the app wrapper in outage mode | `.flag-doctor/prove.json` |
| undo | `.flag-doctor/undo.json` | flag descriptions back to what they were |
