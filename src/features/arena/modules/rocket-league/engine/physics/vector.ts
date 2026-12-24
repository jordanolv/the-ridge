export type V2 = [number, number];
export type V3 = [number, number, number];

export const norm2 = (x: number, y: number) => Math.sqrt(x * x + y * y);
export const norm3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);

export const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length3 = (a: V3) => norm3(a[0], a[1], a[2]);
export const distance3 = (a: V3, b: V3) => norm3(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export const sub2 = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];
export const scale2 = (a: V2, k: number): V2 => [a[0] * k, a[1] * k];
export const length2 = (a: readonly number[]) => norm2(a[0], a[1]);
export const distance2 = (a: readonly number[], b: readonly number[]) => norm2(a[0] - b[0], a[1] - b[1]);

export function unit2(a: readonly number[], fallback: V2 = [1, 0]): V2 {
  const size = norm2(a[0], a[1]);
  return size < 1e-9 ? fallback : [a[0] / size, a[1] / size];
}

export function unit3(a: V3, fallback: V3 = [0, 0, 1]): V3 {
  const size = length3(a);
  return size > 1e-9 ? scale3(a, 1 / size) : fallback;
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
