import { drawFront, diamond, greek, moon, planets, polaris, roman, zodiac } from './celestial-geometry';
import { polarChain } from './sky-projection';
import {
  advanceRipples,
  connectCircle,
  consumeTransitMomentum,
  disconnectCircle,
  duration,
  launchRipple,
  siderealSpeed,
  reduceMotion,
  requestPaint,
  resonanceState as state,
  rim,
  Ritual,
  smooth,
  type Impulse,
  type Wave,
} from './celestial-resonance';

type Point = { x: number; y: number; z: number };
const rad = Math.PI / 180;
const pad = (value: number) => String(value).padStart(2, '0');

// Greenwich mean sidereal angle at J2000 plus elapsed rotation. The browser's
// UTC offset supplies an approximate local meridian without location access.
function siderealTime(now: Date) {
  const days = now.getTime() / 86400000 - 10957.5;
  const angle = 280.46061837 + 360.98564736629 * days - now.getTimezoneOffset() / 4;
  const seconds = Math.floor((((angle % 360) + 360) % 360) * 240);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(':');
}

function point() {
  return { x: 0, y: 0, z: 0 };
}

// Each projected basis and its scratch point live for the life of the plate.
// Pass a separate destination for points retained across calls (e.g. a tangent).
class Plane {
  private ux = 0;
  private uy = 0;
  private uz = 0;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private scratch = point();
  horizon = 0;

  orient(pitch: number, yaw: number, inclination = 0, node = 0) {
    const c = Math.cos(node),
      s = Math.sin(node);
    const ci = Math.cos(inclination),
      si = Math.sin(inclination);
    const cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw);
    const z = sp * c * ci + cp * si;
    this.ux = cy * c + sy * sp * s;
    this.uy = cp * s;
    this.uz = cy * sp * s - sy * c;
    this.vx = -cy * s * ci + sy * z;
    this.vy = cp * c * ci - sp * si;
    this.vz = cy * z + sy * s * ci;
    this.horizon = Math.atan2(-this.uz, this.vz);
  }

  at(radius: number, angle: number, out = this.scratch) {
    const u = radius * Math.cos(angle),
      v = radius * Math.sin(angle);
    out.z = this.uz * u + this.vz * v;
    const scale = 1100 / (1100 - out.z);
    out.x = scale * (this.ux * u + this.vx * v);
    out.y = scale * (this.uy * u + this.vy * v);
    return out;
  }
}

function mount(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  if (canvas.dataset.mounted) return;
  canvas.dataset.mounted = '1';
  const controller = new AbortController();
  const { signal } = controller;
  const host = canvas.parentElement!;
  const clock = host.querySelector<HTMLElement>('[data-lst]')!;
  const projected = (line: number[]) =>
    polarChain(line).map(({ radius, angle }) => ({ radius, angle, p: point() }));
  const lines = (JSON.parse(canvas.dataset.lines!) as number[][]).map(projected);
  const style = getComputedStyle(host);
  let blue: string, brass: string, paper: string;
  let pitch = 0,
    yaw = 0,
    targetPitch = 0,
    targetYaw = 0;
  let speed = consumeTransitMomentum(),
    entrance = 0,
    momentum = 0,
    elapsed = 0,
    counterSpin = 0;
  let scale = 0,
    visible = true,
    small = false,
    focused = false;
  let charge = 0,
    focus = 0;
  let drag: PointerEvent | null = null;
  let gesture: 'turn' | 'slide' | null = null;
  let ritual = new Ritual();
  const ripples: Wave[] = [];
  const dial = new Plane(),
    inner = new Plane(),
    sky = new Plane();
  const orbits = [
    { plane: new Plane(), radius: 242 },
    { plane: new Plane(), radius: 135 },
    { plane: new Plane(), radius: 116 },
  ];
  const tip = point(),
    tail = point(),
    pivot = point();
  const p = point(),
    tangent = point(),
    inward = point();
  const sightLine = [tail, tip];
  let sight = 0,
    bloom = 0,
    opening = 0,
    flash = 0;
  let anchorX = 0,
    anchorY = 0;
  let needsMeasure = true;

  const signs = zodiac.map((path) => new Path2D(path));
  const wanderers = planets.map((path) => new Path2D(path));
  const flare = new Path2D(polaris);
  const crescent = new Path2D(moon);
  const jewel = new Path2D(diamond);
  const corona = new Path2D();
  for (let i = 0; i < 64; i++) {
    const angle = (i * Math.PI) / 32,
      x = Math.cos(angle),
      y = Math.sin(angle);
    const r = i % 8 === 0 ? 61 : i % 2 ? 46 : 51;
    corona.moveTo(42 * x, 42 * y);
    corona.lineTo(r * x, r * y);
  }
  const lights = new Float32Array(8);
  let cursor: { x: number; y: number } | null = null;
  let innerLight = 0;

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
    const start = plane.horizon + (front ? 0 : Math.PI);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = small ? width * 1.6 : width;
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const p = plane.at(radius, start + i * 2 * rad);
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
    light = 0,
  ) {
    plane.at(r, a, p);
    plane.at(r, a + 1 / r, tangent);
    plane.at(r - 1, a, inward);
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
      if (light > 0) {
        ctx.globalAlpha = light;
        ctx.fillStyle = brass;
        ctx.fill();
        ctx.strokeStyle = '#fff9e6';
        ctx.stroke();
      }
    }
    ctx.scale(scale, scale);
    ctx.fillStyle = color;
    if (typeof mark === 'string') ctx.fillText(mark, 0, 0);
    else if (filled) {
      ctx.globalAlpha = 1;
      ctx.fill(mark, 'evenodd');
      if (light > 0) {
        ctx.globalAlpha = light;
        ctx.fillStyle = '#fff9e6';
        ctx.fill(mark, 'evenodd');
      }
    } else {
      ctx.lineWidth = small ? 2.3 : 1.55;
      ctx.stroke(mark);
    }
    ctx.restore();
  }

  function armillary(front: boolean) {
    for (const { plane, radius } of orbits) {
      const color = radius === 135 ? blue : brass;
      arc(plane, radius, front, color, front ? 1.65 : 1, front ? 0.92 : 0.35);
      if (radius === 242) arc(plane, radius - 6, front, color, 0.85, front ? 0.69 : 0.26);
      const bead = plane.at(radius, state.spin * 2 + radius);
      if (bead.z >= 0 === front) {
        dot(bead, 4.5 + 1.5 * opening, color, front ? 1 : 0.45);
        dot(bead, 2.25, opening > 0.5 ? '#fff9e6' : paper);
      }
    }
  }

  function polygon(
    plane: Plane,
    radius: number,
    n: number,
    angle: number,
    color: string,
    alpha: number,
  ) {
    plane.at(radius, angle, p);
    ctx.lineWidth = (small ? 1.5 : 1.05) + opening * 0.32;
    ctx.strokeStyle = color;
    for (let i = 1; i <= n; i++) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      const startZ = p.z;
      plane.at(radius, angle + (i * 2 * Math.PI) / n, p);
      ctx.globalAlpha = alpha * (startZ + p.z < 0 ? 0.65 : 1);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  }

  function draw(dt: number) {
    ctx.clearRect(-280, -194, 560, 388);
    if (entrance > 0) {
      ctx.save();
      const settle = 1 - 0.1 * (entrance / 0.58) ** 3;
      ctx.scale(settle, settle);
    }
    const rotation = state.spin;
    const level = state.chargeLevel;
    const beat = Math.sin(elapsed * 2 + level * 2);
    armillary(false);
    if (ripples.length) {
      ctx.save();
      ctx.scale(1 / scale, 1 / scale);
      for (const wave of ripples) {
        drawFront(ctx, wave.radius, wave.scale, wave.intensity, brass, blue);
      }
      ctx.restore();
    }

    // The outer seal is four interlaced equilateral triangles. The octagram
    // revolves in the opposing plane, its two squares sharing a circumcircle.
    for (let i = 0; i < 4; i++) {
      polygon(dial, 145 * (1 + bloom), 3, (i * Math.PI) / 6, i % 2 ? blue : brass, i % 2 ? 0.67 : 0.85);
    }
    for (let i = 0; i < 2; i++)
      polygon(inner, 119 * (1 + bloom), 4, Math.PI / 8 + (i * Math.PI) / 4, blue, 0.83);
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
      dot(dial.at(161, a + 15 * rad), 1.35, brass);
      dot(dial.at(145, a), 2.15, brass);
    }
    for (let i = 0; i < wanderers.length; i++) {
      stamp(inner, 111, (i * 2 * Math.PI) / wanderers.length, wanderers[i], brass, 0.8, false, 10);
    }
    // Measure in projected coordinates so the responsive nodes follow tilted rings.
    const response = 1 - Math.exp(-18 * dt);
    let nearest = -1;
    let distance = 76;
    if (cursor) {
      for (let i = 0; i < lights.length; i++) {
        const p = dial.at(rim, (i * Math.PI) / 4 - Math.PI / 2);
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
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const sigil = i % 2 ? jewel : i % 4 ? flare : crescent;
      const lit = smooth(i, i + 1, level * 8);
      lights[i] += (Math.max(nearest === i ? proximity : 0, lit) - lights[i]) * response;
      const light = lights[i];
      if (light > 0.01) {
        const node = dial.at(rim, a);
        dot(node, 17 + flash * 4, brass, light * (0.2 + flash * 0.2));
      }
      stamp(
        dial,
        rim,
        a,
        sigil,
        i % 2 ? blue : brass,
        (sigil === flare ? 0.6 : 0.9) * (1 + 0.23 * light),
        true,
        (i % 2 ? 8 : 11.5) + 2 * light,
        light,
      );
    }

    // Ursa Minor, Cassiopeia and Draco use the source polar coordinates.
    for (const line of lines) {
      ctx.beginPath();
      ctx.strokeStyle = blue;
      ctx.globalAlpha = 1;
      ctx.lineWidth = small ? 1.65 : 1.18;
      for (const star of line) {
        sky.at(star.radius, rotation * 0.62 + star.angle, star.p);
        ctx.lineTo(star.p.x, star.p.y);
      }
      ctx.stroke();
      for (const star of line) dot(star.p, 2.6, blue);
    }
    armillary(true);
    if (opening > 0) {
      ctx.save();
      ctx.rotate(state.alidadeAngle);
      ctx.strokeStyle = brass;
      ctx.lineWidth = 1.15;
      ctx.globalAlpha = 0.85 * opening;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(rim, 0);
      ctx.stroke();
      ctx.restore();
    }
    stroke(sightLine, brass, 3.2 + opening);
    stroke(sightLine, opening > 0.1 ? '#fff9e6' : paper, 0.9);
    stamp(dial, 132, sight, jewel, brass, 1.55, true);
    stamp(dial, 120, sight + Math.PI, jewel, brass, 0.86, true, 9);

    // Polaris remains fixed at the pole while the two planes turn around it.
    const intensity = Math.max(state.charge, level, innerLight);
    const halo = 34 + 2 * beat + (1 - focus) * 11 * state.charge;
    if (intensity > 0.01) {
      ring(sky, halo + 9 + 8 * opening, brass, 0.9, intensity * 0.75);
      ring(sky, halo + 13 + 8 * opening, blue, 1.2, intensity * 0.58);
      dot(pivot, 46 + 12 * flash, brass, 0.1 * intensity);
    }
    if (opening > 0) {
      ctx.save();
      ctx.rotate(-rotation * 0.42);
      ctx.strokeStyle = brass;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.86 * opening;
      ctx.stroke(corona);
      ctx.restore();
    }
    dot(pivot, 24, paper);
    ring(sky, 24, blue, 1.6);
    ring(sky, 18, brass, 1.1);
    ring(sky, halo, brass, 0.85 + intensity * 0.6, 0.55 + beat * 0.14 + intensity * 0.28);
    ctx.save();
    ctx.globalAlpha = 1;
    const size = 2.48 + 0.18 * beat + 0.38 * intensity + 0.87 * opening + flash * 0.52;
    ctx.scale(size, size);
    ctx.fillStyle = brass;
    ctx.fill(flare);
    if (intensity > 0.01) {
      ctx.globalAlpha = intensity * (0.72 + 0.26 * opening);
      ctx.fillStyle = '#fff9e6';
      ctx.scale(0.62, 0.62);
      ctx.fill(flare);
    }
    ctx.restore();
    dot(pivot, 3.5, '#fff9e6');
    if (entrance > 0) ctx.restore();
  }

  function ripple(intensity: number) {
    if (!scale) return;
    // A burst delivered within one paint has a single leading front.
    const last = ripples.at(-1);
    if (last && last.radius === 28 * scale) {
      last.intensity = Math.max(intensity, last.intensity);
      return;
    }
    if (intensity < 1 && (ripples.length >= 8 || state.waves.length >= 16)) return;
    const velocity = Math.max(400, Math.hypot(innerWidth, innerHeight) * 0.42);
    launchRipple(ripples, intensity, velocity, scale);
  }

  function impulse(torque: number, intensity: number) {
    speed = Math.max(-4, Math.min(4, speed + torque));
    charge = Math.min(1, charge + intensity * 0.76);
    ripple(intensity);
  }

  function absorb(input: Impulse) {
    if (reduceMotion?.matches) return;
    switch (input.type) {
      case 'entrance':
        entrance = 0.58;
        return impulse(1.18, 0.62);
      case 'transit':
        speed = 1.85 * input.direction;
        charge = 0.7;
        return;
      case 'focus':
        focused = true;
        return;
      case 'blur':
        focused = false;
        return;
      case 'type':
        speed = Math.max(0, speed);
        return impulse(0.82, 0.36);
      case 'erase':
        speed = Math.min(0, speed);
        return impulse(-0.64, 0.28);
      case 'hover':
        return impulse(0.2, 0.19);
      case 'ruler':
        return impulse(0.84 * input.direction, 0.5);
      case 'shelf':
        return impulse(0.4 * input.direction, 0.26);
      case 'facet':
        return impulse(0.57 * input.direction, 0.41);
      case 'sort':
        return impulse(0.36, 0.3);
      case 'view':
        return impulse(0.69 * input.direction, 0.42);
      case 'sky':
        return impulse(1.28, 0.82);
      case 'results':
        if (state.focusRatio === input.focusRatio) return;
        state.focusRatio = input.focusRatio;
        if (input.focusRatio === 1) charge *= 0.58;
    }
  }

  let pitchVelocity = 0,
    yawVelocity = 0;
  function tilt(dt: number) {
    // Critically damped approach to the pointer or the search chamber.
    const x = targetPitch - (focused ? 0.068 : 0);
    const y = targetYaw - (focused ? 0.054 : 0);
    const decay = Math.exp(-14 * dt);
    const dp = pitchVelocity + 14 * (pitch - x);
    const dy = yawVelocity + 14 * (yaw - y);
    pitch = x + (pitch - x + dp * dt) * decay;
    yaw = y + (yaw - y + dy * dt) * decay;
    pitchVelocity = (pitchVelocity - 14 * dp * dt) * decay;
    yawVelocity = (yawVelocity - 14 * dy * dt) * decay;
    state.tiltX = pitch;
    state.tiltY = yaw;
  }

  let draggedAngle = 0,
    wheelAngle = 0;
  function advance(dt: number) {
    elapsed += dt;
    entrance = Math.max(0, entrance - dt);
    tilt(dt);
    // Keep direct momentum separate from catalog torque. Only a human
    // turning the brasswork can light the eight sigils.
    const coast = drag ? 0 : (momentum * (1 - Math.exp(-2.4 * dt))) / 2.4;
    momentum *= Math.exp((drag ? -10 : -2.4) * dt);
    // Touch events may arrive every other paint. Integrate the unpainted
    // angle so the full gesture is preserved without stepping at input rate.
    const turn = draggedAngle * (1 - Math.exp(-28 * dt));
    draggedAngle -= turn;
    const wheel =
      Math.sign(wheelAngle) * Math.min(15 * dt, Math.abs(wheelAngle) * (1 - Math.exp(-4 * dt)));
    wheelAngle -= wheel;
    ritual.turn(coast + wheel, dt);
    if (ritual.advance(dt)) {
      speed *= 0.28;
      momentum *= 0.3;
      wheelAngle *= 0.12;
      ripple(1);
    }
    state.awakening = ritual.awakening;
    state.chargeLevel = ritual.chargeLevel;
    const t = duration * state.awakening;
    const release = 1 - smooth(4.6, duration, t);
    opening = smooth(0, 1.15, t) * release;
    flash = smooth(0, 0.16, t) * (1 - smooth(0.16, 0.84, t));
    bloom = (0.09 * smooth(0, 0.64, t) - 0.05 * smooth(0.64, 1.4, t)) * release;
    host.classList.toggle('aligned', t > 0.85 && t < 5.4);

    const harmonic = smooth(0, 1.4, t) * Math.exp(-2.7 * Math.max(0, t - 4.6)) * release;
    const delta = turn + wheel + coast + (siderealSpeed + speed + 1.12 * harmonic) * dt;
    state.spin += delta;
    state.angularVelocity = dt ? delta / dt : 0;
    counterSpin += state.chargeLevel * dt * 0.34;
    speed *= Math.exp(-3.4 * dt);
    charge *= Math.exp(-2.25 * dt);
    focus += (1 - state.focusRatio - focus) * (1 - Math.exp(-5 * dt));
    state.charge = Math.min(1, charge + focus * 0.35 + opening * 0.8);

    advanceRipples(ripples, state.waves, state, dt);
  }

  function rest() {
    targetPitch = targetYaw = pitch = yaw = pitchVelocity = yawVelocity = 0;
    charge = focus = speed = momentum = draggedAngle = wheelAngle = 0;
    entrance = opening = bloom = flash = elapsed = counterSpin = 0;
    state.spin = state.angularVelocity = state.tiltX = state.tiltY = 0;
    state.charge = state.awakening = state.chargeLevel = 0;
    state.focusRatio = 1;
    state.waves.length = ripples.length = 0;
    ritual = new Ritual();
    drag = cursor = gesture = null;
    lights.fill(0);
    innerLight = 0;
    focused = false;
    host.classList.remove('aligned');
  }

  function paint(dt: number, reduced: boolean) {
    if (!scale) return;
    if (needsMeasure || visible) {
      const rect = canvas.getBoundingClientRect();
      anchorX = rect.left + rect.width / 2 + scrollX;
      anchorY = rect.top + rect.height / 2 + scrollY;
      needsMeasure = false;
    }
    state.originX = anchorX - scrollX;
    state.originY = Math.max(0, anchorY - scrollY);
    state.outerRadius = rim * scale;
    if (reduced) rest();
    else advance(dt);

    const rotation = state.spin;
    dial.orient(pitch, yaw, 0.13, rotation * 0.7);
    sight = rotation * 0.96 - 0.56;
    dial.at(146, sight, tip);
    dial.at(-134, sight, tail);
    state.alidadeAngle = Math.atan2(tip.y, tip.x);
    if (!visible) return;
    inner.orient(pitch, yaw, -0.23, -rotation - counterSpin);
    sky.orient(pitch, yaw);
    const precession = opening * Math.sin(rotation * 1.8);
    orbits[0].plane.orient(
      pitch,
      yaw,
      (72 - 12 * opening) * rad,
      -0.35 + Math.sin(rotation) * 0.15 + precession * 0.24,
    );
    orbits[1].plane.orient(pitch, yaw, (66 - 24 * opening) * rad, 0.5 + rotation + precession * 0.46);
    orbits[2].plane.orient(pitch, yaw, (56 - 21 * opening) * rad, 1.86 - rotation + precession * 0.46);
    draw(dt);
  }

  function palette() {
    blue = style.getPropertyValue('--accent').trim();
    brass = style.getPropertyValue('--accent-warm').trim();
    paper = style.getPropertyValue('--surface-solid').trim();
  }

  function resize() {
    const width = canvas.getBoundingClientRect().width;
    const next = width / 560;
    if (!next) return;
    small = width < 300;
    for (const wave of ripples) {
      wave.radius *= next / wave.scale;
      wave.scale = next;
    }
    scale = next;
    needsMeasure = true;
    const resolution = scale * Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(560 * resolution);
    canvas.height = Math.round(388 * resolution);
    ctx.setTransform(resolution, 0, 0, resolution, canvas.width / 2, canvas.height / 2);
    host.classList.add('ready');
    requestPaint();
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (reduceMotion?.matches || !event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = event;
    gesture = null;
    wheelAngle = momentum = 0;
  }, { signal });
  canvas.addEventListener('pointermove', (event) => {
    if (reduceMotion?.matches || !event.isPrimary || !scale) return;
    const x = event.clientX - state.originX,
      y = event.clientY - state.originY;
    targetYaw = Math.max(-0.27, Math.min(0.27, (x * 0.54) / (560 * scale)));
    targetPitch = Math.max(-0.2, Math.min(0.2, (-y * 0.4) / (388 * scale)));
    if (event.pointerType !== 'touch') cursor = { x: x / scale, y: y / scale };
    if (!drag || event.pointerId !== drag.pointerId) return;

    const dx = event.clientX - drag.clientX,
      dy = event.clientY - drag.clientY;
    const u = x - dx,
      v = y - dy;
    const cross = u * y - v * x;
    if (!gesture) {
      const distance = Math.hypot(dx, dy);
      if (distance < 4) return;
      // Tangential gestures turn around Polaris, including the angle seam.
      // A horizontal swipe across the hub still spins the full instrument.
      const radius = Math.hypot(u, v);
      gesture = radius > 38 * scale && Math.abs(cross) > radius * distance * 0.55 ? 'turn' : 'slide';
      ripple(0.43);
    }
    const dt = Math.max(0.008, (event.timeStamp - drag.timeStamp) / 1000);
    const delta =
      gesture === 'turn' ? Math.atan2(cross, u * x + v * y) : (dx * 2 * Math.PI) / (560 * scale);
    draggedAngle += delta;
    momentum = Math.max(-10, Math.min(10, delta / dt));
    ritual.turn(delta, dt);
    charge = Math.min(1, charge + Math.abs(delta) * 0.46);
    drag = event;
  }, { signal });
  canvas.addEventListener('pointercancel', () => {
    momentum = 0;
    drag = null;
  }, { signal });
  canvas.addEventListener('lostpointercapture', () => {
    drag = null;
  }, { signal });
  canvas.addEventListener('pointerleave', () => {
    targetYaw = targetPitch = 0;
    cursor = null;
  }, { signal });
  canvas.addEventListener('click', () => {
    if (reduceMotion?.matches || gesture) return;
    ritual.click();
    impulse(0.46, 0.55);
  }, { signal });
  canvas.addEventListener(
    'wheel',
    (event) => {
      if (reduceMotion?.matches || event.ctrlKey || !event.deltaY) return;
      const distance = Math.hypot(event.clientX - state.originX, event.clientY - state.originY);
      if (distance > state.outerRadius) return;
      const pixels =
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
      if (event.shiftKey) {
        event.preventDefault();
        if (Math.abs(wheelAngle) < 0.25) ripple(0.4);
        wheelAngle = Math.max(-18, Math.min(18, wheelAngle + pixels * 0.013));
        charge = Math.min(1, charge + Math.abs(pixels) / 400);
      } else {
        // Keep ordinary vertical wheel scrolling completely free while lending a subtle whirl.
        speed = Math.max(-4, Math.min(4, speed + Math.sign(pixels) * Math.min(0.45, Math.abs(pixels) * 0.002)));
      }
    },
    { passive: false, signal },
  );

  function tick() {
    clock.textContent = 'LST ' + siderealTime(new Date());
  }
  tick();
  const interval = setInterval(tick, 1000);
  palette();
  resize();
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    needsMeasure = true;
    requestPaint();
  });
  visibility.observe(canvas);
  window.addEventListener('atlas:sky', () => {
    absorb({ type: 'sky' });
    palette();
    requestPaint();
  }, { signal });
  connectCircle(paint, absorb);
  document.addEventListener('astro:before-swap', () => {
    clearInterval(interval);
    sizes.disconnect();
    visibility.disconnect();
    controller.abort();
    disconnectCircle();
  }, { once: true });
}

document.addEventListener('astro:page-load', () => {
  const canvas = document.querySelector<HTMLCanvasElement>('.astrolabe-canvas');
  const ctx = canvas?.getContext('2d');
  if (canvas && ctx) mount(canvas, ctx);
});
