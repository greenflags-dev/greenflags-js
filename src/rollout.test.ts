import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { rolloutBucket, isIncludedInRollout, assignVariant } from './rollout.js';

interface Vector {
  flagKey: string;
  userKey: string;
  hash: number;
  bucket: number;
}

interface VariantVector {
  flagKey: string;
  userKey: string;
  variants: { name: string; weight: number }[];
  bucket: number;
  assigned: string | null;
}

const vectorsPath = fileURLToPath(new URL('../../rollout-test-vectors.json', import.meta.url));
const { vectors, variantVectors } = JSON.parse(readFileSync(vectorsPath, 'utf-8')) as {
  vectors: Vector[];
  variantVectors: VariantVector[];
};

describe('rolloutBucket conformance', () => {
  it('loads the shared vectors', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(20);
  });

  it.each(vectors.map((v) => [v.flagKey, v.userKey, v.bucket] as const))(
    'bucket(%j, %j) === %i',
    (flagKey, userKey, bucket) => {
      expect(rolloutBucket(flagKey, userKey)).toBe(bucket);
    },
  );
});

describe('isIncludedInRollout', () => {
  it('percentage 0 never includes, 100 always includes', () => {
    for (const v of vectors) {
      expect(isIncludedInRollout(v.flagKey, v.userKey, 0)).toBe(false);
      expect(isIncludedInRollout(v.flagKey, v.userKey, 100)).toBe(true);
    }
  });

  it('includes exactly when bucket < percentage', () => {
    for (const v of vectors) {
      expect(isIncludedInRollout(v.flagKey, v.userKey, v.bucket)).toBe(false);
      expect(isIncludedInRollout(v.flagKey, v.userKey, v.bucket + 1)).toBe(true);
    }
  });
});

describe('assignVariant conformance', () => {
  it('loads the shared variant vectors', () => {
    expect(variantVectors.length).toBeGreaterThanOrEqual(8);
  });

  it.each(variantVectors.map((v, i) => [i, v] as const))(
    'variant vector %i matches',
    (_i, vector) => {
      expect(assignVariant(vector.flagKey, vector.userKey, vector.variants)).toBe(
        vector.assigned,
      );
    },
  );

  it('input order does not matter and empty variants return null', () => {
    const forward = assignVariant('checkout-theme', 'user-2', [
      { name: 'A', weight: 30 },
      { name: 'B', weight: 70 },
    ]);
    const reversed = assignVariant('checkout-theme', 'user-2', [
      { name: 'B', weight: 70 },
      { name: 'A', weight: 30 },
    ]);
    expect(forward).toBe(reversed);
    expect(assignVariant('any', 'user', [])).toBeNull();
  });
});
