export interface SkyCatalog {
  stars: [hip: number, ra: number, dec: number, magnitude: number, bv: number, ...unknown[]][];
  constellations: { c: string; l: number[][] }[];
}

// Cylindrical equal-area chart. RA increases to the left as seen from Earth.
// Both coordinates are in hundredths of a degree in the source catalog.
export function chartPoint(ra: number, dec: number) {
  return { x: 1 - ra / 36000, y: (1 - Math.sin((dec * Math.PI) / 18000)) / 2 };
}

// Polar distances in instrument units, shared by the static and moving seals.
export function polarChain(line: number[]) {
  const points = [];
  for (let i = 0; i < line.length; i += 2) {
    points.push({
      radius: (90 - line[i + 1] / 100) * 2.48,
      angle: (-line[i] * Math.PI) / 18000,
    });
  }
  return points;
}
