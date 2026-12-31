import { describe, expect, it } from 'vitest';
import { deepStar } from '../src/lib/crossing';

describe('the deep sky between the two sites', () => {
  // rinshiu.com has the same numbers in its tests. A change here must be made there too.
  it('puts every star where rinshiu.com expects it', () => {
    const at = [0, 1, 40, 81].map((i) => Object.values(deepStar(i)).map((n) => n.toFixed(4)));
    expect(at).toMatchInlineSnapshot(`
      [
        [
          "0.2549",
          "0.0698",
          "2.5000",
        ],
        [
          "0.0098",
          "0.6397",
          "4.6631",
        ],
        [
          "0.4500",
          "0.8635",
          "5.0248",
        ],
        [
          "0.4000",
          "0.2269",
          "2.7126",
        ],
      ]
    `);
  });
});
