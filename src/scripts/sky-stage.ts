import { drawFront, polaris } from './celestial-geometry';
import { chartPoint, type SkyCatalog } from './sky-projection';
import {
  connectSky,
  duration,
  emitSkyWave,
  isCircleConnected,
  siderealSpeed,
  requestPaint,
  resonanceState as pole,
  smooth,
  type Wave,
} from './celestial-resonance';
import { createAlignment } from './sky-alignment';

const turn = 2 * Math.PI;

function makeChart(catalog: SkyCatalog) {
  const lines = new Path2D();
  for (const { l } of catalog.constellations) {
    for (const chain of l) {
      let previous = chartPoint(chain[0], chain[1]);
      lines.moveTo(previous.x, previous.y);
      for (let i = 2; i < chain.length; i += 2) {
        const point = chartPoint(chain[i], chain[i + 1]);
        // Split links that cross the 0h seam so they meet on the adjacent sheet.
        const wrap = Math.round(previous.x - point.x);
        if (wrap) {
          lines.lineTo(point.x + wrap, point.y);
          lines.moveTo(previous.x - wrap, previous.y);
        }
        lines.lineTo(point.x, point.y);
        previous = point;
      }
    }
  }
  const ecliptic = new Path2D();
  const tilt = Math.tan((23.44 * Math.PI) / 180);
  for (let i = 0; i <= 360; i++) {
    const dec = Math.atan(tilt * Math.sin((i * turn) / 360));
    ecliptic.lineTo(1 - i / 360, (1 - Math.sin(dec)) / 2);
  }
  const stars = catalog.stars.map(([hip, ra, dec, mag, bv]) => ({
    ...chartPoint(ra, dec),
    screenX: 0,
    screenY: 0,
    radius: 2.35 - mag / 280,
    bv,
    phase: ((hip % 100) * turn) / 100,
    speed: 0.75 + (hip % 37) / 40,
  }));
  stars.sort((a, b) => b.radius - a.radius);
  return { lines, ecliptic, stars };
}

// Interpolate measured B−V (hundredths of a magnitude) along the spectral scale.
// On paper, use blue-to-ochre inks instead of emitting light.
function palette(stars: { bv: number }[]) {
  const { sky } = document.documentElement.dataset;
  const style = getComputedStyle(document.documentElement);
  const dark = sky === 'midnight' || sky === 'twilight';
  const stops = [-30, 0, 50, 95, 150, 225];
  const colors = dark
    ? ['#8eb8ff', '#c4dfff', '#f3f6ff', '#ffe7b9', '#ffbf8d', '#ff9667']
    : ['#134e9c', '#17457a', '#263f5a', '#695035', '#965117', '#a3411c'];
  const tints = stars.map(({ bv }) => {
    const value = Math.min(stops[stops.length - 1], Math.max(stops[0], bv));
    const i = Math.max(
      1,
      stops.findIndex((n) => n >= value),
    );
    const mix = (value - stops[i - 1]) / (stops[i] - stops[i - 1]);
    const channel = (offset: number) => {
      const a = parseInt(colors[i - 1].slice(offset, offset + 2), 16);
      const b = parseInt(colors[i].slice(offset, offset + 2), 16);
      return Math.round(a + (b - a) * mix)
        .toString(16)
        .padStart(2, '0');
    };
    return '#' + channel(1) + channel(3) + channel(5);
  });
  return {
    tints,
    dark,
    warm: style.getPropertyValue('--accent-warm'),
    accent: style.getPropertyValue('--accent'),
    lineOpacity: sky === 'midnight' ? 0.22 : sky === 'twilight' ? 0.24 : sky === 'dawn' ? 0.2 : 0.18,
  };
}

function makeOrbits() {
  const arcs = new Path2D();
  for (const r of [0.19, 0.34, 0.345, 0.51, 0.67]) {
    arcs.moveTo(r, 0);
    arcs.arc(0, 0, r, 0, turn);
  }
  for (const angle of [-0.65, 0.4, 1.45]) {
    arcs.moveTo(0.51 * Math.cos(angle), 0.51 * Math.sin(angle));
    arcs.ellipse(0, 0, 0.51, 0.19, angle, 0, turn);
  }
  return arcs;
}

function mountSky(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, catalog: SkyCatalog) {
  const { lines, ecliptic, stars } = makeChart(catalog);
  const sparkle = new Path2D(polaris);
  const orbits = makeOrbits();
  let coupled = isCircleConnected();
  const { waves } = pole;
  let colors = palette(stars);
  let align: ReturnType<typeof createAlignment>;
  let width = 0,
    height = 0,
    ratio = 1;
  let w = 0,
    h = 0,
    mobile = false,
    portrait = false;
  let seconds = 0,
    previousSpin = pole.spin,
    target = 0,
    drift = 0,
    speed = 0;
  let dx = 0,
    dy = 0,
    offset = 0;
  let ox = 0,
    oy = 0;

  function follow(dt: number) {
    // Keep the full turn count through the lag, wrapping only at the chart
    // seam. The dial's tranquil rotation already has a sidereal counterpart.
    const delta = pole.spin - previousSpin;
    previousSpin = pole.spin;
    const inertia = 1 - Math.exp(-5.5 * dt);
    if (coupled) target += (delta - siderealSpeed * dt) * 0.031;
    const velocity = coupled ? Math.max(-14, Math.min(14, pole.angularVelocity - siderealSpeed)) : 0;
    speed += (velocity - speed) * inertia;
    drift += (target + speed * 0.0016 - drift) * inertia;
    const travel = (0.045 * height * scrollY) / (scrollY + 1.5 * height);
    dx += (pole.tiltY * 45 + speed * 0.65 - dx) * inertia;
    dy += (pole.tiltX * 38 + 9 * Math.sin(turn * drift) - travel - dy) * inertia;
  }

  // Both sheets use exactly the same translation and portrait rotation as
  // the stars. A second pass lights only the lines cut by the current fronts.
  function constellations(highlight: number) {
    ctx.save();
    ctx.translate(width / 2 + dx, height / 2 + dy);
    if (portrait) ctx.rotate(Math.PI / 2);
    ctx.scale(w, h);
    ctx.translate(offset - 1.5, -0.5);
    ctx.lineWidth = ((mobile ? 0.7 : 0.92) * (highlight ? 1.45 : 1)) / Math.sqrt(w * h);
    ctx.globalAlpha = highlight || colors.lineOpacity;
    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, 1, 1);
      ctx.clip();
      ctx.strokeStyle = colors.accent;
      ctx.stroke(lines);
      if (!highlight) {
        ctx.strokeStyle = colors.warm;
        ctx.stroke(ecliptic);
      }
      ctx.restore();
      ctx.translate(1, 0);
    }
    ctx.restore();
  }

  function energy(wave: Wave) {
    const x = Math.max(wave.x, width - wave.x),
      y = Math.max(wave.y, height - wave.y);
    const reach = Math.sqrt(x * x + y * y);
    return wave.intensity * (1 - smooth(0.86 * reach, reach + 70, wave.radius));
  }

  function illuminate(beam: number) {
    ctx.save();
    ctx.beginPath();
    let strength = beam;
    for (const wave of waves) {
      strength = Math.max(strength, energy(wave));
      const outer = wave.radius + 32,
        inner = Math.max(0, wave.radius - 46);
      ctx.moveTo(wave.x + outer, wave.y);
      ctx.arc(wave.x, wave.y, outer, 0, turn);
      ctx.moveTo(wave.x + inner, wave.y);
      ctx.arc(wave.x, wave.y, inner, 0, turn, true);
    }
    if (beam) {
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, w * 1.5, pole.alidadeAngle - 0.2, pole.alidadeAngle + 0.045);
      ctx.closePath();
    }
    ctx.clip();
    constellations(strength * 0.5);
    ctx.restore();
  }

  function drawStars(beam: number) {
    const cos = Math.cos(pole.alidadeAngle),
      sin = Math.sin(pole.alidadeAngle);
    for (let i = 0; i < stars.length; i++) {
      const star = stars[i];
      const u = (((star.x + offset) % 1) - 0.5) * w;
      const v = (star.y - 0.5) * h;
      const x = width / 2 + dx + (portrait ? -v : u);
      const y = height / 2 + dy + (portrait ? u : v);
      star.screenX = x;
      star.screenY = y;
      if (x < -16 || x > width + 16 || y < -16 || y > height + 16) continue;
      const r = star.radius * (mobile ? 0.73 : 1);
      const glint = Math.sin(star.phase + seconds * star.speed);
      let light = 0;
      for (const wave of waves) {
        const wx = x - wave.x,
          wy = y - wave.y;
        const distance = Math.sqrt(wx * wx + wy * wy);
        const gap = Math.abs(distance - wave.radius);
        if (gap < 76) light = Math.max(light, energy(wave) * (1 - smooth(0, 76, gap)));
      }
      if (beam || pole.chargeLevel) {
        const rx = x - ox,
          ry = y - oy;
        const distance = Math.sqrt(rx * rx + ry * ry);
        const nearby = 1 - smooth(0, 0.23 * w, Math.abs(distance - pole.outerRadius));
        light += nearby * pole.chargeLevel * (0.32 + 0.23 * glint);
        const along = cos * rx + sin * ry;
        if (along > 0 && beam) {
          const side = (cos * ry - sin * rx) / along;
          light += beam * (1 - smooth(0, side > 0 ? 0.09 : 0.34, Math.abs(side)));
        }
      }
      ctx.globalAlpha = Math.min(1, (colors.dark ? 0.36 : 0.26) + 0.23 * r + glint * 0.12 + light);
      ctx.fillStyle = colors.tints[i];
      ctx.beginPath();
      ctx.arc(x, y, r, 0, turn);
      ctx.fill();
      const flare = (star.radius > 1.97 ? 2.5 + 0.4 * glint : 0) + Math.min(1, light) * 5;
      if (flare > 0.1) {
        const scale = (r * flare) / 16;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        ctx.fill(sparkle);
        ctx.restore();
      }
    }
  }

  function paint(dt: number, reduced: boolean) {
    if (!width || !height) return;
    const connected = isCircleConnected();
    if (connected !== coupled) {
      previousSpin = pole.spin;
      coupled = connected;
    }
    if (reduced) {
      previousSpin = pole.spin;
      seconds = target = drift = speed = dx = dy = 0;
    } else {
      seconds += dt;
      follow(dt);
    }
    ox = coupled ? pole.originX : width / 2;
    oy = coupled ? pole.originY : height / 2;
    const shift = 0.16 + seconds / 86164 + drift;
    offset = shift - Math.floor(shift);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(ox, oy);
    const breath = pole.charge * (0.65 + 0.35 * Math.sin(2 * seconds + pole.chargeLevel * 2));
    const size = w * (1 + 0.045 * breath);
    ctx.scale(size, size);
    ctx.rotate(pole.tiltY * 0.26 + 0.14 * Math.sin(turn * drift));
    ctx.lineWidth = 0.75 / size;
    ctx.strokeStyle = colors.accent;
    ctx.globalAlpha = colors.lineOpacity * 0.53 + breath * 0.24;
    ctx.stroke(orbits);
    ctx.restore();

    const t = pole.awakening * duration;
    const beam = smooth(1.4, 1.85, t) * (1 - smooth(4.6, 5.45, t));
    constellations(0);
    if (waves.length || beam) illuminate(beam);
    for (const wave of waves) {
      ctx.save();
      ctx.translate(wave.x, wave.y);
      drawFront(ctx, wave.radius, wave.scale, energy(wave), colors.warm, colors.accent);
      ctx.restore();
    }
    drawStars(beam);
    if (t) align(t, pole.spin, pole.alidadeAngle, beam, stars, ox, oy, pole.outerRadius);
  }

  window.addEventListener('atlas:sky', () => {
    colors = palette(stars);
    if (!width || !height) return;
    align = createAlignment(ctx, width, height, colors, sparkle);
    if (!isCircleConnected()) {
      emitSkyWave(width / 2, height / 2, 0.64, Math.hypot(width, height) * 0.54);
    }
    requestPaint();
  });
  new ResizeObserver(([entry]) => {
    const nextRatio = Math.min(window.devicePixelRatio, 2);
    const rect = entry.contentRect;
    // Reparenting the persisted element can notify observers. Reassigning
    // even an unchanged canvas width would erase its current frame.
    if (!rect.width || !rect.height) return;
    if (rect.width === width && rect.height === height && nextRatio === ratio) return;
    ({ width, height } = rect);
    ratio = nextRatio;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    // Put the 24 hours of right ascension on the longer axis, including on phones.
    portrait = width < height;
    mobile = Math.min(width, height) < 540;
    w = Math.max(width, height) * 1.12;
    h = Math.min(width, height) * 1.12;
    align = createAlignment(ctx, width, height, colors, sparkle);
    canvas.previousElementSibling?.remove();
    requestPaint();
  }).observe(canvas);
  connectSky(paint);
}

const canvas = document.querySelector<HTMLCanvasElement>('.sky-chart');
const ctx = canvas?.getContext('2d');
if (canvas && ctx && !canvas.dataset.mounted) {
  canvas.dataset.mounted = '1';
  fetch('/data/sky/core.json')
    .then((response) => {
      if (!response.ok) throw new Error(response.statusText);
      return response.json() as Promise<SkyCatalog>;
    })
    .then((catalog) => mountSky(canvas, ctx, catalog))
    .catch(() => {
      /* Keep the server-rendered chart. */
    });
}
