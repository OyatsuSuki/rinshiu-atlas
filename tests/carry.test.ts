import { expect, it } from 'vitest';
import { carrier, carry } from '../src/lib/carry';

const item = '/ja/item/kant-atlas/';
const other = '/ja/item/other/';
const topic = '/ja/topic/kant/';

it.each([
  ['/ja/', item, false, item],
  [item, '/ja/', true, item],
  [item, other, false, other],
  [other, item, true, other],
  [item, topic, false, topic],
  [topic, item, true, topic],
  [topic, '/ja/', false, topic],
  ['/', '/about/', false, ''],
  ['/submit/', '/', true, ''],
] as const)('chooses the same title on both ends of %s → %s (back: %s)', (from, to, back, expected) => {
  expect(carrier(from, to, back)).toBe(expected);
});

it('registers the head script without any module bindings', () => {
  const listeners: string[] = [];
  const register = (type: string) => listeners.push(type);
  const inline = new Function('window', 'addEventListener', `
    const choose = (${carrier.toString()});
    (${carry.toString()})(choose);
    return choose('/ja/', '${item}', false);
  `);
  expect(inline({ addEventListener: register }, register)).toBe(item);
  expect(listeners.sort()).toEqual(['click', 'pagereveal', 'pageswap']);
});
