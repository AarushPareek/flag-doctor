# SDK patterns

Open this file only when inventory reports no fallbacks file, or prove cannot
load the wrapper.

## Scope (honest)

- **Auto-fix:** Node.js projects using `@flagsmith/nodejs` with a fallbacks file
  of `name: { enabled, value }` entries (the pattern below).
- **Report only:** other SDKs. Inventory still finds flag usage in JS/TS code;
  for other languages, describe the fix to the human instead of editing.

## Recognising default handlers

| SDK | Default / fallback hook | What to look for |
|---|---|---|
| Node (`@flagsmith/nodejs`) | `defaultFlagHandler: (key) => new DefaultFlag(value, enabled)` | a map of per-flag defaults it reads from |
| Python (`flagsmith`) | `default_flag_handler=lambda key: DefaultFlag(enabled=..., value=...)` | same idea, a dict of defaults |
| JS client (`flagsmith`) | `defaultFlags: { name: { enabled, value } }` in `flagsmith.init` | the object literal itself |
| Offline | Node `LocalFileHandler('flagsmith.offline.json')`, Python `LocalFileHandler` | the snapshot path |

In the Node SDK, `defaultFlagHandler` and `offlineHandler` cannot be used on the
same client. Use two clients: a live one with the default handler, and an
`offlineMode` client with the snapshot, tried when the live call fails.

## Adding a fallbacks file to a project that has none

1. Create `flag-fallbacks.js` in the repo root:
   ```js
   // used only when Flagsmith can't be reached
   module.exports = {
     my_flag: { enabled: false },
   };
   ```
   (`apply.mjs` fills in every flag with its correct fallback.)
2. Point the SDK at it:
   ```js
   const { Flagsmith, DefaultFlag } = require('@flagsmith/nodejs');
   const fallbacks = require('./flag-fallbacks');
   const flagsmith = new Flagsmith({
     environmentKey: process.env.FLAGSMITH_SERVER_KEY,
     defaultFlagHandler: (key) => {
       const f = fallbacks[key] || { enabled: false };
       return new DefaultFlag(f.value ?? null, !!f.enabled);
     },
   });
   ```
3. Set `"fallbacks"` in `flag-doctor.config.json` if the file lives elsewhere.

## Wrapper contract for prove.mjs

`prove.mjs` loads the file named by `"wrapper"` and calls:

```js
const { createFlags } = require('./flags.js');
const flags = createFlags({ outage: true, snapshotPath });   // snapshotPath null = none
const f = await flags.forUser({ id: 'olivia', role: 'customer', plan: 'free' });
f.source;                     // 'flagsmith' | 'snapshot' | 'fallbacks'
f.isFeatureEnabled('name');   // boolean
f.getFeatureValue('name');    // value or null
```

`outage: true` must make the live client unreachable (for example
`apiUrl: 'http://127.0.0.1:9/api/v1/'`, `retries: 0`). Order inside `forUser`:
live -> snapshot (if the file exists) -> fallbacks. The demo shop's `flags.js`
is a complete example.
