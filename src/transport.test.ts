import { describe, it, expect } from 'vitest';
import { requestFlags } from './transport.js';
import { GreenFlagsError } from './types.js';
import type { Flag } from './types.js';

function makeResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeFetch(status: number, body: unknown): typeof globalThis.fetch {
  return async () => makeResponse(status, body);
}

const baseOptions = {
  url: 'https://example.com',
  apiToken: 'test-token',
};

describe('requestFlags', () => {
  it('parses success envelope into Record<string, Flag>', async () => {
    const flags: Flag[] = [
      { key: 'feature-a', type: 'boolean', value: true },
      { key: 'theme', type: 'string', value: 'dark' },
    ];

    const result = await requestFlags({
      ...baseOptions,
      fetch: makeFetch(200, { success: true, data: { flags } }),
    });

    expect(result['feature-a']).toEqual(flags[0]);
    expect(result['theme']).toEqual(flags[1]);
  });

  it('throws GreenFlagsError on 401', async () => {
    let err: unknown;
    try {
      await requestFlags({
        ...baseOptions,
        fetch: makeFetch(401, { success: false, error: 'INVALID_TOKEN', message: 'Invalid token' }),
      });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(GreenFlagsError);
    const gfe = err as GreenFlagsError;
    expect(gfe.code).toBe('INVALID_TOKEN');
    expect(gfe.status).toBe(401);
  });

  it('throws GreenFlagsError on 429', async () => {
    let err: unknown;
    try {
      await requestFlags({
        ...baseOptions,
        fetch: makeFetch(429, { success: false, error: 'QUOTA_EXCEEDED', message: 'Quota exceeded' }),
      });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(GreenFlagsError);
    const gfe = err as GreenFlagsError;
    expect(gfe.code).toBe('QUOTA_EXCEEDED');
    expect(gfe.status).toBe(429);
  });

  it('throws GreenFlagsError on 404', async () => {
    let err: unknown;
    try {
      await requestFlags({
        ...baseOptions,
        fetch: makeFetch(404, { success: false, error: 'FLAG_NOT_FOUND', message: 'Flag not found' }),
      });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(GreenFlagsError);
    const gfe = err as GreenFlagsError;
    expect(gfe.code).toBe('FLAG_NOT_FOUND');
    expect(gfe.status).toBe(404);
  });

  it('throws GreenFlagsError on network failure', async () => {
    const failFetch: typeof globalThis.fetch = async () => {
      throw new Error('Network failed');
    };

    let err: unknown;
    try {
      await requestFlags({ ...baseOptions, fetch: failFetch });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(GreenFlagsError);
    const gfe = err as GreenFlagsError;
    expect(gfe.code).toBe('NETWORK_ERROR');
    expect(gfe.status).toBe(0);
  });
});
