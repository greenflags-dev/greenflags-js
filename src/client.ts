import type { Coordinates, Flag, FlagValue, GreenFlagsClient, GreenFlagsClientOptions } from './types.js';
import { requestFlags } from './transport.js';
import { geoDistanceMeters } from './geo.js';
import { assignVariant, isIncludedInRollout } from './rollout.js';

const ANONYMOUS_ID_STORAGE_KEY = 'greenflags:anonymous-id';

function loadOrCreateAnonymousId(): string {
  // localStorage can be absent (Node/SSR) or throw (privacy modes); the
  // in-memory id still keeps rollout deterministic within this session.
  try {
    const stored = globalThis.localStorage?.getItem(ANONYMOUS_ID_STORAGE_KEY);
    if (stored) {
      return stored;
    }
    const created = crypto.randomUUID();
    globalThis.localStorage?.setItem(ANONYMOUS_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

export function createClient(options: GreenFlagsClientOptions): GreenFlagsClient {
  const normalizedOptions: GreenFlagsClientOptions = {
    ...options,
    url: options.url.trim().replace(/\/$/, ''),
  };

  let snapshot: Record<string, Flag> = {};
  let coordinates: Coordinates | null = options.coordinates ?? null;
  let explicitUser: string | null = options.user ?? null;
  let anonymousId: string | null = null;
  const listeners = new Set<(snapshot: Record<string, Flag>) => void>();
  let pollingTimer: ReturnType<typeof setInterval> | null = null;

  function resolveUserKey(): string {
    if (explicitUser !== null) {
      return explicitUser;
    }
    if (anonymousId === null) {
      anonymousId = loadOrCreateAnonymousId();
    }
    return anonymousId;
  }

  function notify(): void {
    const copy = getSnapshot();
    for (const fn of listeners) {
      fn(copy);
    }
  }

  function offValue(flag: Flag): Flag {
    return { ...flag, value: flag.type === 'boolean' ? false : null };
  }

  // Evaluation chain per docs/rollout-hash-spec.md: geofence first, rollout
  // second, AND semantics. A rule with missing input is skipped (fail-open).
  function evaluateFlag(flag: Flag): Flag {
    if (coordinates !== null && flag.geofence != null) {
      const outside = geoDistanceMeters(coordinates, flag.geofence) > flag.geofence.radiusMeters;
      if (outside) {
        return offValue(flag);
      }
    }
    if (flag.variants != null && flag.variants.length > 0) {
      const assigned = assignVariant(flag.key, resolveUserKey(), flag.variants);
      if (assigned === null) {
        return flag; // beyond total weight → base value
      }
      const variant = flag.variants.find((entry) => entry.name === assigned);
      return variant ? { ...flag, value: variant.value } : flag;
    }
    if (flag.rollout != null) {
      const included = isIncludedInRollout(flag.key, resolveUserKey(), flag.rollout.percentage);
      if (!included) {
        return offValue(flag);
      }
    }
    return flag;
  }

  async function refresh(): Promise<void> {
    const flags = await requestFlags(normalizedOptions);
    snapshot = flags;
    notify();
  }

  function getSnapshot(): Record<string, Flag> {
    const evaluated: Record<string, Flag> = {};
    for (const [key, flag] of Object.entries(snapshot)) {
      evaluated[key] = evaluateFlag(flag);
    }
    return evaluated;
  }

  function getAllFlags(): Flag[] {
    return Object.values(snapshot).map(evaluateFlag);
  }

  function getFlag<T extends FlagValue>(key: string, defaultValue?: T): FlagValue | T | undefined {
    const flag = snapshot[key];
    if (flag !== undefined) {
      return evaluateFlag(flag).value;
    }
    return defaultValue;
  }

  function subscribe(fn: (snapshot: Record<string, Flag>) => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }

  function stop(): void {
    if (pollingTimer !== null) {
      clearInterval(pollingTimer);
      pollingTimer = null;
    }
  }

  function startPolling(intervalMs: number): void {
    stop();
    pollingTimer = setInterval(() => {
      refresh().catch(() => {});
    }, intervalMs);
  }

  function setCoordinates(coords: Coordinates | null): void {
    coordinates = coords;
  }

  function setUser(user: string | null): void {
    explicitUser = user;
  }

  return { refresh, getSnapshot, getAllFlags, getFlag, subscribe, startPolling, stop, setCoordinates, setUser };
}
