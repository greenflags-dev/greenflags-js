import type { Flag, GreenFlagsClientOptions, FlagsEnvelopeSuccess, FlagsEnvelopeError } from './types.js';
import { GreenFlagsError } from './types.js';

export async function requestFlags(options: GreenFlagsClientOptions): Promise<Record<string, Flag>> {
  const baseUrl = options.url.replace(/\/$/, '');
  const url = `${baseUrl}/v1/flags`;
  const fetchFn = options.fetch ?? globalThis.fetch;

  let response: Response;
  try {
    response = await fetchFn(url, {
      headers: { 'x-api-token': options.apiToken },
    });
  } catch (err) {
    throw new GreenFlagsError(
      'NETWORK_ERROR',
      err instanceof Error ? err.message : 'Network request failed',
      0,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new GreenFlagsError('PARSE_ERROR', 'Invalid response from server', response.status);
  }

  if (!response.ok) {
    const envelope = body as FlagsEnvelopeError;
    throw new GreenFlagsError(
      envelope?.error ?? 'REQUEST_ERROR',
      envelope?.message ?? response.statusText,
      response.status,
    );
  }

  const envelope = body as FlagsEnvelopeSuccess;
  if (!envelope?.data?.flags) {
    throw new GreenFlagsError('PARSE_ERROR', 'Invalid response from server', response.status);
  }

  const result: Record<string, Flag> = {};
  for (const flag of envelope.data.flags) {
    result[flag.key] = flag;
  }
  return result;
}
