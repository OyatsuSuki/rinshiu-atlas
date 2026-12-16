import { createPulse, diamond, greek, moon, planets, polaris, roman, zodiac } from './celestial-geometry';
import { polarChain } from './sky-projection';

type Point = { x: number; y: number; z: number };
const rad = Math.PI / 180;
const pad = (value: number) => String(value).padStart(2, '0');

// Greenwich mean sidereal angle at J2000 plus elapsed rotation. The browser's
// UTC offset supplies an approximate local meridian without location access.
function siderealTime(now: Date) {
  const days = now.getTime() / 86400000 - 10957.5;
  const angle = 280.46061837 + 360.98564736629 * days - now.getTimezoneOffset() / 4;
  const seconds = Math.floor((((angle % 360) + 360) % 360) * 240);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(pad)
    .join(':');
}

// Compose Rz(node) Rx(inclination) with the viewer's pitch and yaw.
// Each ring shares a basis across its engravings.
function projection(pitch: number, yaw: number, inclination = 0, node = 0) {
  const c = Math.cos(node),
    s = Math.sin(node);
  const ci = Math.cos(inclination),
    si = Math.sin(inclination);
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  return (radius: number, angle: number): Point => {
    const u = radius * Math.cos(angle),
      v = radius * Math.sin(angle);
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
  const lines = (JSON.parse(canvas.dataset.lines!) as number[][]).map(polarChain);
  const style = getComputedStyle(host);
  let blue: string, brass: string, paper: string;
  let pitch = 0,
    yaw = 0,
    targetPitch = 0,
    targetYaw = 0;
  let spin = 0,
    speed = 0,
    elapsed = 0;
  let visible = false,
    returning = false,
    small = false;
  let drag: PointerEvent | null = null;

  const signs = zodiac.map((path) => new Path2D(path));
  const wanderers = planets.map((path) => new Path2D(path));
  const flare = new Path2D(polaris);
  const crescent = new Path2D(moon);
  const jewel = new Path2D(diamond);
  const wave = createPulse();
  const lights = new Float32Array(8);
  let cursor: { x: number; y: number } | null = null;
  let innerLight = 0;
  let dragged = false;

  function stroke(points: Point[], color: string, width = 1, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = small ? width * 1.4 : width;
    ctx.beginPath();
    for (const { x, y } of points) ctx.lineTo(x, y);
    ctx.stroke();
  }

  function dot(point: Point, radius: number, color: string, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  type Plane = ReturnType<typeof projection>;

  // Project one half at a time. Depth changes sign at the two nodes where
  // A cos(t) + B sin(t) = 0, even as the viewer tilts the whole instrument.
  function arc(
    plane: Plane,
    radius: number,
    front: boolean,
    color: string,
    width: number,
    alpha: number,
  ) {
    const start = Math.atan2(-plane(1, 0).z, plane(1, Math.PI / 2).z) + (front ? 0 : Math.PI);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = small ? width * 1.6 : width;
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const p = plane(radius, start + i * 2 * rad);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }

  function ring(plane: Plane, radius: number, color: string, width = 1, alpha = 1) {
    arc(plane, radius, false, color, width, alpha * 0.71);
    arc(plane, radius, true, color, width, alpha);
  }

  // Tangential and radial unit vectors put each engraving in its local 3D plane.
  function stamp(
    plane: Plane,
    r: number,
    a: number,
    mark: Path2D | string,
    color: string,
    scale = 1,
    filled = false,
    bezel = 0,
  ) {
    const p = plane(r, a),
      tangent = plane(r, a + 1 / r),
      inward = plane(r - 1, a);
    ctx.save();
    ctx.transform(tangent.x - p.x, tangent.y - p.y, inward.x - p.x, inward.y - p.y, p.x, p.y);
    ctx.globalAlpha = Math.min(1, 0.91 + p.z / 450);
    ctx.strokeStyle = color;
    if (bezel) {
      ctx.lineWidth = small ? 2 : 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, bezel, 0, 2 * Math.PI);
      ctx.fillStyle = paper;
      ctx.fill();
      ctx.stroke();
    }
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    if (typeof mark === 'string') ctx.fillText(mark, 0, 0);
    else if (filled) ctx.fill(mark, 'evenodd');
    else {
      ctx.lineWidth = small ? 2.3 : 1.55;
      ctx.stroke(mark);
    }
    ctx.restore();
  }

  function draw(dt = 0) {
    ctx.clearRect(-280, -194, 560, 388);
    const rotation = elapsed * 0.063 + spin;
    const dial = projection(pitch, yaw, 0.13, rotation * 0.7);
    const inner = projection(pitch, yaw, -0.23, -rotation);
    const orbits = [
      {
        plane: projection(pitch, yaw, 72 * rad, -0.35 + Math.sin(rotation) * 0.15),
        radius: 242,
        color: brass,
      },
      { plane: projection(pitch, yaw, 66 * rad, 0.5 + rotation), radius: 135, color: blue },
      { plane: projection(pitch, yaw, 56 * rad, 1.86 - rotation), radius: 116, color: brass },
    ];

    function armillary(front: boolean) {
      for (const { plane, radius, color } of orbits) {
        arc(plane, radius, front, color, front ? 1.65 : 1, front ? 0.92 : 0.35);
        if (radius === 242) arc(plane, radius - 6, front, color, 0.85, front ? 0.69 : 0.26);
        const bead = plane(radius, rotation * 2 + radius);
        if (bead.z >= 0 === front) {
          dot(bead, 4.5, color, front ? 1 : 0.45);
          dot(bead, 2.25, paper);
        }
      }
    }

    armillary(false);
    const pulse = wave.progress;
    const energy = pulse === null ? 0 : Math.min(1, (1 - pulse) * 4);
    if (pulse !== null) {
      const r = 28 + 162 * pulse;
      ring(dial, r, brass, 2.1, 0.92 * energy);
      ring(dial, r - 7, blue, 1.1, 0.67 * energy);
    }

    // The outer seal is four interlaced equilateral triangles. The octagram
    // revolves in the opposing plane, its two squares sharing a circumcircle.
    function polygon(
      plane: Plane,
      radius: number,
      n: number,
      angle: number,
      color: string,
      alpha: number,
    ) {
      let start = plane(radius, angle);
      for (let i = 1; i <= n; i++) {
        const end = plane(radius, angle + (i * 2 * Math.PI) / n);
        stroke([start, end], color, 1.05, alpha * (start.z + end.z < 0 ? 0.65 : 1));
        start = end;
      }
    }
    for (let i = 0; i < 4; i++) {
      polygon(dial, 145, 3, (i * Math.PI) / 6, i % 2 ? blue : brass, i % 2 ? 0.67 : 0.85);
    }
    for (let i = 0; i < 2; i++) polygon(inner, 119, 4, Math.PI / 8 + (i * Math.PI) / 4, blue, 0.83);
    ring(inner, 119, blue, 1, 0.62);
    ring(inner, 84, brass, 0.9, 0.76);
    ring(inner, 80, brass, 0.85, 0.54);
    ring(dial, 145, blue, 1.45);
    ring(dial, 149, brass, 0.9);
    ring(dial, 173, brass, 0.9);
    ring(dial, 177, blue, 1.55);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = small ? '16px Georgia, serif' : '13px Georgia, serif';
    for (let i = 0; i < 12; i++) {
      const a = (i * 30 - 90) * rad;
      stamp(dial, 161, a + 7.5 * rad, signs[i], blue, 1.04);
      stamp(dial, 161, a + 22.5 * rad, roman[i], brass, 0.94);
      stamp(dial, 132, a + 15 * rad, greek[i], blue, 1.14);
      dot(dial(161, a + 15 * rad), 1.35, brass);
      dot(dial(145, a), 2.15, brass);
    }
    for (const [i, symbol] of wanderers.entries()) {
      stamp(inner, 111, (i * 2 * Math.PI) / wanderers.length, symbol, brass, 0.8, false, 10);
    }
    // Measure in projected coordinates so the responsive nodes follow tilted rings.
    const response = 1 - Math.exp(-18 * dt);
    let nearest = -1;
    let distance = 76;
    if (cursor) {
      for (let i = 0; i < lights.length; i++) {
        const p = dial(177, (i * Math.PI) / 4);
        const d = Math.hypot(cursor.x - p.x, cursor.y - p.y);
        if (d < distance) {
          distance = d;
          nearest = i;
        }
      }
    }
    const proximity = 1 - distance / 76;
    const center = cursor ? Math.max(0, 1 - Math.hypot(cursor.x, cursor.y) / 115) : 0;
    innerLight += (Math.max(center, proximity * 0.6) - innerLight) * response;
    for (let i = 0; i < lights.length; i++) {
      const a = (i * Math.PI) / 4;
      const sigil = i % 2 ? jewel : i % 4 ? crescent : flare;
      lights[i] += ((nearest === i ? proximity : 0) - lights[i]) * response;
      const light = lights[i];
      if (light > 0.01) dot(dial(177, a), 17, brass, light * 0.36);
      stamp(
        dial,
        177,
        a,
        sigil,
        i % 2 ? blue : brass,
        (sigil === flare ? 0.6 : 0.9) * (1 + 0.23 * light),
        true,
        (i % 2 ? 8 : 11.5) + 2 * light,
      );
    }

    // Ursa Minor, Cassiopeia and Draco use the source polar coordinates.
    const sky = projection(pitch, yaw);
    for (const line of lines) {
      const stars = line.map(({ radius, angle }) => sky(radius, rotation * 0.62 + angle));
      stroke(stars, blue, 1.18);
      for (const star of stars) dot(star, 2.6, blue);
    }
    armillary(true);
    const sight = rotation * 0.96 - 0.56;
    const tip = dial(146, sight),
      tail = dial(-134, sight);
    stroke([tail, tip], brass, 3.2);
    stroke([tail, tip], paper, 0.9);
    stamp(dial, 132, sight, jewel, brass, 1.55, true);
    stamp(dial, 120, sight + Math.PI, jewel, brass, 0.86, true, 9);

    // Polaris remains fixed at the pole while the two planes turn around it.
    const pole = sky(0, 0);
    const beat = Math.sin(elapsed * 2);
    dot(pole, 24, paper);
    ring(sky, 24, blue, 1.6);
    ring(sky, 18, brass, 1.1);
    ring(sky, 32 + 2 * beat, brass, 0.85, 0.55 + beat * 0.14);
    ctx.save();
    ctx.globalAlpha = 1;
    const intensity = Math.max(energy, innerLight);
    const size = 2.48 + 0.18 * beat + 0.38 * intensity;
    ctx.scale(size, size);
    ctx.fillStyle = brass;
    ctx.fill(flare);
    if (intensity > 0.01) {
      ctx.globalAlpha = 0.65 * intensity;
      ctx.fillStyle = '#fff9e6';
      ctx.scale(0.62, 0.62);
      ctx.fill(flare);
    }
    ctx.restore();
    dot(pole, 3.5, '#fff9e6');
  }

  let frame = 0,
    last = 0;
  let pitchVelocity = 0,
    yawVelocity = 0;
  function animate(time: number) {
    const dt = Math.max(0, Math.min((time - last) / 1000, 0.05));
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
    draw(dt);
    frame = requestAnimationFrame(animate);
  }

  function refresh() {
    cancelAnimationFrame(frame);
    blue = style.getPropertyValue('--accent').trim();
    brass = style.getPropertyValue('--accent-warm').trim();
    paper = style.getPropertyValue('--surface-solid').trim();
    small = canvas.clientWidth < 300;
    const scale = (canvas.clientWidth * devicePixelRatio) / 560;
    if (!scale) return;
    canvas.width = Math.round(560 * scale);
    canvas.height = Math.round(388 * scale);
    ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
    draw();
    host.classList.add('ready');
    last = performance.now();
    if (visible && !motion.matches) frame = requestAnimationFrame(animate);
  }

  canvas.onpointerdown = (e) => {
    if (motion.matches || !e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    returning = false;
    drag = e;
    dragged = false;
    speed = 0;
  };
  canvas.onpointermove = (e) => {
    if (motion.matches || !e.isPrimary) return;
    const rect = canvas.getBoundingClientRect();
    // Captured drags can travel beyond the dial. Bound tilt only, leaving spin continuous.
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    targetYaw = (x - 0.5) * 0.54;
    targetPitch = (0.5 - y) * 0.4;
    if (e.pointerType !== 'touch') cursor = { x: (x - 0.5) * 560, y: (y - 0.5) * 388 };
    if (drag) {
      const delta = ((e.clientX - drag.clientX) * Math.PI * 2) / rect.width;
      if (Math.abs(delta) > 0.002) dragged = true;
      spin += delta;
      speed = Math.max(-7, Math.min(7, (delta * 1000) / Math.max(8, e.timeStamp - drag.timeStamp)));
      drag = e;
    }
  };
  canvas.onlostpointercapture = () => {
    drag = null;
  };
  canvas.onpointerleave = () => {
    targetYaw = targetPitch = 0;
    cursor = null;
  };
  canvas.onclick = () => {
    if (!motion.matches && !dragged) wave.start();
  };
  canvas.ondblclick = () => {
    targetPitch = targetYaw = speed = 0;
    returning = true;
  };

  function tick() {
    clock.textContent = 'LST ' + siderealTime(new Date());
  }
  tick();
  setInterval(tick, 1000);
  new ResizeObserver(refresh).observe(host);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(host);
  motion.addEventListener('change', () => {
    targetPitch = targetYaw = pitch = yaw = pitchVelocity = yawVelocity = speed = 0;
    drag = null;
    cursor = null;
    lights.fill(0);
    innerLight = 0;
    wave.stop();
    refresh();
  });
  window.addEventListener('atlas:sky', () => {
    if (visible && !motion.matches) wave.start();
    refresh();
  });
}

for (const canvas of document.querySelectorAll<HTMLCanvasElement>('.astrolabe-canvas')) {
  const ctx = canvas.getContext('2d');
  if (ctx) mount(canvas, ctx);
}
