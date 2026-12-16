// Keep the native details/dialog open for the whole exit. A second activation
// during that exit simply reverses the CSS transition at its current position.
type Popup = HTMLDetailsElement | HTMLDialogElement;

function panel(popup: Popup) {
  return popup.querySelector<HTMLElement>(':scope > :is(div, fieldset)')!;
}

export function reveal(popup: Popup) {
  panel(popup).inert = false;
  if (!popup.open) {
    popup.classList.add('is-folded');
    if (popup instanceof HTMLDialogElement) popup.showModal();
    else popup.open = true;
    // Establish the starting frame even on engines without @starting-style.
    popup.getBoundingClientRect();
  }
  popup.classList.remove('is-folded');
}

export async function settle(surface: Element) {
  await Promise.allSettled(surface.getAnimations().map((animation) => animation.finished));
}

export async function dismiss(popup: Popup) {
  if (!popup.open || popup.classList.contains('is-folded')) return;
  popup.classList.add('is-folded');
  const content = panel(popup);
  content.inert = true;
  const isDialog = popup instanceof HTMLDialogElement;
  await settle(isDialog ? popup : content);
  if (!popup.classList.contains('is-folded')) return;
  if (isDialog) popup.close();
  else popup.open = false;
  content.inert = false;
  popup.classList.remove('is-folded');
}

export function bindMenu(menu: HTMLDetailsElement, signal?: AbortSignal) {
  const trigger = menu.querySelector('summary')!;
  const items = Array.from(menu.querySelectorAll<HTMLAnchorElement | HTMLInputElement>('a, input'));
  const expanded = () => menu.open && !menu.classList.contains('is-folded');
  const close = () => {
    trigger.focus({ preventScroll: true });
    dismiss(menu);
  };
  trigger.onclick = (event) => {
    event.preventDefault();
    if (expanded()) close();
    else reveal(menu);
  };
  menu.addEventListener('click', (event) => {
    if (event.target instanceof HTMLInputElement) close();
  });
  menu.onkeydown = (event) => {
    const { key, target } = event;
    if (key === 'Enter' && target instanceof HTMLInputElement) {
      event.preventDefault();
      target.click();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    const index = items.findIndex((item) => item === target);
    let next = 0;
    if (key === 'End') next = items.length - 1;
    if (key === 'ArrowDown') next = (index + 1) % items.length;
    if (key === 'ArrowUp') next = (Math.max(0, index) + items.length - 1) % items.length;
    reveal(menu);
    items[next].focus();
  };
  const outside = (event: Event) => {
    if (expanded() && !menu.contains(event.target as Node)) dismiss(menu);
  };
  document.addEventListener('click', outside, { signal });
  document.addEventListener('focusin', outside, { signal });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && expanded()) {
      event.preventDefault();
      close();
    }
  }, { signal });
  signal?.addEventListener('abort', () => { menu.open = false; }, { once: true });
}
