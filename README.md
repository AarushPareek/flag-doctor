# Flag Doctor

**An Agent Skill that makes every Flagsmith feature flag outage-safe.**
Toggle Wars · Track 04: Flagsmith Agent Skills

Tell your coding agent *"make our flags outage-safe"*. Flag Doctor finds every
flag, works out what each one is for, fixes the value your code falls back to
when Flagsmith can't be reached, saves an offline snapshot, documents every flag
inside Flagsmith, and then **proves** the result with a simulated outage.

> Demo video: _link added after recording_

---

## The problem

When Flagsmith is unreachable, your SDK uses the fallback values in your code.
Most teams set those once and forget them, and copying today's production value
is not safe either:

- `admin_panel` is ON for the *admins* segment. Copy "ON" into the fallback and,
  during an outage, **every user gets the admin panel**.
- `disable_payments` is a kill switch. A fallback of ON **pauses all payments**
  the moment Flagsmith goes down.
- `new_checkout` is at 100% and the old checkout was deleted. A fallback of OFF
  sends everyone to **dead code**.

Flag Doctor picks each fallback by the flag's **type**, not by its current
value. Permission and paid flags fail closed. Kill switches stay off.
Experiments fall back to control. Releases match production.

## What it does

| Step | What happens | Who does the work |
|---|---|---|
| 1. Inventory | Every flag in Flagsmith and every flag used in code, with its code fallback | Script + Flagsmith CLI |
| 2. Census | Who added each flag, when and why, from git history | Script + git |
| 3. Diagnose | Classify each flag, choose the correct fallback, rate the risk | Rules engine (no AI) |
| 4. Approve | Show the risk table and an approval code, then **stop** | Agent + human |
| 5. Treat | Fix fallbacks on a new branch, save an offline snapshot, describe every flag in Flagsmith | Script + Flagsmith CLI |
| 6. Prove | Simulate an outage and check every flag, for every test user, against live Flagsmith | Script + `flagsmith evaluate` |

What the agent shows you before anything is written:

```
FLAG DOCTOR (Production): 8 flags · 3 CRITICAL · 2 HIGH · 1 MEDIUM · 1 OK · 1 DEAD
CRIT admin_panel        permission  code=ON -> OFF (fails open) · owner Priya (demo)
CRIT disable_payments   kill-switch code=ON -> OFF (triggers in outage) · owner Tom (demo)
CRIT new_checkout       release     code=OFF -> ON (dead path) · owner Emma (demo)
HIGH pricing_test       experiment  code=ON/discount -> ON/control (not control) · owner Sam (demo)
HIGH pro_export         paid        code=ON -> OFF (paid leak) · owner Priya (demo)
MED  search_v2          missing     not in Flagsmith, code=OFF -> OFF · owner Tom (demo)
OK   dark_mode          release     code=OFF ok · owner Sam (demo)
DEAD old_banner         dead        not in code (archive later) · owner Emma (demo)
unknown: none · approval code: 99cf8b
```

And after you type the code:

```
apply: branch flag-doctor/outage-safe (2 commits: 5 fallbacks fixed, snapshot flagsmith.offline.json) · 7 Flagsmith descriptions written · live flag states untouched
PROVE: 3 personas × 7 flags × 2 outage scenarios -> 42/42 PASS
```

## Setup

Requirements: Node.js 20.6+, git, and the Flagsmith CLI v2.

```bash
npm install -g @flagsmith/cli
flagsmith login                 # opens a browser
flagsmith auth status           # shows your email and organisation
```

Install the skill in your app repo (Claude Code reads `.claude/skills/`):

```bash
# from your app repo
mkdir -p .claude/skills
cp -r path/to/flag-doctor/skills/flag-doctor .claude/skills/
```

On Windows PowerShell:
`xcopy /E /I path\to\flag-doctor\skills\flag-doctor .claude\skills\flag-doctor`

Optionally add `flag-doctor.config.json` to the repo root (all fields have defaults):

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

Then, in Claude Code:

```
/flag-doctor make our flags outage-safe
```

(Any agent that supports the [Agent Skills](https://agentskills.io) standard can
run it; the scripts are plain Node with no dependencies.)

## How Flagsmith is used

Every Flagsmith call the skill makes, and why. Reads are batched: one call per
run, never one per flag.

| Command | Script | Why |
|---|---|---|
| `flagsmith environment list --json` | all | Resolve the environment name (e.g. Production) to its key |
| `flagsmith flag list -e <env> --json` | inventory | State, value and description of every flag (1 call) |
| `flagsmith feature list --json` | inventory | Multivariate variants and the control value (1 call) |
| `flagsmith environment document Production --json` | inventory | Segment overrides and the segment rules they use (role, plan…), which decide whether a flag is a permission flag (1 call) |
| `flagsmith environment document Production --json` | apply | Saved as `flagsmith.offline.json`, the offline snapshot the SDK loads with `LocalFileHandler` |
| `flagsmith feature update <flag> --description "…"` | apply, undo | Write a `[flag-doctor]` note on each flag: type, owner, fallback, reason, origin commit. Old text is kept after it |
| `flagsmith evaluate --identity <id> --trait k=v --json` | prove | Live truth for each test user, to compare against the app in outage mode |

All calls run with `--no-input --yes`, so the agent never hangs on a prompt.
**`flagsmith flag update` is never called**: live flag states and values are never changed.

## Token usage

Measured in Claude Code on the demo repo, for one full run (scan, approval, fix, prove):

| | Full session | Flag Doctor's own work |
|---|---|---|
| Model | Opus starts the session; the skill runs on Haiku | Haiku |
| Requests | 4 | — |
| Output tokens | 1.3k | 1.0k |
| Cost | $0.19 | **$0.005** |

Most of the session cost is Claude Code's fixed overhead (system prompt, tools,
other installed skills), not Flag Doctor.

**How it stays this small**

- **The agent never reads source code.** Scripts read the code, git history and
  CLI output; the agent sees about one line per flag.
- **Batched calls.** One `flag list`, one `feature list` and one environment
  document per run.
- **Rules, not reasoning.** A rules engine classifies flags. The agent is only
  asked about flags marked `unknown`.
- **Two commands, two round trips.** `scan.mjs` (inventory + census + diagnose)
  before approval, `fix.mjs` (apply + prove) after.
- **A short SKILL.md** (about 90 lines). Detail lives in `references/` and is
  opened only for unknown flags.
- **A cheap model is enough.** The skill sets `model: haiku`: safety is enforced
  by the scripts, not by the model being clever.
- **A one-line snapshot**, so the changed-file view stays small.

Tip: Claude Code also loads your claude.ai connectors into every session. Run
with `ENABLE_CLAUDEAI_MCP_SERVERS=false` to leave them out (this saved about 32k
tokens per request in our tests).

| Run | Cost | Requests | Cache read |
|---|---|---|---|
| First version | $0.46 | 6 | 468k |
| Current version | $0.19 | 4 | 168k |

## Safety

- **Human approval, enforced in code.** `apply.mjs` refuses to run without
  `--approve <code>`, where the code is the first 6 characters of the SHA-256 of
  the plan. If the plan changes, the code changes. SKILL.md forbids the agent from
  typing the code itself; the human types it.
- **Live flags are never touched.** No `flag update`, ever. Only code, the
  snapshot file and flag descriptions change.
- **Everything on a branch.** Fixes go to `flag-doctor/outage-safe` in two
  commits. Nothing is merged or pushed.
- **Refuses unsafe states.** It won't run with uncommitted changes, on an existing
  branch, or with flags still marked `unknown`.
- **Undo.** `node .claude/skills/flag-doctor/scripts/undo.mjs` restores every
  Flagsmith description from `.flag-doctor/undo.json`;
  `git branch -D flag-doctor/outage-safe` drops the code.
- **Evidence, not promises.** `prove.mjs` exits non-zero if any flag, for any test
  user, behaves differently from live Flagsmith (with the snapshot) or from the
  plan (without it), or if a permission flag would be more open than live.

## The fallback rules

| # | Rule | Type | Fallback |
|---|---|---|---|
| 1 | In Flagsmith, not in code | dead | none (report; archive later) |
| 2 | In code, not in Flagsmith | missing | OFF |
| 3 | Override on a role / email / group segment, or `admin_`, `staff_`, `internal_` | permission | OFF (fail closed) |
| 4 | Override on a plan / tier segment, or `pro_`, `premium_`, `paid_` | paid | OFF (fail closed) |
| 5 | `disable_`, `kill_`, `block_`, `pause_`, `stop_`, `maintenance` | kill switch | OFF |
| 6 | Has variants | experiment | ON with the control value |
| 7 | No overrides | release | match production |
| 8 | Anything else | unknown | the agent decides, using `references/fallback-rules.md` |

## Try the demo

The repo includes **Marlow**, a small coffee shop (Express + `@flagsmith/nodejs`)
with five planted outage traps, and tools to reset it between takes.

Work in the folder that contains this repo (it holds `flagsmith.json` and,
later, `shop-live`):

```bash
flagsmith init --create-project "Flag Doctor Demo"   # once, in the parent folder
flagsmith environment create Production              # if init made only Development
node flag-doctor/demo/setup-flagsmith.mjs     # creates the 7 demo flags, 2 segments, 2 overrides
node flag-doctor/demo/seed-history.mjs        # builds shop-live with a demo git history
cd shop-live && npm install
npm start                         # normal mode:  http://localhost:3000/status
npm run outage                    # Flagsmith unreachable: watch the traps go off
```

`flag-doctor/demo/reset.mjs` puts everything back (`--to after-fix` applies the fix without
AI, `--check` confirms the state before recording).

Every page has a flag inspector showing which flags it read and where the answer
came from: **live Flagsmith**, the **offline snapshot**, or the **code fallbacks**.

## Repository layout

```
skills/flag-doctor/          the skill
  SKILL.md
  scripts/  scan  fix  inventory  census  diagnose  apply  prove  undo  lib
  references/  fallback-rules.md  sdk-patterns.md
demo/
  shop-template/             the Marlow demo shop (with the traps)
  setup-flagsmith.mjs  seed-history.mjs  reset.mjs
```

## Scope and honest limits

- **Auto-fix** covers Node.js apps using `@flagsmith/nodejs` with a fallbacks file
  of `name: { enabled, value }` entries. Python and JS-client patterns are
  documented in `references/sdk-patterns.md`; for those, Flag Doctor reports and
  the agent describes the fix instead of editing.
- `prove.mjs` needs a small wrapper with `createFlags()` / `forUser()` (the demo's
  `flags.js` is the reference) and a list of test users.
- Code scanning is regex-based (JS/TS calls such as `isFeatureEnabled('x')`).
  Dynamically built flag names are not found.
- Dead flags are reported, never archived or deleted.
- **The demo git history is synthetic.** The authors (Emma, Priya, Tom, Sam) are
  fictional, marked "(demo)", and exist only so the census has something to read.
