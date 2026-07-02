import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createClient } from './client.js';
import type { Flag } from './types.js';

function makeResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const testFlags: Flag[] = [
  { key: 'feature-a', type: 'boolean', value: true },
  { key: 'rate-limit', type: 'number', value: 100 },
];

const successBody = { success: true, data: { flags: testFlags } };

function makeSuccessFetch(): typeof globalThis.fetch {
  return async () => makeResponse(200, successBody);
}

function makeFailFetch(): typeof globalThis.fetch {
  return async () => {
    throw new Error('Network failed');
  };
}

const baseOptions = {
  url: 'https://example.com/',
  apiToken: 'test-token',
};

describe('createClient', () => {
  it('getFlag returns value from cache after refresh', async () => {
    const client = createClient({ ...baseOptions, fetch: makeSuccessFetch() });
    await client.refresh();
    expect(client.getFlag('feature-a')).toBe(true);
    expect(client.getFlag('rate-limit')).toBe(100);
  });

  it('getFlag returns defaultValue when key is missing', async () => {
    const client = createClient({ ...baseOptions, fetch: makeSuccessFetch() });
    await client.refresh();
    expect(client.getFlag('non-existent', false)).toBe(false);
  });

  it('getFlag returns undefined when key missing and no default', async () => {
    const client = createClient({ ...baseOptions, fetch: makeSuccessFetch() });
    await client.refresh();
    expect(client.getFlag('non-existent')).toBeUndefined();
  });

  it('refresh replaces snapshot and notifies subscribers', async () => {
    const client = createClient({ ...baseOptions, fetch: makeSuccessFetch() });
    const received: Record<string, Flag>[] = [];
    client.subscribe((snap) => received.push(snap));
    await client.refresh();
    expect(received).toHaveLength(1);
    expect(received[0]['feature-a']).toEqual(testFlags[0]);
  });

  it('subscribe returns working unsubscribe function', async () => {
    const client = createClient({ ...baseOptions, fetch: makeSuccessFetch() });
    const calls: number[] = [];
    const unsub = client.subscribe(() => calls.push(1));
    await client.refresh();
    expect(calls).toHaveLength(1);
    unsub();
    await client.refresh();
    expect(calls).toHaveLength(1);
  });

  it('fail-open: getFlag returns default when transport throws', async () => {
    const client = createClient({ ...baseOptions, fetch: makeFailFetch() });
    await expect(client.refresh()).rejects.toThrow();
    expect(client.getFlag('feature-a', false)).toBe(false);
  });

  it('startPolling calls refresh on interval (fake timers)', async () => {
    vi.useFakeTimers();
    let callCount = 0;
    const mockFetch: typeof globalThis.fetch = async () => {
      callCount++;
      return makeResponse(200, successBody);
    };
    const client = createClient({ ...baseOptions, fetch: mockFetch });
    client.startPolling(1000);
    await vi.advanceTimersByTimeAsync(3500);
    client.stop();
    expect(callCount).toBeGreaterThanOrEqual(3);
    vi.useRealTimers();
  });
});
