import type { KickoffCarBody } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';

export type Profile = readonly (readonly [number, number])[];

export interface CarModel {
  length: number;
  width: number;
  hull: Profile;
  cabin: Profile;
  cabinWidth: number;
  noseTaper: number;
  wheelRadius: number;
  axles: readonly [number, number];
  spoiler?: { x: number; z: number };
}

export const CAR_MODELS: Record<KickoffCarBody, CarModel> = {
  octane: {
    length: 2.6,
    width: 1.75,
    hull: [[-1.3, 0.24], [-1.32, 0.68], [-0.92, 0.76], [0.55, 0.76], [1.18, 0.62], [1.32, 0.42], [1.28, 0.24]],
    cabin: [[-0.88, 0.76], [-0.56, 1.14], [0.12, 1.14], [0.55, 0.76]],
    cabinWidth: 0.78,
    noseTaper: 0.82,
    wheelRadius: 0.38,
    axles: [-0.82, 0.84],
  },
  fennec: {
    length: 2.6,
    width: 1.75,
    hull: [[-1.3, 0.24], [-1.31, 0.74], [0.62, 0.78], [1.3, 0.68], [1.33, 0.3], [1.26, 0.24]],
    cabin: [[-0.98, 0.78], [-0.84, 1.12], [0.22, 1.12], [0.62, 0.78]],
    cabinWidth: 0.82,
    noseTaper: 0.96,
    wheelRadius: 0.38,
    axles: [-0.84, 0.86],
  },
  dominus: {
    length: 2.85,
    width: 1.7,
    hull: [[-1.42, 0.2], [-1.44, 0.6], [-1.1, 0.63], [0.45, 0.6], [1.32, 0.43], [1.45, 0.3], [1.4, 0.2]],
    cabin: [[-1.02, 0.61], [-0.62, 0.92], [-0.06, 0.92], [0.42, 0.6]],
    cabinWidth: 0.72,
    noseTaper: 0.78,
    wheelRadius: 0.34,
    axles: [-0.95, 0.95],
    spoiler: { x: -1.34, z: 0.82 },
  },
  plank: {
    length: 2.9,
    width: 1.95,
    hull: [[-1.45, 0.16], [-1.46, 0.5], [0.25, 0.54], [1.4, 0.32], [1.48, 0.2], [1.44, 0.16]],
    cabin: [[-0.92, 0.52], [-0.58, 0.76], [-0.06, 0.76], [0.28, 0.53]],
    cabinWidth: 0.62,
    noseTaper: 0.74,
    wheelRadius: 0.3,
    axles: [-1.0, 1.02],
  },
  breakout: {
    length: 2.8,
    width: 1.6,
    hull: [[-1.4, 0.2], [-1.42, 0.64], [-1.02, 0.66], [0.3, 0.62], [1.38, 0.3], [1.44, 0.2]],
    cabin: [[-0.82, 0.64], [-0.5, 0.9], [0.0, 0.9], [0.36, 0.61]],
    cabinWidth: 0.68,
    noseTaper: 0.5,
    wheelRadius: 0.33,
    axles: [-0.92, 0.9],
    spoiler: { x: -1.3, z: 0.86 },
  },
  hybrid: {
    length: 2.7,
    width: 1.72,
    hull: [[-1.35, 0.22], [-1.37, 0.66], [-0.96, 0.71], [0.5, 0.69], [1.26, 0.52], [1.36, 0.33], [1.31, 0.22]],
    cabin: [[-0.92, 0.7], [-0.56, 1.0], [0.04, 1.0], [0.5, 0.69]],
    cabinWidth: 0.76,
    noseTaper: 0.76,
    wheelRadius: 0.36,
    axles: [-0.88, 0.9],
  },
  merc: {
    length: 2.6,
    width: 1.8,
    hull: [[-1.3, 0.3], [-1.31, 0.92], [0.76, 0.92], [1.3, 0.82], [1.33, 0.34], [1.26, 0.3]],
    cabin: [[-1.12, 0.92], [-1.06, 1.4], [0.44, 1.4], [0.8, 0.92]],
    cabinWidth: 0.86,
    noseTaper: 0.94,
    wheelRadius: 0.42,
    axles: [-0.82, 0.84],
  },
};

export const carModel = (body: string): CarModel => CAR_MODELS[body as KickoffCarBody] ?? CAR_MODELS.octane;

export function taperAt(model: CarModel, x: number): number {
  const start = model.length * 0.12;
  const ratio = Math.min(1, Math.max(0, (x - start) / (model.length / 2 - start)));
  return 1 + (model.noseTaper - 1) * ratio;
}

const pathOf = (points: Profile) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')} Z`;

function planOutline(model: CarModel, scale: number, widthRatio = 1, from = -model.length / 2, to = model.length / 2): string {
  const steps = 8;
  const right: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const x = from + ((to - from) * i) / steps;
    right.push([x * scale, (model.width / 2) * widthRatio * taperAt(model, x) * scale]);
  }
  const left = [...right].reverse().map(([x, y]) => [x, -y] as [number, number]);
  return pathOf([...right, ...left]);
}

function span(profile: Profile): [number, number] {
  const xs = profile.map(([x]) => x);
  return [Math.min(...xs), Math.max(...xs)];
}

export interface CarShape {
  hull: string;
  canopy: string;
  stripe: string;
  wheels: [number, number][];
}

export const TOP_SCALE = 34;

export function topShape(body: KickoffCarBody): CarShape {
  const model = carModel(body);
  const [cabinFrom, cabinTo] = span(model.cabin);
  const half = (model.length / 2) * TOP_SCALE;
  const stripe = 0.09 * model.width * TOP_SCALE;
  const wheelY = (model.width / 2 + 0.02) * TOP_SCALE;
  return {
    hull: planOutline(model, TOP_SCALE),
    canopy: planOutline(model, TOP_SCALE, model.cabinWidth, cabinFrom + 0.08, cabinTo - 0.04),
    stripe: `M${(-half + 2).toFixed(1)} ${-stripe} L${(half - 4).toFixed(1)} ${-stripe * taperAt(model, model.length / 2)} L${(half - 4).toFixed(1)} ${stripe * taperAt(model, model.length / 2)} L${(-half + 2).toFixed(1)} ${stripe} Z`,
    wheels: model.axles.flatMap(x => [[x * TOP_SCALE, -wheelY], [x * TOP_SCALE, wheelY]] as [number, number][]),
  };
}

export const CAR_SHAPES = Object.fromEntries((Object.keys(CAR_MODELS) as KickoffCarBody[]).map(body => [body, topShape(body)])) as Record<KickoffCarBody, CarShape>;

export const carShape = (body: string): CarShape => CAR_SHAPES[body as KickoffCarBody] ?? CAR_SHAPES.octane;

export const WHEEL_SIZE: [number, number] = [22, 8];

export function sideShape(body: KickoffCarBody, scale: number): { hull: string; cabin: string; wheels: [number, number, number][] } {
  const model = carModel(body);
  const flip = (profile: Profile) => profile.map(([x, z]) => [x * scale, -z * scale] as const);
  return {
    hull: pathOf(flip(model.hull)),
    cabin: pathOf(flip(model.cabin)),
    wheels: model.axles.map(x => [x * scale, -model.wheelRadius * scale, model.wheelRadius * scale]),
  };
}
