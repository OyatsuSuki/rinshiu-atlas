// The same silhouette is cut into the brand, the static plate and the live instrument.
export const polaris =
  'M0-16C1.6-3.8 3.8-1.6 16 0C3.8 1.6 1.6 3.8 0 16C-1.6 3.8-3.8 1.6-16 0C-3.8-1.6-1.6-3.8 0-16Z';

export const moon = 'M3.8-7A8 8 0 1 0 3.8 7A8 8 0 0 1 3.8-7Z';
export const diamond = 'M0-8 5 0 0 8-5 0ZM0-3 2 0 0 3-2 0Z';

// Engraved outlines keep the celestial bands monochrome on platforms that
// substitute color emoji for zodiac signs. All paths share a 20-unit square.
export const zodiac = [
  'M0 8C0-15-14-9-6-1M0 8C0-15 14-9 6-1',
  'M-8-8C-3-8-6-3 0-3S3-8 8-8M0-3a5.5 5.5 0 1 0 .01 0',
  'M-7-8Q0-5 7-8M-7 8Q0 5 7 8M-4-7V7M4-7V7',
  'M8-5C-3-11-13 0-5 1a3 3 0 1 0 0-6M-8 5C3 11 13 0 5-1a3 3 0 1 0 0 6',
  'M-5 0a3.5 3.5 0 1 0 .1 0M-2 2C-11-13 9-11 5-1S5 9 9 5',
  'M-9-6Q-6-9-6-3V6M-6-4Q-2-10-2-4V6M-2-4Q2-10 2-4V0Q2 6 9 8M2 0C9-13 11 4 0 8',
  'M-9 6H9M-9 2H-3A5 5 0 1 1 3 2H9',
  'M-9-6Q-6-9-6-3V5M-6-4Q-2-10-2-4V5M-2-4Q2-10 2-4V3Q2 10 9 5L5 4M9 5 8 9',
  'M-7 7 7-7M-1-7H7V1M-7-2 2 7',
  'M-9-5Q-6-9-5-5L-2 4 1-7C2 3 2 10 7 5S4-5 1 2Q-1 8-6 8',
  'M-9 0l5-4 2 3 5-4 2 3 5-4M-9 6l5-4 2 3 5-4 2 3 5-4',
  'M-6-8Q1 0-6 8M6-8Q-1 0 6 8M-7 0H7',
];

export const planets = [
  'M0-7a7 7 0 1 0 .01 0M0-1a1 1 0 1 0 .01 0',
  moon,
  'M-4-9Q0-3 4-9M0-6a4.5 4.5 0 1 0 .01 0M0 3V9M-3 6H3',
  'M0-8a5 5 0 1 0 .01 0M0 2V9M-4 6H4',
  'M-2-3a5.5 5.5 0 1 0 .01 0M2-2 8-8M1-8H8V-1',
  'M-6-2C-8-10 4-8-1-1L-7 4H8M4-8V9',
  'M-7-6H2M-3-9V4C0-7 9-4 4 3Q0 10 7 7',
];
export const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export const greek = 'αβγδεζηθικλμ';

// Both canvases sample the same document timeline and easing as the UI.
// A targetless effect supplies timing without another animation loop.
export function createPulse() {
  const easing = getComputedStyle(document.documentElement).getPropertyValue('--spring').trim();
  const effect = new KeyframeEffect(null, null, { duration: 360, easing });
  const clock = new Animation(effect);
  return {
    start() {
      clock.cancel();
      clock.play();
    },
    stop: () => clock.cancel(),
    get progress() {
      return clock.playState === 'running' ? effect.getComputedTiming().progress ?? null : null;
    },
  };
}
