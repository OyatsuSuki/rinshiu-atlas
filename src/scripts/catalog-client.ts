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

function mountCatalog() {
  const root = $('#explorer');
  if (!root || root.dataset.mounted) return;
  root.dataset.mounted = '1';
  const controller = new AbortController();
  const { signal } = controller;
  const locale = document.documentElement.lang as Locale,
    t = UI_DICT[locale];
  const entries: SearchableEntry[] = JSON.parse(root.dataset.entries!);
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
  const rowTemplate = $<HTMLTemplateElement>('#catalog-rows');
  const rows = new Map(
    Array.from(rowTemplate.content.querySelectorAll<HTMLElement>('[data-entry]'), (row) => [
      row.dataset.entry!,
      row,
    ]),
  );
  const stagger = trackCards(root, rows.values(), signal);
  const options = all<HTMLInputElement>('#matrix [type=checkbox]');
  function optionLabel(option: HTMLInputElement) {
    return option.nextElementSibling!.textContent.replaceAll('\u00ad', '');
  }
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
  let matched = openTotal,
    lastResonatedQuery = state.query;
  function resonateResults(count: number, filters: FilterState) {
    // A fast filter pass may finish between keystrokes. Keep its result out of
    // the animation until the corresponding query is complete.
    if (filters.query !== lastResonatedQuery) return;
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
        const option = options.find((o) => o.name === k && o.value === id);
        chip(k + ':' + id, option ? optionLabel(option) : id, () => {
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
        const text = [optionLabel(o), label.dataset.native, o.value].join(' ');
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
  root.addEventListener('click', (event) => {
    const tag = (event.target as Element).closest<HTMLButtonElement>('[data-dim]');
    if (!tag) return;
    nudgeMagicCircle({ type: 'facet', direction: 1 });
    select(state, tag.dataset.dim as Dimension, tag.value, true);
    render();
    root.scrollIntoView();
  });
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
    if (signal.aborted) return;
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
    if (signal.aborted) return;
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
  mobile.addEventListener('change', size, { signal });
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
  const PAGE_SIZE = 12;
  const LEDGER_PAGE_SIZE = 20;
  const RESULT_PAGE_SIZE = 24;
  const resultPage = $<HTMLTemplateElement>('#result-page');

  // Each record has one node. Only move the requested page out of the inert
  // template, so a collapsed shelf never starts a preview download.
  function paginate(host: HTMLElement, list: ScoredEntry[], words: string[], shelf = false) {
    const size = !shelf ? RESULT_PAGE_SIZE : state.view === 'cards' ? PAGE_SIZE : LEDGER_PAGE_SIZE;
    host.replaceChildren(resultPage.content.cloneNode(true));
    host.querySelector<HTMLElement>('.atlas-ledger-head')!.hidden = state.view === 'cards';
    const ol = host.querySelector('ol')!;
    ol.dataset.view = state.view;
    const more = host.querySelector('button')!;
    function appendPage() {
      const start = ol.childElementCount;
      for (const { entry, matchReason: r } of list.slice(start, start + size)) {
        const row = rows.get(entry.id)!;
        mark(row.querySelector('h2 a'), words);
        mark(row.querySelector('.atlas-entry-translation'), words);
        const reason = row.querySelector<HTMLElement>('.reason')!;
        reason.hidden = !r;
        if (r) {
          reason.textContent = r.value;
          mark(reason, words);
          reason.append(' · ' + (r.type === 'alias' ? t.matchReasonAlias : t.matchReasonAbbrev));
        }
        ol.append(row);
      }
      const left = list.length - ol.childElementCount;
      more.hidden = left === 0;
      more.querySelector('span')!.textContent = (shelf ? t.shelfMore : t.resultsMore).replace(
        '{n}',
        String(left),
      );
      if (start) ol.children[start].querySelector('a')!.focus({ preventScroll: true });
    }
    more.onclick = appendPage;
    appendPage();
  }

  const shelves = $('#shelves');
  const shelfList = $('#shelf-list');
  const shelfSets = new Map(all('#shelf-list [data-axis]').map((set) => [set.dataset.axis, set]));
  const toggleAll = $('#toggle-shelves');
  const groupButtons = all('[data-group]');

  function renderShelves(list: ScoredEntry[], grouped: boolean) {
    if (!shelves) return;
    const set = grouped ? shelfSets.get(state.group) : undefined;
    shelves.hidden = !grouped;
    if (shelfList.childElementCount > 1 || shelfList.firstElementChild !== (set ?? null)) {
      // Leaving an axis also releases its pages. Returning from a search always
      // starts with the chosen set of shelves folded.
      for (const panel of shelfList.querySelectorAll<HTMLElement>('.shelf-panel')) {
        panel.inert = true;
        panel.firstElementChild!.replaceChildren();
      }
      shelfList.replaceChildren();
      if (!set) return;
      shelfList.append(set);
      set.hidden = false;
      for (const b of groupButtons)
        b.setAttribute('aria-pressed', String(b.dataset.group === state.group));
    }
    if (!set) return;
    const panels = all('.atlas-shelf').map((shelf) => {
      const trigger = shelf.querySelector('button')!;
      const panel = shelf.querySelector<HTMLElement>('.shelf-panel')!;
      const host = panel.querySelector('div')!;
      const ids = new Set(shelf.dataset.ids!.split(' '));
      const fill = () =>
        paginate(
          host,
          list.filter(({ entry }) => ids.has(entry.id)),
          [],
          true,
        );
      function toggle(open: boolean) {
        if (open !== panel.inert) return;
        trigger.setAttribute('aria-expanded', String(open));
        if (open) fill();
        panel.inert = !open;
        if (!open)
          settle(panel).then(() => {
            if (panel.inert) host.replaceChildren();
          });
      }
      // Preserve the open shelves when sorting or switching cards / ledger.
      trigger.setAttribute('aria-expanded', String(!panel.inert));
      if (!panel.inert) fill();
      trigger.onclick = () => {
        nudgeMagicCircle({ type: 'shelf', direction: panel.inert ? 1 : -1 });
        toggle(panel.inert);
        syncToggle();
      };
      return { panel, toggle };
    });
    function syncToggle() {
      const expanded = panels.every(({ panel }) => !panel.inert);
      toggleAll.querySelector('span')!.textContent = expanded ? t.collapseAll : t.expandAll;
      toggleAll.setAttribute('aria-expanded', String(expanded));
    }
    toggleAll.onclick = () => {
      const open = panels.some(({ panel }) => panel.inert);
      nudgeMagicCircle({ type: 'shelf', direction: open ? 1 : -1 });
      for (const { toggle } of panels) toggle(open);
      syncToggle();
    };
    syncToggle();
  }

  for (const button of groupButtons) {
    button.onclick = () => {
      if (state.group === button.dataset.group) return;
      state.group = button.dataset.group as FilterState['group'];
      nudgeMagicCircle({ type: 'view', direction: 1 });
      render();
    };
  }

  function results(list: ScoredEntry[], group: string, words: string[]) {
    const section = $('[data-community="' + group + '"]');
    if (!section) return;
    section.hidden = !list.length;
    const host = section.querySelector('div')!;
    if (list.length) paginate(host, list, words);
    else host.replaceChildren();
  }

  function render(sync = true) {
    const { openResults, communityResults } = filterCatalogEntries(entries, state, locale);
    const n = openResults.length + communityResults.length,
      active = countActiveFacetSelections(state);
    matched = n;
    resonateResults(n, state);
    const words = normalizeForSearch(state.query).split(' ').filter(Boolean);
    const grouped = !root.dataset.topic && !state.query && !active;
    renderShelves(openResults, grouped);
    results(grouped ? [] : openResults, 'no', words);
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
    const empty = classifyEmptyState(state, n);
    $('#strict').hidden = empty !== 'filters-too-narrow';
    $('#absent').hidden = empty !== 'no-match';
    $<HTMLAnchorElement>('#absent a').href =
      localizePath('/submit/', locale) + '?q=' + encodeURIComponent(state.query);
    tokens();
    counts();
    if (sync) {
      if (!grouped) requestAnimationFrame(stagger);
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
        'group',
      ])
        url.searchParams.delete(key);
      for (const [k, v] of new URLSearchParams(serializeFilterStateToSearch(state)))
        url.searchParams.set(k, v);
      history.replaceState(history.state, '', url);
      window.dispatchEvent(new Event('atlas:search'));
    }
  }
  bindMenu(sortMenu, signal);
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
      if (state.view === b.dataset.mode) return;
      nudgeMagicCircle({ type: 'view', direction: b.dataset.mode === 'cards' ? -1 : 1 });
      state.view = b.dataset.mode as FilterState['view'];
      render();
    };
  }
  let composing = false,
    filterTimer = 0,
    resonanceTimer = 0;
  function syncQueryControls() {
    erase.hidden = !query.value;
    shortcut.hidden = !!query.value;
  }
  function search() {
    clearTimeout(filterTimer);
    if (composing || state.query === query.value.trim()) return;
    state.query = query.value.trim();
    render();
    if (mobile.matches && root.getBoundingClientRect().top < 0) root.scrollIntoView();
  }
  function completeSearch() {
    clearTimeout(resonanceTimer);
    if (composing) return;
    search();
    if (state.query === lastResonatedQuery) return;
    lastResonatedQuery = state.query;
    resonateResults(matched, state);
    nudgeMagicCircle({ type: state.query ? 'type' : 'erase' });
  }
  function scheduleSearch() {
    clearTimeout(filterTimer);
    clearTimeout(resonanceTimer);
    syncQueryControls();
    if (composing) return;
    filterTimer = window.setTimeout(search, 180);
    resonanceTimer = window.setTimeout(completeSearch, 420);
  }
  query.addEventListener('compositionstart', () => {
    composing = true;
    clearTimeout(filterTimer);
    clearTimeout(resonanceTimer);
  });
  query.addEventListener('compositionend', () => {
    composing = false;
    scheduleSearch();
  });
  query.onfocus = () => nudgeMagicCircle({ type: 'focus' });
  query.onblur = () => nudgeMagicCircle({ type: 'blur' });
  query.oninput = scheduleSearch;
  query.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing) completeSearch();
  };
  erase.onclick = () => {
    query.value = '';
    composing = false;
    syncQueryControls();
    completeSearch();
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
  }, { signal });
  document.addEventListener('astro:before-swap', () => {
    controller.abort();
    clearTimeout(filterTimer);
    clearTimeout(resonanceTimer);
    if (dialog.open) dialog.close();
  }, { once: true });
  render(false);
}

document.addEventListener('astro:page-load', mountCatalog);
