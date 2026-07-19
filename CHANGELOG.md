# Changelog

Format based on [Keep a Changelog](https://keepachangelog.com/). Versioning: [SemVer](https://semver.org/) (while in `0.x`, a MINOR release may include breaking changes; strict semver applies from `1.0.0` onward).

## [0.5.0] - 2026-07-18

### Added
- Multivariate flags. A flag may carry `variants: [{ name, weight, value }]` (weights sum ≤ 100); the SDK assigns the current user a variant by cumulative weight ranges over the same 0–99 bucket used for percentage rollout, with variants ordered by name in UTF-8 byte order (see `docs/rollout-hash-spec.md`). A bucket beyond the total weight serves the flag's base value. Deterministic and identical to the server's `?user=` resolution.
- `FlagVariant` type and `assignVariant(flagKey, userKey, variants)` exported from the package root.

### Changed
- Evaluation chain: geofence → variants (when present) → rollout. Variants and rollout are mutually exclusive server-side; the SDK checks variants first.

## [0.4.0] - 2026-07-17

### Added
- Percentage rollout evaluation. A flag may now carry `rollout: { percentage }` (0–100); the SDK deterministically buckets the current user (FNV-1a 32-bit over UTF-8 bytes of `"flagKey:userKey"`, mod 100 — see `docs/rollout-hash-spec.md`) and serves the flag's normal value when `bucket < percentage`, or its off value (`false` for boolean, `null` otherwise) when excluded. Same algorithm as the server's `?user=` resolution and every other GreenFlags SDK; conformance locked by `sdks/rollout-test-vectors.json`.
- `user?: string` option in `createClient(...)` and runtime `setUser(user: string | null): void` — sets the stable user key for rollout bucketing without a network request. `setUser(null)` reverts to the anonymous id.
- Anonymous identity fallback: with no explicit user, the SDK generates a UUID, persists it under `localStorage` key `greenflags:anonymous-id` when storage is available (in-memory fallback otherwise), and uses it for bucketing — rollouts work out of the box for logged-out browser users.
- `rolloutBucket(flagKey, userKey)` — exported from the package root; returns the 0–99 bucket, for debugging/support parity with `geoDistanceMeters`.

### Changed
- Evaluation chain is now geofence → rollout (AND): outside a geofence stays the off value regardless of rollout; inside (or no geofence/coordinates) the rollout rule applies. A rule with missing input is skipped, as before (fail-open).

## [0.3.0] - 2026-07-11

### Added
- `geoDistanceMeters(a, b)` — exported from the package root. Returns the great-circle distance in meters between two `Coordinates`, the same haversine calculation the SDK runs internally for geofence evaluation. Lets consumers show the live distance to a geofence without reimplementing it. No behavior change to flag evaluation.

## [0.2.1] - 2026-07-09

### Docs
- Added `homepage` (https://greenflags.dev) to `package.json` so the npm package page links back to the product site. No code or API changes.

## [0.2.0] - 2026-07-02

### Added
- `coordinates?: Coordinates` option in `createClient(...)` and a runtime `setCoordinates(coords: Coordinates | null): void` method — sets or clears the end-user's location for geofence evaluation without a network request.
- Client-side geofence evaluation: `getFlag`/`getAllFlags`/`getSnapshot` — and the snapshot delivered to `subscribe` listeners — now evaluate a flag's optional `geofence` (`{ latitude, longitude, radiusMeters }`) locally via a hand-written haversine distance calculation. Inside the radius (`distance <= radiusMeters`) returns the flag's normal value; outside returns its off value. No coordinates supplied, or the flag has no geofence, leaves the value unaffected (backward compatible, fail-open by design — see README "Geofence" section).
- `Coordinates` type, exported from the package root.
- `Flag.geofence?: { latitude: number; longitude: number; radiusMeters: number }` — mirrors the optional `geofence` field now returned by `GET /v1/flags` for geofenced flags.

### Changed
- `FlagValue` now includes `null`, in addition to `boolean | string | number | Record<string, unknown>`. `null` is the off-value for a geofenced `string`/`number`/`json` flag when the end-user is outside its radius (a geofenced `boolean` flag's off-value stays `false`). Consumers that exhaustively switch on `FlagValue` should account for the new `null` case.

## [0.1.2] - 2026-07-02

### Docs
- Translated `README.md` and `CHANGELOG.md` to English (previously Spanish) for wider reach on the public npm registry. No code or API changes.

## [0.1.1] - 2026-07-02

### Docs
- README: added the "Environment Variables & Handling the `apiToken`" section — how to pass `url`/`apiToken` via env vars, why `apiToken` must never use a framework's public prefix (`NEXT_PUBLIC_`/`PUBLIC_`/`VITE_`), and why the client should only be instantiated server-side when the token is secret.

## [0.1.0] - 2026-07-01

### Added
- `createClient({ url, apiToken, fetch? })` — framework-agnostic client, zero runtime dependencies.
- `refresh()` — full environment snapshot via `GET /v1/flags` (1 billable request).
- `getSnapshot()` / `getAllFlags()` / `getFlag(key, defaultValue?)` — in-memory reads, 0 requests.
- `subscribe(fn)` — notifies on every successful `refresh()`.
- `startPolling(intervalMs)` / `stop()` — opt-in polling, fail-open.
- Types: `Flag`, `FlagType`, `FlagValue`, `GreenFlagsClientOptions`, `GreenFlagsError`.
- Backend error mapping (`INVALID_TOKEN`, `QUOTA_EXCEEDED`, `BILLING_*`, `FLAG_NOT_FOUND` on the per-key endpoint, `NETWORK_ERROR`, `PARSE_ERROR`) to `GreenFlagsError`.

## [0.0.1] - 2026-06-30
- Initial package scaffold (empty build/types, no client logic yet).
