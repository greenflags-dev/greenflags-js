import type { Flag, FlagValue, GreenFlagsClient, GreenFlagsClientOptions } from './types.js';
import { requestFlags } from './transport.js';

export function createClient(options: GreenFlagsClientOptions): GreenFlagsClient {
  const normalizedOptions: GreenFlagsClientOptions = {
    ...options,
    url: options.url.trim().replace(/\/$/, ''),
  };

  let snapshot: Record<string, Flag> = {};
  const listeners = new Set<(snapshot: Record<string, Flag>) => void>();
  let pollingTimer: ReturnType<typeof setInterval> | null = null;

  function notify(): void {
    const copy = { ...snapshot };
    for (const fn of listeners) {
      fn(copy);
    }
  }

  async function refresh(): Promise<void> {
    const flags = await requestFlags(normalizedOptions);
    snapshot = flags;
    notify();
  }

  function getSnapshot(): Record<string, Flag> {
    return { ...snapshot };
  }

  function getAllFlags(): Flag[] {
    return Object.values(snapshot);
  }

  function getFlag<T extends FlagValue>(key: string, defaultValue?: T): FlagValue | T | undefined {
    const flag = snapshot[key];
    if (flag !== undefined) {
      return flag.value;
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

  return { refresh, getSnapshot, getAllFlags, getFlag, subscribe, startPolling, stop };
}
