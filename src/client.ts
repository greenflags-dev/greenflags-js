import type { Coordinates, Flag, FlagValue, GreenFlagsClient, GreenFlagsClientOptions } from './types.js';
import { requestFlags } from './transport.js';
import { haversineMeters } from './geo.js';

export function createClient(options: GreenFlagsClientOptions): GreenFlagsClient {
  const normalizedOptions: GreenFlagsClientOptions = {
    ...options,
    url: options.url.trim().replace(/\/$/, ''),
  };

  let snapshot: Record<string, Flag> = {};
  let coordinates: Coordinates | null = options.coordinates ?? null;
  const listeners = new Set<(snapshot: Record<string, Flag>) => void>();
  let pollingTimer: ReturnType<typeof setInterval> | null = null;

  function notify(): void {
    const copy = getSnapshot();
    for (const fn of listeners) {
      fn(copy);
    }
  }

  function evaluateFlag(flag: Flag): Flag {
    if (coordinates === null || flag.geofence == null) {
      return flag;
    }
    const outside = haversineMeters(coordinates, flag.geofence) > flag.geofence.radiusMeters;
    if (!outside) {
      return flag;
    }
    return { ...flag, value: flag.type === 'boolean' ? false : null };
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

  return { refresh, getSnapshot, getAllFlags, getFlag, subscribe, startPolling, stop, setCoordinates };
}
