// Deterministic rollout bucketing. Canonical algorithm: docs/rollout-hash-spec.md
// (repo root). Must stay byte-identical to every other GreenFlags evaluator —
// conformance vectors live in sdks/rollout-test-vectors.json.

const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;

const encoder = new TextEncoder();

function fnv1a32(input: string): number {
  let hash = FNV_OFFSET_BASIS >>> 0;
  for (const byte of encoder.encode(input)) {
    hash ^= byte;
    // Math.imul keeps the multiply in uint32 space; plain * exceeds 2^53 and diverges.
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Bucket (0-99) a user falls into for a given flag. Stable for the same
 * flagKey + userKey pair across every GreenFlags SDK and the server.
 */
export function rolloutBucket(flagKey: string, userKey: string): number {
  return fnv1a32(`${flagKey}:${userKey}`) % 100;
}

export function isIncludedInRollout(
  flagKey: string,
  userKey: string,
  percentage: number,
): boolean {
  return rolloutBucket(flagKey, userKey) < percentage;
}

// Spec: variants ordered by name in UTF-8 BYTE order. JS string comparison is
// UTF-16 code-unit order, which diverges for astral-plane characters.
function compareUtf8(a: string, b: string): number {
  const bytesA = encoder.encode(a);
  const bytesB = encoder.encode(b);
  const length = Math.min(bytesA.length, bytesB.length);
  for (let i = 0; i < length; i++) {
    if (bytesA[i] !== bytesB[i]) {
      return bytesA[i] - bytesB[i];
    }
  }
  return bytesA.length - bytesB.length;
}

export interface WeightedVariant {
  name: string;
  weight: number;
}

/**
 * Assign a user to a weighted variant: cumulative ranges over the 0-99 bucket,
 * variants sorted by name (UTF-8 byte order). Returns the variant name, or
 * null when the bucket falls beyond the total weight (base value applies).
 */
export function assignVariant(
  flagKey: string,
  userKey: string,
  variants: WeightedVariant[],
): string | null {
  const sorted = [...variants].sort((a, b) => compareUtf8(a.name, b.name));
  const bucket = rolloutBucket(flagKey, userKey);
  let cumulative = 0;
  for (const variant of sorted) {
    cumulative += variant.weight;
    if (bucket < cumulative) {
      return variant.name;
    }
  }
  return null;
}
