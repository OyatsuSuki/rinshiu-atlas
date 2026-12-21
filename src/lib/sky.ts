export type SkyPhase = 'dawn' | 'daylight' | 'twilight' | 'midnight';
export type SkyMode = 'auto' | SkyPhase;

export interface Observer {
  lat: number;
  lon: number;
}

/**
 * Pick the sky colour from the height of the sun.
 *
 * Self-contained on purpose: BaseLayout inlines this function's source in <head>, so it must not
 * reference anything outside its own body.
 */
export function skyPhaseAt(ms: number, lat: number, lon: number): SkyPhase {
  const rad = Math.PI / 180;
  const n = ms / 864e5 - 10957.5;
  const g = (357.528 + 0.9856003 * n) * rad;
  const lambda = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const ra = Math.atan2(0.91748 * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(0.39778 * Math.sin(lambda));
  const hour = (280.46062 + 360.9856474 * n + lon) * rad - ra;
  const alt = Math.asin(
    Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(hour)
  ) / rad;
  if (alt > 5) return 'daylight';
  if (alt < -9) return 'midnight';
  return Math.sin(hour) < 0 ? 'dawn' : 'twilight';
}

/**
 * Longitude from the browser's standard UTC offset. Never asks for a position.
 * Latitude cannot be known this way, so everyone gets 35° N.
 */
export function longitudeFromClock(year: number): number {
  const standard = Math.max(
    new Date(year, 0, 1).getTimezoneOffset(),
    new Date(year, 6, 1).getTimezoneOffset()
  );
  return Math.max(-180, Math.min(180, -standard / 4));
}

export const DEFAULT_LATITUDE = 35;

export function inferDefaultObserver(now = new Date()): Observer {
  return { lat: DEFAULT_LATITUDE, lon: longitudeFromClock(now.getFullYear()) };
}
