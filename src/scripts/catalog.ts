import {
  DEFAULT_FILTER_STATE, classifyEmptyState, computeFacetCounts, countActiveFacetSelections, filterCatalogEntries,
  parseFilterStateFromSearch, serializeFilterStateToSearch, type SearchableEntry,
} from '../lib/filter-engine';
import type { Locale } from '../lib/i18n';
import { starSize } from '../lib/star-chart';
import type { AccessTier } from '../lib/schema';

// Every entry is already in the page. Filtering shows, hides and reorders them.
const root = document.getElementById('catalog')!;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const text = JSON.parse(root.dataset.strings!) as Record<'itemsCount' | 'apply' | 'clearAll' | 'failed' | 'abbreviation' | 'alias', string>;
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
const loadIndex = () => (index ??= fetch('/search-index.json').then(async (res) => {
  if (!res.ok) throw new Error(String(res.status));
  const { entries: full } = (await res.json()) as { entries: SearchableEntry[] };
  entries = full.filter((entry) => rows.has(entry.id));
  indexed = true;
}).catch((error: unknown) => {
  index = undefined;
  throw error;
}));

let state = parseFilterStateFromSearch(location.search);

function chip(label: string, remove: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => { remove(); commit(); query.focus({ preventScroll: true }); });
  return button;
}

function clearFacets() {
  for (const name of DIMENSIONS) state[name] = [];
}

// The chart shows where the entries that match the words are. The largest star stays the largest.
const note = document.getElementById('chart-note');
const cells = stars.filter((star) => star.dataset.label);

function drawChart() {
  if (!note) return;
  const found = filterCatalogEntries(entries, { ...DEFAULT_FILTER_STATE, query: state.query }, locale).openResults;
  const counts = cells.map(({ dataset }) =>
    found.filter(({ entry }) => entry.kind.includes(dataset.kind!) && entry.languages.includes(dataset.language!)).length);
  const most = Math.max(1, ...counts);
  cells.forEach((star, i) => {
    star.style.setProperty('--d', `${starSize(counts[i], most)}px`);
    star.toggleAttribute('data-none', counts[i] === 0);
    star.tabIndex = counts[i] === 0 ? -1 : 0;
    star.ariaLabel = star.dataset.label!.replace('{n}', String(counts[i]));
  });
  describeChart();
}

function describeChart() {
  if (!note) return;
  if (!state.query) {
    note.textContent = note.dataset.default!;
    return;
  }
  const link = document.createElement('a');
  link.href = '#results';
  link.textContent = $('apply').textContent;
  note.replaceChildren(link);
}

function render() {
  const { openResults } = filterCatalogEntries(entries, state, locale);
  const shown = new Set(openResults.map(({ entry }) => entry.id));
  for (const [id, row] of rows) row.hidden = !shown.has(id);
  for (const { entry, matchReason } of openResults) {
    const row = rows.get(entry.id)!;
    row.querySelector('.entry-why')?.remove();
    if (matchReason) {
      const why = document.createElement('span');
      why.className = 'entry-why';
      why.textContent = `${text[matchReason.type]} ${matchReason.value}`;
      row.querySelector('.entry-facts')!.append(why);
    }
    list.append(row);
  }

  $('count').textContent = text.itemsCount.replace('{n}', String(openResults.length));
  $('apply').textContent = text.apply.replace('{n}', String(openResults.length));
  const counts = computeFacetCounts(entries, state, locale);
  const chosen: HTMLButtonElement[] = [];
  for (const box of boxes) {
    const name = box.name as (typeof DIMENSIONS)[number];
    const n = counts[name][box.value] ?? 0;
    const number = box.parentElement!.querySelector('data')!;
    number.value = number.textContent = String(n);
    box.checked = state[name].includes(box.value);
    box.closest('li')!.toggleAttribute('data-empty', n === 0 && !box.checked);
    if (box.checked) {
      chosen.push(chip(box.nextElementSibling!.textContent!, () => { state[name] = state[name].filter((id) => id !== box.value); }));
      box.closest('details')!.open = true;
    }
  }
  if (chosen.length) chosen.push(chip(text.clearAll, clearFacets));
  $('chips').replaceChildren(...chosen);

  const only = (values: string[], id?: string) => (id ? values.length === 1 && values[0] === id : values.length === 0);
  for (const star of stars) {
    if (only(state.kind, star.dataset.kind) && only(state.languages, star.dataset.language)) star.setAttribute('aria-current', 'true');
    else star.removeAttribute('aria-current');
  }

  const empty = classifyEmptyState(state, openResults.length);
  $('empty').hidden = empty === 'none';
  for (const block of document.querySelectorAll<HTMLElement>('[data-empty]')) {
    if (block.parentElement === $('empty')) block.hidden = block.dataset.empty !== empty;
  }
  const recommend = $<HTMLAnchorElement>('recommend');
  recommend.search = state.query ? `?${new URLSearchParams({ q: state.query })}` : '';
  $('erase').hidden = !query.value;
  sort.value = state.sort === 'alpha' ? 'alpha' : 'catalogNo';
  previews.checked = state.view === 'cards';
  root.dataset.view = state.view;
  drawChart();
}

async function update() {
  if (state.query && !indexed) {
    try {
      await loadIndex();
    } catch {
      $('count').textContent = text.failed;
      return;
    }
  }
  render();
}

function commit() {
  history.replaceState(history.state, '', location.pathname + serializeFilterStateToSearch(state) + location.hash);
  void update();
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
previews.addEventListener('change', () => { state.view = previews.checked ? 'cards' : 'ledger'; commit(); });
$('empty-clear').addEventListener('click', () => { clearFacets(); commit(); });
$('filters').addEventListener('submit', (e) => e.preventDefault());

// Stars. A second click on the same star clears it.
for (const star of stars) {
  star.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const again = star.hasAttribute('aria-current');
    clearFacets();
    if (!again) {
      state.kind = star.dataset.kind ? [star.dataset.kind] : [];
      state.languages = star.dataset.language ? [star.dataset.language] : [];
    }
    commit();
    if (!again) $('results').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  if (!note || !star.dataset.label) continue;
  const name = () => { note.textContent = star.ariaLabel; };
  star.addEventListener('pointerenter', name);
  star.addEventListener('pointerleave', describeChart);
  star.addEventListener('focus', name);
  star.addEventListener('blur', describeChart);
}

addEventListener('popstate', () => {
  state = parseFilterStateFromSearch(location.search);
  query.value = state.query;
  void update();
});
if (countActiveFacetSelections(state) || state.query || state.sort !== DEFAULT_FILTER_STATE.sort || state.view !== DEFAULT_FILTER_STATE.view) void update();
