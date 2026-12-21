import { DEFAULT_LATITUDE, longitudeFromClock, skyPhaseAt } from '../lib/sky';

// The sky colour is shared with rinshiu.com by name, and follows the sun unless the reader chooses.
const root = document.documentElement;
const MODES = ['auto', 'dawn', 'daylight', 'twilight', 'midnight'];

function paint(mode: string) {
  const now = new Date();
  root.dataset.skyMode = mode;
  root.dataset.sky = mode === 'auto' ? skyPhaseAt(now.getTime(), DEFAULT_LATITUDE, longitudeFromClock(now.getFullYear())) : mode;
}

for (const input of document.querySelectorAll<HTMLInputElement>('input[name="sky"]')) {
  input.checked = input.value === root.dataset.skyMode;
  input.addEventListener('change', () => {
    try {
      localStorage.setItem('rinshiu:sky', input.value);
    } catch {
      // The choice still holds for this page.
    }
    paint(input.value);
  });
}
setInterval(() => { if (root.dataset.skyMode === 'auto') paint('auto'); }, 60_000);
addEventListener('storage', (e) => {
  if (e.key === 'rinshiu:sky' && e.newValue && MODES.includes(e.newValue)) paint(e.newValue);
});

// Changing the language keeps the search and filters.
for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-keep-query]')) {
  link.addEventListener('click', () => { link.search = location.search; });
}
