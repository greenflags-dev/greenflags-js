# Changelog

Format based on [Keep a Changelog](https://keepachangelog.com/). Versioning: [SemVer](https://semver.org/) (while in `0.x`, a MINOR release may include breaking changes; strict semver applies from `1.0.0` onward).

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
