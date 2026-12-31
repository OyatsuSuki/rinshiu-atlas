import { deepStar, deepen } from '../lib/crossing';
import { DEFAULT_LATITUDE, longitudeFromClock, skyPhaseAt } from '../lib/sky';
import { activated } from './activated';

const root = document.documentElement;
const modes = document.querySelectorAll<HTMLInputElement>('input[name="sky"]');
const home = document.querySelector<HTMLAnchorElement>('.wordmark a:first-child');
const bridge = document.querySelectorAll<HTMLAnchorElement>('a[href^="https://rinshiu.com/"]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let memoryChoice: string | null = null;
let turn = 0;
let reset = 0;
/** How long the stars take to leave the chart. The styles use the same time. */
const DEPARTURE = 620;
let pressed = 0, crossing = 0;

function syncLinks(choice: string | null) {
  for (const link of bridge) {
    if (link.pathname === '/' && root.lang !== 'zh') link.pathname = root.lang === 'ja' ? '/ja/' : '/en/';
    if (!link.hash || link.hash.startsWith('#sky=')) link.hash = choice ? `sky=${choice}` : '';
  }
}

function paint(mode: string, animate = true) {
  const now = new Date();
  root.dataset.skyMode = mode;
  const phase = mode === 'auto' ? skyPhaseAt(now.getTime(), DEFAULT_LATITUDE, longitudeFromClock(now.getFullYear())) : mode;
  const seq = ++turn;
  if (root.dataset.sky === phase) {
    delete root.dataset.turning;
    return;
  }
  const apply = () => {
    if (seq !== turn) return;
    root.dataset.sky = phase;
    dispatchEvent(new Event('rinshiu:sky-change'));
  };
  if (!(animate && document.startViewTransition) || document.hidden || reduced.matches) {
    delete root.dataset.turning;
    apply();
    return;
  }
  root.dataset.turning = '';
  const transition = document.startViewTransition(apply);
  transition.ready.catch(() => {});
  transition.finished.then(() => {
    if (seq === turn) delete root.dataset.turning;
  });
}

function selectSky(choice: string | null, animate: boolean) {
  const selected = [...modes].find((input) => input.value === choice);
  memoryChoice = selected?.value ?? null;
  const mode = memoryChoice ?? 'auto';
  for (const input of modes) input.checked = input.value === mode;
  syncLinks(memoryChoice);
  paint(mode, animate);
}

function saveSky(mode: string) {
  try {
    localStorage.setItem('rinshiu:sky', mode);
  } catch {
    // The choice still holds for this page.
  }
}

function resetDeparture() {
  clearTimeout(reset);
  clearTimeout(crossing);
  crossing = 0;
  delete root.dataset.leaving;
}

function plain(event: MouseEvent) {
  return !(event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey);
}

function depart(event: MouseEvent) {
  if (!plain(event) || reduced.matches) return resetDeparture();
  clearTimeout(reset);
  if (!root.hasAttribute('data-leaving')) {
    pressed = performance.now();
    deepen(deepStar);
    root.dataset.leaving = '';
  }
  reset = window.setTimeout(resetDeparture, 6000);
  if (event.type !== 'click' || !home) return;
  // The other site begins where the stars have gone, so wait for them.
  event.preventDefault();
  crossing ||= window.setTimeout(() => location.assign(home.href), Math.max(0, pressed + DEPARTURE - performance.now()));
}

home?.addEventListener('pointerdown', (event) => {
  if (event.isPrimary) depart(event);
});
home?.addEventListener('click', depart);
addEventListener('pointercancel', resetDeparture);
addEventListener('dragend', resetDeparture);
addEventListener('pointerup', () => {
  if (root.hasAttribute('data-leaving') && !crossing) {
    clearTimeout(reset);
    reset = window.setTimeout(resetDeparture, 0);
  }
});

const navigation = (window as Window & { navigation?: {
  currentEntry: NavigationHistoryEntry | null;
  entries(): NavigationHistoryEntry[];
  back(): unknown;
} }).navigation;
const back = document.querySelector<HTMLAnchorElement>('.band-back');
function canReturn(link: HTMLAnchorElement) {
  if (!navigation?.currentEntry) return false;
  const previous = navigation.entries()[navigation.currentEntry.index - 1]?.url;
  if (!previous) return false;
  const url = new URL(previous);
  return url.origin === location.origin && url.pathname === link.pathname && !url.search;
}
back?.addEventListener('click', (event) => {
  if (!(plain(event) && canReturn(back))) return;
  event.preventDefault();
  navigation?.back();
});

function resync() {
  resetDeparture();
  if (back) back.toggleAttribute('data-returns', canReturn(back));
  const carried = location.hash.match(/^#sky=(auto|dawn|daylight|twilight|midnight)$/)?.[1];
  if (carried) {
    saveSky(carried);
    history.replaceState(history.state, '', location.pathname + location.search);
  }
  let choice = carried ?? null;
  try {
    choice ??= localStorage.getItem('rinshiu:sky');
  } catch {
    choice = memoryChoice;
  }
  selectSky(choice, false);
}

void activated.then(resync);
addEventListener('pageshow', (event) => {
  if (event.persisted) resync();
  else resetDeparture();
});
for (const input of modes) {
  input.addEventListener('change', () => {
    saveSky(input.value);
    selectSky(input.value, true);
  });
}
setInterval(() => { if (root.dataset.skyMode === 'auto') paint('auto'); }, 60_000);
addEventListener('storage', (event) => {
  if (event.key === 'rinshiu:sky' || event.key === null) selectSky(event.newValue, true);
});

// Changing the language keeps the search and filters.
for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-keep-query]')) {
  const sync = () => { link.search = location.search; };
  for (const event of ['pointerenter', 'focus', 'click']) link.addEventListener(event, sync);
}
