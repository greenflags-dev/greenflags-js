# @greenflags/client

Official JavaScript/TypeScript SDK for consuming **GreenFlags feature flags** from any environment: browser, Node.js, Edge/Workers, SSR (Next.js, Astro, Remix, etc.).

Framework-agnostic. Zero runtime dependencies. Built to minimize billable requests: one network call fetches the whole environment; every read after that is served from memory.

> **Status:** `0.2.0`, published on npm. Full changelog in [`CHANGELOG.md`](./CHANGELOG.md).

```sh
npm install @greenflags/client
```

---

## Table of Contents

- [Why it exists](#why-it-exists)
- [Features](#features)
- [Requirements](#requirements)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Usage Guide](#usage-guide)
- [API Reference](#api-reference)
- [Geofence](#geofence)
- [Types](#types)
- [Error Handling](#error-handling)
- [Billing Model](#billing-model)
- [Environment Variables & Handling the `apiToken`](#environment-variables--handling-the-apitoken)
- [Compatibility](#compatibility)
- [Development](#development)
- [Versioning](#versioning)
- [Roadmap](#roadmap)

---

## Why it exists

GreenFlags exposes a read endpoint (`GET /v1/flags`) where **every 2xx response counts as a billable read**. A naive SDK that fetches a flag on every render, or on every conditional check, can generate thousands of unnecessary requests and burn through your quota for no reason.

`@greenflags/client` solves this with a **snapshot + cache** model:

1. One call (`refresh()`) fetches **every** flag in the `project + environment` tied to your API token.
2. That response is stored in memory.
3. Every read after that (`getFlag`, `getAllFlags`, `getSnapshot`) is local — **zero additional requests**.

There is intentionally no method to fetch a single flag over the network — that would break the billing model.

## Features

- ✅ Zero runtime dependencies — minimal bundle, no surprises in `node_modules`.
- ✅ Framework-agnostic — works in React, Vue, Svelte, plain Node, Astro, Next.js, Cloudflare Workers, or any runtime with `fetch`.
- ✅ Snapshot + in-memory cache — billing-safe by design.
- ✅ Opt-in polling (`startPolling`) — you decide if and how often it refreshes.
- ✅ Fail-open — if the network fails or the token is invalid, your app keeps working with the last good snapshot (or whatever default you set).
- ✅ Fully typed in TypeScript, no `any` in the public surface.
- ✅ Injectable `fetch` — supports environments without a global `fetch`, or mocking in tests.

## Requirements

- **Node.js 18+** (or any environment with a global `fetch`: modern browsers, Cloudflare Workers, Deno, Bun) — if your environment doesn't have a global `fetch`, inject one via the `fetch` option.
- **ESM only** — the package ships as `"type": "module"`. Works out of the box with any modern bundler (Vite, webpack 5+, esbuild, Next.js, Astro) and in Node with `import`. No CJS build.
- A GreenFlags **API token**, generated from the dashboard for a specific `project + environment`. The token determines which flags the SDK sees — there's no separate `project`/`environment` to pass.

## Installation

**Normal usage — from npm:**
```sh
npm install @greenflags/client
```

**For local SDK development** (testing changes before publishing a new version), instead of installing from npm:

`npm link` — doesn't touch the consumer project's `package.json`:
```sh
cd sdks/client
npm run build
npm link

# in the consumer project:
npm link @greenflags/client
```

`file:` — declared as a dependency in `package.json`:
```json
{
  "dependencies": {
    "@greenflags/client": "file:../path/to/sdks/client"
  }
}
```

> With `file:` or `npm link`, run `npm run build` in `sdks/client` after any change — the consumed package is `dist/`, not `src/`. To go back to the published version, reinstall from npm as usual.

## Quick Start

```ts
import { createClient } from '@greenflags/client';

const client = createClient({
  url: 'https://your-worker.workers.dev',
  apiToken: 'your-api-token',
});

await client.refresh(); // 1 billable request — fetches the whole environment

const enabled = client.getFlag('new-feature', false);
if (enabled) {
  // ...
}
```

## Usage Guide

```ts
import { createClient } from '@greenflags/client';

const client = createClient({
  url: 'https://your-worker.workers.dev',
  apiToken: 'your-api-token',
});

// 1. Fetch the initial snapshot (required before reading real flag values)
await client.refresh();

// 2. Read flags — always from memory, never hits the network
const enabled = client.getFlag('my-feature', false);         // boolean
const theme = client.getFlag('theme', 'light');               // string
const limit = client.getFlag('rate-limit', 100);               // number
const config = client.getFlag('config', {} as Record<string, unknown>); // json

// 3. List everything available
const allFlags = client.getAllFlags();
const snapshot = client.getSnapshot(); // Record<string, Flag>

// 4. Subscribe to updates (fires on every successful refresh())
const unsubscribe = client.subscribe((snapshot) => {
  console.log('flags updated', snapshot);
});

// 5. Opt-in polling — without this, the SDK NEVER fetches data on its own
client.startPolling(60_000); // every tick = 1 billable request

// 6. Stop polling (the in-memory snapshot is preserved)
client.stop();

// 7. Clean up the listener when it's no longer needed
unsubscribe();
```

### Ground rules

- `getFlag` **never throws** — if the flag doesn't exist, or you haven't called `refresh()` yet, it returns the `defaultValue` you passed in.
- `refresh()` **can reject** (network error, invalid token, quota exceeded) — wrap it in `try/catch` if you want to log failures. The previous snapshot (or an empty one) is kept either way.
- Don't call `refresh()` on every render or every flag check — call it once when your app/request starts, and use `startPolling` only if you need near-live data.

## API Reference

### `createClient(options): GreenFlagsClient`

```ts
interface GreenFlagsClientOptions {
  url: string;                       // Worker base URL, trailing slash optional (normalized either way)
  apiToken: string;                  // token for the environment you're consuming
  fetch?: typeof globalThis.fetch;   // optional — inject fetch in environments without a global one
  coordinates?: Coordinates;         // optional — end-user location, enables geofence evaluation (see Geofence)
}
```

### `GreenFlagsClient`

| Method | Signature | Description |
|---|---|---|
| `refresh` | `(): Promise<void>` | 1 request to `GET /v1/flags`. Replaces the snapshot and notifies `subscribe` listeners. Rejects on network/API error. |
| `getSnapshot` | `(): Record<string, Flag>` | Copy of the current full snapshot, indexed by `key`, with geofence evaluation applied per flag (see [Geofence](#geofence)). |
| `getAllFlags` | `(): Flag[]` | List of every flag in the current snapshot, with geofence evaluation applied per flag. |
| `getFlag` | `<T extends FlagValue>(key: string, defaultValue?: T): FlagValue \| T \| undefined` | Reads a flag from the snapshot, with geofence evaluation applied. Fail-open: returns `defaultValue` if missing. |
| `subscribe` | `(fn: (snapshot: Record<string, Flag>) => void): () => void` | Registers a listener, notified on every successful `refresh()` with the geofence-evaluated snapshot (same view as `getSnapshot()`). Returns an unsubscribe function. |
| `startPolling` | `(intervalMs: number): void` | Starts automatic `refresh()` every `intervalMs`. Opt-in — no default. Fail-open (a failed tick doesn't break the next one). |
| `stop` | `(): void` | Stops polling. The in-memory snapshot is preserved. |
| `setCoordinates` | `(coords: Coordinates \| null): void` | Sets or clears the end-user's coordinates used for geofence evaluation, without a network request. Affects the next `getFlag`/`getAllFlags`/`getSnapshot` call immediately — no `refresh()` needed. |

## Geofence

Some flags can carry an optional geofence — a `{ latitude, longitude, radiusMeters }` target radius configured in the dashboard. When the SDK has end-user coordinates (via `coordinates` in `createClient` or `setCoordinates`), it evaluates each geofenced flag **locally** — no coordinates are ever sent to the server:

- **Inside the radius** (`distance <= radiusMeters`, on-edge counts as inside): the flag's normal value is returned.
- **Outside the radius**: the flag returns its off value — `false` for `boolean` flags, `null` for `string` / `number` / `json` flags.
- **No coordinates supplied, or the flag has no geofence**: the flag's normal value is returned, unaffected — this is the default, fully backward-compatible path.

> **Fail-open, by design:** if you never pass `coordinates`, geofenced flags behave exactly as non-geofenced ones — the geofence is silently ignored, not enforced. This is an explicit, accepted tradeoff: end-user location is never sent to the server (client-side evaluation only), but that also means a geofence is not a security boundary — any caller that omits `coordinates` sees the flag's normal value regardless of location.

```ts
const client = createClient({
  url: 'https://your-worker.workers.dev',
  apiToken: 'your-api-token',
  coordinates: { latitude: 40.7128, longitude: -74.006 },
});

await client.refresh();
client.getFlag('store-promo', false); // evaluated against the geofence, if any

// Coordinates can change at runtime without a refresh:
client.setCoordinates({ latitude: 51.5074, longitude: -0.1278 });
client.setCoordinates(null); // back to "ignore geofence" for every flag
```

### Distance to a geofence

Need to *show* how far the end-user is from a geofence (e.g. "230 m away")? Use `geoDistanceMeters` — the exact great-circle (haversine) calculation the SDK runs internally, exported so you don't have to reimplement it:

```ts
import { geoDistanceMeters } from '@greenflags/client';

const meters = geoDistanceMeters(
  { latitude: 40.7128, longitude: -74.006 }, // end-user
  { latitude: 40.7130, longitude: -74.010 }, // geofence center
);
```

Formatting (units, decimals, locale) is left to your app.

## Types

```ts
type FlagType = 'boolean' | 'string' | 'number' | 'json';
type FlagValue = boolean | string | number | Record<string, unknown> | null; // null: geofenced-off value for non-boolean flags

interface Coordinates {
  latitude: number;
  longitude: number;
}

interface Flag {
  key: string;
  type: FlagType;
  value: FlagValue;
  geofence?: { latitude: number; longitude: number; radiusMeters: number };
}

class GreenFlagsError extends Error {
  readonly code: string;
  readonly status: number;
}
```

These types mirror the backend contract (`GET /v1/flags`) exactly — no extra transformation or normalization happens on the client side.

## Error Handling

`refresh()` rejects with a `GreenFlagsError` instance on any network failure or error response from the backend:

```ts
import { GreenFlagsError } from '@greenflags/client';

try {
  await client.refresh();
} catch (err) {
  if (err instanceof GreenFlagsError) {
    console.error(err.code, err.status, err.message);
  }
}
```

Codes that `GET /v1/flags` can actually return (the only ones reachable by this SDK, since it never calls the per-key endpoint):

| `err.code` | `err.status` | Cause |
|---|---|---|
| `INVALID_TOKEN` | 401 | Token missing, invalid, or revoked |
| `QUOTA_EXCEEDED` | 429 | Monthly read quota exhausted |
| `BILLING_NO_SUBSCRIPTION` | 429 | The workspace has no active subscription |
| `BILLING_CANCELED` | 429 | Subscription canceled |
| `BILLING_PAST_DUE` | 429 | Payment past due |
| `BILLING_TRIAL_EXPIRED` | 429 | Trial expired |
| `BILLING_LIMIT_REACHED` | 429 | Billing limit reached |
| `NETWORK_ERROR` | 0 | `fetch` failed before a response was received (no connection, DNS, etc.) |
| `PARSE_ERROR` | response status | Body wasn't valid JSON, or was missing `data.flags` |
| `REQUEST_ERROR` | response status | Non-2xx response with no parseable error code in the envelope |

`getFlag()`, `getAllFlags()`, and `getSnapshot()` **never** throw any of these — they're always local reads.

## Billing Model

Every call to `refresh()` (manual or triggered by `startPolling`) is **exactly one HTTP request** to `GET /v1/flags`, and every 2xx response counts as one billable read on your account. All flag reads (`getFlag`, `getAllFlags`, `getSnapshot`) are 100% in memory — **zero requests**, no matter how many times you call them.

Recommendation: call `refresh()` once on startup (or once per request in SSR), and use `startPolling` only if you need periodic refreshes — with a sensible interval (60s or more for most use cases).

## Environment Variables & Handling the `apiToken`

`url` and `apiToken` are just plain parameters to `createClient(...)` — the SDK doesn't require any specific environment variable. But since `apiToken` is a secret, how you pass it matters:

- **Never hardcode it in source.** Use your framework's environment variables (`.env` + `process.env.GREENFLAGS_API_TOKEN` in Node/Next.js, `import.meta.env.GREENFLAGS_API_TOKEN` in Vite/Astro, etc.).
- **Don't use your framework's "public" prefix** (`NEXT_PUBLIC_`, `PUBLIC_` in Astro, `VITE_` in Vite) — those prefixes get the variable embedded in the bundle sent to the browser, exposing the token to anyone who opens devtools. `url` can be public if you want; `apiToken` shouldn't be.
- **Create the client and call `refresh()` only in server-side code** (Astro frontmatter, Next.js Server Components / API routes, a Node backend) when the token needs to stay secret. If a client component needs a flag's value, pass it down already resolved (e.g. as a prop) — don't re-expose the whole client to the browser.
- Never commit the real `.env` — add a `.env.example` with the keys and no values, to document what needs to be configured.

Minimal example:
```ts
// server-side only
const client = createClient({
  url: process.env.GREENFLAGS_URL!,
  apiToken: process.env.GREENFLAGS_API_TOKEN!, // no public prefix
});
```

## Compatibility

| Environment | Supported | Notes |
|---|---|---|
| React / Vite | ✅ | Global `fetch` available |
| Next.js (App/Pages Router) | ✅ | Usable in Server Components / API routes; be careful not to expose `apiToken` to the client bundle |
| Astro | ✅ | Call `refresh()` server-side (frontmatter or an endpoint), never in a hydrated client island if the token is secret |
| Vue / Svelte / Angular | ✅ | No framework dependencies, any wrapper is possible |
| Node.js 18+ (scripts, backends) | ✅ | Native global `fetch` |
| Node.js < 18 | ⚠️ | Requires injecting `fetch` via the `fetch` option (e.g. `node-fetch`) |
| Cloudflare Workers / Deno / Bun | ✅ | Native global `fetch` |
| CommonJS (`require`) | ❌ | The package is ESM-only; use dynamic `import()` if the consumer project is pure CJS |

## Development

```sh
cd sdks/client
npm install
npm run typecheck   # tsc --noEmit
npm run build        # tsc -p tsconfig.build.json → dist/
npm test              # vitest run
```

Tests use a mocked `fetch` (no real network, no Worker required) — they cover envelope parsing, error mapping, caching, fail-open behavior, and polling.

## Versioning

Semver, while in `0.x`: `MINOR` can include API changes (no stability guarantee yet), `PATCH` are fixes with no contract changes. Full convention and release process in `.claude/skills/greenflags-sdk-client/SKILL.md`, and version-by-version detail in [`CHANGELOG.md`](./CHANGELOG.md).

## The GreenFlags SDK family

Built on this core:

- [`@greenflags/react`](https://www.npmjs.com/package/@greenflags/react) — hooks (`useFlag`, `useFlags`) and provider.
- [`@greenflags/vue`](https://www.npmjs.com/package/@greenflags/vue) — Vue 3 plugin and composables.

Same model, other languages:

- [`greenflags` (Dart/Flutter)](https://pub.dev/packages/greenflags) — with offline persistence.
- [`greenflags` (Python)](https://pypi.org/project/greenflags/) — zero dependencies, thread-safe.
- [`greenflags-go`](https://github.com/greenflags-dev/greenflags-go) — zero dependencies, concurrency-safe.
- [`greenflags/greenflags-php`](https://packagist.org/packages/greenflags/greenflags-php) — PHP-FPM-safe snapshot cache.

All open source: [github.com/greenflags-dev](https://github.com/greenflags-dev).

## Percentage rollout & variants

Flags can carry a percentage rollout (`rollout: { percentage }`) or weighted variants (`variants: [{ name, weight, value }]`). The SDK resolves them locally and deterministically per user (FNV-1a over `"flagKey:userKey"`, see `docs/rollout-hash-spec.md` in the repo) — the same result as the server's `?user=` resolution.

```js
const client = createClient({ url, apiToken, user: 'user-123' });
client.setUser('user-456'); // switch identity at runtime, no network request
```

Without an explicit user, the SDK generates an anonymous UUID and persists it in `localStorage` (`greenflags:anonymous-id`), so rollouts work for logged-out users. `rolloutBucket(flagKey, userKey)` and `assignVariant(flagKey, userKey, variants)` are exported for debugging.
