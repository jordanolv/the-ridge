import { useEffect, useRef, useState } from 'react';
import type { KickoffCar } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import { CarSprite } from './CarSprite';
import type { Turntable } from './stage/turntable';
import { supportsWebGL } from './stage/webgl';

export function CarPreview({ car }: { car: KickoffCar }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const turntableRef = useRef<Turntable | null>(null);
  const carRef = useRef(car);
  const [failed, setFailed] = useState(() => !supportsWebGL());
  carRef.current = car;

  useEffect(() => {
    const container = containerRef.current;
    if (failed || !container) return;
    let disposed = false;
    import('./stage/turntable')
      .then(module => {
        if (!disposed) turntableRef.current = module.createTurntable(container, carRef.current, () => !disposed && setFailed(true));
      })
      .catch(() => !disposed && setFailed(true));
    return () => {
      disposed = true;
      turntableRef.current?.dispose();
      turntableRef.current = null;
    };
  }, [failed]);

  useEffect(() => {
    turntableRef.current?.setCar(car);
  }, [car]);

  if (failed) return <CarSprite car={car} size={220} />;
  return <div ref={containerRef} className="w-full max-w-[320px]" style={{ aspectRatio: '16 / 10' }} data-testid="kickoff-car-preview" />;
}
