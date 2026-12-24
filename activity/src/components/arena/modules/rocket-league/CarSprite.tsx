import type { KickoffCar } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import { carModel, sideShape } from './car-models';

const PROFILE_SCALE = 36;

export function CarSprite({ car, size = 96, className = '' }: { car: KickoffCar; size?: number; className?: string }) {
  const model = carModel(car.body);
  const shape = sideShape(car.body, PROFILE_SCALE);
  const stripeY = -0.5 * PROFILE_SCALE;
  return (
    <svg viewBox="-56 -56 112 60" width={size} height={(size * 60) / 112} className={className} aria-hidden="true">
      <path d={shape.hull} fill={car.primary} stroke="rgba(0,0,0,0.4)" strokeWidth={1.5} strokeLinejoin="round" />
      {car.decal !== 'none' && <rect x={(-model.length / 2) * PROFILE_SCALE + 2} y={stripeY} width={model.length * PROFILE_SCALE - 6} height={3} fill={car.accent} />}
      <path d={shape.cabin} fill="#0f172a" stroke="rgba(0,0,0,0.4)" strokeWidth={1} strokeLinejoin="round" />
      {shape.wheels.map(([x, y, radius]) => (
        <g key={x}>
          <circle cx={x} cy={y} r={radius} fill="#0b1120" />
          <circle cx={x} cy={y} r={radius * 0.45} fill={car.accent} />
        </g>
      ))}
    </svg>
  );
}
