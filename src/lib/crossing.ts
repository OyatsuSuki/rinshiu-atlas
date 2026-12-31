/*
 * The deep sky between this site and rinshiu.com. The two are different origins, so no view transition can join
 * them. Instead one page ends, and the other begins, with the same stars in the same places.
 * rinshiu.com keeps the same `deepStar` in its src/lib/crossing.ts. Change both together.
 * The layout inlines both functions, so neither may use anything outside its own body.
 */

/** Where star number `i` stands in the deep sky, as parts of the window, and its diameter in pixels. */
export function deepStar(i: number) {
  return { x: (0.5 + (i + 1) * 0.7548776662) % 1, y: (0.5 + (i + 1) * 0.569840291) % 1, size: 2.5 + (i * 0.6180339887) % 1 * 3.5 };
}

/** Tell the styles how far the horizon and each star of the chart are from the deep sky. */
export function deepen(star: typeof deepStar) {
  const band = document.getElementById('horizon')!, { top, bottom, height } = band.getBoundingClientRect();
  const root = document.documentElement.style;
  root.setProperty('--fall', `${Math.max(0, innerHeight - bottom)}px`);
  root.setProperty('--whole', String((innerHeight - top) / height));
  let i = 0;
  const places = [...band.querySelectorAll<HTMLElement>('.star')].map((el) => [el, el.getBoundingClientRect()] as const);
  for (const [el, box] of places) {
    if (!box.width) continue;
    const { x, y, size } = star(i++);
    el.style.setProperty('--deep', `${x * innerWidth - box.left - box.width / 2}px ${y * innerHeight - box.top - box.height / 2}px`);
    el.style.setProperty('--point', String(size / 34));
  }
}
