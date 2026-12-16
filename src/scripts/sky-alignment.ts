import { smooth } from './celestial-resonance';

const turn = Math.PI * 2;
interface Star {
  screenX: number;
  screenY: number;
}

interface Ink {
  warm: string;
  accent: string;
  dark: boolean;
}

// Fixed engravings are cut once per viewport. Each altitude has its own
// draw-in time so the meridians can reach the next band ahead of its ticks.
function engrave(radius: number, index: number) {
  const band = new Path2D();
  const ticks = new Path2D();
  const graduated = index % 3 === 0;
  band.arc(0, 0, radius, 0, turn);
  if (graduated) {
    band.moveTo(radius + 5, 0);
    band.arc(0, 0, radius + 5, 0, turn);
  }
  const interval = graduated ? 1 : 5;
  for (let degree = 0; degree < 360; degree += interval) {
    const angle = (degree * turn) / 360;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const length = degree % 30 === 0 ? 15 : degree % 5 === 0 ? 8 : 3;
    ticks.moveTo(radius * c, radius * s);
    ticks.lineTo((radius - length) * c, (radius - length) * s);
    if (degree % 30 === 0) {
      const x = (radius + 5) * c,
        y = (radius + 5) * s;
      ticks.moveTo(x + c * 5, y + s * 5);
      ticks.lineTo(x - s * 2.5, y + c * 2.5);
      ticks.lineTo(x - c * 5, y - s * 5);
      ticks.lineTo(x + s * 2.5, y - c * 2.5);
      ticks.closePath();
    }
  }
  return { band, ticks, radius };
}

export function createAlignment(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ink: Ink,
  sparkle: Path2D,
) {
  const reach = Math.hypot(width, height);
  const short = Math.min(width, height);
  const step = short * (short < 540 ? 0.17 : 0.142);
  const bands = Array.from({ length: Math.ceil(reach / step) }, (_, i) => engrave(step * (1.8 + i), i));
  const meridians = new Path2D();
  for (let i = 0; i < 12; i++) {
    meridians.moveTo(0, 0);
    meridians.lineTo(Math.cos((i * turn) / 12), Math.sin((i * turn) / 12));
  }
  const thread = ctx.createRadialGradient(0, 0, 0, 0, 0, reach * 0.39);
  thread.addColorStop(0, ink.warm);
  thread.addColorStop(0.29, ink.warm);
  thread.addColorStop(1, ink.accent);
  const bright = ink.dark ? '#fff2c7' : ink.warm;
  const fan = new Path2D();
  fan.moveTo(0, 0);
  fan.arc(0, 0, reach, -0.105, 0);
  fan.closePath();
  const beam = ctx.createLinearGradient(0, 0, reach * 0.72, 0);
  beam.addColorStop(0, ink.warm);
  beam.addColorStop(0.36, bright);
  beam.addColorStop(1, ink.accent);

  function planisphere(t: number, spin: number) {
    const release = 1 - smooth(4.6, 6.5, t);
    const radius = reach * smooth(0, 1.4, t) * (0.28 + 0.72 * release);
    if (radius < 1) return;
    ctx.save();
    ctx.rotate(Math.sin(spin * 0.53) * 0.12 - 0.18);
    ctx.strokeStyle = ink.warm;
    ctx.globalAlpha = 0.32 * release;
    ctx.save();
    ctx.scale(radius, radius);
    ctx.lineWidth = 0.8 / radius;
    ctx.stroke(meridians);
    ctx.restore();
    for (const band of bands) {
      const reveal = smooth(band.radius - step, band.radius + step, radius);
      if (!reveal) break;
      ctx.globalAlpha = 0.36 * release * reveal;
      ctx.strokeStyle = ink.accent;
      ctx.lineWidth = 0.8;
      ctx.stroke(band.band);
      ctx.strokeStyle = ink.warm;
      ctx.globalAlpha = 0.61 * release * reveal;
      ctx.stroke(band.ticks);
    }
    ctx.restore();
  }

  function alidade(angle: number, light: number) {
    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = ink.warm;
    ctx.globalAlpha = 0.115 * light;
    ctx.fill(fan);
    ctx.strokeStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(reach, 0);
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.16 * light;
    ctx.stroke();
    ctx.lineWidth = 1.1;
    ctx.globalAlpha = 0.94 * light;
    ctx.stroke();
    ctx.globalAlpha = 0.52 * light;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-reach, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Stars arrive in order of apparent magnitude. Retain a sighting until it
  // leaves the visible chart rather than retargeting on every tiny drift.
  const sightings = Array.from({ length: short < 540 ? 6 : 8 }, () => ({
    star: null as Star | null,
    since: 0,
  }));
  function filaments(t: number, stars: Star[], ox: number, oy: number, rim: number) {
    // Keep each curve's bend and timing in its own slot when another
    // filament drifts off the edge. Fade its replacement in independently.
    for (let i = 0; i < sightings.length; i++) {
      const slot = sightings[i];
      if (slot.star && margin(slot.star) <= 0) slot.star = null;
      if (!slot.star) {
        for (const candidate of stars) {
          if (margin(candidate) < 24 || candidate.screenY < 72) continue;
          if (Math.hypot(candidate.screenX - ox, candidate.screenY - oy) < rim * 1.32) continue;
          if (
            sightings.some(
              ({ star }) =>
                star &&
                Math.hypot(star.screenX - candidate.screenX, star.screenY - candidate.screenY) <
                  short * 0.12,
            )
          )
            continue;
          slot.star = candidate;
          slot.since = t;
          break;
        }
      }
      const star = slot.star;
      if (!star) continue;
      const x = star.screenX - ox,
        y = star.screenY - oy;
      const delay = i * 0.087;
      const start = Math.max(1.4 + delay, slot.since);
      const strength =
        smooth(start, start + 0.6, t) *
        (1 - smooth(4.6, 5.65 + delay, t)) *
        smooth(0, 24, margin(star));
      const bend = i % 2 ? 0.105 : -0.105;
      const cx = 0.5 * x - bend * y,
        cy = 0.5 * y + bend * x;
      ctx.strokeStyle = thread;
      ctx.globalAlpha = 0.85 * strength;
      ctx.lineWidth = 0.92;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(cx, cy, x, y);
      ctx.stroke();
      const pulse = 0.5 + 0.5 * Math.sin(4 * t + i);
      ctx.beginPath();
      ctx.arc(x, y, 6 + pulse * 3, 0, turn);
      ctx.stroke();
      const progress = ((t - delay) * 0.58) % 1;
      const curve = 2 * bend * progress * (1 - progress);
      ctx.beginPath();
      ctx.arc(x * progress - y * curve, y * progress + x * curve, 1.9, 0, turn);
      ctx.fillStyle = bright;
      ctx.fill();
      ctx.save();
      ctx.translate(x, y);
      const size = 0.57 + 0.25 * pulse;
      ctx.scale(size, size);
      ctx.fillStyle = bright;
      ctx.globalAlpha = strength;
      ctx.fill(sparkle);
      ctx.restore();
    }
  }

  function margin({ screenX: x, screenY: y }: Star) {
    return Math.min(x, width - x, y, height - y);
  }

  // The tail is the preceding interval of the same quadratic orbit. Its two
  // edges converge at the older position, with no blur or particle history.
  function comet(t: number, x: number, y: number, dx: number, dy: number, bend: number) {
    if (t <= 0 || t >= 1) return;
    const length = Math.min(0.32, t);
    const hx = (x + dx * t) * width;
    const hy = (y + dy * t + bend * t * (1 - t)) * height;
    const vx = dx * width * length;
    const vy = (dy + bend * (1 - 2 * t)) * height * length;
    ctx.save();
    ctx.translate(hx, hy);
    ctx.fillStyle = bright;
    ctx.globalAlpha = smooth(0, 0.2, t) * (1 - smooth(0.7, 1, t));
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.quadraticCurveTo(-vx / 2, -vy / 2, -vx, -vy - bend * length * length * height);
    ctx.quadraticCurveTo(-vx / 2, -vy / 2, 0, 1);
    ctx.fill();
    ctx.scale(0.56, 0.56);
    ctx.fill(sparkle);
    ctx.restore();
  }

  return function align(
    t: number,
    spin: number,
    angle: number,
    light: number,
    stars: Star[],
    x: number,
    y: number,
    rim: number,
  ) {
    ctx.save();
    ctx.translate(x, y);
    planisphere(t, spin);
    if (light > 0) alidade(angle, light);
    if (t > 1.4 && t < 6.35) filaments(t, stars, x, y, rim);
    else for (const slot of sightings) slot.star = null;
    ctx.restore();
    comet((t - 1.42) / 1.18, 0.32, 0.32, 0.49, -0.27, -0.17);
    comet((t - 2.38) / 1.22, 1.04, 0.17, -0.6, 0.42, 0.17);
    comet((t - 3.36) / 1.24, 0, 0.65, 0.73, -0.48, 0.18);
  };
}
