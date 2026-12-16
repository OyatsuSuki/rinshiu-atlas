import { createPulse, polaris } from './celestial-geometry';
import { chartPoint, type SkyCatalog } from './sky-projection';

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
    radius: 2.35 - mag / 280,
    bv,
    phase: ((hip % 100) * turn) / 100,
    speed: 0.75 + (hip % 37) / 40,
  }));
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
    return `color-mix(in srgb, ${colors[i]} ${mix * 100}%, ${colors[i - 1]})`;
  });
  return {
    tints,
    dark,
    warm: style.getPropertyValue('--accent-warm'),
    accent: style.getPropertyValue('--accent'),
    lineOpacity:
      sky === 'midnight' ? 0.22 : sky === 'twilight' ? 0.24 : sky === 'dawn' ? 0.2 : 0.18,
  };
}

function mountSky(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, catalog: SkyCatalog) {
  const { lines, ecliptic, stars } = makeChart(catalog);
  const sparkle = new Path2D(polaris);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let colors = palette(stars);
  let pointerX = 0,
    pointerY = 0,
    dx = 0,
    dy = 0;
  let width = 0,
    height = 0,
    frame = 0,
    last = 0;
  const start = performance.now();
  const wave = createPulse();
  let pole = new DOMPoint();
  let reach = 0;

  function draw(seconds: number, pulse: number | null = null) {
    const ratio = canvas.width / width;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(width / 2 + dx, height / 2 + dy);
    // Put the 24 hours of right ascension along the longer axis, including on phones.
    if (width < height) ctx.rotate(Math.PI / 2);
    const w = Math.max(width, height) * 1.12,
      h = Math.min(width, height) * 1.12;
    const drift = (seconds / 86164 + 0.16) % 1;
    const mobile = Math.min(width, height) < 540;
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = colors.accent;
    ctx.globalAlpha = colors.lineOpacity * 0.53;
    ctx.beginPath();
    for (const r of [0.19, 0.34, 0.345, 0.51, 0.67]) {
      ctx.moveTo(w * (0.14 + r), -h * 0.12);
      ctx.arc(w * 0.14, -h * 0.12, w * r, 0, turn);
    }
    for (const angle of [-0.65, 0.4, 1.45]) {
      ctx.moveTo(w * (0.14 + 0.51 * Math.cos(angle)), -h * 0.12 + w * 0.51 * Math.sin(angle));
      ctx.ellipse(w * 0.14, -h * 0.12, w * 0.51, w * 0.19, angle, 0, turn);
    }
    ctx.stroke();

    ctx.translate(-w / 2, -h / 2);
    ctx.save();
    ctx.scale(w, h);
    ctx.translate(drift - 1, 0);
    ctx.lineWidth = (mobile ? 0.7 : 0.92) / Math.sqrt(w * h);
    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, 1, 1);
      ctx.clip();
      ctx.globalAlpha = colors.lineOpacity;
      ctx.strokeStyle = colors.accent;
      ctx.stroke(lines);
      ctx.strokeStyle = colors.warm;
      ctx.stroke(ecliptic);
      ctx.restore();
      ctx.translate(1, 0);
    }
    ctx.restore();
    // Transform the screen-space pole into the chart, including portrait rotation.
    const origin = pulse === null ? null : pole.matrixTransform(ctx.getTransform().inverse());
    const radius = (pulse ?? 0) * reach;
    const energy = Math.min(1, (1 - (pulse ?? 1)) * 5);
    if (origin) {
      ctx.lineWidth = 1;
      ctx.globalAlpha = energy * 0.42;
      ctx.strokeStyle = colors.warm;
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, radius, 0, turn);
      ctx.stroke();
      ctx.globalAlpha = energy * 0.24;
      ctx.strokeStyle = colors.accent;
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, Math.max(0, radius - 9), 0, turn);
      ctx.stroke();
    }
    for (const [i, star] of stars.entries()) {
      const x = ((star.x + drift) % 1) * w,
        y = star.y * h;
      const r = star.radius * (mobile ? 0.73 : 1);
      const glint = Math.sin(star.phase + seconds * star.speed);
      ctx.globalAlpha = Math.min(1, (colors.dark ? 0.36 : 0.26) + 0.23 * r + glint * 0.12);
      ctx.fillStyle = colors.tints[i];
      ctx.beginPath();
      ctx.arc(x, y, r, 0, turn);
      ctx.fill();
      let flare = star.radius > 1.97 ? 2.5 + 0.4 * glint : 0;
      if (origin) {
        const distance = Math.hypot(x - origin.x, y - origin.y);
        const light = energy * Math.max(0, 1 - Math.abs(distance - radius) / 80);
        flare += 4 * light;
        ctx.globalAlpha = Math.min(1, ctx.globalAlpha + light);
      }
      if (flare > 0) {
        const scale = (r * flare) / 16;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        ctx.fill(sparkle);
        ctx.restore();
      }
    }
  }

  function animate(time: number) {
    // Asymptotic travel keeps the chart in frame even at the end of a long gallery.
    const travel = (0.045 * height * scrollY) / (scrollY + 1.5 * height);
    const deltaX = pointerX - dx,
      deltaY = pointerY - travel - dy;
    const tracking = Math.abs(deltaX) + Math.abs(deltaY) > 0.02;
    const pulse = wave.progress;
    if (pulse !== null || time - last >= (tracking ? 1000 / 60 - 1 : 100)) {
      dx += deltaX * 0.13;
      dy += deltaY * 0.13;
      draw((time - start) / 1000, pulse);
      last = time;
    }
    frame = requestAnimationFrame(animate);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    if (!width || !height || document.hidden) return;
    if (reduced.matches) {
      wave.stop();
      dx = dy = pointerX = pointerY = 0;
    }
    draw(reduced.matches ? 0 : (performance.now() - start) / 1000);
    if (!reduced.matches) frame = requestAnimationFrame(animate);
  }
  window.addEventListener('pointermove', (event) => {
    // Pointer events can precede the first ResizeObserver measurement.
    if (!width || !height || reduced.matches || event.pointerType === 'touch') return;
    pointerX = 18 * (event.clientX / width - 0.5);
    pointerY = 12 * (event.clientY / height - 0.5);
  });
  document.addEventListener('pointerleave', () => {
    pointerX = pointerY = 0;
  });
  window.addEventListener('atlas:sky', () => {
    colors = palette(stars);
    if (!reduced.matches && width && height) {
      const dial = document.querySelector('.astrolabe-canvas')?.getBoundingClientRect();
      const x = dial ? dial.left + dial.width / 2 : width / 2;
      const y = dial ? dial.top + dial.height / 2 : height / 2;
      const ratio = canvas.width / width;
      pole = new DOMPoint(x * ratio, y * ratio);
      reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
      wave.start();
    }
    refresh();
  });
  reduced.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  new ResizeObserver(([entry]) => {
    ({ width, height } = entry.contentRect);
    const ratio = Math.min(window.devicePixelRatio, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    refresh();
    canvas.previousElementSibling?.remove();
  }).observe(canvas);
}

const canvas = document.querySelector<HTMLCanvasElement>('.sky-chart');
const ctx = canvas?.getContext('2d');
if (canvas && ctx) {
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
