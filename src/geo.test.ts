import { describe, expect, it } from 'vitest';
import { geoDistanceMeters } from './geo.js';

describe('geoDistanceMeters', () => {
  it('returns 0 for the same point', () => {
    const point = { latitude: 40.7128, longitude: -74.006 };
    expect(geoDistanceMeters(point, point)).toBeCloseTo(0, 6);
  });

  it('matches the known great-circle distance between Paris and London within 1%', () => {
    const paris = { latitude: 48.8566, longitude: 2.3522 };
    const london = { latitude: 51.5074, longitude: -0.1278 };
    const distance = geoDistanceMeters(paris, london);
    const expected = 343000; // ~343 km
    expect(Math.abs(distance - expected) / expected).toBeLessThan(0.01);
  });

  it('returns a small distance across the antimeridian, not a near-half-Earth distance', () => {
    const east = { latitude: 0, longitude: 179.9 };
    const west = { latitude: 0, longitude: -179.9 };
    const distance = geoDistanceMeters(east, west);
    // 0.2 degrees of longitude at the equator is roughly 22 km, not ~20000 km.
    expect(distance).toBeLessThan(30000);
    expect(distance).toBeGreaterThan(15000);
  });

  it('returns a small, finite distance for two points near the pole with very different longitudes', () => {
    const a = { latitude: 89.999, longitude: 0 };
    const b = { latitude: 89.999, longitude: 90 };
    const distance = geoDistanceMeters(a, b);
    expect(Number.isFinite(distance)).toBe(true);
    expect(distance).toBeLessThan(300);
  });

  it('returns 0 at the exact pole regardless of longitude', () => {
    const a = { latitude: 90, longitude: 0 };
    const b = { latitude: 90, longitude: 179.5 };
    expect(geoDistanceMeters(a, b)).toBeCloseTo(0, 6);
  });
});
