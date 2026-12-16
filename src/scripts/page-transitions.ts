import { stripLocalePrefix } from '../lib/i18n';
import {
  emitSkyWave,
  isCircleConnected,
  nudgeMagicCircle,
  reduceMotion,
  setTransitMomentum,
} from './celestial-resonance';

function route(from: URL, to: URL) {
  const a = stripLocalePrefix(from.pathname);
  const b = stripLocalePrefix(to.pathname);
  if (a.basePath === b.basePath && a.locale !== b.locale) return 'locale';
  if (b.basePath.startsWith('/item/')) return 'record';
  if (b.basePath === '/' || b.basePath.startsWith('/topic/')) return 'dial';
  return 'chamber';
}

const beats = {
  record: { exit: 150, enter: 230, wave: 0.58, start: 1.18, lock: 1, end: 0.94, turn: 24, light: 1 },
  dial: { exit: 150, enter: 250, wave: 0.72, start: 0.86, lock: 1.08, end: 1.2, turn: 32, light: 1 },
  locale: { exit: 96, enter: 164, wave: 0.32, start: 0.91, lock: 0.94, end: 0.98, turn: 9, light: 0.5 },
  chamber: {
    exit: 155,
    enter: 255,
    wave: 0.44,
    start: 0.96,
    lock: 1,
    end: 1.04,
    turn: 14,
    light: 0.84,
  },
};
const seal = document.querySelector<HTMLElement>('.conjuration-seal')!;
const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
type Route = keyof typeof beats;
let current: { signal: AbortSignal; kind: Route; start: number } | undefined;
let timer = 0;
let animations: Animation[] = [];

function cancelAnimations() {
  for (const animation of animations) animation.cancel();
  animations = [];
}

function settle() {
  clearTimeout(timer);
  current?.signal.removeEventListener('abort', settle);
  current = undefined;
  cancelAnimations();
  seal.dataset.state = 'idle';
  delete seal.dataset.route;
}

function play(kind: Route, exit: boolean, duration: number) {
  const { start, lock, end, turn, light } = beats[kind];
  const main = document.querySelector('main')!;
  const locale = kind === 'locale';
  const chamber = kind === 'chamber';
  const options: KeyframeAnimationOptions = {
    duration,
    easing: exit ? 'cubic-bezier(.38, 0, .24, 1)' : ease,
    fill: 'both',
  };
  function animate(el: Element, frames: Keyframe[]) {
    animations.push(el.animate(frames, options));
  }
  seal.dataset.route = kind;
  seal.dataset.state = exit ? 'exit' : 'enter';
  const hidden = {
    opacity: locale ? 0.45 : 0,
    transform: locale ? 'none' : chamber ? 'translateY(-6px)' : 'scale(.988)',
  };
  const landed = { opacity: 1, transform: 'none' };
  const incoming = {
    opacity: locale ? 0.45 : 0,
    transform: locale ? 'none' : kind === 'dial' ? 'translateY(5px)' : 'translateY(10px)',
  };
  animate(main, exit ? [landed, hidden] : [incoming, landed]);
  const locked = { opacity: light, transform: `scale(${lock})` };
  animate(
    seal,
    exit
      ? [{ opacity: 0, transform: `scale(${start})` }, locked]
      : [locked, { opacity: 0, transform: `scale(${end})` }],
  );

  function rotate(selector: string, angle: number) {
    const a = exit ? -angle : 0;
    const b = exit ? 0 : angle * (kind === 'dial' ? 1.25 : 0.4);
    animate(seal.querySelector(selector)!, [
      { transform: `rotate(${a}deg)` },
      { transform: `rotate(${b}deg)` },
    ]);
  }
  rotate('.limb', turn / 2);
  rotate('.triangles', turn);
  rotate('.octagram', -turn);
  if (locale) rotate('.meridian', 68);
  const pulse = [{ transform: 'scale(.72)' }, { transform: chamber ? 'scale(1.26)' : 'scale(1)' }];
  animate(seal.querySelector('.seal-core')!, exit ? pulse : pulse.reverse());
}

document.addEventListener('astro:before-preparation', (event) => {
  settle();
  setTransitMomentum(0);
  if (reduceMotion?.matches || event.defaultPrevented) return;
  const kind = route(event.from, event.to);
  current = { signal: event.signal, kind, start: performance.now() };
  event.signal.addEventListener('abort', settle, { once: true });
  timer = window.setTimeout(settle, 1600);
  if (kind === 'record' && isCircleConnected()) {
    nudgeMagicCircle({ type: 'transit', direction: 1 });
  }
  play(kind, true, beats[kind].exit);
  const originalLoader = event.loader;
  const minExitBeat = new Promise((resolve) => setTimeout(resolve, beats[kind].exit));
  event.loader = async () => {
    try {
      await Promise.all([originalLoader(), minExitBeat]);
    } catch {
      // Let ClientRouter fall back to an ordinary navigation on load failure.
      event.preventDefault();
    }
    if (event.defaultPrevented && current?.signal === event.signal) settle();
  };
  queueMicrotask(() => {
    if (event.defaultPrevented && current?.signal === event.signal) settle();
  });
});

document.addEventListener('astro:before-swap', (event) => {
  // Skip the browser's static snapshots. The live canvas paints through the swap.
  // A deliberate skip rejects the native ready promise with AbortError.
  event.viewTransition.ready.catch((error) => {
    if (error.name !== 'AbortError') throw error;
  });
  event.viewTransition.skipTransition();
  if (event.signal !== current?.signal || reduceMotion?.matches) return;
  current.kind = route(event.from, event.to);
  if (current.kind === 'dial') setTransitMomentum(1.45);
});

document.addEventListener('astro:after-swap', () => {
  if (!current || reduceMotion?.matches) return;
  const { kind, start } = current;
  // Include parsing and swap time in the beat, retaining a short release even
  // if the destination had to be fetched over a slow connection.
  const remaining = (kind === 'locale' ? 260 : 440) - (performance.now() - start);
  const duration = Math.min(beats[kind].enter, Math.max(kind === 'locale' ? 110 : 185, remaining));
  cancelAnimations();
  play(kind, false, duration);
  emitSkyWave(innerWidth / 2, innerHeight / 2, beats[kind].wave);
  clearTimeout(timer);
  timer = window.setTimeout(settle, duration + 20);
});

reduceMotion?.addEventListener('change', settle);
window.addEventListener('pagehide', settle);

document.addEventListener(
  'astro:page-load',
  () => {
    if (reduceMotion?.matches || stripLocalePrefix(location.pathname).basePath !== '/') return;
    try {
      if (sessionStorage.getItem('atlas:entered') === '1') return;
      sessionStorage.setItem('atlas:entered', '1');
    } catch {
      return;
    }
    const main = document.querySelector('main')!;
    main.classList.add('observatory-entrance');
    // Let every page-load handler, including the new dial, bind before the impulse.
    queueMicrotask(() => nudgeMagicCircle({ type: 'entrance' }));
    window.setTimeout(() => main.classList.remove('observatory-entrance'), 600);
  },
  { once: true },
);
