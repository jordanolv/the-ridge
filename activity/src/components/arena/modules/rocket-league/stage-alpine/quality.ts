export const ALPINE_QUALITIES = ['eco', 'haute'] as const;
export type AlpineQuality = (typeof ALPINE_QUALITIES)[number];

export interface QualityPreset {
  antialias: boolean;
  maxPixelRatio: number;
  snowflakes: number;
  trees: number;
  crowd: number;
  powder: number;
  shadowMap: number;
  glassWalls: boolean;
  ballDetail: number;
}

export const QUALITY_PRESETS: Record<AlpineQuality, QualityPreset> = {
  eco: { antialias: false, maxPixelRatio: 1, snowflakes: 500, trees: 70, crowd: 520, powder: 160, shadowMap: 0, glassWalls: false, ballDetail: 2 },
  haute: { antialias: true, maxPixelRatio: 2, snowflakes: 1800, trees: 190, crowd: 1400, powder: 420, shadowMap: 1024, glassWalls: true, ballDetail: 3 },
};

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashed(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}
