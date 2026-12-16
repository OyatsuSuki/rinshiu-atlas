import { UI_DICT, localizePath, type Locale } from '../lib/i18n';
import { dimensions, type Dimension } from '../lib/facets';
import { bindMenu, dismiss, reveal, settle } from './disclosures';
import { trackCards } from './catalog-motion';
import { nudgeMagicCircle } from './celestial-resonance';
import {
  filterCatalogEntries,
  findHighlightRange,
  computeFacetCounts,
  classifyEmptyState,
  normalizeForSearch,
  parseFilterStateFromSearch,
  serializeFilterStateToSearch,
  countActiveFacetSelections,
  type FilterState,
  type SearchableEntry,
  type ScoredEntry,
} from '../lib/filter-engine';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const all = <T extends HTMLElement = HTMLElement>(s: string) =>
  Array.from(document.querySelectorAll<T>(s));
const locale = document.documentElement.lang as Locale,
  t = UI_DICT[locale];
const root = $('#explorer'),
  entries: SearchableEntry[] = JSON.parse(root.dataset.entries!);
const query = $<HTMLInputElement>('#query'),
  erase = $('#erase'),
  shortcut = $('kbd'),
  sortMenu = $<HTMLDetailsElement>('#sort-menu'),
  sortOptions = all<HTMLInputElement>('[name="sort-mode"]'),
  filterToggle = $<HTMLButtonElement>('#filter-toggle'),
  badge = $('#filter-toggle span'),
  dock = $('#dock'),
  matrix = $('#matrix'),
  matrixHome = matrix.parentElement!,
  tokenClose = $<HTMLTemplateElement>('#token-close');
const rows = new Map(all('[data-entry]').map((row) => [row.dataset.entry!, row]));
const stagger = trackCards(root, rows.values());
const options = all<HTMLInputElement>('#matrix [type=checkbox]');
const dialog = $<HTMLDialogElement>('dialog'),
  mobile = matchMedia('(width < 960px)');
const community = 'community-channel';
let state = parseFilterStateFromSearch(location.search),
  draft: FilterState | null = null;
if (root.dataset.topic) state.subjects = [];
if (!entries.some((i) => i.access === community)) state.includeCommunity = false;
state.access = state.access.filter((a) => a !== community);
query.value = state.query;
const openTotal = entries.filter((entry) => entry.access !== community).length;
let matched = openTotal;
function resonateResults(count: number, filters: FilterState) {
  const total = filters.includeCommunity ? entries.length : openTotal;
  nudgeMagicCircle({ type: 'results', focusRatio: total ? count / total : 1 });
}
function clear(s: FilterState) {
  for (const k of dimensions) s[k] = [];
  s.includeCommunity = false;
}
function select(s: FilterState, k: Dimension, id: string, on: boolean) {
  if (k === 'access' && id === community) s.includeCommunity = on;
  else s[k] = on ? [...new Set([...s[k], id])] : s[k].filter((v) => v !== id);
}
const bar = $('#tokens');
const chips = new Map<string, HTMLButtonElement>();
function tokens() {
  const current = new Set<string>();
  function chip(key: string, label: string, action: () => void) {
    current.add(key);
    const existing = chips.get(key);
    if (existing) {
      existing.inert = false;
      return;
    }
    const b = document.createElement('button');
    b.textContent = label;
    if (key !== 'reset') {
      b.className = 'atlas-filter-token';
      b.append(tokenClose.content.cloneNode(true));
    }
    b.onclick = action;
    bar.insertBefore(b, chips.get('reset') ?? null);
    chips.set(key, b);
  }
  for (const k of dimensions) {
    for (const id of [
      ...state[k],
      ...(k === 'access' && state.includeCommunity ? [community] : []),
    ]) {
      const label =
        options.find((o) => o.name === k && o.value === id)?.nextElementSibling?.textContent ?? id;
      chip(k + ':' + id, label, () => {
        nudgeMagicCircle({ type: 'facet', direction: -1 });
        select(state, k, id, false);
        render();
      });
    }
  }
  if (current.size) chip('reset', t.filterClearAll, reset);
  for (const [key, b] of chips) {
    if (current.has(key) || b.inert) continue;
    b.inert = true;
    settle(b).then(() => {
      if (!b.inert) return;
      b.remove();
      chips.delete(key);
    });
  }
}
function reset() {
  nudgeMagicCircle({ type: 'facet', direction: -1 });
  clear(state);
  render();
}
$('#strict button').onclick = reset;
const narrow = document.querySelector<HTMLInputElement>('#narrow');
if (narrow) {
  narrow.oninput = () => {
    const term = normalizeForSearch(narrow.value);
    for (const o of options) {
      if (o.name !== 'subjects') continue;
      const label = o.parentElement!;
      const text = [o.nextElementSibling!.textContent, label.dataset.native, o.value].join(' ');
      label.hidden = !normalizeForSearch(text).includes(term);
    }
  };
}
function counts() {
  const s = draft ?? state;
  const c = computeFacetCounts(entries, s, locale);
  for (const o of options) {
    const k = o.name as Dimension;
    const n = o.value === community ? c.communityCount : (c[k][o.value] ?? 0);
    o.checked = o.value === community ? s.includeCommunity : s[k].includes(o.value);
    o.parentElement!.querySelector('small')!.textContent = String(n);
  }
  if (draft) {
    const r = filterCatalogEntries(entries, draft, locale);
    resonateResults(r.openResults.length + r.communityResults.length, draft);
    $('#apply').textContent = t.filterApplyCount.replace(
      '{n}',
      String(r.openResults.length + r.communityResults.length),
    );
  }
}
for (const o of options)
  o.onchange = () => {
    nudgeMagicCircle({ type: 'facet', direction: o.checked ? 1 : -1 });
    select(draft ?? state, o.name as Dimension, o.value, o.checked);
    draft ? counts() : render();
  };
for (const b of all<HTMLButtonElement>('[data-dim]'))
  b.onclick = () => {
    nudgeMagicCircle({ type: 'facet', direction: 1 });
    select(state, b.dataset.dim as Dimension, b.value, true);
    render();
    root.scrollIntoView();
  };
const segments = all<HTMLButtonElement>('.ruler [data-kind]');
for (const b of segments) {
  const kind = b.dataset.kind!;
  const pair = segments.find((other) => other !== b && other.dataset.kind === kind)!;
  const pairFocus = () => pair.classList.toggle('paired', b.matches(':hover, :focus-visible'));
  b.onpointerenter = b.onpointerleave = b.onfocus = b.onblur = pairFocus;
  b.addEventListener('pointerenter', () => nudgeMagicCircle({ type: 'hover' }));
  b.onclick = () => {
    nudgeMagicCircle({ type: 'ruler', direction: state.kind.includes(kind) ? -1 : 1 });
    select(state, 'kind', kind, !state.kind.includes(kind));
    render();
  };
}

async function showMatrix(open: boolean) {
  if (open) matrix.hidden = false;
  dock.inert = !open;
  filterToggle.setAttribute('aria-expanded', String(open));
  if (!open) {
    await settle(dock);
    if (dock.inert && dock.contains(matrix)) matrix.hidden = true;
  }
}
filterToggle.onclick = () => {
  if (state.query !== query.value.trim()) search();
  if (!mobile.matches) {
    showMatrix(dock.inert);
    return;
  }
  draft = structuredClone(state);
  $('#tray').append(matrix);
  matrix.hidden = false;
  filterToggle.setAttribute('aria-expanded', 'true');
  counts();
  reveal(dialog);
  $('#tray').scrollTop = 0;
};
filterToggle.onkeydown = (event) => {
  if (event.key !== 'ArrowDown') return;
  event.preventDefault();
  if (dock.inert) filterToggle.click();
  options[0]?.focus({ preventScroll: true });
};
dialog.onkeydown = (event) => {
  if (event.key === 'ArrowDown' && (event.target as Element).closest('.drawer-top')) {
    event.preventDefault();
    options[0]?.focus();
  }
};
matrix.onkeydown = (event) => {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  if (event.target === narrow && event.key === 'ArrowDown') {
    event.preventDefault();
    options.find((o) => o.name === 'subjects' && !o.parentElement!.hidden)?.focus();
    return;
  }
  const available = options.filter((o) => !o.parentElement!.hidden);
  const index = available.findIndex((o) => o === event.target);
  if (index < 0) return;
  event.preventDefault();
  available[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
};
$('#reset').onclick = () => {
  if (draft) {
    nudgeMagicCircle({ type: 'facet', direction: -1 });
    clear(draft);
    counts();
  }
};
$('#apply').onclick = async () => {
  if (!draft || dialog.classList.contains('is-folded')) return;
  state = draft;
  await dismiss(dialog);
  render();
  root.scrollIntoView();
};
$('#cancel').onclick = () => dismiss(dialog);
dialog.oncancel = (event) => {
  event.preventDefault();
  dismiss(dialog);
};
dialog.onclick = (e) => {
  if (e.target === dialog) dismiss(dialog);
};
dialog.onclose = () => {
  draft = null;
  resonateResults(matched, state);
  filterToggle.setAttribute('aria-expanded', 'false');
  matrix.hidden = true;
  matrixHome.append(matrix);
  counts();
};
function size() {
  if (dialog.open) dialog.close();
  if (!dock.inert) showMatrix(false);
  query.placeholder = root.dataset.topic
    ? t.searchInTopicPlaceholder
    : mobile.matches
      ? t.searchPlaceholderMobile
      : t.searchPlaceholder;
}
size();
mobile.onchange = size;
function mark(el: Element | null, words: string[]) {
  if (!el || (!words.length && !el.childElementCount)) return;
  const raw = el.textContent ?? '';
  el.textContent = raw;
  const range = findHighlightRange(raw, words);
  if (!range) return;
  const m = document.createElement('mark');
  m.className = 'atlas-match';
  m.textContent = raw.slice(range.start, range.end);
  el.replaceChildren(raw.slice(0, range.start), m, raw.slice(range.end));
}
function results(list: ScoredEntry[], group: string, words: string[]) {
  const section = $('[data-community="' + group + '"]');
  if (!section) return;
  section.hidden = !list.length;
  const ol = section.querySelector('ol')!;
  ol.dataset.view = state.view;
  for (const [index, { entry, matchReason: r }] of list.entries()) {
    const row = rows.get(entry.id)!;
    if (ol.children[index] !== row) ol.insertBefore(row, ol.children[index]);
    mark(row.querySelector('h2 a'), words);
    mark(row.querySelector('.atlas-entry-translation'), words);
    const reason = row.querySelector<HTMLElement>('.reason')!;
    reason.hidden = !r;
    if (r) {
      reason.textContent = r.value;
      mark(reason, words);
      reason.append(' · ' + (r.type === 'alias' ? t.matchReasonAlias : t.matchReasonAbbrev));
    }
  }
}
function render(sync = true) {
  const { openResults, communityResults, matchedOpenIds } = filterCatalogEntries(entries, state, locale);
  const n = openResults.length + communityResults.length,
    active = countActiveFacetSelections(state);
  matched = n;
  resonateResults(n, state);
  const words = normalizeForSearch(state.query).split(' ').filter(Boolean);
  const ids = new Set([...matchedOpenIds, ...communityResults.map(({ entry }) => entry.id)]);
  for (const [id, row] of rows) row.hidden = !ids.has(id);
  results(openResults, 'no', words);
  results(communityResults, 'yes', words);
  for (const b of segments) {
    const kind = b.dataset.kind!;
    const selected = state.kind.includes(kind);
    const matches = openResults.filter(({ entry }) => entry.kind[0] === kind).length;
    const suffix = active || words.length ? ` · ${t.matchedItemsLabel} ${matches}` : '';
    b.setAttribute('aria-label', b.dataset.label! + suffix);
    b.setAttribute('aria-pressed', String(selected));
    b.classList.toggle('muted', !selected && !matches);
  }
  $('output span').textContent = active || words.length ? t.matchedItemsLabel : t.allItemsLabel;
  const count = $('output b');
  if (count.textContent !== String(n)) {
    const value = document.createElement('span');
    value.textContent = String(n);
    count.replaceChildren(value);
    count.classList.toggle('pulse', sync);
  }
  syncQueryControls();
  badge.hidden = !active;
  badge.textContent = active ? String(active) : '';
  for (const option of sortOptions) {
    option.checked = option.value === state.sort;
    if (option.checked) $('[data-sort-label]').textContent = option.nextElementSibling!.textContent;
  }
  for (const b of all('[data-mode]')) {
    b.setAttribute('aria-pressed', String(b.dataset.mode === state.view));
  }
  $('.atlas-ledger-head').hidden = !n || state.view === 'cards';
  const empty = classifyEmptyState(state, n);
  $('#strict').hidden = empty !== 'filters-too-narrow';
  $('#absent').hidden = empty !== 'no-match';
  $<HTMLAnchorElement>('#absent a').href =
    localizePath('/submit/', locale) + '?q=' + encodeURIComponent(state.query);
  tokens();
  counts();
  if (sync) {
    requestAnimationFrame(stagger);
    const url = new URL(location.href);
    for (const key of [
      'q',
      'kind',
      'cap',
      'lang',
      'access',
      'subject',
      'community',
      'sort',
      'view',
    ])
      url.searchParams.delete(key);
    for (const [k, v] of new URLSearchParams(serializeFilterStateToSearch(state)))
      url.searchParams.set(k, v);
    history.replaceState(history.state, '', url);
    window.dispatchEvent(new Event('atlas:search'));
  }
}
bindMenu(sortMenu);
sortMenu.addEventListener('toggle', () => {
  if (sortMenu.open) nudgeMagicCircle({ type: 'sort' });
});
for (const option of sortOptions) {
  option.onchange = () => {
    nudgeMagicCircle({ type: 'sort' });
    state.sort = option.value as FilterState['sort'];
    render();
  };
}
for (const b of all('[data-mode]')) {
  b.onclick = () => {
    nudgeMagicCircle({ type: 'view', direction: b.dataset.mode === 'cards' ? -1 : 1 });
    state.view = b.dataset.mode as FilterState['view'];
    render();
  };
}
let composing = false,
  timer = 0;
function syncQueryControls() {
  erase.hidden = !query.value;
  shortcut.hidden = !!query.value;
}
function search() {
  clearTimeout(timer);
  state.query = query.value.trim();
  render();
  if (mobile.matches && root.getBoundingClientRect().top < 0) root.scrollIntoView();
}
query.addEventListener('compositionstart', () => {
  composing = true;
  clearTimeout(timer);
});
query.addEventListener('compositionend', () => {
  composing = false;
  search();
});
query.onfocus = () => nudgeMagicCircle({ type: 'focus' });
query.onblur = () => nudgeMagicCircle({ type: 'blur' });
let previousLength = query.value.length;
query.oninput = () => {
  nudgeMagicCircle({ type: query.value.length < previousLength ? 'erase' : 'type' });
  previousLength = query.value.length;
  syncQueryControls();
  if (!composing) {
    clearTimeout(timer);
    timer = window.setTimeout(search, 130);
  }
};
erase.onclick = () => {
  nudgeMagicCircle({ type: 'erase' });
  previousLength = 0;
  query.value = '';
  search();
  query.focus();
};
document.addEventListener('keydown', (e) => {
  if (dialog.open || e.isComposing || e.defaultPrevented) return;
  if (e.key === 'Escape' && !dock.inert && !document.querySelector('details[open]')) {
    showMatrix(false);
    filterToggle.focus();
  }
  if (
    e.key === '/' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !(e.target as Element).closest('input,textarea,select,[contenteditable]')
  ) {
    e.preventDefault();
    query.focus();
  }
});
render(false);
