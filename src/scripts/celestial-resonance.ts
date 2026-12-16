// One clock, two passes. Only the instrument accepts catalog input. The sky
// samples the finished pose and outgoing fronts on the very same paint.
export type Impulse =
  | { type: 'focus' | 'blur' | 'type' | 'erase' | 'hover' | 'sort' | 'sky' | 'entrance' }
  | { type: 'ruler' | 'facet' | 'view' | 'shelf' | 'transit'; direction: 1 | -1 }
  | { type: 'results'; focusRatio: number };

type Frame = (dt: number, reduced: boolean) => void;
type Receiver = (impulse: Impulse) => void;
let instrument: Frame | undefined;
let field: Frame | undefined;
let receive: Receiver | undefined;
let pending = 0;
let last = 0;
let transitMomentum = 0;

export function setTransitMomentum(velocity: number) {
  transitMomentum = velocity;
}

export function consumeTransitMomentum() {
  const velocity = transitMomentum;
  transitMomentum = 0;
  return velocity;
}

export function nudgeMagicCircle(impulse: Impulse) {
  receive?.(impulse);
}

export function connectCircle(frame: Frame, nudge: Receiver) {
  instrument = frame;
  receive = nudge;
  requestPaint();
}

export function isCircleConnected() {
  return !!instrument;
}

export function disconnectCircle() {
  instrument = receive = undefined;
  const pole = resonanceState;
  pole.angularVelocity = pole.tiltX = pole.tiltY = 0;
  pole.charge = pole.chargeLevel = pole.awakening = 0;
  pole.focusRatio = 1;
  requestPaint();
}

export function emitSkyWave(x: number, y: number, intensity: number, velocity = Math.hypot(innerWidth, innerHeight) * 0.54) {
  if (reduceMotion?.matches) return;
  resonanceState.waves.push({ x, y, intensity, velocity, scale: 1, radius: 0 });
  requestPaint();
}

export function connectSky(frame: Frame) {
  field = frame;
  requestPaint();
}

export const reduceMotion =
  typeof window !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
export function requestPaint() {
  if (!pending && !document.hidden) pending = requestAnimationFrame(paint);
}

function paint(now: number) {
  pending = 0;
  const reduced = !!reduceMotion?.matches;
  const dt = last && !reduced ? Math.min((now - last) / 1000, 0.1) : 0;
  last = reduced ? 0 : now;
  // Move existing fronts before the dial transfers any that crossed its rim
  // this frame. The clock survives swaps, even between two dial-free pages.
  const { waves } = resonanceState;
  if (reduced) waves.length = 0;
  else if (waves.length) advanceWaves(waves, innerWidth, innerHeight, dt);
  instrument?.(dt, reduced);
  field?.(dt, reduced);
  if (!reduced) requestPaint();
}

if (reduceMotion) {
  reduceMotion.addEventListener('change', requestPaint);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(pending);
    pending = last = 0;
    requestPaint();
  });
}

export const rim = 177;
export const duration = 6.5;
export const siderealSpeed = 0.063;
export const resonanceState = {
  originX: 0,
  originY: 0,
  outerRadius: 0,
  spin: 0,
  angularVelocity: 0,
  tiltX: 0,
  tiltY: 0,
  alidadeAngle: 0,
  charge: 0,
  chargeLevel: 0,
  awakening: 0,
  focusRatio: 1,
  waves: [] as Wave[],
};

export function smooth(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// The clock runs through the cooldown. Catalog impulses never enter this meter.
export class Ritual {
  private ritualCharge = 0;
  private rest = 0;
  private age = Infinity;

  get awakening() {
    return this.age < duration ? this.age / duration : 0;
  }

  get chargeLevel() {
    return this.age < duration ? 1 - smooth(4.6, duration, this.age) : this.ritualCharge;
  }

  private feed(amount: number) {
    if (this.age < duration + 2) return;
    this.rest = 0;
    this.ritualCharge += amount;
    if (this.ritualCharge >= 1) {
      this.age = 0;
      this.ritualCharge = 0;
    }
  }

  click() {
    this.feed(0.205);
  }

  turn(delta: number, seconds: number) {
    const distance = Math.abs(delta);
    if (distance > seconds * 2) this.feed(distance / (2.38 * 2 * Math.PI));
  }

  advance(dt: number) {
    const ignited = this.age === 0 && dt > 0;
    this.age += dt;
    if (!this.ritualCharge) return ignited;
    const before = this.rest;
    this.rest += dt;
    // A short grace period joins consecutive taps. After a pause the light
    // drains faster. Integrate both intervals even on a delayed frame.
    const slow = Math.max(0, this.rest - Math.max(before, 0.16));
    const fast = Math.max(0, this.rest - Math.max(before, 0.9));
    this.ritualCharge = Math.max(0, this.ritualCharge - 0.08 * slow - 0.2 * fast);
    return ignited;
  }
}

export interface Wave {
  x: number;
  y: number;
  radius: number;
  velocity: number;
  intensity: number;
  scale: number;
}

export function launchRipple(waves: Wave[], intensity: number, velocity: number, scale: number) {
  waves.push({ x: 0, y: 0, radius: 28 * scale, velocity, intensity, scale });
}

type Pole = Pick<typeof resonanceState, 'originX' | 'originY' | 'outerRadius'>;

export function advanceRipples(inside: Wave[], outside: Wave[], pole: Pole, dt: number) {
  for (let i = inside.length - 1; i >= 0; i--) {
    const wave = inside[i];
    wave.radius += wave.velocity * dt;
    if (wave.radius < pole.outerRadius) continue;
    // Transfer the actual front, including the fraction of this frame spent
    // beyond the rim. Never restart at zero or advance a second time.
    wave.x = pole.originX;
    wave.y = pole.originY;
    outside.push(wave);
    inside.splice(i, 1);
  }
}

export function advanceWaves(waves: Wave[], width: number, height: number, dt: number) {
  for (let i = waves.length - 1; i >= 0; i--) {
    const wave = waves[i];
    wave.radius += wave.velocity * dt;
    const farX = Math.max(wave.x, width - wave.x);
    const farY = Math.max(wave.y, height - wave.y);
    if (wave.radius > Math.sqrt(farX * farX + farY * farY) + 85) waves.splice(i, 1);
  }
}
