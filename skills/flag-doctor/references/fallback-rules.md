# Fallback rules

Open this file only when `diagnose.mjs` reports `unknown` flags, or when prove
fails on an experiment. The rules below are what `diagnose.mjs` already applies.

A **fallback** is the value the app uses when it cannot reach Flagsmith (an
outage, a network split, a bad key). The wrong fallback turns a Flagsmith outage
into a security incident, a revenue leak or a broken checkout.

## The one idea

Copying today's production value into the fallback is wrong for some flags. If
`admin_panel` is ON for the admins segment and you copy "ON" into the fallback,
then during an outage **everyone** gets the admin panel. So the fallback is chosen
by the flag's **type**, not by its current value.

## Rules (first match wins)

| # | Rule | Type | Correct fallback | Example |
|---|---|---|---|---|
| 1 | In Flagsmith, not in code | dead | none (report only; archive later) | `old_banner` |
| 2 | In code, not in Flagsmith | missing | OFF | `search_v2` |
| 3 | Override on a segment using role / email / group / staff, or name starts `admin_` `staff_` `internal_` | permission | OFF (fail closed) | `admin_panel` |
| 4 | Override on a segment using plan / tier / subscription, or name starts `pro_` `premium_` `paid_` | paid | OFF (fail closed) | `pro_export` |
| 5 | Name starts `disable_` `kill_` `block_` `pause_` `stop_`, or contains `maintenance` | kill-switch | OFF (normal operation) | `disable_payments` |
| 6 | Has multivariate variants | experiment | ON with the control value | `pricing_test` |
| 7 | No overrides at all | release | exactly the production state | `new_checkout`, `dark_mode` |
| 8 | Anything else | unknown | decide with this file | |

## Why

- **permission / paid: fail closed.** During an outage you cannot tell who is
  an admin or a paying customer. Denying access for a few minutes is an
  inconvenience; granting it to everyone is a breach or lost revenue.
- **kill switch: OFF.** A kill switch is OFF in normal operation. If the fallback
  is ON, an outage of your flag service pauses your payments.
- **experiment: control.** Control is the normal product. Falling back to a
  variant (for example a 50% discount) gives it to 100% of users.
- **release: match production.** A release at 100% usually means the old code
  path was deleted. Falling back to OFF sends everyone to dead code.

## Deciding an unknown flag

Use the census line (who added it, the commit message) and the override's segment
properties. Ask: "if nobody can be identified, who should get this?"

- Anyone whose identity matters (staff, beta testers by email, a specific customer) -> `permission`
- Anyone who pays for it -> `paid`
- It stops something when ON -> `kill-switch`
- It splits users into variants -> `experiment`
- Same for everyone eventually, override is only a gradual rollout -> `release`
- Still unsure: ask the human; do not guess. Then `diagnose.mjs --set <flag>=<type>`.

## Risk levels

| Risk | When |
|---|---|
| CRITICAL | permission flag fails open · kill switch triggers in an outage · release at 100% falls back to OFF |
| HIGH | experiment fallback is not control · paid feature on for everyone · unreleased feature falls back to ON |
| MEDIUM | flag missing in Flagsmith · release value mismatch |
| DEAD | flag in Flagsmith but not in code (suggest archiving; Flag Doctor does not archive) |

## Experiments and prove

Flagsmith assigns a variant by hashing the identity, so each persona can be in a
different arm. `prove.mjs` compares the **snapshot** scenario per persona with
live `flagsmith evaluate` for that same identity, and the **worst case** with the
control value. A snapshot FAIL on an experiment usually means the snapshot is
older than a weight change: re-run apply on a fresh branch.
