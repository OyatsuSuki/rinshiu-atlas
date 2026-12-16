import { UI_DICT, localizePath, type Locale } from '../lib/i18n';
import { dimensions, type Dimension } from '../lib/facets';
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
  sort = $<HTMLSelectElement>('#sort');
const rows = new Map(all('[data-entry]').map((row) => [row.dataset.entry!, row]));
const matrix = $('#matrix'),
  options = all<HTMLInputElement>('#matrix [type=checkbox]');
const dialog = $<HTMLDialogElement>('dialog'),
  mobile = matchMedia('(max-width:959px)');
const community = 'community-channel';
let state = parseFilterStateFromSearch(location.search),
  draft: FilterState | null = null;
if (root.dataset.topic) state.subjects = [];
if (!entries.some((i) => i.access === community)) state.includeCommunity = false;
state.access = state.access.filter((a) => a !== community);
query.value = state.query;
sort.value = state.sort;
function clear(s: FilterState) {
  for (const k of dimensions) s[k] = [];
  s.includeCommunity = false;
}
function select(s: FilterState, k: Dimension, id: string, on: boolean) {
  if (k === 'access' && id === community) s.includeCommunity = on;
  else s[k] = on ? [...new Set([...s[k], id])] : s[k].filter((v) => v !== id);
}
function tokens() {
  const bar = $('#tokens');
  bar.replaceChildren();
  for (const k of dimensions) {
    for (const id of [...state[k], ...(k === 'access' && state.includeCommunity ? [community] : [])]) {
      const b = document.createElement('button');
      b.className = 'atlas-filter-token';
      b.textContent =
        (options.find((o) => o.name === k && o.value === id)?.nextElementSibling?.textContent ?? id) +
        ' ×';
      b.onclick = () => {
        select(state, k, id, false);
        render();
      };
      bar.append(b);
    }
  }
  if (bar.childElementCount) {
    const b = document.createElement('button');
    b.textContent = t.filterClearAll;
    b.onclick = reset;
    bar.append(b);
  }
}
function reset() {
  clear(state);
  render();
}
$('#strict button').onclick = reset;
let expanded = false;
function subjects() {
  const field = $<HTMLInputElement>('#narrow');
  if (!field) return;
  const term = normalizeForSearch(field.value);
  options
    .filter((o) => o.name === 'subjects')
    .forEach((o, n) => {
      const label = o.parentElement!;
      label.hidden = term
        ? !normalizeForSearch(
            o.nextElementSibling!.textContent + ' ' + (label.dataset.native ?? '') + ' ' + o.value,
          ).includes(term)
        : !expanded && n >= 8 && !o.checked;
    });
  $('#more').hidden = !!term;
  $('#more').textContent = expanded ? t.filterCollapse : t.facetAllSubjects;
}
if ($('#more')) {
  $('#more').onclick = () => {
    expanded = !expanded;
    subjects();
  };
  $('#narrow').oninput = subjects;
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
  subjects();
  if (draft) {
    const r = filterCatalogEntries(entries, draft, locale);
    $('#apply').textContent = t.filterApplyCount.replace(
      '{n}',
      String(r.openResults.length + r.communityResults.length),
    );
  }
}
for (const o of options)
  o.onchange = () => {
    select(draft ?? state, o.name as Dimension, o.value, o.checked);
    draft ? counts() : render();
  };
for (const b of all<HTMLButtonElement>('[data-dim]'))
  b.onclick = () => {
    select(state, b.dataset.dim as Dimension, b.value, true);
    render();
    root.scrollIntoView();
  };
const segments = all<HTMLButtonElement>('.ruler [data-kind]');
for (const b of segments)
  b.onclick = () => {
    const kind = b.dataset.kind!;
    select(state, 'kind', kind, !state.kind.includes(kind));
    render();
  };
let matrixOpener: HTMLButtonElement | null = null;
function panel(open: boolean, opener?: HTMLButtonElement | null) {
  matrix.hidden = !open;
  if (open && opener) matrixOpener = opener;
  for (const b of all<HTMLButtonElement>('.facet-toggle')) {
    b.setAttribute('aria-expanded', String(open && (!matrixOpener || b === matrixOpener)));
  }
  if (open) counts();
}
for (const b of all<HTMLButtonElement>('.facet-toggle')) {
  b.onclick = () => {
    const switching = !matrix.hidden && matrixOpener && matrixOpener !== b;
    if (switching) {
      panel(true, b);
    } else {
      panel(matrix.hidden, b);
    }
  };
}
for (const b of all('.drawer-trigger')) {
  b.onclick = () => {
    if (state.query !== query.value.trim()) search();
    draft = structuredClone(state);
    $('#tray').append(matrix);
    panel(true);
    dialog.showModal();
  };
}
$('#reset').onclick = () => {
  if (draft) {
    clear(draft);
    counts();
  }
};
$('#apply').onclick = () => {
  state = draft!;
  dialog.close();
  render();
  root.scrollIntoView();
  if (mobile.matches) query.focus({ preventScroll: true });
};
$('#cancel').onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close();
};
dialog.onclose = () => {
  draft = null;
  panel(false);
  $('#dock').append(matrix);
  counts();
};
function size() {
  dialog.close();
  panel(false);
  query.placeholder = root.dataset.topic
    ? t.searchInTopicPlaceholder
    : mobile.matches
      ? t.searchPlaceholderMobile
      : t.searchPlaceholder;
}
size();
mobile.onchange = size;
new IntersectionObserver(([e]) => root.classList.toggle('stuck', e.boundingClientRect.top < 0)).observe(
  $('#sentinel'),
);

function mark(el: Element | null, words: string[]) {
  if (!el) return;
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
  for (const { entry, matchReason: r } of list) {
    const row = rows.get(entry.id)!;
    row.hidden = false;
    ol.append(row);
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
  const words = normalizeForSearch(state.query).split(' ').filter(Boolean);
  for (const row of rows.values()) row.hidden = true;
  results(openResults, 'no', words);
  results(communityResults, 'yes', words);
  for (const b of segments)
    b.setAttribute('aria-pressed', String(state.kind.includes(b.dataset.kind!)));
  for (const i of all('[data-tick]')) {
    i.classList.toggle('hit', !!(active || words.length) && matchedOpenIds.has(i.dataset.tick!));
  }
  $('output').textContent = (active || words.length ? t.matchedItemsLabel : t.allItemsLabel) + ' ' + n;
  $('#erase').hidden = !query.value;
  $('kbd').hidden = !!query.value;
  for (const el of all('.drawer-trigger span')) el.textContent = String(active);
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
    const url = new URL(location.href);
    for (const key of ['q', 'kind', 'cap', 'lang', 'access', 'subject', 'community', 'sort', 'view'])
      url.searchParams.delete(key);
    for (const [k, v] of new URLSearchParams(serializeFilterStateToSearch(state)))
      url.searchParams.set(k, v);
    history.replaceState(history.state, '', url);
    window.dispatchEvent(new Event('atlas:search'));
  }
}
sort.onchange = () => {
  state.sort = sort.value as FilterState['sort'];
  render();
};
for (const b of all('[data-mode]')) {
  b.onclick = () => {
    state.view = b.dataset.mode as FilterState['view'];
    render();
  };
}
let composing = false,
  timer = 0;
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
query.oninput = () => {
  if (!composing) {
    clearTimeout(timer);
    timer = window.setTimeout(search, 130);
  }
};
$('#erase').onclick = () => {
  query.value = '';
  search();
  query.focus();
};
document.addEventListener('keydown', (e) => {
  if (dialog.open || e.isComposing) return;
  if (e.key === 'Escape' && !matrix.hidden) {
    const insideMatrix = matrix.contains(document.activeElement);
    panel(false);
    if (insideMatrix) matrixOpener?.focus();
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
