export interface SkyCatalog {
  stars: [hip: number, ra: number, dec: number, magnitude: number, bv: number, ...unknown[]][];
  constellations: { c: string; l: number[][] }[];
}

// North-polar azimuthal equidistant chart. Both coordinates are in hundredths of a degree.
export function polarPoint(ra: number, dec: number) {
  const radius = 90 - dec / 100;
  const angle = ((ra / 100 + 15) * Math.PI) / 180;
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
}
