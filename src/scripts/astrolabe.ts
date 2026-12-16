type Point = { x: number; y: number; z: number };
const rad = Math.PI / 180;
const pad = (value: number) => String(value).padStart(2, '0');

// Greenwich mean sidereal angle at J2000 plus elapsed rotation. The browser's
// UTC offset supplies an approximate local meridian without location access.
function siderealTime(now: Date) {
  const days = now.getTime() / 86400000 - 10957.5;
  const angle = 280.46061837 + 360.98564736629 * days - now.getTimezoneOffset() / 4;
  const seconds = Math.floor(((angle % 360 + 360) % 360) * 240);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(':');
}

// Compose Rz(node) Rx(inclination) with the viewer's pitch and yaw.
// Each ring shares a basis across its entire set of graduations.
function projection(pitch: number, yaw: number, inclination = 0, node = 0) {
  const c = Math.cos(node), s = Math.sin(node);
  const ci = Math.cos(inclination), si = Math.sin(inclination);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  return (radius: number, angle: number): Point => {
    const u = radius * Math.cos(angle), v = radius * Math.sin(angle);
    const x = c * u - s * ci * v;
    const y = s * u + c * ci * v;
    const z = sp * y + cp * si * v;
    const depth = cy * z - sy * x;
    const scale = 1100 / (1100 - depth);
    return { x: scale * (cy * x + sy * z), y: scale * (cp * y - sp * si * v), z: depth };
  };
}

function mount(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const host = canvas.parentElement!;
  const clock = host.querySelector<HTMLElement>('[data-lst]')!;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const lines: number[][] = JSON.parse(canvas.dataset.lines!);
  const style = getComputedStyle(host);
  let blue: string, brass: string, paper: string;
  let pitch = 0, yaw = 0, targetPitch = 0, targetYaw = 0;
  let spin = 0, speed = 0, elapsed = 0;
  let visible = false, returning = false;
  let drag: PointerEvent | null = null;

  function stroke(points: Point[], color: string, width = 1, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const { x, y } of points) ctx.lineTo(x, y);
    ctx.stroke();
  }

  function dot(point: Point, radius: number, color: string) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  function draw() {
    ctx.clearRect(-280, -194, 560, 388);
    const rotation = elapsed * 0.055 + spin;
    const dial = projection(pitch, yaw);
    // Draw rear arcs before the polar plate, then near arcs over its face.
    const rings = [
      { project: projection(pitch, yaw, 72 * rad, -0.32), radius: 244, color: brass },
      { project: projection(pitch, yaw, 67 * rad, 0.45 + rotation), radius: 137, color: blue },
      { project: projection(pitch, yaw, 55 * rad, 1.9 - rotation), radius: 116, color: blue },
      { project: projection(pitch, yaw, 23.4 * rad, rotation - 0.8), radius: 129, color: brass, ticks: true },
    ];

    function hemisphere(front: boolean) {
      for (const { project, radius, color, ticks } of rings) {
        // z(t) = A cos(t) + B sin(t). Split exactly at the two z=0 nodes.
        const start = Math.atan2(-project(1, 0).z, project(1, Math.PI / 2).z)
          + (front ? 0 : Math.PI);
        const alpha = front ? 0.96 : 0.36;
        const arc = (r: number) =>
          Array.from({ length: 91 }, (_, i) => project(r, start + i * 2 * rad));
        stroke(arc(radius), color, front ? 1.6 : 1, alpha);
        if (ticks) {
          stroke(arc(radius - 9), color, 1, alpha);
          ctx.beginPath();
          ctx.lineWidth = 0.8;
          const first = Math.ceil(start / rad);
          for (let i = first; i < first + 180; i++) {
            const outer = project(radius, i * rad);
            const inner = project(radius - (i % 5 ? 3 : 8), i * rad);
            ctx.moveTo(outer.x, outer.y);
            ctx.lineTo(inner.x, inner.y);
          }
          ctx.stroke();
          const sun = project(radius - 4, 0.9 + rotation * 2);
          if ((sun.z >= 0) === front) {
            dot(sun, 6, color);
            dot(sun, 3, paper);
          }
        }
      }
    }

    stroke([dial(268, Math.PI), dial(268, 0)], blue, 0.8, 0.45);
    hemisphere(false);
    for (const r of [38, 76, 114, 144, 148, 162, 181]) {
      stroke(Array.from({ length: 181 }, (_, i) => dial(r, i * 2 * rad)), blue, 1, r < 140 ? 0.24 : 0.88);
    }
    ctx.font = '500 11px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = blue;
    for (let i = 0; i < 360; i++) {
      const a = (i - 90) * rad;
      const hour = i % 15 === 0;
      stroke([dial(162, a), dial(hour ? 148 : i % 5 ? 158 : 154, a)], blue, hour ? 1.7 : 0.8);
      if (hour) {
        const pos = dial(171.5, a);
        ctx.fillText(pad(i / 15), pos.x, pos.y);
        stroke([dial(18, a), dial(144, a)], blue, 0.7, 0.21);
      }
    }

    // North-polar azimuthal equidistant chart, source RA/Dec in centidegrees.
    for (const line of lines) {
      const stars = [];
      for (let i = 0; i < line.length; i += 2) {
        stars.push(dial((90 - line[i + 1] / 100) * 3.2, rotation * 0.6 - line[i] * rad / 100));
      }
      stroke(stars, blue, 1.2);
      for (const star of stars) dot(star, 2.65, blue);
    }
    hemisphere(true);
    const sight = rotation * 1.6 - 0.56;
    stroke([dial(-147, sight), dial(147, sight)], brass, 4);
    stroke([dial(-147, sight), dial(147, sight)], paper, 1);
    const bead = dial(105, sight);
    dot(bead, 6, brass);
    dot(bead, 4, paper);
    const pole = dial(0, 0);
    dot(pole, 17, brass);
    dot(pole, 15, paper);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const p = dial(i % 2 ? 5 : 33 + 3 * Math.sin(elapsed * 2), i * Math.PI / 4);
      ctx.lineTo(p.x, p.y);
    }
    ctx.fillStyle = brass;
    ctx.fill();
    dot(pole, 2.5, paper);
  }

  let frame = 0, last = 0;
  let pitchVelocity = 0, yawVelocity = 0;
  function animate(time: number) {
    const dt = Math.min((time - last) / 1000, 0.05);
    last = time;
    elapsed += dt;
    const damping = Math.exp(-7 * dt);
    // Critically damped spring response for hover.
    const decay = Math.exp(-14 * dt);
    const dp = pitchVelocity + 14 * (pitch - targetPitch);
    const dy = yawVelocity + 14 * (yaw - targetYaw);
    pitch = targetPitch + (pitch - targetPitch + dp * dt) * decay;
    yaw = targetYaw + (yaw - targetYaw + dy * dt) * decay;
    pitchVelocity = (pitchVelocity - 14 * dp * dt) * decay;
    yawVelocity = (yawVelocity - 14 * dy * dt) * decay;
    if (returning) spin *= damping;
    else if (!drag) spin += speed * dt;
    speed *= Math.exp((drag ? -15 : -2.4) * dt);
    draw();
    frame = requestAnimationFrame(animate);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    blue = style.color;
    brass = style.getPropertyValue('--accent-warm').trim();
    paper = style.getPropertyValue('--surface-solid').trim();
    const scale = canvas.clientWidth * devicePixelRatio / 560;
    if (!scale) return;
    canvas.width = Math.round(560 * scale);
    canvas.height = Math.round(388 * scale);
    ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
    draw();
    host.classList.add('ready');
    if (visible && !motion.matches) frame = requestAnimationFrame(animate);
  }

  canvas.onpointerdown = e => {
    if (motion.matches || !e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    returning = false;
    drag = e;
    speed = 0;
  };
  canvas.onpointermove = e => {
    if (motion.matches || !e.isPrimary) return;
    const rect = canvas.getBoundingClientRect();
    // Captured drags can travel beyond the dial. Bound tilt only, leaving spin continuous.
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    targetYaw = (x - 0.5) * 0.54;
    targetPitch = (0.5 - y) * 0.4;
    if (drag) {
      const delta = (e.clientX - drag.clientX) * Math.PI * 2 / rect.width;
      spin += delta;
      speed = Math.max(-7, Math.min(7, delta * 1000 / Math.max(8, e.timeStamp - drag.timeStamp)));
      drag = e;
    }
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onpointerleave = () => { targetYaw = targetPitch = 0; };
  canvas.ondblclick = () => {
    targetPitch = targetYaw = speed = 0;
    returning = true;
  };

  function tick() { clock.textContent = 'LST ' + siderealTime(new Date()); }
  tick();
  setInterval(tick, 1000);
  new ResizeObserver(refresh).observe(host);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(host);
  motion.addEventListener('change', refresh);
  window.addEventListener('atlas:sky', refresh);
}

for (const canvas of document.querySelectorAll<HTMLCanvasElement>('.astrolabe-canvas')) {
  const ctx = canvas.getContext('2d');
  if (ctx) mount(canvas, ctx);
}
