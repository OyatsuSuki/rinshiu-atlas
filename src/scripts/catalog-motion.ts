const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const hover = matchMedia('(hover: hover)');
const easing = getComputedStyle(document.documentElement).getPropertyValue('--spring').trim();

export function trackCards(root: HTMLElement, rows: Iterable<HTMLElement>) {
  let frame = 0;
  let pointer: PointerEvent;
  root.addEventListener('pointermove', (event) => {
    if (!hover.matches || reduced.matches || event.pointerType === 'touch') return;
    pointer = event;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const card = (pointer.target as Element).closest<HTMLElement>(
        '.atlas-results[data-view="cards"] .atlas-entry',
      );
      if (!card) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', pointer.clientX - rect.left + 'px');
      card.style.setProperty('--my', pointer.clientY - rect.top + 'px');
    });
  });

  // Never pre-hide rows. Only animate after a real intersection from below the fold.
  const below = new WeakSet<Element>();
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting, boundingClientRect } of entries) {
      if (!isIntersecting) {
        if (boundingClientRect.top >= innerHeight) below.add(target);
        continue;
      }
      observer.unobserve(target);
      if (below.has(target) && target.parentElement?.dataset.view === 'cards') {
        enter(target, 320);
      }
    }
  });
  for (const row of rows) observer.observe(row);

  const active = new Map<Element, Animation>();
  function enter(row: Element, duration: number, delay = 0) {
    if (reduced.matches) return;
    active.get(row)?.cancel();
    const animation = row.animate(
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration, delay, easing, fill: 'backwards' },
    );
    active.set(row, animation);
    animation.onfinish = () => active.delete(row);
  }
  reduced.addEventListener('change', () => {
    for (const animation of active.values()) animation.cancel();
    active.clear();
  });

  return function stagger() {
    if (reduced.matches) return;
    const visible: Element[] = [];
    for (const row of root.querySelectorAll('[data-entry]:not([hidden])')) {
      const rect = row.getBoundingClientRect();
      if (rect.top >= innerHeight || visible.length === 8) break;
      if (rect.bottom > 0) visible.push(row);
    }
    visible.forEach((row, index) => {
      observer.unobserve(row);
      enter(row, 260, index * 20);
    });
  };
}
