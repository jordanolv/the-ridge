export type Rgb = readonly [number, number, number];

export const rgb = (hex: string): Rgb => {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

export const css = ([r, g, b]: Rgb, alpha = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${alpha})`;

export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export const shade = (color: Rgb, amount: number): Rgb => (amount >= 0 ? mix(color, [255, 255, 255], amount) : mix(color, [0, 0, 0], -amount));

export const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export const smooth = (t: number) => t * t * (3 - 2 * t);

/** Bruit de valeur 1D lissé, pour les contours de la paroi et des crêtes. */
export function noise1(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  return hash(seed, i) + (hash(seed, i + 1) - hash(seed, i)) * smooth(f);
}

export function hash(seed: number, i: number): number {
  let h = Math.imul(i ^ seed, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x165667b1);
  h ^= h >>> 13;
  return ((h >>> 0) % 10_000) / 10_000;
}

export function seeded(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 1_000_000) / 1_000_000;
  };
}
