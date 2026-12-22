export function carrier(from: string, to: string, back: boolean) {
  const record = /\/(?:item|topic)\/[^/]+\/$/;
  return !back && record.test(to) ? to : record.test(from) ? from : '';
}

// Inlined before the first pagereveal. Both documents must choose from the same paths.
export function carry(choose: typeof carrier) {
  let pressed: HTMLAnchorElement | null = null;
  let clear = () => {};

  function visible(element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    return rect.width && rect.height && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
  }

  type SetStyle = (node: HTMLElement, property: string, value: string) => void;

  function nameHeading(other: string, set: SetStyle) {
    const title = document.querySelector<HTMLElement>('main h1');
    if (!(title && visible(title))) return;
    set(title, 'view-transition-name', 'headline');
    if (!other.includes('/item/')) set(title, 'view-transition-class', 'grow');
  }

  function nameLink(path: string, set: SetStyle) {
    const matches = (a: HTMLAnchorElement) => a.origin === location.origin && a.pathname === path;
    const link = pressed && matches(pressed) ? pressed : [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')].find(matches);
    if (!link) return;
    const title = link.closest('h2') ?? link;
    const row = link.closest<HTMLElement>('.entry[data-id]');
    const shot = row?.querySelector<HTMLElement>('.entry-shot');
    const showTitle = visible(title);
    const showShot = shot && visible(shot);
    if (row && (showTitle || showShot)) set(row, 'content-visibility', 'visible');
    if (showTitle) {
      if (row) set(title, 'view-transition-class', 'shrink');
      set(title, 'view-transition-name', 'headline');
    }
    if (showShot) set(shot, 'view-transition-name', 'shot');
  }

  function temporaryStyles(transition: ViewTransition) {
    const changes: (() => void)[] = [];
    function set(node: HTMLElement, property: string, value: string) {
      const previous = node.style.getPropertyValue(property);
      node.style.setProperty(property, value);
      changes.push(() => node.style.setProperty(property, previous));
    }
    // A cached page may be revealed before the old transition's promise settles.
    clear = () => {
      for (const undo of changes.splice(0)) undo();
    };
    transition.finished.then(clear, clear);
    return set;
  }

  function dress(activation: NavigationActivation | null | undefined, transition: ViewTransition | null) {
    clear();
    if (!(transition && activation?.from?.url && activation.entry.url)) return;
    const set = temporaryStyles(transition);
    for (const node of document.querySelectorAll<HTMLElement>('.band, .masthead, .band-text, .query, .chart-sky, .record .shot')) {
      if (!visible(node)) set(node, 'view-transition-name', 'none');
    }

    const from = new URL(activation.from.url).pathname;
    const to = new URL(activation.entry.url).pathname;
    const back = activation.navigationType === 'traverse' && activation.entry.index < activation.from.index;
    const path = choose(from, to, back);
    if (!path || from === to) return;

    if (location.pathname === path) nameHeading(path === from ? to : from, set);
    else nameLink(path, set);
  }

  addEventListener('click', (event) => {
    pressed = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('main a[href]') : null;
  }, true);
  addEventListener('pageswap', (event) => {
    // Chromium can run window pageswap handlers in registration order even with capture.
    if (document.documentElement.hasAttribute('data-switching')) dispatchEvent(new Event('rinshiu:before-carry'));
    dress(event.activation, event.viewTransition);
    pressed = null;
  });
  addEventListener('pagereveal', (event) => {
    const navigation = (window as Window & { navigation?: { activation: NavigationActivation | null } }).navigation;
    dress(navigation?.activation, event.viewTransition);
  });
}
