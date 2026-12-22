import {
  DEFAULT_FILTER_STATE, classifyEmptyState, countActiveFacetSelections, evaluateCatalog, type FacetCounts, type ScoredEntry,
  parseFilterStateFromSearch, serializeFilterStateToSearch, type SearchableEntry,
} from '../lib/filter-engine';
import type { Locale } from '../lib/i18n';
import { LARGEST, starCounts, starSize } from '../lib/star-chart';
import type { AccessTier } from '../lib/schema';

// Every entry is already in the page. Filtering shows, hides and reorders them.
const root = document.getElementById('catalog')!;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const text = JSON.parse(root.dataset.strings!) as Record<'itemsCount' | 'apply' | 'clearAll' | 'chipRemove' | 'failed' | 'abbreviation' | 'alias', string>;
const locale = document.documentElement.lang as Locale;
const DIMENSIONS = ['kind', 'languages', 'subjects', 'capabilities', 'access'] as const;

const list = $('entries');
const query = $<HTMLInputElement>('query');
const sort = $<HTMLSelectElement>('sort');
const previews = $<HTMLInputElement>('previews');
const boxes = [...root.querySelectorAll<HTMLInputElement>('.facet input')];
const stars = [...document.querySelectorAll<HTMLAnchorElement>('.chart a, .meridians a')];
const rows = new Map([...list.querySelectorAll<HTMLElement>('.entry')].map((row) => [row.dataset.id!, row]));

const words = (value?: string) => (value ? value.split(' ') : []);
let entries: SearchableEntry[] = [...rows.values()].map((row) => ({
  id: row.dataset.id!,
  catalogNo: row.dataset.no ? Number(row.dataset.no) : undefined,
  title: row.querySelector('h2')!.textContent!,
  titleLang: '', localizedTitle: {}, abbreviations: [], aliases: [], summary: {}, notes: {}, domains: [], tagText: '',
  access: row.dataset.access as AccessTier,
  kind: words(row.dataset.kind), languages: words(row.dataset.languages),
  subjects: words(row.dataset.subjects), capabilities: words(row.dataset.capabilities),
}));

// The words to search in are a larger file. It is fetched when somebody searches.
let index: Promise<void> | undefined;
let indexed = false;
const loadIndex = () => (index ??= fetch('/search-index.json', { signal: AbortSignal.timeout(15_000) }).then(async (res) => {
  if (!res.ok) throw new Error(String(res.status));
  const { entries: full } = (await res.json()) as { entries: SearchableEntry[] };
  entries = full.filter((entry) => rows.has(entry.id));
  indexed = true;
}).catch((error: unknown) => {
  index = undefined;
  throw error;
}));

let state = parseFilterStateFromSearch(location.search);

const chips = new Map<string, HTMLButtonElement>();
const chipList = $('chips');

function chip(key: string, label: string, remove: () => void) {
  const existing = chips.get(key);
  if (existing) return existing;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (key !== 'clear') button.ariaLabel = text.chipRemove.replace('{label}', label);
  button.addEventListener('click', async () => {
    const next = button.nextElementSibling as HTMLElement | null;
    const previous = button.previousElementSibling as HTMLElement | null;
    remove();
    await commit();
    const target = next?.isConnected && next !== chips.get('clear') ? next : previous;
    (target?.isConnected ? target : $('results')).focus({ preventScroll: true });
  });
  chips.set(key, button);
  return button;
}

function clearFacets() {
  for (const name of DIMENSIONS) state[name] = [];
}

function renderFacets(counts: FacetCounts) {
  const chosen = new Set<HTMLButtonElement>();
  for (const box of boxes) {
    const name = box.name as (typeof DIMENSIONS)[number];
    const n = counts[name][box.value] ?? 0;
    const number = box.parentElement!.querySelector('data')!;
    if (number.value !== String(n)) number.value = number.textContent = String(n);
    box.checked = state[name].includes(box.value);
    box.closest('li')!.toggleAttribute('data-empty', n === 0 && !box.checked);
    if (box.checked) {
      chosen.add(chip(`${name}:${box.value}`, box.nextElementSibling!.textContent!, () => {
        state[name] = state[name].filter((id) => id !== box.value);
      }));
      box.closest('details')!.open = true;
    }
  }
  if (chosen.size) chosen.add(chip('clear', text.clearAll, clearFacets));
  for (const [key, button] of chips) {
    if (chosen.has(button)) continue;
    button.remove();
    chips.delete(key);
  }
  let cursor = chipList.firstElementChild;
  for (const button of chosen) {
    if (button !== cursor) chipList.insertBefore(button, cursor);
    cursor = button.nextElementSibling;
  }
}

const chart = document.querySelector('.chart');
const note = document.getElementById('chart-note');
const cells = stars.filter((star) => star.dataset.label);
let hoveredStar: HTMLAnchorElement | null = null;
let lastChartQuery: string | null = null;

function drawChart(found: SearchableEntry[]) {
  if (!chart || state.query === lastChartQuery) return;
  lastChartQuery = state.query;
  const { count: cellCount, most } = starCounts(found);
  for (const star of cells) {
    const count = cellCount(star.dataset.kind!, star.dataset.language!);
    star.style.setProperty('--s', (starSize(count, most) / LARGEST).toFixed(3));
    star.toggleAttribute('data-none', count === 0);
    if (!count && hoveredStar === star) hoveredStar = null;
    star.tabIndex = count === 0 ? -1 : 0;
    star.ariaLabel = star.dataset.label!.replace('{n}', String(count));
  }
}

function describeChart(star?: HTMLAnchorElement) {
  if (!note) return;
  const reading = note.lastElementChild!;
  note.toggleAttribute('data-reading', Boolean(star || state.query));
  if (star) reading.textContent = star.ariaLabel;
  else if (state.query) {
    const link = reading.querySelector('a') ?? document.createElement('a');
    link.href = '#results';
    link.textContent = $('apply').textContent;
    if (!link.isConnected) reading.replaceChildren(link);
  }
}

function aim(el: HTMLAnchorElement | null) {
  if (!chart) return;
  const pointed = el ?? cells.find((star) => star.matches(':focus-visible:not([data-none])'));
  const target = pointed ?? cells.find((star) => star.hasAttribute('aria-current'));
  const aimingAtName = Boolean(target && !target.dataset.label);
  chart.toggleAttribute('data-aim', aimingAtName);
  for (const link of stars) {
    const { kind, language, label } = link.dataset;
    const shared = (kind && kind === target?.dataset.kind) || (language && language === target?.dataset.language);
    const isCell = Boolean(label);
    link.toggleAttribute('data-lit', Boolean(shared) && isCell === aimingAtName);
  }
  describeChart(pointed?.dataset.label ? pointed : undefined);
}

function renderRows(results: ScoredEntry[], shown: Set<string>) {
  for (const [id, row] of rows) row.hidden = !shown.has(id);
  let cursor = list.firstElementChild;
  for (const { entry, matchReason } of results) {
    const row = rows.get(entry.id)!;
    while (cursor?.hasAttribute('hidden')) cursor = cursor.nextElementSibling;
    if (row !== cursor) list.insertBefore(row, cursor);
    cursor = row.nextElementSibling;

    const previous = row.querySelector('.entry-why');
    if (!matchReason) {
      previous?.remove();
      continue;
    }
    const reason = `${text[matchReason.type]} ${matchReason.value}`;
    if (previous?.textContent === reason) continue;
    const why = previous ?? document.createElement('span');
    why.className = 'entry-why';
    why.textContent = reason;
    if (!previous) row.querySelector('.entry-facts')!.append(why);
  }
}

let previewsStarted = false;
function startPreviews() {
  previewsStarted = true;
  const reveal = ({ target }: Event) => {
    if (target instanceof HTMLImageElement) delete target.dataset.waiting;
  };
  list.addEventListener('load', reveal, true);
  list.addEventListener('error', reveal, true);
  for (const image of list.querySelectorAll('img')) {
    if (!image.complete) image.dataset.waiting = '';
  }
}

function updateFacets(counts: FacetCounts) {
  const glide = root.hasAttribute('data-live') && !reducedMotion.matches &&
    Boolean(chips.size) !== Boolean(countActiveFacetSelections(state));
  const before = glide ? list.getBoundingClientRect().top : 0;
  renderFacets(counts);
  if (glide) {
    const offset = before - list.getBoundingClientRect().top;
    if (offset) list.animate([{ translate: `0 ${offset}px` }, { translate: '0 0' }], {
      duration: 180, easing: getComputedStyle(list).getPropertyValue('--ease'),
    });
  }
}

function render() {
  const { openResults, matchedOpenIds, facetCounts, queryMatchedOpen } = evaluateCatalog(entries, state, locale);
  renderRows(openResults, matchedOpenIds);
  $('count').textContent = text.itemsCount.replace('{n}', String(openResults.length));
  $('apply').textContent = text.apply.replace('{n}', String(openResults.length));
  updateFacets(facetCounts);

  const only = (values: string[], id?: string) => (id ? values.length === 1 && values[0] === id : values.length === 0);
  for (const star of stars) {
    if (only(state.kind, star.dataset.kind) && only(state.languages, star.dataset.language)) star.setAttribute('aria-current', 'true');
    else star.removeAttribute('aria-current');
  }

  const empty = classifyEmptyState(state, openResults.length);
  $('empty').hidden = empty === 'none';
  for (const block of $('empty').querySelectorAll<HTMLElement>('[data-empty]')) {
    block.hidden = block.dataset.empty !== empty;
  }
  const recommend = $<HTMLAnchorElement>('recommend');
  recommend.search = state.query ? `?${new URLSearchParams({ q: state.query })}` : '';
  sort.value = state.sort === 'alpha' ? 'alpha' : 'catalogNo';
  previews.checked = state.view === 'cards';
  if (previews.checked && !previewsStarted) startPreviews();
  root.dataset.view = state.view;
  drawChart(queryMatchedOpen);
  aim(hoveredStar);
}

let updateSeq = 0;
async function update() {
  const seq = ++updateSeq;
  $('erase').hidden = !query.value;
  if (state.query && !indexed) {
    try {
      await loadIndex();
      if (seq !== updateSeq) return;
    } catch {
      if (seq !== updateSeq) return;
      $('count').textContent = text.failed;
      return;
    }
  }
  render();
}

function commit() {
  history.replaceState(history.state, '', location.pathname + serializeFilterStateToSearch(state) + location.hash);
  return update();
}

query.value = state.query;
query.addEventListener('focus', () => { loadIndex().catch(() => {}); }, { once: true });
let pause = 0;
query.addEventListener('input', (e) => {
  $('erase').hidden = !query.value;
  if ((e as InputEvent).isComposing) return;
  clearTimeout(pause);
  pause = window.setTimeout(() => { state.query = query.value.trim(); commit(); }, 120);
});
query.addEventListener('compositionend', () => { state.query = query.value.trim(); commit(); });
query.form!.addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(pause);
  state.query = query.value.trim();
  commit();
  $('results').scrollIntoView({ block: 'start' });
});
$('erase').addEventListener('click', () => {
  clearTimeout(pause);
  query.value = state.query = '';
  commit();
  query.focus();
});
for (const box of boxes) {
  box.addEventListener('change', () => {
    const name = box.name as (typeof DIMENSIONS)[number];
    state[name] = box.checked ? [...state[name], box.value] : state[name].filter((id) => id !== box.value);
    commit();
  });
}
sort.addEventListener('change', () => { state.sort = sort.value === 'alpha' ? 'alpha' : 'catalogNo'; commit(); });
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let switchSeq = 0;
const named = new Map<HTMLElement, HTMLElement>();

function clearTitles() {
  for (const [row, title] of named) {
    row.style.contentVisibility = '';
    title.style.viewTransitionClass = '';
    title.style.viewTransitionName = '';
  }
  named.clear();
}

function nameTitles() {
  clearTitles();
  for (const row of rows.values()) {
    if (row.hidden) continue;
    const { top, bottom } = row.getBoundingClientRect();
    if (bottom <= 0 || top >= innerHeight) continue;
    const title = row.querySelector('h2')!;
    const rect = title.getBoundingClientRect();
    if (rect.bottom > 0 && rect.top < innerHeight) named.set(row, title);
  }
  for (const [row, title] of named) {
    row.style.contentVisibility = 'visible';
    title.style.viewTransitionClass = 'entry';
    title.style.viewTransitionName = `t${row.dataset.no || row.dataset.id}`;
  }
}

function releaseSwitch() {
  if (!document.documentElement.hasAttribute('data-switching')) return;
  ++switchSeq;
  clearTitles();
  delete document.documentElement.dataset.switching;
}

addEventListener('pageswap', releaseSwitch, { capture: true });
addEventListener('rinshiu:before-carry', releaseSwitch);

previews.addEventListener('change', () => {
  state.view = previews.checked ? 'cards' : 'ledger';
  const html = document.documentElement;
  const seq = ++switchSeq;
  if (!document.startViewTransition || reducedMotion.matches || document.hidden || (state.query && !indexed)) {
    clearTitles();
    delete html.dataset.switching;
    void commit();
    return;
  }
  html.dataset.switching = '';
  nameTitles();
  const transition = document.startViewTransition(() => {
    if (seq !== switchSeq) return;
    void commit();
    nameTitles();
  });
  transition.ready.catch(() => {});
  transition.finished.then(() => {
    if (seq !== switchSeq) return;
    clearTitles();
    delete html.dataset.switching;
  });
});

function plainClick(event: MouseEvent) {
  return !event.button && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

$('empty-clear').addEventListener('click', async () => {
  clearFacets();
  await commit();
  $('results').focus({ preventScroll: true });
});
const filters = $('filters');
filters.addEventListener('submit', (e) => e.preventDefault());
matchMedia('(max-width: 1080px)').addEventListener('change', ({ matches }) => {
  if (!matches && filters.matches(':popover-open')) filters.hidePopover();
});

// Stars. A second click on the same star clears it.
for (const star of stars) {
  star.addEventListener('click', (e) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    const again = star.hasAttribute('aria-current');
    clearFacets();
    if (!again) {
      state.kind = star.dataset.kind ? [star.dataset.kind] : [];
      state.languages = star.dataset.language ? [star.dataset.language] : [];
    }
    commit();
    if (!again) $('results').scrollIntoView({ block: 'start', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  });
  star.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch' || star.hasAttribute('data-none')) return;
    hoveredStar = star;
    aim(star);
  });
  star.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'touch' || hoveredStar !== star) return;
    hoveredStar = null;
    aim(null);
  });
  star.addEventListener('focus', () => { if (star.matches(':focus-visible')) aim(star); });
  star.addEventListener('blur', () => aim(hoveredStar));
}

addEventListener('popstate', () => {
  clearTimeout(pause);
  state = parseFilterStateFromSearch(location.search);
  query.value = state.query;
  void update();
});
if (countActiveFacetSelections(state) || state.query || state.sort !== DEFAULT_FILTER_STATE.sort || state.view !== DEFAULT_FILTER_STATE.view) void update();
requestAnimationFrame(() => { root.dataset.live = ''; });
