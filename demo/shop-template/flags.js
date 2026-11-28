// flags.js — the only place the app talks to Flagsmith.
//
// Order of truth for every flag:
//   1. live Flagsmith (server-side SDK, remote evaluation)
//   2. offline snapshot flagsmith.offline.json (only if the file exists)
//   3. flag-fallbacks.js (the code defaults)
//
// The SDK refuses defaultFlagHandler + offlineHandler on one client, so we use
// two clients: `live` (with the default handler) and `offline` (snapshot only).
const fs = require('node:fs');
const path = require('node:path');
const { Flagsmith, DefaultFlag, LocalFileHandler } = require('@flagsmith/nodejs');

// Simulated outage: a local port where nothing listens. Fails instantly.
const OUTAGE_API_URL = 'http://127.0.0.1:9/api/v1/';

// The SDK logs every failed request; keep the demo console readable.
const quiet = { error() {}, warn() {}, info() {}, debug() {}, trace() {}, fatal() {}, child() { return quiet; } };

function createFlags({
  outage = false,
  snapshotPath = path.join(__dirname, 'flagsmith.offline.json'),
  fallbacks = require('./flag-fallbacks'),
  environmentKey = process.env.FLAGSMITH_SERVER_KEY,
} = {}) {
  const fallbackFor = (key) => {
    const fb = fallbacks[key] || { enabled: false };
    return { enabled: !!fb.enabled, value: fb.value ?? null };
  };

  const live = new Flagsmith({
    environmentKey: environmentKey || 'ser.missing',
    apiUrl: outage ? OUTAGE_API_URL : undefined,
    retries: outage ? 0 : 1,
    requestTimeoutSeconds: outage ? 2 : 5,
    logger: quiet,
    defaultFlagHandler: (key) => {
      const fb = fallbackFor(key);
      return new DefaultFlag(fb.value, fb.enabled);
    },
  });

  const hasSnapshot = !!snapshotPath && fs.existsSync(snapshotPath);
  const offline = hasSnapshot
    ? new Flagsmith({ offlineMode: true, offlineHandler: new LocalFileHandler(snapshotPath), logger: quiet })
    : null;

  // Returns { source, isFeatureEnabled(key), getFeatureValue(key) } for one user.
  async function forUser(user) {
    const traits = { role: user.role, plan: user.plan };

    const liveFlags = await live.getIdentityFlags(user.id, traits);
    // When the call fails the SDK returns an empty Flags object backed only by
    // the default handler, so "no flags at all" means Flagsmith was unreachable.
    if (liveFlags.allFlags().length > 0) return view('flagsmith', (k) => liveFlags.getFlag(k));

    if (offline) {
      const snapFlags = await offline.getIdentityFlags(user.id, traits);
      return view('snapshot', (k) => {
        const f = snapFlags.getFlag(k);
        return f.isDefault ? fallbackFor(k) : f; // flag not in snapshot -> code default
      });
    }

    return view('fallbacks', fallbackFor);
  }

  // Every read is recorded so the page can show which flags it used (flag inspector).
  function view(source, get) {
    const seen = new Map();
    const read = (key) => {
      const f = get(key);
      const v = { enabled: !!f.enabled, value: f.value ?? null };
      seen.set(key, v);
      return v;
    };
    return {
      source,
      isFeatureEnabled: (key) => read(key).enabled,
      getFeatureValue: (key) => read(key).value,
      reads: () => seen,
    };
  }

  // Every flag this app knows about (the keys of the fallbacks file).
  const known = () => Object.keys(fallbacks);

  return { forUser, known, outage, hasSnapshot };
}

module.exports = { createFlags, OUTAGE_API_URL };
