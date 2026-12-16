import { polarPoint, type SkyCatalog } from './sky-projection';

function makeChart(catalog: SkyCatalog) {
  const lines = new Path2D();
  for (const { l } of catalog.constellations) {
    for (const chain of l) {
      for (let i = 0; i < chain.length; i += 2) {
        const { x, y } = polarPoint(chain[i], chain[i + 1]);
        if (i === 0) lines.moveTo(x, y);
        else lines.lineTo(x, y);
      }
    }
  }
  const stars = catalog.stars.map(([hip, ra, dec, mag, bv]) => ({
    ...polarPoint(ra, dec),
    pole: hip === 11767,
    radius: Math.max(0.55, 2.3 - mag / 320),
    spectral: bv < 0 ? 0 : bv < 35 ? 1 : bv < 80 ? 2 : bv < 125 ? 3 : 4,
  }));
  return { lines, stars };
}

function palette() {
  const { sky } = document.documentElement.dataset;
  const style = getComputedStyle(document.documentElement);
  const dark = sky === 'midnight' || sky === 'twilight';
  const warm = style.getPropertyValue('--accent-warm');
  const ink = style.getPropertyValue('--ink');
  const accent = style.getPropertyValue('--accent');
  return {
    warm, accent,
    lineOpacity: sky === 'midnight' ? 0.24 : sky === 'twilight' ? 0.26 : sky === 'dawn' ? 0.22 : 0.20,
    colors: dark
      ? ['#acccff', '#dbeaff', ink, '#ffdfa2', sky === 'twilight' ? '#ffb764' : '#ffbc92']
      : [accent, '#223d60', ink, '#66441f', warm],
  };
}

function mountSky(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, catalog: SkyCatalog) {
  const { lines, stars } = makeChart(catalog);
  const band = canvas.closest<HTMLElement>('.sky-band')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let colors = palette();
  let targetX = 0, targetY = 0, dx = 0, dy = 0;
  let visible = false, frame = 0, last = 0;
  const start = performance.now();

  function draw(time: number) {
    const ratio = window.devicePixelRatio;
    const width = canvas.width / ratio, height = canvas.height / ratio;
    const scale = Math.max(width / 188, height / 120);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!reduced.matches) {
      dx += (targetX - dx) * 0.12;
      dy += (targetY - dy) * 0.12;
    }
    ctx.translate(width / 2 + dx, height / 2 + dy);
    // One full sidereal turn per 86,164 seconds.
    if (!reduced.matches) ctx.rotate(((time - start) * 2 * Math.PI) / 86_164_000);
    ctx.save();
    ctx.scale(scale, scale);
    ctx.strokeStyle = colors.accent;
    ctx.globalAlpha = colors.lineOpacity;
    ctx.lineWidth = 1 / scale;
    ctx.stroke(lines);
    ctx.restore();
    for (const { x, y, radius, pole, spectral } of stars) {
      ctx.globalAlpha = Math.min(1, 0.32 + radius * 0.36);
      ctx.fillStyle = pole ? colors.warm : colors.colors[spectral];
      ctx.beginPath();
      ctx.arc(x * scale, y * scale, radius, 0, Math.PI * 2);
      ctx.fill();
      if (pole) {
        ctx.strokeStyle = colors.warm;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(x * scale, y * scale, 5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function animate(time: number) {
    // At sidereal speed the idle chart moves only a fraction of a pixel per second.
    const tracking = Math.abs(targetX - dx) + Math.abs(targetY - dy) > 0.02;
    if (time - last >= (tracking ? 1000 / 30 : 250)) {
      draw(time);
      last = time;
    }
    frame = requestAnimationFrame(animate);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    if (reduced.matches) dx = dy = targetX = targetY = 0;
    draw(performance.now());
    if (visible && !reduced.matches) frame = requestAnimationFrame(animate);
  }

  band.addEventListener('pointermove', (event) => {
    if (reduced.matches || event.pointerType === 'touch') return;
    const rect = band.getBoundingClientRect();
    targetX = 12 * ((event.clientX - rect.left) / rect.width - 0.5);
    targetY = 8 * ((event.clientY - rect.top) / rect.height - 0.5);
  });
  band.addEventListener('pointerleave', () => { targetX = targetY = 0; });
  window.addEventListener('atlas:sky', () => {
    colors = palette();
    refresh();
  });
  reduced.addEventListener('change', refresh);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(canvas);
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    canvas.width = Math.round(width * window.devicePixelRatio);
    canvas.height = Math.round(height * window.devicePixelRatio);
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
    .catch(() => { /* Keep the server-rendered chart. */ });
}
