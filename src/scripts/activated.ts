// Prerendered pages may paint, but must not count a reader or start a challenge.
export const activated = new Promise<void>((resolve) => {
  if ('prerendering' in document && document.prerendering) {
    document.addEventListener('prerenderingchange', () => resolve(), { once: true });
  } else {
    resolve();
  }
});
