import { describe, expect, it } from 'vitest';
import { sky } from '../src/lib/sky-catalog';
import { chartPoint, polarChain } from '../src/scripts/sky-projection';

describe('Celestial chart projections', () => {
  it('places both hemispheres and the full constellation catalog on one chart', () => {
    expect(sky.stars).toHaveLength(555);
    expect(sky.constellations).toHaveLength(88);
    const points = sky.stars.map(([, ra, dec]) => chartPoint(ra, dec));
    for (const { l } of sky.constellations) {
      for (const line of l) {
        for (let i = 0; i < line.length; i += 2) points.push(chartPoint(line[i], line[i + 1]));
      }
    }
    expect(points.every(({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1)).toBe(true);
    expect(chartPoint(18000, 9000)).toEqual({ x: 0.5, y: 0 });
    expect(chartPoint(18000, -9000)).toEqual({ x: 0.5, y: 1 });
    expect(chartPoint(0, 0).x - chartPoint(36000, 0).x).toBe(1);
  });

  it('keeps Polaris within two instrument units of the pole and preserves segment order', () => {
    const [, ra, dec] = sky.stars.find(([hip]) => hip === 11767)!;
    const [polaris, east] = polarChain([ra, dec, 9000, 6000]);
    expect(polaris.radius).toBeLessThan(2);
    expect(east.radius).toBeGreaterThan(polaris.radius);
    expect(east.angle).toBeCloseTo(-Math.PI / 2);
  });
});
