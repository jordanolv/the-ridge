import type { KickoffCar } from '../../../../src/features/kickoff/kickoff.types';
import { CAR_SHAPES, WHEEL_SIZE } from './car-shapes';

export function CarSprite({ car, size = 72, className = '' }: { car: KickoffCar; size?: number; className?: string }) {
  const shape = CAR_SHAPES[car.body];
  const [wheelLength, wheelWidth] = WHEEL_SIZE;
  return (
    <svg viewBox="-56 -36 112 72" width={size} height={(size * 72) / 112} className={className} aria-hidden="true">
      {shape.wheels.map(([x, y]) => (
        <rect key={`${x}:${y}`} x={x - wheelLength / 2} y={y - wheelWidth / 2} width={wheelLength} height={wheelWidth} rx={2} fill="#0b1120" />
      ))}
      <path d={shape.hull} fill={car.primary} stroke="rgba(0,0,0,0.35)" strokeWidth={2} />
      <path d={shape.stripe} fill={car.accent} />
      <path d={shape.canopy} fill="#0f172a" opacity={0.85} />
    </svg>
  );
}
