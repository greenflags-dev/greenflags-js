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

describe('createClient geofence evaluation', () => {
  // New York City. Geofenced flags below use a 500m radius centered here.
  const center = { latitude: 40.7128, longitude: -74.006 };
  // ~50m away — clearly inside a 500m radius.
  const inside = { latitude: 40.71325, longitude: -74.006 };
  // ~4.1km away — clearly outside a 500m radius.
  const outside = { latitude: 40.7128, longitude: -74.055 };

  const geofencedFlags: Flag[] = [
    { key: 'geo-bool', type: 'boolean', value: true, geofence: { ...center, radiusMeters: 500 } },
    { key: 'geo-string', type: 'string', value: 'on', geofence: { ...center, radiusMeters: 500 } },
    { key: 'geo-number', type: 'number', value: 42, geofence: { ...center, radiusMeters: 500 } },
    {
      key: 'geo-json',
      type: 'json',
      value: { enabled: true },
      geofence: { ...center, radiusMeters: 500 },
    },
    { key: 'plain-bool', type: 'boolean', value: true },
  ];

  function makeGeofenceFetch(): typeof globalThis.fetch {
    return async () => makeResponse(200, { success: true, data: { flags: geofencedFlags } });
  }

  it('no coordinates supplied: geofenced flag returns its normal value (fail-open passthrough)', async () => {
    const client = createClient({ ...baseOptions, fetch: makeGeofenceFetch() });
    await client.refresh();
    expect(client.getFlag('geo-bool')).toBe(true);
    expect(client.getFlag('geo-string')).toBe('on');
  });

  it('coordinates set, flag has no geofence: normal value (passthrough)', async () => {
    const client = createClient({
      ...baseOptions,
      fetch: makeGeofenceFetch(),
      coordinates: outside,
    });
    await client.refresh();
    expect(client.getFlag('plain-bool')).toBe(true);
  });

  it('inside radius: geofenced boolean returns normal true', async () => {
    const client = createClient({
      ...baseOptions,
      fetch: makeGeofenceFetch(),
      coordinates: inside,
    });
    await client.refresh();
    expect(client.getFlag('geo-bool')).toBe(true);
  });

  it('outside radius: off value per flag type (boolean->false, others->null)', async () => {
    const client = createClient({
      ...baseOptions,
      fetch: makeGeofenceFetch(),
      coordinates: outside,
    });
    await client.refresh();
    expect(client.getFlag('geo-bool')).toBe(false);
    expect(client.getFlag('geo-string')).toBe(null);
    expect(client.getFlag('geo-number')).toBe(null);
    expect(client.getFlag('geo-json')).toBe(null);
  });

  it('boundary rule: distance <= radiusMeters counts as inside', async () => {
    // ~50m from center; radius 500m => clearly inside.
    const clientInside = createClient({
      ...baseOptions,
      fetch: makeGeofenceFetch(),
      coordinates: inside,
    });
    await clientInside.refresh();
    expect(clientInside.getFlag('geo-bool')).toBe(true);

    // ~4.1km from center; radius 500m => clearly outside.
    const clientOutside = createClient({
      ...baseOptions,
      fetch: makeGeofenceFetch(),
      coordinates: outside,
    });
    await clientOutside.refresh();
    expect(clientOutside.getFlag('geo-bool')).toBe(false);
  });

  it('setCoordinates runtime switch: same cached snapshot flips without a refresh', async () => {
    const client = createClient({ ...baseOptions, fetch: makeGeofenceFetch() });
    await client.refresh();

    // No coordinates yet -> normal value.
    expect(client.getFlag('geo-bool')).toBe(true);

    client.setCoordinates(outside);
    expect(client.getFlag('geo-bool')).toBe(false);

    client.setCoordinates(inside);
    expect(client.getFlag('geo-bool')).toBe(true);

    client.setCoordinates(null);
    expect(client.getFlag('geo-bool')).toBe(true);
  });

  it('subscribe delivers the evaluated snapshot, same as getSnapshot', async () => {
    const client = createClient({
      ...baseOptions,
      fetch: makeGeofenceFetch(),
      coordinates: outside,
    });
    const received: Record<string, Flag>[] = [];
    client.subscribe((snap) => received.push(snap));
    await client.refresh();

    expect(received).toHaveLength(1);
    expect(received[0]['geo-bool'].value).toBe(false);
    expect(received[0]['geo-string'].value).toBe(null);
    expect(received[0]['plain-bool'].value).toBe(true);

    // Cache stays raw: dropping coordinates restores the normal value.
    client.setCoordinates(null);
    expect(client.getFlag('geo-bool')).toBe(true);
  });

  it('getAllFlags / getSnapshot reflect evaluated values without mutating the cache', async () => {
    const client = createClient({
      ...baseOptions,
      fetch: makeGeofenceFetch(),
      coordinates: outside,
    });
    await client.refresh();

    const all = client.getAllFlags();
    const geoBool = all.find((f) => f.key === 'geo-bool');
    const plainBool = all.find((f) => f.key === 'plain-bool');
    expect(geoBool?.value).toBe(false);
    expect(plainBool?.value).toBe(true);

    const snap = client.getSnapshot();
    expect(snap['geo-bool'].value).toBe(false);
    expect(snap['plain-bool'].value).toBe(true);

    // Cache itself must remain unevaluated (raw stored value untouched).
    client.setCoordinates(null);
    expect(client.getFlag('geo-bool')).toBe(true);
  });
});

describe('createClient rollout evaluation', () => {
  // Buckets per docs/rollout-hash-spec.md:
  // roll-flag: alice → 5, bob → 74; roll-str: alice → 42, bob → 69.
  const rolloutFlags: Flag[] = [
    { key: 'roll-flag', type: 'boolean', value: true, rollout: { percentage: 50 } },
    { key: 'roll-str', type: 'string', value: 'on', rollout: { percentage: 50 } },
    { key: 'plain-flag', type: 'boolean', value: true },
  ];

  function makeRolloutFetch(): typeof globalThis.fetch {
    return async () => makeResponse(200, { success: true, data: { flags: rolloutFlags } });
  }

  it('included user gets the value; excluded user gets false/null', async () => {
    const included = createClient({ ...baseOptions, fetch: makeRolloutFetch(), user: 'alice' });
    await included.refresh();
    expect(included.getFlag('roll-flag')).toBe(true);
    expect(included.getFlag('roll-str')).toBe('on');

    const excluded = createClient({ ...baseOptions, fetch: makeRolloutFetch(), user: 'bob' });
    await excluded.refresh();
    expect(excluded.getFlag('roll-flag')).toBe(false);
    expect(excluded.getFlag('roll-str')).toBe(null);
  });

  it('flags without rollout pass through unchanged', async () => {
    const client = createClient({ ...baseOptions, fetch: makeRolloutFetch(), user: 'bob' });
    await client.refresh();
    expect(client.getFlag('plain-flag')).toBe(true);
  });

  it('setUser switches resolution without a network request', async () => {
    const client = createClient({ ...baseOptions, fetch: makeRolloutFetch(), user: 'alice' });
    await client.refresh();
    expect(client.getFlag('roll-flag')).toBe(true);

    client.setUser('bob');
    expect(client.getFlag('roll-flag')).toBe(false);

    client.setUser('alice');
    expect(client.getFlag('roll-flag')).toBe(true);
  });

  it('anonymous fallback is deterministic within the instance', async () => {
    const client = createClient({ ...baseOptions, fetch: makeRolloutFetch() });
    await client.refresh();
    const first = client.getFlag('roll-flag');
    for (let i = 0; i < 5; i += 1) {
      expect(client.getFlag('roll-flag')).toBe(first);
    }
  });

  it('geofence outside wins over rollout inclusion (AND chain, geofence first)', async () => {
    const center = { latitude: 40, longitude: -74 };
    const outside = { latitude: 41, longitude: -74 };
    const chained: Flag[] = [
      {
        key: 'roll-flag',
        type: 'boolean',
        value: true,
        geofence: { ...center, radiusMeters: 500 },
        rollout: { percentage: 50 },
      },
    ];
    const client = createClient({
      ...baseOptions,
      fetch: async () => makeResponse(200, { success: true, data: { flags: chained } }),
      coordinates: outside,
      user: 'alice',
    });
    await client.refresh();
    expect(client.getFlag('roll-flag')).toBe(false);

    client.setCoordinates(center);
    expect(client.getFlag('roll-flag')).toBe(true);
  });

  it('subscribe delivers rollout-evaluated snapshots', async () => {
    const client = createClient({ ...baseOptions, fetch: makeRolloutFetch(), user: 'bob' });
    const seen: unknown[] = [];
    client.subscribe((snap) => {
      seen.push(snap['roll-flag'].value);
    });
    await client.refresh();
    expect(seen).toEqual([false]);
  });
});

describe('createClient variants evaluation', () => {
  // theme_name buckets: alice → 14, bob → 61 (spec algorithm).
  const variantFlags: Flag[] = [
    {
      key: 'theme_name',
      type: 'string',
      value: 'base',
      variants: [
        { name: 'A', weight: 30, value: 'azul' },
        { name: 'B', weight: 70, value: 'verde' },
      ],
    },
  ];

  function makeVariantsFetch(): typeof globalThis.fetch {
    return async () => makeResponse(200, { success: true, data: { flags: variantFlags } });
  }

  it('assigns variant values per bucket', async () => {
    const alice = createClient({ ...baseOptions, fetch: makeVariantsFetch(), user: 'alice' });
    await alice.refresh();
    expect(alice.getFlag('theme_name')).toBe('azul'); // bucket 14 → A (0-29)

    const bob = createClient({ ...baseOptions, fetch: makeVariantsFetch(), user: 'bob' });
    await bob.refresh();
    expect(bob.getFlag('theme_name')).toBe('verde'); // bucket 61 → B (30-99)
  });

  it('serves the base value beyond the total weight', async () => {
    const partial: Flag[] = [
      {
        key: 'theme_name',
        type: 'string',
        value: 'base',
        variants: [
          { name: 'A', weight: 20, value: 'azul' },
          { name: 'B', weight: 20, value: 'verde' },
        ],
      },
    ];
    const bob = createClient({
      ...baseOptions,
      fetch: async () => makeResponse(200, { success: true, data: { flags: partial } }),
      user: 'bob',
    });
    await bob.refresh();
    expect(bob.getFlag('theme_name')).toBe('base'); // bucket 61 ≥ 40
  });
});
