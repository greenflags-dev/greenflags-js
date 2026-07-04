export type FlagType = 'boolean' | 'string' | 'number' | 'json';

export type FlagValue = boolean | string | number | Record<string, unknown> | null;

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface Flag {
  key: string;
  type: FlagType;
  value: FlagValue;
  geofence?: { latitude: number; longitude: number; radiusMeters: number };
}

export interface GreenFlagsClientOptions {
  url: string;
  apiToken: string;
  fetch?: typeof globalThis.fetch;
  coordinates?: Coordinates;
}

export class GreenFlagsError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'GreenFlagsError';
    this.code = code;
    this.status = status;
  }
}

export interface GreenFlagsClient {
  refresh(): Promise<void>;
  getSnapshot(): Record<string, Flag>;
  getAllFlags(): Flag[];
  getFlag<T extends FlagValue>(key: string, defaultValue?: T): FlagValue | T | undefined;
  subscribe(fn: (snapshot: Record<string, Flag>) => void): () => void;
  startPolling(intervalMs: number): void;
  stop(): void;
  setCoordinates(coords: Coordinates | null): void;
}

// Internal — not exported
export interface FlagsEnvelopeSuccess {
  success: true;
  data: { flags: Flag[] };
}

export interface FlagsEnvelopeError {
  success: false;
  error: string;
  message: string;
}
