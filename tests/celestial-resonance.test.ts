import { describe, expect, it } from 'vitest';
import { Ritual, advanceRipples, launchRipple, type Wave } from '../src/scripts/celestial-resonance';

describe('Coniunctio', () => {
  it('links clicks, releases after 6.5 seconds and cannot restart for two more seconds', () => {
    const ritual = new Ritual();
    for (let i = 0; i < 5; i++) {
      ritual.click();
      ritual.advance(0.55);
    }
    expect(ritual.awakening).toBe(0);
    ritual.click();
    ritual.advance(0.1);
    expect(ritual.awakening).toBeCloseTo(0.1 / 6.5);
    for (let i = 0; i < 8; i++) ritual.click();
    ritual.advance(6.39);
    expect(ritual.awakening).toBeGreaterThan(0.99);
    ritual.advance(0.02);
    expect(ritual.awakening).toBe(0);
    for (let i = 0; i < 8; i++) ritual.click();
    expect(ritual.chargeLevel).toBe(0);
    ritual.advance(2);
    ritual.click();
    expect(ritual.chargeLevel).toBeCloseTo(0.2, 1);
  });

  it.each([30, 60, 120])('counts absolute brisk turns in either direction at %i Hz', (hz) => {
    const ritual = new Ritual();
    for (let i = 0; i < hz * 3; i++) {
      ritual.turn(((i < hz ? 1 : -1) * (2.65 * Math.PI * 2)) / (3 * hz), 1 / hz);
      ritual.advance(1 / hz);
      if (i < hz * 2.4) expect(ritual.awakening).toBe(0);
    }
    expect(ritual.awakening).toBeGreaterThan(0);
  });

  it('combines clicks with spin, but ignores slow turns and lets partial charge fade', () => {
    const ritual = new Ritual();
    for (let i = 0; i < 6; i++) {
      ritual.click();
      ritual.turn(1, 1);
      ritual.advance(2);
    }
    expect(ritual.awakening).toBe(0);
    ritual.advance(5);
    expect(ritual.chargeLevel).toBe(0);
    for (let i = 0; i < 3; i++) ritual.click();
    ritual.turn(-Math.PI * 2.6, 1);
    ritual.advance(0.01);
    expect(ritual.awakening).toBeGreaterThan(0);
  });
});

describe('zodiac rim crossing', () => {
  it('hands off once, preserving speed, intensity and sub-frame distance at mobile scale', () => {
    const inside: Wave[] = [],
      outside: Wave[] = [];
    const pole = { originX: 195, originY: 391, outerRadius: 88.5 };
    launchRipple(inside, 0.75, 500, 0.5);
    advanceRipples(inside, outside, pole, 0.148);
    expect(outside).toHaveLength(0);
    expect(inside[0].radius).toBeCloseTo(88);
    pole.originY = 0;
    advanceRipples(inside, outside, pole, 0.016);
    expect(inside).toHaveLength(0);
    expect(outside).toHaveLength(1);
    expect(outside[0]).toMatchObject({ x: 195, y: 0, velocity: 500, intensity: 0.75 });
    expect(outside[0].radius).toBeCloseTo(96);
    advanceRipples(inside, outside, pole, 0.016);
    expect(outside).toHaveLength(1);
  });
});
