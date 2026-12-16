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
const facets = all<HTMLButtonElement>('.facet-toggle').map((button) => {
  const panel = $('#' + button.getAttribute('aria-controls'));
  return {
    button,
    panel,
    axis: button.dataset.axis as Dimension,
    fieldset: panel.querySelector('fieldset')!,
    badge: button.querySelector('span')!,
  };
});
const options = all<HTMLInputElement>('.facet-popover [type=checkbox]');
const dialog = $<HTMLDialogElement>('dialog'),
  mobile = matchMedia('(width < 960px)');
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
const narrow = $<HTMLInputElement>('#narrow');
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
  for (const { axis, badge } of facets) {
    const n = state[axis].length + Number(axis === 'access' && state.includeCommunity);
    badge.hidden = !n;
    badge.textContent = n ? `(${n})` : '';
  }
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
for (const b of segments) {
  const kind = b.dataset.kind!;
  const pair = segments.find((other) => other !== b && other.dataset.kind === kind)!;
  b.onpointerenter = () => pair.classList.add('paired');
  b.onpointerleave = () => pair.classList.remove('paired');
  b.onclick = () => {
    select(state, 'kind', kind, !state.kind.includes(kind));
    render();
  };
}

let activeFacet: (typeof facets)[number] | undefined;
function closeFacet(restoreFocus = false) {
  if (!activeFacet) return;
  const { button, panel } = activeFacet;
  activeFacet = undefined;
  panel.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  if (restoreFocus) button.focus({ preventScroll: true });
}
for (const facet of facets) {
  const { button, panel } = facet;
  button.onclick = () => {
    const opening = panel.hidden;
    closeFacet();
    if (!opening) return;
    activeFacet = facet;
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
  };
}
document.addEventListener('click', (e) => {
  if (!activeFacet || activeFacet.button.parentElement!.contains(e.target as Node)) return;
  // Preserve a deliberate focus change to another control.
  closeFacet(document.activeElement === document.body);
});
for (const b of all('.drawer-trigger')) {
  b.onclick = () => {
    if (state.query !== query.value.trim()) search();
    draft = structuredClone(state);
    $('#tray').append(...facets.map(({ fieldset }) => fieldset));
    counts();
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
  for (const { panel, fieldset } of facets) panel.append(fieldset);
  counts();
};
function size() {
  dialog.close();
  closeFacet();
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
  const { openResults, communityResults } = filterCatalogEntries(entries, state, locale);
  const n = openResults.length + communityResults.length,
    active = countActiveFacetSelections(state);
  const words = normalizeForSearch(state.query).split(' ').filter(Boolean);
  for (const row of rows.values()) row.hidden = true;
  results(openResults, 'no', words);
  results(communityResults, 'yes', words);
  for (const b of segments) {
    const kind = b.dataset.kind!;
    const selected = state.kind.includes(kind);
    const matches = openResults.filter(({ entry }) => entry.kind[0] === kind).length;
    const suffix = active || words.length ? ` · ${t.matchedItemsLabel} ${matches}` : '';
    b.title = b.dataset.label! + suffix;
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(selected));
    b.classList.toggle('muted', !selected && !matches);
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
  if (e.key === 'Escape') closeFacet(true);
  if (
    e.key === '/' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !(e.target as Element).closest('input,textarea,select,[contenteditable]')
  ) {
    e.preventDefault();
    closeFacet();
    query.focus();
  }
});
render(false);
